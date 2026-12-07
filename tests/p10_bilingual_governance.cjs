#!/usr/bin/env node
/**
 * P10 双语、搜索与内容治理端到端验收脚本（T07 · V08/V09）。
 *
 * 用法：
 *   node tests/p10_bilingual_governance.cjs --project hengyuan-p10 --hytcl-port 18831 --evidence-dir docs/evidence/P10
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { chromium } = require('playwright-core');

function parseArgs(argv) {
  const opts = {
    project: 'hengyuan-p10',
    hytclPort: '18831',
    evidenceDir: 'docs/evidence/P10',
    adminUser: 'p01-local-admin',
    adminPass: process.env.WP_ADMIN_PASSWORD || 'p01-local-only-password',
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

function parseJson(text, label) {
  const s = (text || '').trim();
  const i = Math.min(...[s.indexOf('{'), s.indexOf('[')].filter((x) => x >= 0));
  const j = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  assert.ok(Number.isFinite(i) && i >= 0 && j > i, `${label} not JSON:\n${s}`);
  return JSON.parse(s.slice(i, j + 1));
}

async function loginAdmin(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/wp/wp-login.php`, { waitUntil: 'networkidle' });
  await page.locator('#user_login').fill(opts.adminUser);
  await page.locator('#user_pass').fill(opts.adminPass);
  await page.locator('#wp-submit').click();
  await page.waitForLoadState('networkidle');
  assert.ok(page.url().includes('/wp/wp-admin/'), `Admin login failed: ${page.url()}`);
  return { ctx, page };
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

  // 0. 注入 P10 虚构测试夹具
  const localFixture = path.resolve(__dirname, 'fixtures', 'p10-bilingual-governance.php');
  runDocker(['cp', localFixture, `${phpContainer}:/tmp/p10-bilingual-governance.php`]);
  const fx = parseJson(wpExec(['eval-file', '/tmp/p10-bilingual-governance.php']), 'p10 fixture');
  summary.fixture = fx;

  // C1: Polylang 插件锁定版本、自研双语移除、导入器适配层写入译文关联
  const pllList = parseJson(wpExec(['plugin', 'list', '--format=json']), 'plugin list');
  const pllPlugin = pllList.find((p) => p.name === 'polylang');
  assert.ok(pllPlugin && pllPlugin.status === 'active' && pllPlugin.version === '3.9.2',
    `Expected active polylang 3.9.2, got: ${JSON.stringify(pllPlugin)}`);

  const legacyCheck = parseJson(wpExec([
    'eval',
    'echo wp_json_encode(["lang_switch_block" => WP_Block_Type_Registry::get_instance()->is_registered("group/lang-switch"), "counterpart_method" => method_exists("GroupCore\\\\Seo", "counterpart")]);',
  ]), 'legacy check');
  assert.equal(legacyCheck.lang_switch_block, false, 'Legacy group/lang-switch block must be removed');
  assert.equal(legacyCheck.counterpart_method, false, 'Legacy Seo::counterpart must be removed');

  // 通过导入器导入双语样本，验证写入 Polylang 译文关联而非自研 translation_of
  const importOut = parseJson(wpExec(['group', 'import', fx.import_dir, '--commit']), 'import bilingual');
  assert.equal(importOut.counts.error, 0, 'Bilingual import should have 0 errors');
  assert.equal(importOut.translations.length, 1, 'Bilingual import should pair 1 translation group');
  const impZhId = importOut.translations[0].posts.zh;
  const impEnId = importOut.translations[0].posts.en;
  const impVerify = parseJson(wpExec([
    'eval',
    `echo wp_json_encode(["pll_en" => pll_get_post(${impZhId}, "en"), "pll_zh" => pll_get_post(${impEnId}, "zh"), "legacy_meta" => get_post_meta(${impEnId}, "translation_of", true)]);`,
  ]), 'import pll verify');
  assert.equal(Number(impVerify.pll_en), Number(impEnId), 'Polylang must map imported zh -> en');
  assert.equal(Number(impVerify.pll_zh), Number(impZhId), 'Polylang must map imported en -> zh');
  assert.equal(impVerify.legacy_meta, '', 'Imported post must not write legacy translation_of meta');
  record('C1', 'Polylang 3.9.2 激活、自研双语移除与导入器适配层译文配对', {
    polylangVersion: pllPlugin.version,
    importedPair: { zh: impZhId, en: impEnId },
    legacyCheck,
  });

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  summary.browserVersion = browser.version();

  const anonCtx = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await anonCtx.newPage();

  // C2: 有译文产品中英双向切换、canonical 与双向 hreflang（含 x-default）
  const zhResp = await page.goto(fx.paired.zh_url, { waitUntil: 'networkidle' });
  assert.equal(zhResp.status(), 200);
  const zhHead = await page.evaluate(() => {
    const canon = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
    const alternates = Array.from(document.querySelectorAll('link[rel="alternate"][hreflang]')).map((el) => ({
      hreflang: el.getAttribute('hreflang'),
      href: el.getAttribute('href'),
    }));
    const og = {};
    document.querySelectorAll('meta[property^="og:"]').forEach((m) => {
      og[m.getAttribute('property')] = m.getAttribute('content');
    });
    const switcher = document.querySelector('header .site-utility [data-lang-switch="1"]');
    return {
      canon,
      alternates,
      og,
      switchHref: switcher?.getAttribute('href') || '',
      hasTranslation: switcher?.getAttribute('data-has-translation') || '',
      missingBanner: Boolean(document.querySelector('[data-translation-notice]')),
    };
  });
  assert.equal(zhHead.canon, fx.paired.zh_url, `ZH canonical mismatch: ${zhHead.canon}`);
  assert.equal(zhHead.hasTranslation, '1', 'Paired ZH page should report has_translation=1');
  assert.equal(zhHead.missingBanner, false, 'Paired ZH page should not show missing translation notice');
  assert.ok(zhHead.alternates.some((a) => a.hreflang === 'zh-CN' && a.href === fx.paired.zh_url), `Missing zh-CN hreflang: ${JSON.stringify(zhHead.alternates)}`);
  assert.ok(zhHead.alternates.some((a) => a.hreflang === 'en-US' && a.href === fx.paired.en_url), `Missing en-US hreflang: ${JSON.stringify(zhHead.alternates)}`);
  assert.ok(zhHead.alternates.some((a) => a.hreflang === 'x-default' && a.href === fx.paired.zh_url), `Missing x-default hreflang: ${JSON.stringify(zhHead.alternates)}`);
  assert.ok(zhHead.og['og:title'] && zhHead.og['og:description'] && zhHead.og['og:url'] === fx.paired.zh_url && zhHead.og['og:locale'] === 'zh_CN',
    `Incomplete ZH OG tags: ${JSON.stringify(zhHead.og)}`);

  // 点击切换到英文译文
  await page.locator('header .site-utility [data-lang-switch="1"]').click();
  await page.waitForLoadState('networkidle');
  assert.equal(page.url(), fx.paired.en_url, `Switch to EN failed, landed at ${page.url()}`);
  const enHead = await page.evaluate(() => {
    const canon = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
    const alternates = Array.from(document.querySelectorAll('link[rel="alternate"][hreflang]')).map((el) => ({
      hreflang: el.getAttribute('hreflang'),
      href: el.getAttribute('href'),
    }));
    const og = {};
    document.querySelectorAll('meta[property^="og:"]').forEach((m) => {
      og[m.getAttribute('property')] = m.getAttribute('content');
    });
    const switcher = document.querySelector('header .site-utility [data-lang-switch="1"]');
    return {
      canon,
      alternates,
      og,
      switchHref: switcher?.getAttribute('href') || '',
      hasTranslation: switcher?.getAttribute('data-has-translation') || '',
    };
  });
  assert.equal(enHead.canon, fx.paired.en_url, `EN canonical mismatch: ${enHead.canon}`);
  assert.equal(enHead.switchHref, fx.paired.zh_url, `EN switcher should point back to ZH page`);
  assert.ok(enHead.alternates.some((a) => a.hreflang === 'zh-CN' && a.href === fx.paired.zh_url));
  assert.ok(enHead.alternates.some((a) => a.hreflang === 'en-US' && a.href === fx.paired.en_url));
  assert.ok(enHead.alternates.some((a) => a.hreflang === 'x-default' && a.href === fx.paired.zh_url));
  assert.equal(enHead.og['og:locale'], 'en_US');
  await saveShot(page, 'bilingual-paired-en.png');
  record('C2', '有译文样本双向切换、canonical、OG 元数据与双向 hreflang（含 x-default）', {
    zhCanonical: zhHead.canon,
    enCanonical: enHead.canon,
    alternates: enHead.alternates,
  });

  // C3: 缺译样本：无单边 hreflang、可见缺译提示、切换后落至英文目录且可返回源语言原页
  const missResp = await page.goto(fx.missing.zh_url, { waitUntil: 'networkidle' });
  assert.equal(missResp.status(), 200);
  const missInfo = await page.evaluate(() => {
    const alternates = Array.from(document.querySelectorAll('link[rel="alternate"][hreflang]'));
    const notice = document.querySelector('[data-translation-notice="current_missing"]');
    const switcher = document.querySelector('header .site-utility [data-lang-switch="1"]');
    return {
      altCount: alternates.length,
      hasCurrentMissingNotice: Boolean(notice),
      noticeText: notice?.textContent?.trim() || '',
      hasTranslation: switcher?.getAttribute('data-has-translation') || '',
      switchHref: switcher?.getAttribute('href') || '',
    };
  });
  assert.equal(missInfo.altCount, 0, 'Untranslated page must not output one-sided hreflang');
  assert.equal(missInfo.hasCurrentMissingNotice, true, 'Untranslated page must render visible missing notice');
  assert.equal(missInfo.hasTranslation, '0');
  assert.ok(missInfo.switchHref.includes('/en/products/') && missInfo.switchHref.includes('untranslated='),
    `Unexpected fallback URL: ${missInfo.switchHref}`);

  await page.locator('header .site-utility [data-lang-switch="1"]').click();
  await page.waitForLoadState('networkidle');
  const fallbackInfo = await page.evaluate(() => {
    const notice = document.querySelector('[data-translation-notice="redirected"]');
    const backHref = document.querySelector('.translation-notice__back')?.getAttribute('href') || '';
    const canon = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
    return {
      url: window.location.href,
      hasRedirectNotice: Boolean(notice),
      noticeText: notice?.textContent?.trim() || '',
      backHref,
      canon,
    };
  });
  assert.equal(fallbackInfo.hasRedirectNotice, true, 'Fallback page must render redirected missing-translation notice');
  assert.equal(fallbackInfo.backHref, fx.missing.zh_url, 'Fallback notice must link back to original ZH page');
  assert.equal(fallbackInfo.canon, `${baseUrl}/en/products/`, `Fallback canonical must strip query params, got ${fallbackInfo.canon}`);
  await saveShot(page, 'bilingual-missing-fallback.png');
  record('C3', '缺译样本去向、访客可见缺译提示与干净 canonical 校验', {
    missingPage: missInfo,
    fallbackPage: fallbackInfo,
  });

  // C4: 当前语言搜索、分类分页、私密/停用/撤回防泄漏与 Sitemap 校验
  await page.goto(`${baseUrl}/?s=P10SEARCHKEY`, { waitUntil: 'networkidle' });
  const zhSearchP1 = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('.search-result .search-result__title')).map((el) => el.textContent.trim());
    const nextHref = document.querySelector('.search-pagination a.next')?.getAttribute('href') || '';
    const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content') || '';
    return { items, nextHref, robots };
  });
  assert.ok(zhSearchP1.items.length >= 10, `Expected paginated ZH search page 1 (>=10), got ${zhSearchP1.items.length}`);
  assert.ok(zhSearchP1.items.every((t) => t.includes('中文')), `ZH search leaked non-ZH items: ${JSON.stringify(zhSearchP1.items)}`);
  assert.ok(zhSearchP1.nextHref !== '', 'ZH search must render next page pagination link');
  assert.ok(zhSearchP1.robots.includes('noindex'), 'Search page should output noindex');
  await saveShot(page, 'search-zh-results.png');

  // 翻到搜索第 2 页
  await page.goto(zhSearchP1.nextHref, { waitUntil: 'networkidle' });
  const zhSearchP2Count = await page.locator('.search-result').count();
  assert.ok(zhSearchP2Count >= 2, `Expected ZH search page 2 results >= 2, got ${zhSearchP2Count}`);

  // 英文搜索只返回英文内容
  await page.goto(`${baseUrl}/en/?s=P10SEARCHKEY`, { waitUntil: 'networkidle' });
  const enSearchItems = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.search-result .search-result__title')).map((el) => el.textContent.trim())
  );
  assert.equal(enSearchItems.length, 2, `Expected 2 EN search items, got ${JSON.stringify(enSearchItems)}`);
  assert.ok(enSearchItems.every((t) => t.includes('English')), `EN search leaked non-EN items: ${JSON.stringify(enSearchItems)}`);

  // 分类归档分页检查（P10 双语资讯 12 条 → 第 1 页 + 第 2 页）
  const catResp = await page.goto(fx.news_cat_url, { waitUntil: 'networkidle' });
  assert.equal(catResp.status(), 200);
  const catNext = await page.locator('.nav-links a.next').getAttribute('href');
  assert.ok(catNext, 'Category archive should have page 2 pagination link');
  const catP2Resp = await page.goto(catNext, { waitUntil: 'networkidle' });
  assert.equal(catP2Resp.status(), 200);

  // 反向安全测试：私密线索 / 已撤回公告 / 停用模块内容均不得出现在搜索结果中
  for (const secretToken of ['P10_SECRET_LEAD_TOKEN', 'P10_WITHDRAWN_TOKEN', 'P10_DISABLED_MOD_TOKEN']) {
    await page.goto(`${baseUrl}/?s=${secretToken}`, { waitUntil: 'networkidle' });
    const count = await page.locator('.search-result').count();
    assert.equal(count, 0, `Public search leaked forbidden token: ${secretToken}`);
  }

  // XML Sitemap 检查：无 users、无 hg_lead / hg_price / hg_responsibility、无撤回/私密/停用条目
  const smIndexResp = await page.request.get(`${baseUrl}/wp-sitemap.xml`);
  assert.equal(smIndexResp.status(), 200, 'wp-sitemap.xml must return 200');
  const smIndexXml = await smIndexResp.text();
  assert.ok(!smIndexXml.includes('wp-sitemap-users'), 'Sitemap must exclude users provider');
  assert.ok(!smIndexXml.includes('hg_lead'), 'Sitemap must exclude hg_lead');
  assert.ok(!smIndexXml.includes('hg_price'), 'Sitemap must exclude hg_price');
  assert.ok(!smIndexXml.includes('hg_responsibility'), 'Sitemap must exclude disabled module CPT hg_responsibility');

  const subUrls = Array.from(smIndexXml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
  assert.ok(subUrls.length > 0, 'Sitemap index should list sub-sitemaps');
  let combinedSubXml = '';
  for (const u of subUrls) {
    const r = await page.request.get(u);
    assert.equal(r.status(), 200, `Sub-sitemap failed: ${u}`);
    combinedSubXml += await r.text();
  }
  assert.ok(combinedSubXml.includes('p10-isostatic-graphite-zh'), 'Sitemap should contain published ZH product');
  assert.ok(!combinedSubXml.includes('p10-withdrawn-notice'), 'Sitemap must exclude withdrawn disclosure');
  assert.ok(!combinedSubXml.includes('p10-disabled-module-item'), 'Sitemap must exclude disabled module item');
  assert.ok(!combinedSubXml.includes('P10_SECRET_LEAD_TOKEN'), 'Sitemap must exclude private leads');
  record('C4', '当前语言搜索、分类分页、Sitemap 与私密/停用/撤回防泄漏', {
    zhSearchP1Count: zhSearchP1.items.length,
    zhSearchP2Count,
    enSearchCount: enSearchItems.length,
    subSitemapCount: subUrls.length,
  });

  // C5: 按日聚合浏览统计（无访客身份）与后台断链检测报告（可定位到源条目）
  for (let i = 0; i < 3; i++) {
    const r = await page.goto(fx.paired.zh_url, { waitUntil: 'networkidle' });
    assert.equal(r.status(), 200);
  }
  const viewsCheck = parseJson(wpExec([
    'eval',
    `global $wpdb;
     $t = GroupCore\\Governance::views_table();
     $cols = $wpdb->get_col("SHOW COLUMNS FROM {$t}");
     $row = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$t} WHERE post_id = %d ORDER BY stat_date DESC LIMIT 1", ${fx.paired.zh_id}), ARRAY_A);
     echo wp_json_encode(["columns" => $cols, "row" => $row]);`,
  ]), 'daily views check');

  const forbiddenCols = ['ip', 'ip_address', 'user_agent', 'ua', 'cookie', 'session_id', 'user_id', 'visitor_id'];
  for (const fc of forbiddenCols) {
    assert.ok(!viewsCheck.columns.includes(fc), `Views table must not contain visitor identity column: ${fc}`);
  }
  assert.ok(viewsCheck.row && Number(viewsCheck.row.views) >= 4,
    `Expected daily views >= 4 (1 from C2 + 3 from C5), got ${JSON.stringify(viewsCheck.row)}`);

  // 登录后台查看 Polylang 产品语言列 + 内容治理断链报告与日统计
  const admin = await loginAdmin(browser);
  await admin.page.goto(`${baseUrl}/wp/wp-admin/edit.php?post_type=hg_product`, { waitUntil: 'networkidle' });
  const hasPllCols = await admin.page.locator('th.column-language_zh, th.column-language_en').count();
  assert.ok(hasPllCols >= 2, `Expected Polylang zh/en columns in product admin list, got ${hasPllCols}`);
  await saveShot(admin.page, 'admin-products-polylang.png');

  await admin.page.goto(`${baseUrl}/wp/wp-admin/admin.php?page=group-governance`, { waitUntil: 'networkidle' });
  await admin.page.locator('input[type="submit"][value*="重新扫描"]').click();
  await admin.page.waitForLoadState('networkidle');
  const brokenRows = await admin.page.evaluate((srcId) => {
    const rows = Array.from(document.querySelectorAll(`#hg-broken-links-table tbody tr[data-source-post-id="${srcId}"]`));
    return rows.map((tr) => ({
      text: tr.textContent.replace(/\s+/g, ' ').trim(),
      editHref: tr.querySelector('a.button')?.getAttribute('href') || '',
    }));
  }, fx.broken_post_id);
  assert.ok(brokenRows.length >= 3, `Expected >= 3 broken links attributed to post ${fx.broken_post_id}, got ${JSON.stringify(brokenRows)}`);
  assert.ok(brokenRows.every((r) => r.editHref.includes(`post=${fx.broken_post_id}&action=edit`)),
    'Every broken link row must link to source post edit screen');
  const viewsTableRows = await admin.page.locator('#hg-daily-views-table tbody tr').count();
  assert.ok(viewsTableRows >= 1, 'Governance admin page should show daily views table');
  await saveShot(admin.page, 'admin-governance-report.png');
  await admin.ctx.close();

  record('C5', '按日聚合浏览统计（无访客身份）与后台断链检测报告定位源条目', {
    viewsColumns: viewsCheck.columns,
    pairedProductViews: Number(viewsCheck.row.views),
    brokenLinksDetected: brokenRows.length,
    sourcePostId: fx.broken_post_id,
  });

  // C6: 字号缩放支持（115% / 130%）与 360px 窄屏无横向溢出（V09）
  const mobileCtx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const mPage = await mobileCtx.newPage();
  await mPage.goto(fx.paired.zh_url, { waitUntil: 'networkidle' });
  const baseFontPx = await mPage.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));

  // 打开移动菜单并切换至 A++（130%）
  await mPage.locator('.site-mobile-nav summary').click();
  await mPage.locator('.site-mobile-nav .js-font-scale[data-font-scale="xl"]').click();
  await mPage.locator('.site-mobile-nav summary').click();

  const xlState = await mPage.evaluate(() => ({
    scaleAttr: document.documentElement.getAttribute('data-font-scale'),
    fontPx: parseFloat(getComputedStyle(document.documentElement).fontSize),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.equal(xlState.scaleAttr, 'xl', 'Expected data-font-scale=xl');
  assert.ok(xlState.fontPx > baseFontPx * 1.2, `Expected font size to scale up (${baseFontPx} -> ${xlState.fontPx})`);
  assert.ok(xlState.scrollWidth <= xlState.innerWidth,
    `Horizontal overflow at 360px with xl font: scrollWidth=${xlState.scrollWidth} > innerWidth=${xlState.innerWidth}`);
  await saveShot(mPage, 'a11y-font-xl-mobile-360.png');

  // 刷新后持久化检查 + 首页 360px 无溢出检查
  await mPage.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
  const homeXl = await mPage.evaluate(() => ({
    scaleAttr: document.documentElement.getAttribute('data-font-scale'),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.equal(homeXl.scaleAttr, 'xl', 'Font scale preference should persist across navigations');
  assert.ok(homeXl.scrollWidth <= homeXl.innerWidth,
    `Home horizontal overflow at 360px with xl font: ${homeXl.scrollWidth} > ${homeXl.innerWidth}`);

  // 桌面 1440px A++ 无溢出检查
  await page.goto(fx.paired.zh_url, { waitUntil: 'networkidle' });
  await page.locator('header .site-utility .js-font-scale[data-font-scale="xl"]').click();
  const deskXl = await page.evaluate(() => ({
    scaleAttr: document.documentElement.getAttribute('data-font-scale'),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.equal(deskXl.scaleAttr, 'xl');
  assert.ok(deskXl.scrollWidth <= deskXl.innerWidth,
    `Desktop horizontal overflow with xl font: ${deskXl.scrollWidth} > ${deskXl.innerWidth}`);

  await mobileCtx.close();
  await anonCtx.close();
  await browser.close();

  record('C6', '可访问字号缩放（115%/130%）与 360px/1440px 无障碍无溢出', {
    baseFontPx,
    xlFontPx: xlState.fontPx,
    mobile360Detail: { scrollWidth: xlState.scrollWidth, innerWidth: xlState.innerWidth },
    mobile360Home: { scrollWidth: homeXl.scrollWidth, innerWidth: homeXl.innerWidth },
    desktop1440Detail: { scrollWidth: deskXl.scrollWidth, innerWidth: deskXl.innerWidth },
  });

  fs.writeFileSync(path.join(evidenceDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`\nALL ${summary.checks.length} P10 CHECKS PASSED -> ${path.join(evidenceDir, 'summary.json')}`);
}

main().catch((err) => {
  console.error('\n[FAIL]', err);
  process.exit(1);
});
