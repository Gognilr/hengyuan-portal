#!/usr/bin/env node
/**
 * P07 公告、审核与人工价格端到端验收脚本（T04 · V04/V07）。
 *
 * 用法：
 *   node tests/p07_editorial_prices.cjs --project hengyuan-p07 --hytcl-port 18731 --evidence-dir docs/evidence/P07
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { chromium } = require('playwright-core');

function parseArgs(argv) {
  const opts = {
    project: 'hengyuan-p07',
    hytclPort: '18731',
    evidenceDir: 'docs/evidence/P07',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (a === '--hytcl-port' && argv[i + 1]) opts.hytclPort = argv[++i];
    else if (a === '--evidence-dir' && argv[i + 1]) opts.evidenceDir = argv[++i];
  }
  return opts;
}

const opts = parseArgs(process.argv);
const phpContainer = `${opts.project}-php-hytcl-1`;
const baseUrl = `http://127.0.0.1:${opts.hytclPort}`;
const evidenceDir = path.resolve(opts.evidenceDir);
fs.mkdirSync(evidenceDir, { recursive: true });

function runDocker(args) {
  const r = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (r.status !== 0) {
    throw new Error(`docker ${args.join(' ')} failed (${r.status}):\n${r.stdout}\n${r.stderr}`);
  }
  return r.stdout;
}

function wpExec(wpArgs) {
  return runDocker(['exec', '--user', 'www-data', phpContainer, 'wp', ...wpArgs]);
}

function wpEval(phpCode) {
  return wpExec(['eval', phpCode]);
}

function parseJson(text, label) {
  const s = (text || '').trim();
  const i = Math.min(...[s.indexOf('{'), s.indexOf('[')].filter((x) => x >= 0));
  const j = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  assert.ok(Number.isFinite(i) && i >= 0 && j > i, `${label} not JSON:\n${s}`);
  return JSON.parse(s.slice(i, j + 1));
}

async function loginContext(browser, login, password) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await ctx.newPage();
  await page.goto(baseUrl + '/wp/wp-login.php', { waitUntil: 'networkidle' });
  await page.locator('#user_login').fill(login);
  await page.locator('#user_pass').fill(password);
  await page.locator('#wp-submit').click();
  await page.waitForLoadState('networkidle');
  assert.ok(page.url().includes('/wp/wp-admin/'), `Login failed for ${login}: ${page.url()}`);

  const nonceRes = await page.request.get(baseUrl + '/wp/wp-admin/admin-ajax.php?action=rest-nonce');
  assert.equal(nonceRes.status(), 200);
  const nonce = (await nonceRes.text()).trim();
  const rest = (method, route, data) => page.request.fetch(baseUrl + '/wp-json/wp/v2/' + route, {
    method,
    headers: { 'X-WP-Nonce': nonce },
    data,
  });
  return { ctx, page, rest, nonce };
}

function sha256Buf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function main() {
  const summary = {
    project: opts.project,
    baseUrl,
    evidenceDir: opts.evidenceDir,
    timestamp: new Date().toISOString(),
    checks: [],
    screenshots: [],
  };
  const record = (id, title, detail) => {
    summary.checks.push({ id, title, pass: true, detail });
    console.log(`[PASS] ${id}: ${title}`);
  };
  const saveShot = async (page, filename) => {
    const out = path.join(evidenceDir, filename);
    await page.screenshot({ path: out, fullPage: true });
    summary.screenshots.push(filename);
    return out;
  };

  // 0. 注入 P07 虚构测试夹具
  const localFixture = path.resolve(__dirname, 'fixtures', 'p07-workflow.php');
  runDocker(['cp', localFixture, `${phpContainer}:/tmp/p07-workflow.php`]);
  const fx = parseJson(wpExec(['eval-file', '/tmp/p07-workflow.php']), 'p07-workflow fixture');
  summary.fixture = fx;

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  summary.browserVersion = browser.version();

  const anonCtx = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const anonPage = await anonCtx.newPage();

  const editorA = await loginContext(browser, fx.users.editor_a.login, fx.password);
  const editorB = await loginContext(browser, fx.users.editor_b.login, fx.password);
  const reviewer = await loginContext(browser, fx.users.reviewer.login, fx.password);

  try {
    // =========================================================================
    // 1. 明确无权直接发布提示（去掉 empty_content 拦截）+ 禁止编辑自审
    // =========================================================================
    let procId;
    {
      // 编辑甲创建招采草稿
      const createRes = await editorA.rest('POST', 'hg_procurement', {
        title: 'P07 碳材焙烧炉技改招标公告（V1）',
        content: '这是第一版招标公告正文：公开招标焙烧炉技改设备。',
        status: 'draft',
        meta: {
          document_no: 'HY-ZB-2026-071',
          issuer: '恒源碳材工程部（虚构）',
          notice_kind: 'tender',
          publish_date: fx.today,
          expiry_date: fx.day_plus_30,
          attachment_ids: String(fx.attachments.v1.id),
        },
      });
      assert.equal(createRes.status(), 201, await createRes.text());
      const created = await createRes.json();
      procId = created.id;
      wpEval(`update_post_meta(${procId}, '_p07_fixture', '1');`);

      // 编辑甲尝试直接发布 -> 必须返回 403 明确无权提示（不再是 empty_content）
      const directPub = await editorA.rest('POST', `hg_procurement/${procId}`, { status: 'publish' });
      assert.equal(directPub.status(), 403, 'Direct publish by editor must be 403');
      const directBody = await directPub.json();
      assert.ok(['rest_cannot_publish', 'hg_publish_forbidden'].includes(directBody.code), JSON.stringify(directBody));
      assert.notEqual(directBody.code, 'empty_content', 'Must not fake empty content error');

      // 服务端 wp_update_post 路径：编辑甲尝试直接设 publish 不再报 empty_content，而是降级 pending 并写明确中文无权提示
      const serverGuard = parseJson(wpEval(`
        wp_set_current_user(${fx.users.editor_a.id});
        $res = wp_update_post(['ID' => ${procId}, 'post_status' => 'publish'], true);
        $notice = get_transient('hg_editorial_notice_' . ${fx.users.editor_a.id});
        echo wp_json_encode([
          'is_error' => is_wp_error($res),
          'status' => get_post_status(${procId}),
          'notice' => $notice,
        ], JSON_UNESCAPED_UNICODE);
      `), 'server publish guard');
      assert.equal(serverGuard.is_error, false, 'Must not abort with empty_content WP_Error');
      assert.equal(serverGuard.status, 'pending', 'Downgraded to pending');
      assert.ok(String(serverGuard.notice?.message || '').includes('无权直接发布重要内容'), JSON.stringify(serverGuard));

      // 编辑甲提交待审
      const submitRes = await editorA.rest('POST', `hg_procurement/${procId}`, { status: 'pending' });
      assert.equal(submitRes.status(), 200, await submitRes.text());

      // 编辑甲无权进入待审队列
      const queueDenied = await editorA.page.request.get(baseUrl + '/wp/wp-admin/admin.php?page=hg-review');
      assert.equal(queueDenied.status(), 403, 'Editor cannot access review queue');

      // 服务端双人复核（禁止自审）：即使直接调用审批接口传入提交人 ID 也必须被拒
      const selfReviewCheck = parseJson(wpEval(`
        $r = \\GroupCore\\Editorial::approve_and_publish(${procId}, ${fx.users.editor_a.id});
        echo wp_json_encode([
          'is_error' => is_wp_error($r),
          'code' => is_wp_error($r) ? $r->get_error_code() : '',
          'msg' => is_wp_error($r) ? $r->get_error_message() : '',
        ], JSON_UNESCAPED_UNICODE);
      `), 'self review check');
      assert.equal(selfReviewCheck.is_error, true);

      // 进一步测试：即使审核乙自己成为提交人（模拟同账号自审），也必须触发 hg_self_review_forbidden
      const sameUserCheck = parseJson(wpEval(`
        $orig = get_post_meta(${procId}, '_hg_submitted_by', true);
        update_post_meta(${procId}, '_hg_submitted_by', ${fx.users.reviewer.id});
        $r = \\GroupCore\\Editorial::approve_and_publish(${procId}, ${fx.users.reviewer.id});
        update_post_meta(${procId}, '_hg_submitted_by', $orig);
        echo wp_json_encode([
          'is_error' => is_wp_error($r),
          'code' => is_wp_error($r) ? $r->get_error_code() : '',
          'msg' => is_wp_error($r) ? $r->get_error_message() : '',
        ], JSON_UNESCAPED_UNICODE);
      `), 'same user self review check');
      assert.equal(sameUserCheck.is_error, true);
      assert.equal(sameUserCheck.code, 'hg_self_review_forbidden');
      assert.ok(sameUserCheck.msg.includes('禁止自审'), sameUserCheck.msg);

      record('NO_DIRECT_PUBLISH_AND_NO_SELF_REVIEW', '明确无权直接发布提示与禁止自审双人复核', {
        procId,
        directPublishCode: directBody.code,
        directPublishMsg: directBody.message,
        selfReviewCode: sameUserCheck.code,
      });
    }

    // =========================================================================
    // 2. 退回附原因（记入审计）-> 修改重提 -> 审核批准发布 v1 快照及附件
    // =========================================================================
    let procUrl;
    let v1FileUrl;
    {
      await reviewer.page.goto(baseUrl + '/wp/wp-admin/admin.php?page=hg-review', { waitUntil: 'networkidle' });
      const card = reviewer.page.locator(`.hg-review-item[data-post-id="${procId}"]`);
      assert.equal(await card.count(), 1, 'Pending procurement appears in review queue');
      await saveShot(reviewer.page, 'review-queue.png');

      // 退回并填写原因
      const rejectReason = '请补充交货周期说明并核对招标编号';
      await card.locator('input[name="reject_reason"]').fill(rejectReason);
      await card.locator('button[value="reject"]').click();
      await reviewer.page.waitForLoadState('networkidle');
      const noticeText = await reviewer.page.locator('.hg-editorial-notice').innerText();
      assert.ok(noticeText.includes('已退回'), noticeText);

      // 验证审计日志记录了退回原因
      const rejectAudit = parseJson(wpEval(`
        global $wpdb;
        $row = $wpdb->get_row($wpdb->prepare(
          "SELECT action, summary FROM {$wpdb->prefix}group_audit WHERE object_id=%d AND action='review:rejected' ORDER BY id DESC LIMIT 1",
          ${procId}
        ), ARRAY_A);
        echo wp_json_encode($row ?: []);
      `), 'reject audit');
      assert.equal(rejectAudit.action, 'review:rejected');
      assert.ok(String(rejectAudit.summary).includes(rejectReason), rejectAudit.summary);

      // 编辑甲修改并重新提交待审
      const resubmit = await editorA.rest('POST', `hg_procurement/${procId}`, {
        content: '第一版招标公告正文（已补充交货周期：合同签订后 60 日历天）。',
        status: 'pending',
      });
      assert.equal(resubmit.status(), 200, await resubmit.text());

      // 审核乙批准并立即发布
      await reviewer.page.goto(baseUrl + '/wp/wp-admin/admin.php?page=hg-review', { waitUntil: 'networkidle' });
      const card2 = reviewer.page.locator(`.hg-review-item[data-post-id="${procId}"]`);
      assert.equal(await card2.count(), 1, 'Resubmitted procurement appears in review queue');
      await card2.locator('button[value="approve"]').click();
      await reviewer.page.waitForLoadState('networkidle');
      const okNotice = await reviewer.page.locator('.hg-editorial-notice').innerText();
      assert.ok(okNotice.includes('已批准') && okNotice.includes('v1'), okNotice);

      procUrl = wpEval(`echo get_permalink(${procId});`).trim();
      const pubResp = await anonPage.goto(procUrl, { waitUntil: 'networkidle' });
      assert.equal(pubResp.status(), 200);
      const bodyText = await anonPage.locator('article.procurement-detail').innerText();
      assert.ok(bodyText.includes('HY-ZB-2026-071'), 'Document no rendered');
      assert.ok(bodyText.includes('已审批版本 v1'), 'Snapshot v1 badge rendered');
      assert.ok(bodyText.includes('进行中'), 'Active badge rendered');
      assert.ok(bodyText.includes('合同签订后 60 日历天'), 'V1 content rendered');

      // 核对 v1 附件受控下载与 SHA-256
      v1FileUrl = await anonPage.locator('.notice-docs a.doc-row__action').first().getAttribute('href');
      assert.ok(v1FileUrl && v1FileUrl.includes('hg_notice_file=1') && v1FileUrl.includes('ver=1'), v1FileUrl);
      const dl1 = await anonPage.request.get(v1FileUrl);
      assert.equal(dl1.status(), 200);
      assert.equal(sha256Buf(await dl1.body()), fx.attachments.v1.sha256, 'V1 attachment SHA-256 matches');
      await saveShot(anonPage, 'procurement-v1.png');

      record('REJECT_REVISE_APPROVE_SNAPSHOT', '退回附原因记审计、修改重提、审核批准 v1 快照与附件固化', {
        procId,
        procUrl,
        rejectReason,
        v1Sha256: fx.attachments.v1.sha256,
      });
    }

    // =========================================================================
    // 3. 已发布改版与替换附件：获批前公众仍读旧版及旧附件，获批后同步更新，旧版快照不变
    // =========================================================================
    {
      await editorA.page.goto(baseUrl + `/wp/wp-admin/admin.php?page=hg-revise&post=${procId}`, { waitUntil: 'networkidle' });
      await editorA.page.locator('#rev-title').fill('P07 碳材焙烧炉技改招标公告（V2 修订版）');
      await editorA.page.locator('#rev-content').fill('第二版修订正文：技术参数已更新，交货周期调整为 45 日历天。');
      await editorA.page.locator('#rev-att-ids').fill(String(fx.attachments.v2.id));
      await saveShot(editorA.page, 'revise-form.png');
      await editorA.page.locator('#submit').click();
      await editorA.page.waitForLoadState('networkidle');
      const revNotice = await editorA.page.locator('.hg-editorial-notice').innerText();
      assert.ok(revNotice.includes('新版修订已提交审核'), revNotice);

      // 获批前：匿名访客继续读到 v1 标题、v1 正文、v1 附件！
      await anonPage.goto(procUrl, { waitUntil: 'networkidle' });
      const stillV1 = await anonPage.locator('article.procurement-detail').innerText();
      assert.ok(stillV1.includes('（V1）'), 'Before approval, public still sees V1 title');
      assert.ok(stillV1.includes('60 日历天'), 'Before approval, public still sees V1 content');
      assert.ok(!stillV1.includes('45 日历天'), 'Before approval, V2 content must not leak');
      const dlStillV1 = await anonPage.request.get(v1FileUrl);
      assert.equal(dlStillV1.status(), 200);
      assert.equal(sha256Buf(await dlStillV1.body()), fx.attachments.v1.sha256, 'Before approval, V1 attachment bytes unchanged');

      // 审核乙批准 v2
      await reviewer.page.goto(baseUrl + '/wp/wp-admin/admin.php?page=hg-review', { waitUntil: 'networkidle' });
      const revCard = reviewer.page.locator(`.hg-review-item[data-post-id="${procId}"]`);
      assert.equal(await revCard.count(), 1, 'Pending revision appears in review queue');
      assert.ok((await revCard.innerText()).includes('已发布修订版待审'));
      await revCard.locator('button[value="approve"]').click();
      await reviewer.page.waitForLoadState('networkidle');

      // 获批后：匿名访客读到 v2 标题、v2 正文与 v2 附件
      await anonPage.goto(procUrl, { waitUntil: 'networkidle' });
      const nowV2 = await anonPage.locator('article.procurement-detail').innerText();
      assert.ok(nowV2.includes('（V2 修订版）'), 'After approval, public sees V2 title');
      assert.ok(nowV2.includes('45 日历天'), 'After approval, public sees V2 content');
      assert.ok(nowV2.includes('已审批版本 v2'), 'Snapshot v2 badge rendered');
      const v2FileUrl = await anonPage.locator('.notice-docs a.doc-row__action').first().getAttribute('href');
      assert.ok(v2FileUrl && v2FileUrl.includes('ver=2'), v2FileUrl);
      const dlV2 = await anonPage.request.get(v2FileUrl);
      assert.equal(dlV2.status(), 200);
      assert.equal(sha256Buf(await dlV2.body()), fx.attachments.v2.sha256, 'V2 attachment SHA-256 matches');

      // 核对历史 v1 不可变快照物理文件完好无损（替换附件未改动旧版）
      const histVerify = parseJson(wpEval(`
        $hist = get_post_meta(${procId}, '_hg_approval_history', true);
        $upload = wp_upload_dir();
        $v1_rel = $hist[0]['attachments'][0]['snapshot_rel_path'] ?? '';
        $v1_abs = trailingslashit($upload['basedir']) . ltrim($v1_rel, '/');
        echo wp_json_encode([
          'count' => is_array($hist) ? count($hist) : 0,
          'v1_exists' => $v1_rel !== '' && is_readable($v1_abs),
          'v1_sha' => is_readable($v1_abs) ? hash_file('sha256', $v1_abs) : '',
        ]);
      `), 'history snapshot check');
      assert.equal(histVerify.count, 2);
      assert.equal(histVerify.v1_exists, true);
      assert.equal(histVerify.v1_sha, fx.attachments.v1.sha256, 'Immutable v1 snapshot file untouched');

      record('REVISION_ISOLATION_AND_ATTACHMENT_SWAP', '改版与替换附件获批前不改旧版、获批后同步更新且旧快照可追溯', {
        v1Sha256: histVerify.v1_sha,
        v2Sha256: fx.attachments.v2.sha256,
        historyCount: histVerify.count,
      });
    }

    // =========================================================================
    // 4. 公告/结果双向互链 & 已截止状态处理
    // =========================================================================
    {
      const resCreate = await editorA.rest('POST', 'hg_procurement', {
        title: 'P07 碳材焙烧炉技改中标结果公告',
        content: '中标结果：虚构供应商甲中标本项目。',
        status: 'pending',
        meta: {
          document_no: 'HY-JG-2026-071',
          issuer: '恒源碳材工程部（虚构）',
          notice_kind: 'result',
          publish_date: fx.today,
          expiry_date: fx.day_plus_30,
          related_notice_id: procId,
        },
      });
      assert.equal(resCreate.status(), 201, await resCreate.text());
      const resId = (await resCreate.json()).id;
      wpEval(`update_post_meta(${resId}, '_p07_fixture', '1');`);

      const approveRes = parseJson(wpEval(`
        $r = \\GroupCore\\Editorial::approve_and_publish(${resId}, ${fx.users.reviewer.id});
        echo wp_json_encode(['ok' => !is_wp_error($r), 'url' => get_permalink(${resId})]);
      `), 'approve result notice');
      assert.equal(approveRes.ok, true);

      // 原公告页看到中标结果互链
      await anonPage.goto(procUrl, { waitUntil: 'networkidle' });
      const relResultLink = anonPage.locator('.notice-relation-result a');
      assert.equal(await relResultLink.count(), 1, 'Original tender links to result');
      assert.ok((await relResultLink.innerText()).includes('HY-JG-2026-071'));
      await saveShot(anonPage, 'procurement-linked.png');

      // 点击进入结果公告页，反向看到原公告互链
      await relResultLink.click();
      await anonPage.waitForLoadState('networkidle');
      const relParentLink = anonPage.locator('.notice-relation-parent a');
      assert.equal(await relParentLink.count(), 1, 'Result links back to original tender');
      assert.ok((await relParentLink.innerText()).includes('HY-ZB-2026-071'));

      // 招采归档页不显示已截止招采，但单篇直达显示「已截止」
      await anonPage.goto(baseUrl + '/procurement/', { waitUntil: 'networkidle' });
      const archHtml = await anonPage.locator('.notice-list').innerText();
      assert.ok(archHtml.includes('HY-ZB-2026-071'), 'Active procurement visible in archive');
      assert.ok(!archHtml.includes('HY-ZB-2026-EXP01'), 'Expired procurement hidden from default archive');

      const expResp = await anonPage.goto(fx.expired_proc.url, { waitUntil: 'networkidle' });
      assert.equal(expResp.status(), 200);
      const expText = await anonPage.locator('article.procurement-detail').innerText();
      assert.ok(expText.includes('已截止'), 'Expired procurement detail shows 已截止 badge');

      record('NOTICE_RESULT_LINKING_AND_EXPIRY', '招采公告与结果双向互链及已截止状态处理', {
        tenderId: procId,
        resultId: resId,
        expiredProcId: fx.expired_proc.id,
      });
    }

    // =========================================================================
    // 5. 定时发布流转 & 撤回同步移除（公开入口、归档、搜索、附件下载）
    // =========================================================================
    {
      const discSlug = 'p07-scheduled-disclosure-' + Date.now();
      const discCreate = await editorA.rest('POST', 'hg_disclosure', {
        title: 'P07 环保检测定时公示（唯一词P07WITHDRAW）',
        slug: discSlug,
        content: '本条公示用于测试定时发布与撤回同步下线。',
        status: 'pending',
        meta: {
          document_no: 'HY-GS-2026-072',
          issuer: '恒源碳材安环部（虚构）',
          notice_kind: 'disclosure',
          publish_date: fx.today,
          effective_date: fx.today,
          expiry_date: fx.day_plus_30,
          attachment_ids: String(fx.attachments.disc.id),
        },
      });
      assert.equal(discCreate.status(), 201, await discCreate.text());
      const discId = (await discCreate.json()).id;
      wpEval(`update_post_meta(${discId}, '_p07_fixture', '1');`);

      // 审核乙批准定时发布（未来 120 秒，避开 WP 60 秒容差）
      const schedInfo = parseJson(wpEval(`
        $gmt = gmdate('Y-m-d H:i:s', time() + 120);
        $r = \\GroupCore\\Editorial::approve_and_schedule(${discId}, ${fx.users.reviewer.id}, $gmt);
        echo wp_json_encode([
          'ok' => !is_wp_error($r),
          'status' => get_post_status(${discId}),
          'publish_at_gmt' => is_array($r) ? ($r['publish_at_gmt'] ?? '') : '',
        ]);
      `), 'schedule disclosure');
      assert.equal(schedInfo.ok, true);
      assert.equal(schedInfo.status, 'future', 'Scheduled disclosure must enter future status');
      const discPublicUrl = `${baseUrl}/notices/${discSlug}/`;

      // 到点前公开访问返回 404
      const preResp = await anonPage.request.get(discPublicUrl);
      assert.equal(preResp.status(), 404, 'Scheduled disclosure must be 404 before publish time');

      // 模拟服务端时钟到达预定发布时刻，前台请求触发 Expiry::process_due_schedules() 原子切换
      wpEval(`
        $s = get_post_meta(${discId}, '_hg_scheduled_snapshot', true);
        $s['publish_at_gmt'] = gmdate('Y-m-d H:i:s', time() - 2);
        update_post_meta(${discId}, '_hg_scheduled_snapshot', $s);
      `);
      // 访问首页触发服务端定时流转，然后获取正式公开 URL
      await anonPage.request.get(baseUrl + '/');
      const discLiveUrl = wpEval(`echo get_permalink(${discId});`).trim();
      const postResp = await anonPage.goto(discLiveUrl, { waitUntil: 'networkidle' });
      assert.equal(postResp.status(), 200, 'Scheduled disclosure becomes 200 after due time');
      const discText = await anonPage.locator('article.disclosure-detail').innerText();
      assert.ok(discText.includes('HY-GS-2026-072') && discText.includes('已审批版本 v1'), discText);
      const discFileUrl = await anonPage.locator('.notice-docs a.doc-row__action').first().getAttribute('href');
      const dlDisc = await anonPage.request.get(discFileUrl);
      assert.equal(dlDisc.status(), 200);
      assert.equal(sha256Buf(await dlDisc.body()), fx.attachments.disc.sha256);

      // 审核乙在后台待审管理页执行撤回
      await reviewer.page.goto(baseUrl + '/wp/wp-admin/admin.php?page=hg-review', { waitUntil: 'networkidle' });
      const row = reviewer.page.locator(`tr[data-published-id="${discId}"]`);
      assert.equal(await row.count(), 1, 'Published disclosure listed for withdraw');
      await row.locator('input[name="withdraw_reason"]').fill('P07 演练撤回测试');
      await row.locator('button[value="withdraw"]').click();
      await reviewer.page.waitForLoadState('networkidle');

      // 撤回后验证：公开单篇 404、附件下载 404、归档移除、搜索移除
      const afterWithdrawSingle = await anonPage.request.get(discLiveUrl);
      assert.equal(afterWithdrawSingle.status(), 404, 'Withdrawn single returns 404');
      const afterWithdrawFile = await anonPage.request.get(discFileUrl);
      assert.equal(afterWithdrawFile.status(), 404, 'Withdrawn attachment download returns 404');

      await anonPage.goto(baseUrl + '/notices/', { waitUntil: 'networkidle' });
      assert.ok(!(await anonPage.content()).includes('HY-GS-2026-072'), 'Withdrawn removed from notices archive');

      await anonPage.goto(baseUrl + '/?s=P07WITHDRAW', { waitUntil: 'networkidle' });
      assert.ok(!(await anonPage.content()).includes('HY-GS-2026-072'), 'Withdrawn removed from site search');

      record('SCHEDULED_PUBLISH_AND_WITHDRAW', '定时发布自动生效与撤回后公开入口/归档/搜索/附件同步移除', {
        discId,
        publishAtGmt: schedInfo.publish_at_gmt,
      });
    }

    // =========================================================================
    // 6. 人工价格：十进制校验、左闭右开相邻不重叠、重叠拦截、过期明示、缺值不置零与历史展开
    // =========================================================================
    {
      const priceTests = parseJson(wpEval(`
        $pA = ${fx.products.a.id};
        $pB = ${fx.products.b.id};
        $ed = ${fx.users.editor_a.id};
        $rv = ${fx.users.reviewer.id};
        $today = '${fx.today}';
        $m30 = '${fx.day_minus_30}';
        $m20 = '${fx.day_minus_20}';
        $yest = '${fx.yesterday}';
        $p15 = '${fx.day_plus_15}';
        $p30 = '${fx.day_plus_30}';

        // A. 十进制金额非法值拦截
        $bad_dec = \\GroupCore\\Prices::validate_data([
          'product_id' => $pA, 'grade_key' => 'HC-99', 'quote' => '-100.5',
          'currency' => 'CNY', 'unit' => '吨', 'valid_from' => $today, 'valid_to' => $p30,
        ]);

        // B. 构造产品 A 历史过期报价 [today-30, today)（左闭右开：today 当天已过期）
        $id1 = wp_insert_post(['post_type'=>'hg_price','post_title'=>'P07报价-A历史','post_status'=>'pending','post_author'=>$ed]);
        update_post_meta($id1, '_p07_fixture', '1');
        update_post_meta($id1, '_hg_submitted_by', $ed);
        foreach (['product_id'=>$pA,'grade_key'=>'HC-99','quote'=>'17800.50','currency'=>'CNY','unit'=>'吨','valid_from'=>$m30,'valid_to'=>$today,'note'=>'上月基准价'] as $k=>$v) update_post_meta($id1,$k,$v);
        $r1 = \\GroupCore\\Editorial::approve_and_publish($id1, $rv);

        // C. 相邻当前有效报价 [today, today+30)（右开与左闭相接，不得判定重叠！）
        $id2 = wp_insert_post(['post_type'=>'hg_price','post_title'=>'P07报价-A当前','post_status'=>'pending','post_author'=>$ed]);
        update_post_meta($id2, '_p07_fixture', '1');
        update_post_meta($id2, '_hg_submitted_by', $ed);
        foreach (['product_id'=>$pA,'grade_key'=>'HC-99','quote'=>'18500.25','currency'=>'CNY','unit'=>'吨','valid_from'=>$today,'valid_to'=>$p30,'note'=>'本月指导价'] as $k=>$v) update_post_meta($id2,$k,$v);
        $r2 = \\GroupCore\\Editorial::approve_and_publish($id2, $rv);

        // D. 重叠报价拦截测试：同产品/牌号/币种/单位 [today+15, today+30) 与 [today, today+30) 重叠
        $overlap = \\GroupCore\\Prices::validate_data([
          'product_id' => $pA, 'grade_key' => 'HC-99', 'quote' => '18900.00',
          'currency' => 'CNY', 'unit' => '吨', 'valid_from' => $p15, 'valid_to' => $p30,
        ]);

        // E. 缺值报价（不同牌号 HC-99-PRO，quote 为空串，绝不置 0）
        $id3 = wp_insert_post(['post_type'=>'hg_price','post_title'=>'P07报价-A缺值','post_status'=>'pending','post_author'=>$ed]);
        update_post_meta($id3, '_p07_fixture', '1');
        update_post_meta($id3, '_hg_submitted_by', $ed);
        foreach (['product_id'=>$pA,'grade_key'=>'HC-99-PRO','quote'=>'','currency'=>'CNY','unit'=>'吨','valid_from'=>$today,'valid_to'=>$p15,'note'=>'定制牌号一单一议'] as $k=>$v) update_post_meta($id3,$k,$v);
        $r3 = \\GroupCore\\Editorial::approve_and_publish($id3, $rv);

        // F. 产品 B 仅过期报价（USD，验证过期价格明示）
        $id4 = wp_insert_post(['post_type'=>'hg_price','post_title'=>'P07报价-B过期','post_status'=>'pending','post_author'=>$ed]);
        update_post_meta($id4, '_p07_fixture', '1');
        update_post_meta($id4, '_hg_submitted_by', $ed);
        foreach (['product_id'=>$pB,'grade_key'=>'HC-88','quote'=>'2600.00','currency'=>'USD','unit'=>'吨','valid_from'=>$m20,'valid_to'=>$yest,'note'=>'出口参考价'] as $k=>$v) update_post_meta($id4,$k,$v);
        $r4 = \\GroupCore\\Editorial::approve_and_publish($id4, $rv);

        echo wp_json_encode([
          'bad_dec_code' => is_wp_error($bad_dec) ? $bad_dec->get_error_code() : '',
          'r1_ok' => !is_wp_error($r1),
          'r2_ok' => !is_wp_error($r2),
          'overlap_code' => is_wp_error($overlap) ? $overlap->get_error_code() : '',
          'r3_ok' => !is_wp_error($r3),
          'r4_ok' => !is_wp_error($r4),
        ]);
      `), 'price setup');

      assert.equal(priceTests.bad_dec_code, 'hg_price_quote', 'Invalid decimal rejected');
      assert.equal(priceTests.r1_ok, true);
      assert.equal(priceTests.r2_ok, true, 'Adjacent [m30, today) and [today, p30) must not overlap');
      assert.equal(priceTests.overlap_code, 'hg_price_overlap', 'Overlapping price rejected');
      assert.equal(priceTests.r3_ok, true);
      assert.equal(priceTests.r4_ok, true);

      // 前台检查产品 A：当前有效价 + 缺值不置零 + 历史展开
      await anonPage.goto(fx.products.a.url, { waitUntil: 'networkidle' });
      const boxA = anonPage.locator('.price-box');
      const boxAText = await boxA.innerText();
      assert.ok(boxAText.includes('¥18500.25 CNY / 吨'), boxAText);
      assert.ok(boxAText.includes('HC-99'), boxAText);
      assert.ok(boxAText.includes('暂无报价（询价确认）'), 'Missing quote must not render as 0');
      assert.ok(!boxAText.includes('¥0'), 'Missing quote must never be replaced with zero');
      assert.ok(boxAText.includes('以正式报价单为准'), boxAText);

      // 展开历史报价记录
      await boxA.locator('details.price-history summary').click();
      const histText = await boxA.locator('.price-history__table').innerText();
      assert.ok(histText.includes('¥17800.50 CNY / 吨') && histText.includes('已过期'), 'Expired boundary [m30, today) shown as 已过期 in history');
      await saveShot(anonPage, 'price-active-history.png');

      // 前台检查产品 B：仅过期报价明示「已过期」
      await anonPage.goto(fx.products.b.url, { waitUntil: 'networkidle' });
      const boxBText = await anonPage.locator('.price-box').innerText();
      assert.ok(boxBText.includes('已过期'), boxBText);
      assert.ok(boxBText.includes('$2600.00 USD / 吨'), boxBText);
      await saveShot(anonPage, 'price-expired.png');

      record('MANUAL_PRICES_BOUNDARY_AND_HISTORY', '人工价格十进制校验、左闭右开相邻/防重叠、过期明示、缺值不置零与历史展开', priceTests);
    }

    // =========================================================================
    // 7. 并发编辑冲突提示（V07：两账号同时修改同一版本）
    // =========================================================================
    {
      const newsId = fx.news.id;
      const baseVer = Number(wpEval(`echo \\GroupCore\\Editorial::get_edit_version(${newsId});`).trim());

      // 编辑乙先基于 baseVer 保存成功
      const saveB = await editorB.rest('POST', `hg_news/${newsId}`, {
        title: 'P07 并发编辑测试新闻（编辑乙已保存）',
        content: '编辑乙先提交的正文。',
        hg_edit_version: baseVer,
      });
      assert.equal(saveB.status(), 200, await saveB.text());

      // 编辑甲仍携带旧 baseVer 提交 -> 必须返回 409 编辑冲突，且不覆盖编辑乙的内容
      const saveA = await editorA.rest('POST', `hg_news/${newsId}`, {
        title: 'P07 并发编辑测试新闻（编辑甲旧版覆盖尝试）',
        content: '编辑甲旧版本文。',
        hg_edit_version: baseVer,
      });
      assert.equal(saveA.status(), 409, 'Stale edit must return HTTP 409 Conflict');
      const conflictBody = await saveA.json();
      assert.equal(conflictBody.code, 'hg_edit_conflict');
      assert.ok(conflictBody.message.includes('编辑冲突'), conflictBody.message);

      // 确认数据库保留的是编辑乙的版本
      const finalTitle = wpEval(`echo get_the_title(${newsId});`).trim();
      assert.equal(finalTitle, 'P07 并发编辑测试新闻（编辑乙已保存）');

      record('CONCURRENT_EDIT_CONFLICT', '双账号并发编辑冲突拦截（HTTP 409）并保护先保存版本不被覆盖', {
        newsId,
        baseVer,
        conflictCode: conflictBody.code,
        preservedTitle: finalTitle,
      });
    }

    summary.pass = true;
    fs.writeFileSync(path.join(evidenceDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
    console.log(`\nALL ${summary.checks.length} CHECKS PASSED. Evidence saved to ${evidenceDir}`);
  } finally {
    await editorA.ctx.close();
    await editorB.ctx.close();
    await reviewer.ctx.close();
    await anonCtx.close();
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
