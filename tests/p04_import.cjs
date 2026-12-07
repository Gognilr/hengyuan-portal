#!/usr/bin/env node
/**
 * P04 测试导入与重跑端到端回归验收脚本（T08 / V10）。
 *
 * 用法：
 *   node tests/p04_import.cjs --project hengyuan-p04 --hytcl-port 18431 --evidence-dir docs/evidence/P04
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

function parseArgs(argv) {
  const opts = {
    project: 'hengyuan-p04',
    hytclPort: '18431',
    evidenceDir: 'docs/evidence/P04',
  };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (arg === '--hytcl-port' && argv[i + 1]) opts.hytclPort = argv[++i];
    else if (arg === '--evidence-dir' && argv[i + 1]) opts.evidenceDir = argv[++i];
  }
  return opts;
}

const opts = parseArgs(process.argv);
const phpContainer = `${opts.project}-php-hytcl-1`;
const baseUrl = `http://127.0.0.1:${opts.hytclPort}`;
const evidenceDir = path.resolve(opts.evidenceDir);
fs.mkdirSync(evidenceDir, { recursive: true });

const results = [];

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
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

function parseJsonStdout(res, label) {
  const text = (res.stdout || '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  assert(start >= 0 && end > start, `${label}: stdout does not contain JSON:\n${text}\nSTDERR:\n${res.stderr}`);
  return JSON.parse(text.slice(start, end + 1));
}

function httpGet(urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${baseUrl}${urlPath}`, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.setTimeout(10000, () => req.destroy(new Error(`Timeout requesting ${urlPath}`)));
  });
}

function writeContainerFile(containerPath, content) {
  const r = spawnSync('docker', ['exec', '-i', '--user', 'www-data', phpContainer, 'sh', '-c', `mkdir -p "$(dirname '${containerPath}')" && cat > '${containerPath}'`], {
    input: content,
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    throw new Error(`Failed writing ${containerPath}: ${r.stderr}`);
  }
}

function getSiteCounts() {
  const php = `
    global $wpdb;
    $posts = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type LIKE 'hg_%'");
    $atts = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type = 'attachment'");
    $table = $wpdb->prefix . 'group_import_map';
    $maps = $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $table)) === $table
      ? (int) $wpdb->get_var("SELECT COUNT(*) FROM {$table}")
      : -1;
    $uploads = 0;
    $dir = wp_upload_dir()['basedir'];
    if (is_dir($dir)) {
      $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
      foreach ($it as $f) { if ($f->isFile()) $uploads++; }
    }
    echo json_encode(['posts' => $posts, 'attachments' => $atts, 'maps' => $maps, 'uploads' => $uploads]);
  `;
  const r = wpExec(['eval', php]);
  return parseJsonStdout(r, 'getSiteCounts');
}

function saveEvidence(name, data) {
  const out = typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n';
  fs.writeFileSync(path.join(evidenceDir, name), out, 'utf8');
}

async function run() {
  console.log(`[P04] Target container: ${phpContainer}, URL: ${baseUrl}`);

  // 0. 准备容器内基础样本目录
  runDocker(['exec', phpContainer, 'rm', '-rf', '/tmp/p04-base', '/tmp/p04-work', '/tmp/p04-partner', '/tmp/p04-bad-field', '/tmp/p04-missing', '/tmp/p04-fail', '/tmp/p04-int']);
  runDocker(['cp', path.resolve('tests/fixtures/p04-import'), `${phpContainer}:/tmp/p04-base`]);
  runDocker(['exec', phpContainer, 'chown', '-R', 'www-data:www-data', '/tmp/p04-base']);

  // 1. 统一公开路由核对
  const routeCheck = wpExec(['eval', `
    $expected = [
      'hg_product' => 'products',
      'hg_news' => 'news',
      'hg_application' => 'applications',
      'hg_research' => 'research',
      'hg_disclosure' => 'notices',
      'hg_procurement' => 'procurement',
      'hg_responsibility' => 'responsibility',
      'hg_job' => 'careers',
      'hg_unit' => 'industries',
    ];
    $actual = [];
    foreach ($expected as $cpt => $slug) {
      $actual[$cpt] = [
        'contract' => GroupCore\\PostTypes::public_slug($cpt),
        'registered' => post_type_exists($cpt) ? (get_post_type_object($cpt)->rewrite['slug'] ?? null) : 'module_disabled',
      ];
    }
    echo json_encode($actual, JSON_UNESCAPED_UNICODE);
  `]);
  const routeData = parseJsonStdout(routeCheck, 'routeCheck');
  for (const [cpt, slug] of Object.entries({
    hg_product: 'products',
    hg_news: 'news',
    hg_application: 'applications',
    hg_research: 'research',
    hg_disclosure: 'notices',
    hg_procurement: 'procurement',
    hg_responsibility: 'responsibility',
    hg_job: 'careers',
    hg_unit: 'industries',
  })) {
    assert(routeData[cpt].contract === slug, `PostTypes::public_slug(${cpt}) expected ${slug}, got ${routeData[cpt].contract}`);
    if (routeData[cpt].registered !== 'module_disabled') {
      assert(routeData[cpt].registered === slug, `Registered rewrite slug for ${cpt} expected ${slug}, got ${routeData[cpt].registered}`);
    }
  }
  results.push({ case: '01_routes_contract', pass: true, detail: routeData });
  console.log('PASS 01_routes_contract');

  // 2. 预检（dry-run）零写入
  const beforeDry = getSiteCounts();
  const dryRun = wpExec(['group', 'import', '/tmp/p04-base']);
  const dryReport = parseJsonStdout(dryRun, 'dryRun');
  const afterDry = getSiteCounts();
  assert(dryRun.status === 0, 'dry-run exit code must be 0');
  assert(dryReport.mode === 'dry-run', 'dry-run mode mismatch');
  assert(dryReport.counts.created === 6 && dryReport.counts.error === 0, `dry-run expected created=6 error=0, got ${JSON.stringify(dryReport.counts)}`);
  assert(JSON.stringify(beforeDry) === JSON.stringify(afterDry), `dry-run mutated state: before=${JSON.stringify(beforeDry)} after=${JSON.stringify(afterDry)}`);
  saveEvidence('01-dry-run.json', dryReport);
  results.push({ case: '02_dry_run_no_write', pass: true, before: beforeDry, after: afterDry, counts: dryReport.counts });
  console.log('PASS 02_dry_run_no_write');

  // 3. 首次导入（commit）
  const firstCommit = wpExec(['group', 'import', '/tmp/p04-base', '--commit']);
  const firstReport = parseJsonStdout(firstCommit, 'firstCommit');
  assert(firstCommit.status === 0, 'first commit exit code must be 0');
  assert(firstReport.counts.created === 6 && firstReport.counts.error === 0, `first commit counts mismatch: ${JSON.stringify(firstReport.counts)}`);
  assert(firstReport.assets.created === 3 && firstReport.assets.reused === 1, `expected assets created=3 reused=1, got ${JSON.stringify(firstReport.assets)}`);
  assert(firstReport.warnings.length >= 1, 'expected timezone fallback warning for news without tz offset');
  assert(firstReport.translations.length === 1, 'expected 1 translation pair');
  saveEvidence('02-first-commit.json', firstReport);

  const zhProductRow = firstReport.rows.find((r) => r.type === 'hg_product' && r.source_id === 'p-001' && r.lang === 'zh');
  const enProductRow = firstReport.rows.find((r) => r.type === 'hg_product' && r.source_id === 'p-001' && r.lang === 'en');
  const appRow = firstReport.rows.find((r) => r.type === 'hg_application' && r.source_id === 'a-001');
  const resRow = firstReport.rows.find((r) => r.type === 'hg_research' && r.source_id === 'r-001');
  const newsRow = firstReport.rows.find((r) => r.type === 'hg_news' && r.source_id === 'n-001');
  assert(zhProductRow && enProductRow && appRow && resRow && newsRow, 'missing expected imported rows');
  assert(zhProductRow.post_id !== enProductRow.post_id, 'zh and en products must have distinct post_ids');

  // 核对关联、译文、材料零值/缺值、PDF 与新闻内嵌图重写
  const inspectFirst = parseJsonStdout(wpExec(['eval', `
    $zh = ${zhProductRow.post_id};
    $en = ${enProductRow.post_id};
    $app = ${appRow.post_id};
    $news = ${newsRow.post_id};
    $details = get_post_meta($zh, '_hg_material_details', true);
    $tr = class_exists('\\GroupCore\\I18n') ? \\GroupCore\\I18n::get_translations($en) : [];
    echo json_encode([
      'zh_status' => get_post_status($zh),
      'zh_details' => $details,
      'en_translations' => $tr,
      'app_product_ids' => (string) get_post_meta($app, 'product_ids', true),
      'news_content' => get_post_field('post_content', $news),
      'news_date_gmt' => get_post_field('post_date_gmt', $news),
    ], JSON_UNESCAPED_UNICODE);
  `]), 'inspectFirst');
  assert(inspectFirst.zh_status === 'publish', 'zh product should be published');
  assert(inspectFirst.zh_details.grades[0].values.ash === 0, 'ash zero value must be preserved');
  assert(inspectFirst.zh_details.grades[0].values.note === null, 'note null value must be preserved');
  assert(inspectFirst.zh_details.documents.length === 1 && inspectFirst.zh_details.documents[0].sha256 === 'f14468278de7e2b900817b83e2dd4e162189c2bc9af056803def1d359f6fcdc8', 'PDF document sha256 mismatch');
  assert(inspectFirst.zh_details.research_ids.includes(resRow.post_id), 'product research_ids missing r-001');
  assert(
    inspectFirst.en_translations && Number(inspectFirst.en_translations.zh) === zhProductRow.post_id && Number(inspectFirst.en_translations.en) === enProductRow.post_id,
    `en Polylang translations should link zh(${zhProductRow.post_id}) <-> en(${enProductRow.post_id}), got ${JSON.stringify(inspectFirst.en_translations)}`
  );
  assert(inspectFirst.app_product_ids.split(',').includes(String(zhProductRow.post_id)), 'app product_ids missing zh product');
  assert(!inspectFirst.news_content.includes('assets/news-inline.png') && inspectFirst.news_content.includes('/app/uploads/'), 'inline image src was not rewritten');
  assert(inspectFirst.news_date_gmt === '2020-04-16 01:30:00', `expected Asia/Shanghai 09:30 -> UTC 01:30, got ${inspectFirst.news_date_gmt}`);
  results.push({ case: '03_first_commit_and_relations', pass: true, counts: firstReport.counts, assets: firstReport.assets });
  console.log('PASS 03_first_commit_and_relations');

  // 4. 公开路由 HTTP 200 与旧路径 301 重定向
  const publicChecks = [
    '/products/test-carbon-a/',
    '/notices/test-notice-001/',
    '/applications/anode-coating-app/',
    '/research/carbon-rd-topic-1/',
    '/news/legacy-inline-news/',
  ];
  const httpResults = {};
  for (const p of publicChecks) {
    const resp = await httpGet(p);
    assert(resp.status === 200, `GET ${p} expected 200, got ${resp.status}`);
    httpResults[p] = resp.status;
  }
  const redirProd = await httpGet('/old/product/1');
  const redirNews = await httpGet('/old/news/101');
  assert(redirProd.status === 301 && (redirProd.headers.location || '').endsWith('/products/test-carbon-a/'), `old product redirect failed: ${redirProd.status} -> ${redirProd.headers.location}`);
  assert(redirNews.status === 301 && (redirNews.headers.location || '').endsWith('/news/legacy-inline-news/'), `old news redirect failed: ${redirNews.status} -> ${redirNews.headers.location}`);
  httpResults['/old/product/1'] = { status: redirProd.status, location: redirProd.headers.location };
  httpResults['/old/news/101'] = { status: redirNews.status, location: redirNews.headers.location };
  results.push({ case: '04_public_routes_and_redirects', pass: true, http: httpResults });
  console.log('PASS 04_public_routes_and_redirects');

  // 5. 重跑幂等（新增为 0、新增附件为 0）
  const beforeRerun = getSiteCounts();
  const rerunCommit = wpExec(['group', 'import', '/tmp/p04-base', '--commit']);
  const rerunReport = parseJsonStdout(rerunCommit, 'rerunCommit');
  const afterRerun = getSiteCounts();
  assert(rerunCommit.status === 0, 'rerun exit code must be 0');
  assert(rerunReport.counts.created === 0 && rerunReport.counts.updated === 0 && rerunReport.counts.skipped === 6 && rerunReport.counts.error === 0, `rerun expected skipped=6, got ${JSON.stringify(rerunReport.counts)}`);
  assert(rerunReport.assets.created === 0, 'rerun created new attachments');
  assert(beforeRerun.posts === afterRerun.posts && beforeRerun.attachments === afterRerun.attachments, 'rerun changed post/attachment counts');
  saveEvidence('03-idempotent-rerun.json', rerunReport);
  results.push({ case: '05_idempotent_rerun', pass: true, counts: rerunReport.counts, assets: rerunReport.assets });
  console.log('PASS 05_idempotent_rerun');

  // 6. 仅改规格触发更新 + 保留既有发布状态（即使来源 status 改为 draft）
  runDocker(['exec', '--user', 'www-data', phpContainer, 'cp', '-r', '/tmp/p04-base', '/tmp/p04-work']);
  const baseRecords = fs.readFileSync(path.resolve('tests/fixtures/p04-import/records.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
  const specUpdatedRecords = baseRecords.map((r) => {
    if (r.type === 'product' && r.source_id === 'p-001' && r.lang === 'zh') {
      const copy = JSON.parse(JSON.stringify(r));
      copy.status = 'draft'; // 验证不会降级已发布状态
      copy.fields.grades[0].values.ash = 0.02;
      return copy;
    }
    return r;
  });
  writeContainerFile('/tmp/p04-work/records.jsonl', specUpdatedRecords.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const specUpdateRes = wpExec(['group', 'import', '/tmp/p04-work', '--commit']);
  const specUpdateReport = parseJsonStdout(specUpdateRes, 'specUpdate');
  assert(specUpdateRes.status === 0, 'spec update exit code must be 0');
  assert(specUpdateReport.counts.updated === 1 && specUpdateReport.counts.skipped === 5 && specUpdateReport.counts.error === 0, `spec update counts mismatch: ${JSON.stringify(specUpdateReport.counts)}`);
  const inspectSpec = parseJsonStdout(wpExec(['eval', `
    $id = ${zhProductRow.post_id};
    $d = get_post_meta($id, '_hg_material_details', true);
    echo json_encode(['status' => get_post_status($id), 'ash' => $d['grades'][0]['values']['ash']]);
  `]), 'inspectSpec');
  assert(inspectSpec.status === 'publish', `expected publish status preserved, got ${inspectSpec.status}`);
  assert(inspectSpec.ash === 0.02, `expected ash=0.02, got ${inspectSpec.ash}`);
  saveEvidence('04-spec-only-update.json', specUpdateReport);
  results.push({ case: '06_spec_only_update_preserves_publish', pass: true, inspect: inspectSpec });
  console.log('PASS 06_spec_only_update_preserves_publish');

  // 7. 同号不同来源分别保留
  const partnerRec = {
    type: 'product',
    source_id: 'p-001',
    lang: 'zh',
    slug: 'partner-carbon-a',
    title: '合作方来源碳材 A（同号不同来源）',
    published_at: '2024-01-10T09:00:00+08:00',
    status: 'published',
    body_html: '<p>同 source_id=p-001，但 source=legacy-partner，应独立保留。</p>',
    fields: { family: 'partner-carbon', summary: '不同来源独立记录' },
  };
  writeContainerFile('/tmp/p04-partner/records.jsonl', JSON.stringify(partnerRec) + '\n');
  const partnerRes = wpExec(['group', 'import', '/tmp/p04-partner/records.jsonl', '--source=legacy-partner', '--commit']);
  const partnerReport = parseJsonStdout(partnerRes, 'partner');
  assert(partnerRes.status === 0 && partnerReport.counts.created === 1, 'partner source import failed');
  const partnerId = partnerReport.rows[0].post_id;
  assert(partnerId !== zhProductRow.post_id && partnerId !== enProductRow.post_id, 'partner product collided with legacy-hytcl');
  results.push({ case: '07_same_id_different_source_and_lang', pass: true, ids: { hytcl_zh: zhProductRow.post_id, hytcl_en: enProductRow.post_id, partner_zh: partnerId } });
  console.log('PASS 07_same_id_different_source_and_lang');

  // 8. 本地与来源双改冲突检测
  wpExec(['post', 'update', String(newsRow.post_id), '--post_title=本地编辑修改后的新闻标题']);
  const conflictRecords = specUpdatedRecords.map((r) => {
    if (r.type === 'news' && r.source_id === 'n-001') {
      return { ...r, title: '来源端同步修改的新闻标题' };
    }
    return r;
  });
  writeContainerFile('/tmp/p04-work/records.jsonl', conflictRecords.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const conflictRes = wpExec(['group', 'import', '/tmp/p04-work', '--commit']);
  const conflictReport = parseJsonStdout(conflictRes, 'conflict');
  assert(conflictRes.status === 0, 'conflict run should exit 0 (no errors, 1 conflict)');
  assert(conflictReport.counts.conflict === 1 && conflictReport.counts.skipped === 5, `expected conflict=1 skipped=5, got ${JSON.stringify(conflictReport.counts)}`);
  const localTitle = wpExec(['post', 'get', String(newsRow.post_id), '--field=post_title']).stdout.trim();
  assert(localTitle === '本地编辑修改后的新闻标题', `local title was overwritten: ${localTitle}`);
  saveEvidence('05-conflict-detection.json', conflictReport);
  results.push({ case: '08_dual_edit_conflict_preserves_local', pass: true, localTitle, counts: conflictReport.counts });
  console.log('PASS 08_dual_edit_conflict_preserves_local');

  // 9. 传入未登记字段被拒绝（非零退出码）
  const badFieldRec = {
    type: 'product',
    source_id: 'p-bad-field',
    lang: 'zh',
    slug: 'bad-field-product',
    title: '未登记字段测试产品',
    status: 'draft',
    fields: { unregistered_secret: 'must-reject' },
  };
  writeContainerFile('/tmp/p04-bad-field/records.jsonl', JSON.stringify(badFieldRec) + '\n');
  const badFieldRes = wpExec(['group', 'import', '/tmp/p04-bad-field/records.jsonl', '--source=legacy-hytcl', '--commit'], true);
  const badFieldReport = parseJsonStdout(badFieldRes, 'badField');
  assert(badFieldRes.status !== 0, 'unregistered field must exit non-zero');
  assert(badFieldReport.counts.error === 1 && badFieldReport.rows[0].reason.includes('未登记的受管字段'), `unexpected bad field report: ${JSON.stringify(badFieldReport.rows)}`);
  saveEvidence('06-unregistered-field-rejected.json', badFieldReport);
  results.push({ case: '09_unregistered_field_rejected', pass: true, exitCode: badFieldRes.status, reason: badFieldReport.rows[0].reason });
  console.log('PASS 09_unregistered_field_rejected');

  // 10. 故意缺附件 -> 非零退出码 -> 补回文件后重跑关联
  const missRec = {
    type: 'product',
    source_id: 'p-missing',
    lang: 'zh',
    slug: 'missing-asset-product',
    title: '缺附件测试产品',
    status: 'published',
    body_html: '<p>测试缺失 PDF 附件及补回后重跑。</p>',
    fields: { family: 'test-carbon' },
    assets: [{ path: 'assets/late-tds.pdf', role: 'document', file_key: 'late-tds', version: 'v1', language: 'zh', source: '虚构补录', license: 'internal-test', visibility: 'public' }],
  };
  writeContainerFile('/tmp/p04-missing/records.jsonl', JSON.stringify(missRec) + '\n');
  const missDry = wpExec(['group', 'import', '/tmp/p04-missing/records.jsonl', '--source=legacy-hytcl'], true);
  assert(missDry.status !== 0, 'missing asset dry-run must exit non-zero');
  const missCommit = wpExec(['group', 'import', '/tmp/p04-missing/records.jsonl', '--source=legacy-hytcl', '--commit'], true);
  const missCommitReport = parseJsonStdout(missCommit, 'missCommit');
  assert(missCommit.status !== 0, 'missing asset commit must exit non-zero');
  assert(missCommitReport.counts.error === 1 && missCommitReport.missing_assets.length === 1, 'missing asset not reported');
  const draftPostId = missCommitReport.rows[0].post_id;
  assert(draftPostId > 0 && missCommitReport.rows[0].status === 'draft', 'missing asset new record should stay draft');

  // 补回缺失 PDF 并重跑
  runDocker(['exec', '--user', 'www-data', phpContainer, 'sh', '-c', 'mkdir -p /tmp/p04-missing/assets && cp /tmp/p04-base/assets/tds-sample-a.pdf /tmp/p04-missing/assets/late-tds.pdf']);
  const fixedCommit = wpExec(['group', 'import', '/tmp/p04-missing/records.jsonl', '--source=legacy-hytcl', '--commit']);
  const fixedReport = parseJsonStdout(fixedCommit, 'fixedCommit');
  assert(fixedCommit.status === 0 && fixedReport.counts.updated === 1 && fixedReport.counts.error === 0, `fixed asset rerun failed: ${JSON.stringify(fixedReport.counts)}`);
  assert(fixedReport.rows[0].post_id === draftPostId, 'fixed asset rerun should reuse the same post_id');
  const inspectFixed = parseJsonStdout(wpExec(['eval', `
    $d = get_post_meta(${draftPostId}, '_hg_material_details', true);
    echo json_encode(['docs' => $d['documents'] ?? []]);
  `]), 'inspectFixed');
  assert(inspectFixed.docs.length === 1 && inspectFixed.docs[0].sha256 === 'f14468278de7e2b900817b83e2dd4e162189c2bc9af056803def1d359f6fcdc8', 'recovered PDF not linked');
  saveEvidence('07-missing-asset-and-recovery.json', { missing: missCommitReport, recovered: fixedReport });
  results.push({ case: '10_missing_asset_and_recovery', pass: true, postId: draftPostId, missingExit: missCommit.status, recoveredExit: fixedCommit.status });
  console.log('PASS 10_missing_asset_and_recovery');

  // 11. 写库失败模拟
  const failRec = {
    type: 'news',
    source_id: 'n-write-fail',
    lang: 'zh',
    slug: 'write-fail-news',
    title: '写库失败测试新闻',
    status: 'draft',
    body_html: '<p>应触发写库失败。</p>',
  };
  writeContainerFile('/tmp/p04-fail/records.jsonl', JSON.stringify(failRec) + '\n');
  writeContainerFile('/tmp/p04-fail/hook-fail.php', `<?php
    WP_CLI::add_wp_hook('group_import_pre_write_post', static function () {
      return new WP_Error('simulated_db_error', '模拟数据库写入失败');
    });
  `);
  const writeFailRes = wpExec(['--require=/tmp/p04-fail/hook-fail.php', 'group', 'import', '/tmp/p04-fail/records.jsonl', '--source=legacy-hytcl', '--commit'], true);
  const writeFailReport = parseJsonStdout(writeFailRes, 'writeFail');
  assert(writeFailRes.status !== 0 && writeFailReport.counts.error === 1 && writeFailReport.rows[0].reason.includes('模拟数据库写入失败'), 'write failure not handled properly');
  saveEvidence('08-write-failure.json', writeFailReport);
  results.push({ case: '11_db_write_failure', pass: true, exitCode: writeFailRes.status, reason: writeFailReport.rows[0].reason });
  console.log('PASS 11_db_write_failure');

  // 12. 中断重跑（落盘后、completed 前中断 -> 重跑复用同一 post_id 且不重复）
  const intRec = {
    type: 'news',
    source_id: 'n-interrupt',
    lang: 'zh',
    slug: 'interrupt-resume-news',
    title: '中断重跑测试新闻',
    status: 'published',
    body_html: '<p>验证中断后重跑续接。</p>',
    terms: { hg_news_cat: ['公司动态'] },
  };
  writeContainerFile('/tmp/p04-int/records.jsonl', JSON.stringify(intRec) + '\n');
  writeContainerFile('/tmp/p04-int/hook-interrupt.php', `<?php
    WP_CLI::add_wp_hook('group_import_after_post_written', static function () {
      fwrite(STDERR, "SIMULATED_INTERRUPT\\n");
      exit(99);
    });
  `);
  const intRes = wpExec(['--require=/tmp/p04-int/hook-interrupt.php', 'group', 'import', '/tmp/p04-int/records.jsonl', '--source=legacy-hytcl', '--commit'], true);
  assert(intRes.status === 99, `expected simulated interrupt exit 99, got ${intRes.status}`);
  const midMap = parseJsonStdout(wpExec(['eval', `
    global $wpdb;
    $t = GroupCore\\Import::table();
    $row = $wpdb->get_row("SELECT post_id, state FROM {$t} WHERE source='legacy-hytcl' AND source_id='n-interrupt'", ARRAY_A);
    echo json_encode($row ?: []);
  `]), 'midMap');
  assert(Number(midMap.post_id) > 0 && midMap.state === 'pending', `expected pending map after interrupt, got ${JSON.stringify(midMap)}`);

  const resumeRes = wpExec(['group', 'import', '/tmp/p04-int/records.jsonl', '--source=legacy-hytcl', '--commit']);
  const resumeReport = parseJsonStdout(resumeRes, 'resume');
  assert(resumeRes.status === 0 && resumeReport.counts.updated === 1 && resumeReport.counts.error === 0, `resume failed: ${JSON.stringify(resumeReport.counts)}`);
  assert(resumeReport.rows[0].post_id === Number(midMap.post_id), 'resume created duplicate post instead of reusing pending post_id');
  const finalMap = parseJsonStdout(wpExec(['eval', `
    global $wpdb;
    $t = GroupCore\\Import::table();
    $row = $wpdb->get_row("SELECT post_id, state FROM {$t} WHERE source='legacy-hytcl' AND source_id='n-interrupt'", ARRAY_A);
    $cnt = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type='hg_news' AND post_title='中断重跑测试新闻'");
    echo json_encode(['map' => $row, 'post_count' => $cnt]);
  `]), 'finalMap');
  assert(finalMap.map.state === 'completed' && finalMap.post_count === 1, `unexpected final interrupt state: ${JSON.stringify(finalMap)}`);
  saveEvidence('09-interrupt-and-resume.json', { interruptedExit: intRes.status, midMap, resumeReport, finalMap });
  results.push({ case: '12_interrupt_and_resume', pass: true, postId: Number(midMap.post_id), finalMap });
  console.log('PASS 12_interrupt_and_resume');

  // 汇总保存
  const summary = {
    project: opts.project,
    baseUrl,
    total: results.length,
    passed: results.filter((r) => r.pass).length,
    results,
  };
  saveEvidence('summary.json', summary);
  console.log(`\n[P04] ALL ${summary.passed}/${summary.total} CHECKS PASSED. Evidence saved to ${evidenceDir}`);
}

run().catch((err) => {
  console.error('\n[P04] FAILED:', err.message);
  process.exit(1);
});
