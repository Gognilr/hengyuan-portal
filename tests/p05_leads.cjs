#!/usr/bin/env node
/**
 * P05 询价、投诉与招聘表单端到端回归验收脚本（T05 / V05 / V06）。
 *
 * 用法：
 *   node tests/p05_leads.cjs --project hengyuan-p05 --hytcl-port 18531 --mailpit-port 18525 --evidence-dir docs/evidence/P05
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

function parseArgs(argv) {
  const opts = {
    project: 'hengyuan-p05',
    hytclPort: '18531',
    mailpitPort: '18525',
    evidenceDir: 'docs/evidence/P05',
  };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (arg === '--hytcl-port' && argv[i + 1]) opts.hytclPort = argv[++i];
    else if (arg === '--mailpit-port' && argv[i + 1]) opts.mailpitPort = argv[++i];
    else if (arg === '--evidence-dir' && argv[i + 1]) opts.evidenceDir = argv[++i];
  }
  return opts;
}

const opts = parseArgs(process.argv);
const phpContainer = `${opts.project}-php-hytcl-1`;
const nginxContainer = `${opts.project}-nginx-1`;
const baseUrl = `http://127.0.0.1:${opts.hytclPort}`;
const mailpitUrl = `http://127.0.0.1:${opts.mailpitPort}`;
const evidenceDir = path.resolve(opts.evidenceDir);
fs.mkdirSync(evidenceDir, { recursive: true });

const results = [];

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runDocker(args, allowFail = false) {
  const r = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (!allowFail && r.status !== 0) {
    throw new Error(`docker ${args.join(' ')} failed (exit ${r.status}):\nSTDOUT:\n${r.stdout}\nSTDERR:\n${r.stderr}`);
  }
  return r;
}

function wpExec(wpArgs, allowFail = false) {
  return runDocker(['exec', '--user', 'www-data', phpContainer, 'wp', ...wpArgs], allowFail);
}

function parseJson(text, label) {
  const s = (text || '').trim();
  const i = Math.min(...[s.indexOf('{'), s.indexOf('[')].filter((x) => x >= 0));
  const j = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  assert(Number.isFinite(i) && i >= 0 && j > i, `${label}: output is not JSON:\n${s}`);
  return JSON.parse(s.slice(i, j + 1));
}

function saveEvidence(name, data) {
  const out = typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n';
  fs.writeFileSync(path.join(evidenceDir, name), out, 'utf8');
}

function extractCookies(setCookieHeaders, jar = {}) {
  const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : (setCookieHeaders ? [setCookieHeaders] : []);
  for (const h of list) {
    const pair = h.split(';')[0];
    const eq = pair.indexOf('=');
    if (eq > 0) {
      jar[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
    }
  }
  return jar;
}

function cookieHeader(jar) {
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
}

function httpRequest(fullUrl, { method = 'GET', headers = {}, body = null, rawBuffer = false } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(fullUrl);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method,
      headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          headers: res.headers,
          buffer: buf,
          body: rawBuffer ? '' : buf.toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error(`Timeout: ${method} ${fullUrl}`)));
    if (body) req.write(body);
    req.end();
  });
}

function buildMultipart(fields, file) {
  const boundary = '----HengyuanP05Boundary' + crypto.randomBytes(8).toString('hex');
  const parts = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
      'utf8'
    ));
  }
  if (file) {
    parts.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.field || 'attachment'}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
      'utf8'
    ));
    parts.push(file.buffer);
    parts.push(Buffer.from('\r\n', 'utf8'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(parts),
  };
}

function makePdfBuffer(targetBytes, tag = 'P05') {
  const header = Buffer.from(`%PDF-1.4\n% ${tag}\n1 0 obj << /Type /Catalog >> endobj\n`, 'utf8');
  const footer = Buffer.from('\n%%EOF\n', 'utf8');
  if (targetBytes <= header.length + footer.length) {
    return Buffer.concat([header, footer]);
  }
  const padLen = targetBytes - header.length - footer.length;
  const pad = Buffer.alloc(padLen, 0x20);
  return Buffer.concat([header, pad, footer]);
}

async function fetchToken(formType = 'inquiry', jar = {}, extraHeaders = {}) {
  const res = await httpRequest(
    `${baseUrl}/wp/wp-admin/admin-ajax.php?action=group_lead_token&form_type=${encodeURIComponent(formType)}`,
    { headers: { Cookie: cookieHeader(jar), ...extraHeaders } }
  );
  extractCookies(res.headers['set-cookie'], jar);
  assert(res.status === 200, `Token endpoint returned ${res.status}: ${res.body}`);
  const data = parseJson(res.body, 'token');
  assert(data.ok === true && data.idem_key && data.token && data.form_ts, 'Invalid token payload');
  return { data, headers: res.headers, jar };
}

async function submitLead({ fields, file = null, jar = {}, ip = '198.51.100.1', acceptJson = true }) {
  const mp = buildMultipart({ action: 'group_lead_submit', ...fields }, file);
  const headers = {
    'Content-Type': mp.contentType,
    'Content-Length': mp.body.length,
    'X-Forwarded-For': ip,
  };
  if (acceptJson) headers.Accept = 'application/json';
  const ck = cookieHeader(jar);
  if (ck) headers.Cookie = ck;
  const res = await httpRequest(`${baseUrl}/wp/wp-admin/admin-post.php`, {
    method: 'POST',
    headers,
    body: mp.body,
  });
  let json = null;
  if (acceptJson && res.body.trim().startsWith('{')) {
    try { json = JSON.parse(res.body); } catch (_) {}
  }
  return { status: res.status, headers: res.headers, body: res.body, json };
}

async function wpLogin(username, password) {
  const jar = {};
  const init = await httpRequest(`${baseUrl}/wp/wp-login.php`);
  extractCookies(init.headers['set-cookie'], jar);
  const formBody = new URLSearchParams({
    log: username,
    pwd: password,
    'wp-submit': 'Log In',
    redirect_to: `${baseUrl}/wp/wp-admin/`,
    testcookie: '1',
  }).toString();
  const res = await httpRequest(`${baseUrl}/wp/wp-login.php`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(formBody),
      Cookie: cookieHeader(jar),
    },
    body: formBody,
  });
  extractCookies(res.headers['set-cookie'], jar);
  assert(res.status === 302 && Object.keys(jar).some((k) => k.startsWith('wordpress_logged_in_')),
    `WP login failed for ${username}: status=${res.status}`);
  return jar;
}

function listLeads() {
  const r = wpExec(['group', 'leads', 'list']);
  return parseJson(r.stdout, 'leads list');
}

function getStorageSnapshot() {
  const php = `
    global $wpdb;
    $leads = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->prefix}group_leads");
    $notifs = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->prefix}group_lead_notifications");
    $att_posts = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type = 'attachment'");
    $count_files = static function (string $dir): int {
      if (!is_dir($dir)) return 0;
      $n = 0;
      $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
      foreach ($it as $f) { if ($f->isFile()) $n++; }
      return $n;
    };
    echo json_encode([
      'leads' => $leads,
      'notifs' => $notifs,
      'att_posts' => $att_posts,
      'public_uploads' => $count_files(wp_upload_dir()['basedir']),
      'private_files' => $count_files('/srv/private/leads'),
    ]);
  `;
  return parseJson(wpExec(['eval', php]).stdout, 'storageSnapshot');
}

function getAuditRows(actionFilter = '') {
  const php = `
    global $wpdb;
    $t = $wpdb->prefix . 'group_audit';
    $act = ${JSON.stringify(actionFilter)};
    if ($act !== '') {
      $rows = $wpdb->get_results($wpdb->prepare("SELECT id, user_id, action, object_type, object_id, summary, created_at_gmt FROM {$t} WHERE action = %s ORDER BY id DESC LIMIT 30", $act));
    } else {
      $rows = $wpdb->get_results("SELECT id, user_id, action, object_type, object_id, summary, created_at_gmt FROM {$t} WHERE action LIKE 'lead:%' ORDER BY id DESC LIMIT 100");
    }
    echo json_encode($rows);
  `;
  return parseJson(wpExec(['eval', php]).stdout, 'auditRows');
}

async function clearMailpit() {
  const res = await httpRequest(`${mailpitUrl}/api/v1/messages`, { method: 'DELETE' });
  assert(res.status >= 200 && res.status < 300, `Failed to clear Mailpit: ${res.status}`);
}

async function getMailpitMessages() {
  const res = await httpRequest(`${mailpitUrl}/api/v1/messages`);
  assert(res.status === 200, `Mailpit messages failed: ${res.status}`);
  return parseJson(res.body, 'mailpit messages');
}

async function getMailpitMessage(id) {
  const res = await httpRequest(`${mailpitUrl}/api/v1/message/${encodeURIComponent(id)}`);
  assert(res.status === 200, `Mailpit message ${id} failed: ${res.status}`);
  return parseJson(res.body, 'mailpit message');
}

async function run() {
  console.log(`[P05] Target: ${phpContainer}, URL: ${baseUrl}, Mailpit: ${mailpitUrl}`);

  // 0. 清理测试环境数据与夹具初始化
  const setupPhp = `
    global $wpdb;
    $mods = (array) get_option('group_enabled_modules', []);
    if (!in_array('M12', $mods, true)) {
      $mods[] = 'M12';
      update_option('group_enabled_modules', array_values(array_unique($mods)));
      GroupCore\\PostTypes::register();
    }
    GroupCore\\Leads::install();
    $wpdb->query("TRUNCATE TABLE {$wpdb->prefix}group_leads");
    $wpdb->query("TRUNCATE TABLE {$wpdb->prefix}group_lead_notifications");
    $wpdb->query("DELETE FROM {$wpdb->options} WHERE option_name LIKE '_transient_group_lead_rl_%' OR option_name LIKE '_transient_timeout_group_lead_rl_%'");
    delete_option('group_smtp_host');
    delete_option('group_smtp_port');
    update_option('group_lead_rate_limit', 50);
    update_option('group_notify_email', 'leads-default@example.test');
    update_option('group_notify_email_complaint', 'leads-complaint@example.test');
    update_option('group_notify_email_application', 'leads-hr@example.test');

    // 确保 /contact/ 页面存在（使用 page-contact.php 模板）
    $contact = get_page_by_path('contact');
    if (!$contact) {
      $cid = wp_insert_post([
        'post_type' => 'page',
        'post_status' => 'publish',
        'post_title' => '联系我们',
        'post_name' => 'contact',
        'post_content' => '',
      ]);
      update_post_meta($cid, '_wp_page_template', 'page-contact.php');
    }

    // 创建开放岗位与过期岗位
    $mk_job = static function (string $slug, string $title, string $expiry): int {
      $existing = get_page_by_path($slug, OBJECT, 'hg_job');
      $id = $existing ? (int) $existing->ID : wp_insert_post([
        'post_type' => 'hg_job',
        'post_status' => 'publish',
        'post_title' => $title,
        'post_name' => $slug,
        'post_content' => '测试岗位说明。',
      ]);
      update_post_meta($id, 'work_location', '上海');
      update_post_meta($id, 'headcount', 2);
      update_post_meta($id, 'expiry_date', $expiry);
      return $id;
    };
    $open_job_id = $mk_job('p05-open-engineer', 'P05 开放岗位-工艺工程师', gmdate('Y-m-d', time() + 7 * DAY_IN_SECONDS));
    $expired_job_id = $mk_job('p05-expired-engineer', 'P05 过期岗位-测试专员', gmdate('Y-m-d', time() - 2 * DAY_IN_SECONDS));

    // 创建测试账号：编辑、投诉处理者、招聘处理者
    $ensure_user = static function (string $login, string $role, ?array $cats): int {
      $u = get_user_by('login', $login);
      if (!$u) {
        $uid = wp_create_user($login, 'P05-Test-Pass!2026', $login . '@example.test');
        $u = get_user_by('id', $uid);
      }
      $u->set_role($role);
      if ($cats !== null) {
        update_user_option($u->ID, 'group_lead_categories', $cats);
      }
      return (int) $u->ID;
    };
    $editor_id = $ensure_user('p05-editor', 'hg_content_editor', null);
    $complaint_handler_id = $ensure_user('p05-complaint-handler', 'hg_lead_handler', ['complaint']);
    $hr_handler_id = $ensure_user('p05-hr-handler', 'hg_lead_handler', ['application']);

    flush_rewrite_rules(false);
    echo json_encode([
      'open_job_id' => $open_job_id,
      'expired_job_id' => $expired_job_id,
      'editor_id' => $editor_id,
      'complaint_handler_id' => $complaint_handler_id,
      'hr_handler_id' => $hr_handler_id,
    ]);
  `;
  runDocker(['exec', phpContainer, 'rm', '-rf', '/srv/private/leads']);
  runDocker(['exec', '--user', 'www-data', phpContainer, 'mkdir', '-p', '/srv/private/leads']);
  const fixtures = parseJson(wpExec(['eval', setupPhp]).stdout, 'setup');
  await clearMailpit();
  const baseSnap = getStorageSnapshot();

  // Case 01: 三层 5 MiB 上传上限、唯一约束与超限拦截
  {
    const phpCfg = parseJson(wpExec(['eval', `
      global $wpdb;
      $idx = $wpdb->get_results("SHOW INDEX FROM {$wpdb->prefix}group_leads WHERE Key_name = 'uniq_form_idem'");
      echo json_encode([
        'upload_max_filesize' => ini_get('upload_max_filesize'),
        'post_max_size' => ini_get('post_max_size'),
        'app_max_attach' => GroupCore\\Leads::MAX_ATTACH,
        'uniq_cols' => array_map(static fn($r) => $r->Column_name, $idx),
        'uniq_non_unique' => isset($idx[0]) ? (int) $idx[0]->Non_unique : -1,
      ]);
    `]).stdout, 'phpCfg');

    const nginxCfg = runDocker(['exec', nginxContainer, 'nginx', '-T']).stdout;
    assert(nginxCfg.includes('client_max_body_size 5m;'), 'Nginx missing client_max_body_size 5m');
    assert(phpCfg.upload_max_filesize === '5M' && phpCfg.post_max_size === '5M', `PHP limits mismatch: ${JSON.stringify(phpCfg)}`);
    assert(phpCfg.app_max_attach === 5 * 1024 * 1024, 'App MAX_ATTACH is not 5 MiB');
    assert(phpCfg.uniq_non_unique === 0 && phpCfg.uniq_cols.join(',') === 'form_type,idem_key', `Unique index mismatch: ${JSON.stringify(phpCfg)}`);

    // 5.2 MiB 超限提交被拦截
    const tok = await fetchToken('inquiry', {}, { 'X-Forwarded-For': '198.51.100.10' });
    const bigPdf = makePdfBuffer(Math.floor(5.2 * 1024 * 1024), 'OVER-5MIB');
    const overRes = await submitLead({
      fields: {
        form_type: 'inquiry',
        _group_lead_token: tok.data.token,
        idem_key: tok.data.idem_key,
        form_ts: tok.data.form_ts,
        contact_name: '超限测试',
        contact_info: 'over@example.test',
        message: '超过 5 MiB 应被拒收',
        consent: '1',
      },
      file: { filename: 'over5m.pdf', contentType: 'application/pdf', buffer: bigPdf },
      jar: tok.jar,
      ip: '198.51.100.10',
    });
    assert(overRes.status === 413, `Expected 413 for >5MiB upload, got ${overRes.status}`);
    const snapAfter = getStorageSnapshot();
    assert(snapAfter.leads === 0 && snapAfter.private_files === 0 && snapAfter.public_uploads === baseSnap.public_uploads,
      `Over-limit upload left residue: ${JSON.stringify(snapAfter)}`);

    saveEvidence('01-limits-and-schema.json', { phpCfg, over5mStatus: overRes.status, snapAfter });
    results.push({ id: '01', name: '三层 5 MiB 上传上限、唯一约束与超限拦截', pass: true });
    console.log('[PASS] 01 三层 5 MiB 上传上限、唯一约束与超限拦截');
  }

  // Case 02: 4 MiB 附件正常提交，直写 /srv/private 且严禁进入公开 uploads
  let lead4m;
  {
    const tok = await fetchToken('inquiry', {}, { 'X-Forwarded-For': '198.51.100.11' });
    await sleep(3200);
    const pdf4m = makePdfBuffer(4 * 1024 * 1024, 'P05-4MIB-PDF');
    const sha4m = crypto.createHash('sha256').update(pdf4m).digest('hex');

    const res = await submitLead({
      fields: {
        form_type: 'inquiry',
        _group_lead_token: tok.data.token,
        idem_key: tok.data.idem_key,
        form_ts: tok.data.form_ts,
        contact_name: '林测试',
        contact_info: 'lin-secret-4m@example.test',
        message: 'P05_SECRET_BODY_4MIB 询价石墨材料参数。',
        consent: '1',
      },
      file: { filename: 'spec-4mib.pdf', contentType: 'application/pdf', buffer: pdf4m },
      jar: tok.jar,
      ip: '198.51.100.11',
    });
    assert(res.status === 200 && res.json && res.json.ok === true && res.json.receipt_code,
      `4 MiB submit failed: ${res.status} ${res.body}`);

    const snap = getStorageSnapshot();
    const leads = listLeads();
    lead4m = leads.find((l) => l.receipt_code === res.json.receipt_code);
    assert(lead4m, '4 MiB lead not found in DB');
    assert(Number(lead4m.attachment_size) === 4 * 1024 * 1024, `Unexpected attachment_size: ${lead4m.attachment_size}`);
    assert(lead4m.attachment_sha256 === sha4m, 'SHA-256 mismatch for 4 MiB attachment');
    assert(snap.public_uploads === baseSnap.public_uploads && snap.att_posts === baseSnap.att_posts,
      `Private attachment leaked to public uploads/media: ${JSON.stringify(snap)}`);
    assert(snap.private_files === 1, `Expected 1 private file, got ${snap.private_files}`);

    saveEvidence('02-4mib-private-upload.json', { response: res.json, lead: lead4m, snap });
    results.push({ id: '02', name: '4 MiB 附件直写私密卷且不进公开 uploads', pass: true });
    console.log('[PASS] 02 4 MiB 附件直写私密卷且不进公开 uploads');
  }

  // Case 03: 附件首次失败（先校验再限流、无半条记录）、修正后重试仅 1 条完整记录
  {
    const ip = '198.51.100.12';
    const tok = await fetchToken('inquiry', {}, { 'X-Forwarded-For': ip });
    await sleep(3200);

    // 首次提交伪装成 .pdf 的非法内容
    const fakePdf = Buffer.from('<?php echo "not a pdf"; ?>', 'utf8');
    const badRes = await submitLead({
      fields: {
        form_type: 'inquiry',
        _group_lead_token: tok.data.token,
        idem_key: tok.data.idem_key,
        form_ts: tok.data.form_ts,
        contact_name: '陈重试',
        contact_info: 'chen@example.test',
        message: '首次附件校验失败测试',
        consent: '1',
      },
      file: { filename: 'fake.pdf', contentType: 'application/pdf', buffer: fakePdf },
      jar: tok.jar,
      ip,
    });
    assert(badRes.status === 400 && badRes.json && badRes.json.code === 'attachment_type',
      `Expected attachment_type 400, got ${badRes.status} ${badRes.body}`);

    // 校验失败时数据库无半条记录、私密卷无孤立文件、且该 IP 限流计数仍为 0（先校验再限流）
    const rlAfterFail = parseInt(wpExec(['eval', `
      echo (int) get_transient('group_lead_rl_' . md5(GroupCore\\Leads::site_id() . '|${ip}'));
    `]).stdout.trim(), 10);
    assert(rlAfterFail === 0, `Validation failure incremented rate limit: ${rlAfterFail}`);
    assert(listLeads().filter((l) => l.idem_key === tok.data.idem_key).length === 0, 'Partial lead persisted after attachment failure');

    // 修正为合法 PDF 并使用同一 idem_key 重试
    const goodPdf = makePdfBuffer(4096, 'FIXED-PDF');
    const okRes = await submitLead({
      fields: {
        form_type: 'inquiry',
        _group_lead_token: tok.data.token,
        idem_key: tok.data.idem_key,
        form_ts: tok.data.form_ts,
        contact_name: '陈重试',
        contact_info: 'chen@example.test',
        message: '修正附件后重试提交',
        consent: '1',
      },
      file: { filename: 'fixed.pdf', contentType: 'application/pdf', buffer: goodPdf },
      jar: tok.jar,
      ip,
    });
    assert(okRes.status === 200 && okRes.json && okRes.json.ok === true, `Retry failed: ${okRes.status} ${okRes.body}`);
    const matched = listLeads().filter((l) => l.idem_key === tok.data.idem_key);
    assert(matched.length === 1 && matched[0].receipt_code === okRes.json.receipt_code && matched[0].attachment_token !== '',
      `Expected exactly 1 complete lead after retry, got ${JSON.stringify(matched)}`);

    saveEvidence('03-fail-then-retry.json', { badRes: badRes.json, rlAfterFail, okRes: okRes.json, lead: matched[0] });
    results.push({ id: '03', name: '附件首次失败不留半条记录且不消耗限流，修正重试仅 1 条完整记录', pass: true });
    console.log('[PASS] 03 附件首次失败不留半条记录且不消耗限流，修正重试仅 1 条完整记录');
  }

  // Case 04: 并发提交不重复（5 路并发同 idem_key 命中唯一约束）
  {
    const ip = '198.51.100.13';
    const tok = await fetchToken('inquiry', {}, { 'X-Forwarded-For': ip });
    await sleep(3200);
    const snapBefore = getStorageSnapshot();
    const pdf = makePdfBuffer(8192, 'CONCURRENT');

    const reqs = Array.from({ length: 5 }, () => submitLead({
      fields: {
        form_type: 'inquiry',
        _group_lead_token: tok.data.token,
        idem_key: tok.data.idem_key,
        form_ts: tok.data.form_ts,
        contact_name: '并发测试',
        contact_info: 'concurrent@example.test',
        message: '五路并发重复提交',
        consent: '1',
      },
      file: { filename: 'concurrent.pdf', contentType: 'application/pdf', buffer: pdf },
      jar: tok.jar,
      ip,
    }));
    const responses = await Promise.all(reqs);
    for (const r of responses) {
      assert(r.status === 200 && r.json && r.json.ok === true && r.json.receipt_code,
        `Concurrent response failed: ${r.status} ${r.body}`);
    }
    const receipts = new Set(responses.map((r) => r.json.receipt_code));
    assert(receipts.size === 1, `Concurrent requests produced multiple receipts: ${[...receipts].join(', ')}`);
    const snapAfter = getStorageSnapshot();
    assert(snapAfter.leads === snapBefore.leads + 1, `Expected +1 lead, got ${snapAfter.leads - snapBefore.leads}`);
    assert(snapAfter.notifs === snapBefore.notifs + 1, `Expected +1 notif, got ${snapAfter.notifs - snapBefore.notifs}`);
    assert(snapAfter.private_files === snapBefore.private_files + 1,
      `Concurrent rollback left orphan private files: ${snapAfter.private_files - snapBefore.private_files}`);

    saveEvidence('04-concurrent-idempotency.json', {
      receipt: [...receipts][0],
      responses: responses.map((r) => r.json),
      delta: {
        leads: snapAfter.leads - snapBefore.leads,
        notifs: snapAfter.notifs - snapBefore.notifs,
        private_files: snapAfter.private_files - snapBefore.private_files,
      },
    });
    results.push({ id: '04', name: '并发提交命中唯一约束不重复建线索与附件', pass: true });
    console.log('[PASS] 04 并发提交命中唯一约束不重复建线索与附件');
  }

  // Case 05: 缓存页双访客独立提交均入库（防重复键与 CSRF 令牌不随页面缓存）
  {
    const page1 = await httpRequest(`${baseUrl}/contact/`);
    const page2 = await httpRequest(`${baseUrl}/contact/`);
    assert(page1.status === 200 && page2.status === 200, `/contact/ returned ${page1.status}/${page2.status}`);
    assert(page2.headers['x-cache-status'] === 'HIT', `Expected Nginx page cache HIT on second GET /contact/, got ${page2.headers['x-cache-status']}`);
    assert(page1.body === page2.body, 'Cached page HTML differed between two anonymous visitors');
    // 确认缓存 HTML 中不嵌入 idem_key 或 _group_lead_token
    assert(page1.body.includes('name="idem_key" value=""'), 'idem_key must not be baked into cached HTML');
    assert(page1.body.includes('name="_group_lead_token" value=""'), 'CSRF token must not be baked into cached HTML');

    const jarA = {};
    const jarB = {};
    const tokA = await fetchToken('inquiry', jarA, { 'X-Forwarded-For': '198.51.100.21' });
    const tokB = await fetchToken('inquiry', jarB, { 'X-Forwarded-For': '198.51.100.22' });
    assert(tokA.headers['x-cache-status'] === 'BYPASS' && String(tokA.headers['cache-control'] || '').includes('no-store'),
      `Token endpoint must bypass cache and send no-store: ${JSON.stringify(tokA.headers)}`);
    assert(tokA.data.idem_key !== tokB.data.idem_key, 'Two visitors received identical idem_key');
    assert(jarA.hg_lead_csrf !== jarB.hg_lead_csrf, 'Two visitors received identical CSRF cookie');

    await sleep(3200);
    const [subA, subB] = await Promise.all([
      submitLead({
        fields: {
          form_type: 'inquiry',
          _group_lead_token: tokA.data.token,
          idem_key: tokA.data.idem_key,
          form_ts: tokA.data.form_ts,
          contact_name: '缓存访客甲',
          contact_info: 'visitor-a@example.test',
          message: '缓存页访客甲咨询',
          consent: '1',
        },
        jar: jarA,
        ip: '198.51.100.21',
      }),
      submitLead({
        fields: {
          form_type: 'inquiry',
          _group_lead_token: tokB.data.token,
          idem_key: tokB.data.idem_key,
          form_ts: tokB.data.form_ts,
          contact_name: '缓存访客乙',
          contact_info: 'visitor-b@example.test',
          message: '缓存页访客乙咨询',
          consent: '1',
        },
        jar: jarB,
        ip: '198.51.100.22',
      }),
    ]);
    assert(subA.status === 200 && subA.json.ok && subB.status === 200 && subB.json.ok,
      `Cached-page submissions failed: A=${subA.status} B=${subB.status}`);
    assert(subA.json.receipt_code !== subB.json.receipt_code, 'Two visitors received the same receipt_code');

    saveEvidence('05-cached-page-two-visitors.json', {
      cacheHeaders: { first: page1.headers['x-cache-status'], second: page2.headers['x-cache-status'] },
      tokenCacheHeader: tokA.headers['x-cache-status'],
      visitorA: subA.json,
      visitorB: subB.json,
    });
    results.push({ id: '05', name: '缓存页双访客动态获取凭证并独立完整入库', pass: true });
    console.log('[PASS] 05 缓存页双访客动态获取凭证并独立完整入库');
  }

  // Case 06: 匿名投诉与岗位到期服务端拒收（含开放岗位投递）
  let complaintLead, resumeLead, complaintPdfSha, resumePdfSha;
  {
    // 6a. 匿名投诉（带私密附件）
    const tokC = await fetchToken('complaint', {}, { 'X-Forwarded-For': '198.51.100.31' });
    const tokJobExp = await fetchToken('application', {}, { 'X-Forwarded-For': '198.51.100.32' });
    const tokJobOpen = await fetchToken('application', {}, { 'X-Forwarded-For': '198.51.100.33' });
    await sleep(3200);

    const compPdf = makePdfBuffer(6144, 'COMPLAINT-EVIDENCE');
    complaintPdfSha = crypto.createHash('sha256').update(compPdf).digest('hex');
    const compRes = await submitLead({
      fields: {
        form_type: 'complaint',
        _group_lead_token: tokC.data.token,
        idem_key: tokC.data.idem_key,
        form_ts: tokC.data.form_ts,
        contact_name: '',
        contact_info: '',
        message: 'P05_SECRET_COMPLAINT 匿名投诉测试说明。',
        consent: '1',
      },
      file: { filename: 'complaint-proof.pdf', contentType: 'application/pdf', buffer: compPdf },
      jar: tokC.jar,
      ip: '198.51.100.31',
    });
    assert(compRes.status === 200 && compRes.json && compRes.json.ok && compRes.json.receipt_code,
      `Anonymous complaint failed: ${compRes.status} ${compRes.body}`);

    // 6b. 过期岗位投递被服务端拒收
    const expPage = await httpRequest(`${baseUrl}/careers/p05-expired-engineer/`);
    assert(expPage.status === 200 && expPage.body.includes('已过截止日期'),
      `Expired job page missing notice: status=${expPage.status}`);

    const resPdf = makePdfBuffer(10240, 'RESUME-PDF');
    resumePdfSha = crypto.createHash('sha256').update(resPdf).digest('hex');
    const expSub = await submitLead({
      fields: {
        form_type: 'application',
        job_id: String(fixtures.expired_job_id),
        _group_lead_token: tokJobExp.data.token,
        idem_key: tokJobExp.data.idem_key,
        form_ts: tokJobExp.data.form_ts,
        contact_name: '应聘过期',
        contact_info: 'expired-applicant@example.test',
        message: '尝试投递过期岗位',
        consent: '1',
      },
      file: { filename: 'resume-exp.pdf', contentType: 'application/pdf', buffer: resPdf },
      jar: tokJobExp.jar,
      ip: '198.51.100.32',
    });
    assert(expSub.status === 400 && expSub.json && expSub.json.code === 'job_expired',
      `Expired job was not rejected: ${expSub.status} ${expSub.body}`);
    assert(listLeads().filter((l) => l.idem_key === tokJobExp.data.idem_key).length === 0,
      'Expired job application was persisted!');

    // 6c. 开放岗位正常投递
    const openSub = await submitLead({
      fields: {
        form_type: 'application',
        job_id: String(fixtures.open_job_id),
        _group_lead_token: tokJobOpen.data.token,
        idem_key: tokJobOpen.data.idem_key,
        form_ts: tokJobOpen.data.form_ts,
        contact_name: '张应聘',
        contact_info: 'hr-candidate@example.test',
        message: 'P05_SECRET_RESUME 应聘工艺工程师。',
        consent: '1',
      },
      file: { filename: 'resume-zhang.pdf', contentType: 'application/pdf', buffer: resPdf },
      jar: tokJobOpen.jar,
      ip: '198.51.100.33',
    });
    assert(openSub.status === 200 && openSub.json && openSub.json.ok && openSub.json.receipt_code,
      `Open job application failed: ${openSub.status} ${openSub.body}`);

    const allLeads = listLeads();
    complaintLead = allLeads.find((l) => l.receipt_code === compRes.json.receipt_code);
    resumeLead = allLeads.find((l) => l.receipt_code === openSub.json.receipt_code);
    assert(complaintLead && resumeLead, 'Complaint or resume lead missing from DB');

    saveEvidence('06-complaint-and-jobs.json', {
      complaint: compRes.json,
      expiredReject: expSub.json,
      openApplication: openSub.json,
    });
    results.push({ id: '06', name: '匿名投诉带回执、过期岗位服务端拒收与开放岗位投递', pass: true });
    console.log('[PASS] 06 匿名投诉带回执、过期岗位服务端拒收与开放岗位投递');
  }

  // Case 07: 访客 / 编辑 / 跨类别处理者权限边界、撤权与到期清理（V06）
  {
    const compUrl = `${baseUrl}/wp/wp-admin/admin-post.php?action=group_lead_download&token=${complaintLead.attachment_token}`;
    const resUrl = `${baseUrl}/wp/wp-admin/admin-post.php?action=group_lead_download&token=${resumeLead.attachment_token}`;

    // 匿名访问被拒
    const anonComp = await httpRequest(compUrl);
    assert(anonComp.status === 403, `Anonymous download should be 403, got ${anonComp.status}`);

    // 普通编辑登录访问被拒
    const editorJar = await wpLogin('p05-editor', 'P05-Test-Pass!2026');
    const editorComp = await httpRequest(compUrl, { headers: { Cookie: cookieHeader(editorJar) } });
    const editorQueue = await httpRequest(`${baseUrl}/wp/wp-admin/admin.php?page=hg-leads`, { headers: { Cookie: cookieHeader(editorJar) } });
    assert(editorComp.status === 403, `Editor download should be 403, got ${editorComp.status}`);
    assert(editorQueue.status === 403, `Editor queue access should be 403, got ${editorQueue.status}`);

    // 投诉处理者：可读投诉附件，跨类别读简历附件与简历详情被拒
    const compHandlerJar = await wpLogin('p05-complaint-handler', 'P05-Test-Pass!2026');
    const compOk = await httpRequest(compUrl, { headers: { Cookie: cookieHeader(compHandlerJar) }, rawBuffer: true });
    assert(compOk.status === 200, `Complaint handler should download complaint attachment, got ${compOk.status}`);
    assert(crypto.createHash('sha256').update(compOk.buffer).digest('hex') === complaintPdfSha, 'Complaint attachment bytes mismatch');
    const compCrossAtt = await httpRequest(resUrl, { headers: { Cookie: cookieHeader(compHandlerJar) } });
    const compCrossDetail = await httpRequest(`${baseUrl}/wp/wp-admin/admin.php?page=hg-leads&lead_id=${resumeLead.id}`, {
      headers: { Cookie: cookieHeader(compHandlerJar) },
    });
    assert(compCrossAtt.status === 403 && compCrossDetail.status === 403,
      `Complaint handler cross-category access not blocked: att=${compCrossAtt.status} detail=${compCrossDetail.status}`);

    // 招聘处理者：可读简历附件，跨类别读投诉附件被拒
    const hrHandlerJar = await wpLogin('p05-hr-handler', 'P05-Test-Pass!2026');
    const hrOk = await httpRequest(resUrl, { headers: { Cookie: cookieHeader(hrHandlerJar) }, rawBuffer: true });
    assert(hrOk.status === 200, `HR handler should download resume, got ${hrOk.status}`);
    assert(crypto.createHash('sha256').update(hrOk.buffer).digest('hex') === resumePdfSha, 'Resume attachment bytes mismatch');
    const hrCrossAtt = await httpRequest(compUrl, { headers: { Cookie: cookieHeader(hrHandlerJar) } });
    assert(hrCrossAtt.status === 403, `HR handler cross-category download should be 403, got ${hrCrossAtt.status}`);

    // 撤权后投诉处理者立即失去访问权
    wpExec(['eval', `update_user_option(${fixtures.complaint_handler_id}, 'group_lead_categories', []);`]);
    const afterRevoke = await httpRequest(compUrl, { headers: { Cookie: cookieHeader(compHandlerJar) } });
    assert(afterRevoke.status === 403, `Revoked handler should get 403, got ${afterRevoke.status}`);

    // 清理私密附件后无法继续下载（404）并审计留痕
    const cleanOut = parseJson(wpExec(['group', 'leads', 'cleanup', `--id=${resumeLead.id}`]).stdout, 'cleanup');
    assert(cleanOut.deleted === 1, `Expected deleted=1, got ${JSON.stringify(cleanOut)}`);
    const afterClean = await httpRequest(resUrl, { headers: { Cookie: cookieHeader(hrHandlerJar) } });
    assert(afterClean.status === 404, `Cleaned attachment should return 404, got ${afterClean.status}`);

    // 公开搜索与 REST 均不泄露私密正文（注意搜索页会回显查询词本身，故检查正文其余特征串与回执号）
    const searchRes = await httpRequest(`${baseUrl}/?s=P05_SECRET_COMPLAINT`);
    const restRes = await httpRequest(`${baseUrl}/wp-json/wp/v2/hg_lead`);
    assert(!searchRes.body.includes('匿名投诉测试说明') && !searchRes.body.includes(complaintLead.receipt_code),
      'Public search leaked private complaint content!');
    assert(restRes.status === 404, `hg_lead REST endpoint should be 404, got ${restRes.status}`);

    const deniedAudits = getAuditRows('lead:attachment_denied');
    const dlAudits = getAuditRows('lead:attachment_downloaded');
    const delAudits = getAuditRows('lead:attachment_deleted');
    assert(deniedAudits.length >= 4, `Expected >=4 attachment_denied audit logs, got ${deniedAudits.length}`);
    assert(dlAudits.length >= 2, `Expected >=2 attachment_downloaded audit logs, got ${dlAudits.length}`);
    assert(delAudits.length >= 1, `Expected >=1 attachment_deleted audit logs, got ${delAudits.length}`);

    saveEvidence('07-rbac-privacy-and-cleanup.json', {
      statuses: {
        anonymous: anonComp.status,
        editorDownload: editorComp.status,
        editorQueue: editorQueue.status,
        complaintHandlerOwn: compOk.status,
        complaintHandlerCrossAtt: compCrossAtt.status,
        complaintHandlerCrossDetail: compCrossDetail.status,
        hrHandlerOwn: hrOk.status,
        hrHandlerCrossAtt: hrCrossAtt.status,
        afterRevoke: afterRevoke.status,
        afterCleanup: afterClean.status,
        restHgLead: restRes.status,
      },
      auditCounts: {
        denied: deniedAudits.length,
        downloaded: dlAudits.length,
        deleted: delAudits.length,
      },
    });
    results.push({ id: '07', name: '访客/编辑/跨类别处理者权限边界、撤权、清理与审计留痕', pass: true });
    console.log('[PASS] 07 访客/编辑/跨类别处理者权限边界、撤权、清理与审计留痕');
  }

  // Case 08: 真实客户端 IP 限流验证
  {
    wpExec(['option', 'update', 'group_lead_rate_limit', '2']);
    const ip1 = '198.51.100.91';
    const ip2 = '198.51.100.92';
    const t1 = await fetchToken('inquiry', {}, { 'X-Forwarded-For': ip1 });
    const t2 = await fetchToken('inquiry', {}, { 'X-Forwarded-For': ip1 });
    const t3 = await fetchToken('inquiry', {}, { 'X-Forwarded-For': ip1 });
    const tOther = await fetchToken('inquiry', {}, { 'X-Forwarded-For': ip2 });
    await sleep(3200);

    const r1 = await submitLead({
      fields: { form_type: 'inquiry', _group_lead_token: t1.data.token, idem_key: t1.data.idem_key, form_ts: t1.data.form_ts, contact_name: '限流1', contact_info: 'rl1@example.test', message: 'rl1', consent: '1' },
      jar: t1.jar, ip: ip1,
    });
    const r2 = await submitLead({
      fields: { form_type: 'inquiry', _group_lead_token: t2.data.token, idem_key: t2.data.idem_key, form_ts: t2.data.form_ts, contact_name: '限流2', contact_info: 'rl2@example.test', message: 'rl2', consent: '1' },
      jar: t2.jar, ip: ip1,
    });
    const r3 = await submitLead({
      fields: { form_type: 'inquiry', _group_lead_token: t3.data.token, idem_key: t3.data.idem_key, form_ts: t3.data.form_ts, contact_name: '限流3', contact_info: 'rl3@example.test', message: 'rl3', consent: '1' },
      jar: t3.jar, ip: ip1,
    });
    const rOther = await submitLead({
      fields: { form_type: 'inquiry', _group_lead_token: tOther.data.token, idem_key: tOther.data.idem_key, form_ts: tOther.data.form_ts, contact_name: '其他IP', contact_info: 'other@example.test', message: 'other', consent: '1' },
      jar: tOther.jar, ip: ip2,
    });
    wpExec(['option', 'update', 'group_lead_rate_limit', '50']);

    assert(r1.status === 200 && r2.status === 200, `First two submissions should succeed: ${r1.status}/${r2.status}`);
    assert(r3.status === 429 && r3.json && r3.json.code === 'rate_limited', `3rd submission from same real IP should be 429, got ${r3.status}`);
    assert(rOther.status === 200 && rOther.json && rOther.json.ok, `Submission from different real IP should succeed, got ${rOther.status}`);

    saveEvidence('08-real-ip-rate-limit.json', { ip1: [r1.status, r2.status, r3.status], ip2: rOther.status });
    results.push({ id: '08', name: '真实客户端 IP 限流独立计数与触发 429', pass: true });
    console.log('[PASS] 08 真实客户端 IP 限流独立计数与触发 429');
  }

  // Case 09: Mailpit 捕获、无私密正文与通知故障重试不重复建线索（V05）
  {
    const msgsBefore = await getMailpitMessages();
    assert(msgsBefore.total >= 5, `Expected >=5 captured emails in Mailpit, got ${msgsBefore.total}`);

    // 抽检 4 MiB 询价邮件：含回执与后台链接，绝不含正文或联系方式
    const found4m = msgsBefore.messages.find((m) => String(m.Subject || '').includes(lead4m.receipt_code));
    assert(found4m, `Mailpit missing email for ${lead4m.receipt_code}`);
    const detail4m = await getMailpitMessage(found4m.ID);
    const bodyText = String(detail4m.Text || '');
    assert(bodyText.includes(lead4m.receipt_code) && bodyText.includes('page=hg-leads'),
      'Notification email missing receipt or admin link');
    assert(!bodyText.includes('P05_SECRET_BODY_4MIB') && !bodyText.includes('lin-secret-4m@example.test'),
      'Notification email leaked private message or contact info!');

    // 制造 SMTP 投递故障（指向不可达端口），提交新线索
    wpExec(['option', 'update', 'group_smtp_port', '19999']);
    const tokFail = await fetchToken('inquiry', {}, { 'X-Forwarded-For': '198.51.100.41' });
    await sleep(3200);
    const leadsBeforeFault = listLeads().length;
    const faultSub = await submitLead({
      fields: {
        form_type: 'inquiry',
        _group_lead_token: tokFail.data.token,
        idem_key: tokFail.data.idem_key,
        form_ts: tokFail.data.form_ts,
        contact_name: '通知故障重试',
        contact_info: 'fault@example.test',
        message: 'P05_SECRET_FAULT_RETRY 测试通知故障与重试',
        consent: '1',
      },
      jar: tokFail.jar,
      ip: '198.51.100.41',
    });
    assert(faultSub.status === 200 && faultSub.json.ok && faultSub.json.notify_ok === false,
      `Expected persisted lead with notify_ok=false, got ${faultSub.status} ${faultSub.body}`);

    const faultLead = listLeads().find((l) => l.receipt_code === faultSub.json.receipt_code);
    assert(faultLead && faultLead.notify_status === 'failed' && Number(faultLead.notify_attempts) === 1 && faultLead.notify_error,
      `Fault notification state mismatch: ${JSON.stringify(faultLead)}`);

    // 恢复 SMTP 配置并重试通知
    wpExec(['option', 'delete', 'group_smtp_port']);
    const retryOut = parseJson(wpExec(['group', 'leads', 'retry-notify', String(faultLead.id)]).stdout, 'retry-notify');
    assert(retryOut.sent === true, `Retry notify failed: ${JSON.stringify(retryOut)}`);

    const leadsAfterRetry = listLeads();
    assert(leadsAfterRetry.length === leadsBeforeFault + 1,
      `Retry created duplicate lead! before=${leadsBeforeFault}, after=${leadsAfterRetry.length}`);
    const retriedLead = leadsAfterRetry.find((l) => Number(l.id) === Number(faultLead.id));
    assert(retriedLead.notify_status === 'sent' && Number(retriedLead.notify_attempts) === 2,
      `Retried notification status mismatch: ${JSON.stringify(retriedLead)}`);

    const msgsAfter = await getMailpitMessages();
    const foundRetry = msgsAfter.messages.find((m) => String(m.Subject || '').includes(faultLead.receipt_code));
    assert(foundRetry, `Mailpit missing retried email for ${faultLead.receipt_code}`);

    saveEvidence('09-mailpit-and-retry.json', {
      checkedEmailSubject: found4m.Subject,
      leakedSecret: false,
      faultState: { status: faultLead.notify_status, attempts: faultLead.notify_attempts, error: faultLead.notify_error },
      retriedState: { status: retriedLead.notify_status, attempts: retriedLead.notify_attempts },
      leadCountUnchanged: leadsAfterRetry.length === leadsBeforeFault + 1,
      mailpitTotal: msgsAfter.total,
    });
    results.push({ id: '09', name: 'Mailpit 捕获、零正文泄漏与故障重试不重复建线索', pass: true });
    console.log('[PASS] 09 Mailpit 捕获、零正文泄漏与故障重试不重复建线索');
  }

  const summary = {
    stage: 'P05',
    passed: results.filter((r) => r.pass).length,
    total: results.length,
    project: opts.project,
    baseUrl,
    mailpitUrl,
    finalStorage: getStorageSnapshot(),
    results,
  };
  saveEvidence('summary.json', summary);
  console.log(`[P05] ALL ${summary.passed}/${summary.total} CHECKS PASSED.`);
}

run().catch((err) => {
  console.error(err.stack || err.message);
  process.exit(1);
});
