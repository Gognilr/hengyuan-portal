#!/usr/bin/env node
/**
 * P08 三站配置、公共展示模块与新站生成端到端验收脚本（T06a · V01/V11 + 碳材试点收口复核）。
 *
 * 用法：
 *   node tests/p08_multisite_modules.cjs \
 *     --project hengyuan-p08 \
 *     --hytcl-port 18931 --verify-port 18932 --hyshjt-port 18933 --sdrlxc-port 18934 --new-site-port 18935 \
 *     --evidence-dir docs/evidence/P08
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { chromium } = require('playwright-core');

function parseArgs(argv) {
  const opts = {
    project: 'hengyuan-p08',
    hytclPort: '18931',
    verifyPort: '18932',
    hyshjtPort: '18933',
    sdrlxcPort: '18934',
    newSitePort: '18935',
    evidenceDir: 'docs/evidence/P08',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (a === '--hytcl-port' && argv[i + 1]) opts.hytclPort = argv[++i];
    else if (a === '--verify-port' && argv[i + 1]) opts.verifyPort = argv[++i];
    else if (a === '--hyshjt-port' && argv[i + 1]) opts.hyshjtPort = argv[++i];
    else if (a === '--sdrlxc-port' && argv[i + 1]) opts.sdrlxcPort = argv[++i];
    else if (a === '--new-site-port' && argv[i + 1]) opts.newSitePort = argv[++i];
    else if (a === '--evidence-dir' && argv[i + 1]) opts.evidenceDir = argv[++i];
  }
  return opts;
}

const opts = parseArgs(process.argv);
const urls = {
  hytcl: `http://127.0.0.1:${opts.hytclPort}`,
  verify: `http://127.0.0.1:${opts.verifyPort}`,
  hyshjt: `http://127.0.0.1:${opts.hyshjtPort}`,
  sdrlxc: `http://127.0.0.1:${opts.sdrlxcPort}`,
  newSite: `http://127.0.0.1:${opts.newSitePort}`,
};
const evidenceDir = path.resolve(opts.evidenceDir);
fs.mkdirSync(evidenceDir, { recursive: true });

function runCmd(bin, args, extraEnv = {}) {
  const r = spawnSync(bin, args, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, ...extraEnv },
  });
  if (r.status !== 0) {
    throw new Error(`${bin} ${args.join(' ')} failed (${r.status}):\nSTDOUT:\n${r.stdout}\nSTDERR:\n${r.stderr}`);
  }
  return r.stdout;
}

function wpExec(site, wpArgs) {
  const container = `${opts.project}-php-${site}-1`;
  return runCmd('docker', ['exec', '--user', 'www-data', container, 'wp', ...wpArgs]);
}

function parseJson(text, label) {
  const s = (text || '').trim();
  const i = Math.min(...[s.indexOf('{'), s.indexOf('[')].filter((x) => x >= 0));
  const j = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  assert.ok(Number.isFinite(i) && i >= 0 && j > i, `${label} not JSON:\n${s}`);
  return JSON.parse(s.slice(i, j + 1));
}

function findBrowserExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

async function main() {
  const summary = {
    project: opts.project,
    urls,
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

  // 0. 向三站分别注入各自独有的虚构测试夹具
  const localFixture = path.resolve(__dirname, 'fixtures', 'p08-multisite.php');
  summary.fixtures = {};
  for (const site of ['hytcl', 'hyshjt', 'sdrlxc']) {
    const c = `${opts.project}-php-${site}-1`;
    runCmd('docker', ['cp', localFixture, `${c}:/tmp/p08-multisite.php`]);
    summary.fixtures[site] = parseJson(
      wpExec(site, ['eval-file', '/tmp/p08-multisite.php', urls.hytcl, urls.hyshjt, urls.sdrlxc]),
      `fixture:${site}`
    );
  }

  const execPath = findBrowserExecutable();
  const browser = await chromium.launch({
    headless: true,
    executablePath: execPath,
  });

  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    const page = await ctx.newPage();

    // C0: 碳材试点完整版本收口复核（P03-P07+P10 组合可用性）
    await page.goto(`${urls.hytcl}/`, { waitUntil: 'networkidle' });
    const hytclHomeText = await page.locator('body').innerText();
    assert.ok(hytclHomeText.includes('恒源碳材') && hytclHomeText.includes('油系碳材料'), '碳材首页标题与主视觉缺失');
    await saveShot(page, 'hytcl-home-desktop.png');

    await page.goto(`${urls.hytcl}/products/`, { waitUntil: 'networkidle' });
    const hytclProductsText = await page.locator('body').innerText();
    assert.ok(hytclProductsText.includes('碳材独有针状焦 HY-NC08'), '碳材产品列表未包含测试材料');

    await page.goto(`${urls.hytcl}/products/hytcl-p08-needle-coke/`, { waitUntil: 'networkidle' });
    const hytclDetailText = await page.locator('body').innerText();
    assert.ok(hytclDetailText.includes('HY-NC08-A') && hytclDetailText.includes('咨询此材料'), '碳材详情牌号或询价入口缺失');

    const hytclContactResp = await page.goto(`${urls.hytcl}/contact/`, { waitUntil: 'networkidle' });
    assert.equal(hytclContactResp.status(), 200, '碳材联系页应返回 200');
    const hytclEnResp = await page.goto(`${urls.hytcl}/en/`, { waitUntil: 'networkidle' });
    assert.equal(hytclEnResp.status(), 200, '碳材英文首页应返回 200');
    const hytclSitemapResp = await page.request.get(`${urls.hytcl}/wp-sitemap.xml`);
    assert.equal(hytclSitemapResp.status(), 200, '碳材 Sitemap 应返回 200');
    assert.ok((await hytclSitemapResp.text()).includes('sitemapindex'), '碳材 Sitemap 内容异常');

    record('C0', '碳材试点完整版本收口复核（P03-P07+P10 组合可用性）', {
      home: true,
      product_finder: true,
      grade_detail: true,
      contact_status: 200,
      en_home_status: 200,
      sitemap_status: 200,
    });

    // C1: V01 三站同制品独立运行、外观差异与数据/故障隔离
    const imageIds = {};
    for (const site of ['hytcl', 'hyshjt', 'sdrlxc']) {
      imageIds[site] = runCmd('docker', ['inspect', '-f', '{{.Image}}', `${opts.project}-php-${site}-1`]).trim();
    }
    assert.equal(imageIds.hytcl, imageIds.hyshjt, 'hytcl 与 hyshjt 必须使用同一应用镜像');
    assert.equal(imageIds.hytcl, imageIds.sdrlxc, 'hytcl 与 sdrlxc 必须使用同一应用镜像');

    const siteVisuals = {};
    for (const site of ['hytcl', 'hyshjt', 'sdrlxc']) {
      await page.goto(`${urls[site]}/`, { waitUntil: 'networkidle' });
      siteVisuals[site] = await page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        return {
          title: document.title,
          brand: cs.getPropertyValue('--brand').trim(),
          bodyClasses: Array.from(document.body.classList),
          navItems: Array.from(document.querySelectorAll('.site-nav--desktop ul li a')).map((a) => a.textContent.trim()),
          footerContact: (document.querySelector('.site-footer__contact')?.textContent || '').trim(),
          bodyText: document.body.innerText,
        };
      });
    }
    assert.notEqual(siteVisuals.hytcl.brand, siteVisuals.hyshjt.brand, '碳材与集团品牌主色应有区分');
    assert.notEqual(siteVisuals.hyshjt.brand, siteVisuals.sdrlxc.brand, '集团与瑞来品牌主色应有区分');
    assert.ok(siteVisuals.hyshjt.bodyClasses.includes('site-brand--solid'), '集团主站应启用 solid 顶栏样式');
    assert.ok(siteVisuals.sdrlxc.bodyClasses.includes('site-brand--accent'), '瑞来新材应启用 accent 顶栏样式');
    assert.ok(!siteVisuals.hyshjt.bodyText.includes('瑞来芳烃溶剂'), '集团站不应混入瑞来数据');
    assert.ok(!siteVisuals.sdrlxc.bodyText.includes('碳材独有针状焦'), '瑞来站不应混入碳材数据');

    // 停 A（hytcl）站，验证 B（hyshjt）与 C（sdrlxc）仍可读
    runCmd('docker', ['stop', `${opts.project}-php-hytcl-1`]);
    const hyshjtDuringStop = await page.goto(`${urls.hyshjt}/`, { waitUntil: 'networkidle' });
    const sdrlxcDuringStop = await page.goto(`${urls.sdrlxc}/`, { waitUntil: 'networkidle' });
    assert.equal(hyshjtDuringStop.status(), 200, '停 hytcl 后 hyshjt 应保持可读');
    assert.equal(sdrlxcDuringStop.status(), 200, '停 hytcl 后 sdrlxc 应保持可读');
    runCmd('docker', ['start', `${opts.project}-php-hytcl-1`]);
    await page.waitForTimeout(1500);

    record('C1', 'V01 三站同制品独立运行、外观区分与故障隔离', {
      shared_image: imageIds.hytcl,
      brands: {
        hytcl: siteVisuals.hytcl.brand,
        hyshjt: siteVisuals.hyshjt.brand,
        sdrlxc: siteVisuals.sdrlxc.brand,
      },
      nav_counts: {
        hytcl: siteVisuals.hytcl.navItems.length,
        hyshjt: siteVisuals.hyshjt.navItems.length,
        sdrlxc: siteVisuals.sdrlxc.navItems.length,
      },
      isolation_during_hytcl_stop: { hyshjt: 200, sdrlxc: 200 },
    });

    // C2: V01 参数化脚本在既有环境计时创建空白新站（目标 < 30 分钟）
    const newSiteId = 'demo08';
    const newSiteEnv = {
      HYTCL_PORT: opts.hytclPort,
      VERIFY_PORT: opts.verifyPort,
      HYSHJT_PORT: opts.hyshjtPort,
      SDRLXC_PORT: opts.sdrlxcPort,
    };
    let provisionReport = null;
    try {
      const rawProv = runCmd(
        'python',
        [
          'ops/new-site.py',
          '--site', newSiteId,
          '--name', '恒源新材料试验分站',
          '--port', opts.newSitePort,
          '--primary', '#2A4B7C',
          '--hover', '#1B355B',
          '--project', opts.project,
          '--provision',
          '--force',
        ],
        newSiteEnv
      );
      provisionReport = parseJson(rawProv, 'new-site provision');
      assert.equal(provisionReport.home_status, 200, '新站首页应返回 200');
      assert.equal(provisionReport.login_status, 200, '新站登录页应返回 200');
      assert.ok(provisionReport.within_30m_target, '新站开通耗时超过 30 分钟目标');

      await page.goto(`${urls.newSite}/`, { waitUntil: 'networkidle' });
      const newSiteCheck = await page.evaluate(() => ({
        brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(),
        text: document.body.innerText,
      }));
      assert.equal(newSiteCheck.brand.toLowerCase(), '#2a4b7c', '新站品牌主色未生效');
      assert.ok(newSiteCheck.text.includes('恒源新材料试验分站'), '新站名称未渲染');
      assert.ok(!newSiteCheck.text.includes('碳材独有针状焦'), '空白新站不应混入他站数据');
      await saveShot(page, 'newsite-demo08-home.png');
    } finally {
      runCmd('python', ['ops/new-site.py', '--site', newSiteId, '--project', opts.project, '--cleanup'], newSiteEnv);
      await page.waitForTimeout(1500);
    }

    record('C2', 'V01 参数化脚本在线创建空白新站并实测计时', {
      site: newSiteId,
      elapsed_seconds: provisionReport.elapsed_seconds,
      within_30m_target: provisionReport.within_30m_target,
      generated_files: provisionReport.generated_files,
    });

    // C3: V11 集团主站（hyshjt）全路径：公司关系→碳材、国际动态、期刊 PDF 预览、荣誉证书放大、社会责任、招聘
    await page.goto(`${urls.hyshjt}/`, { waitUntil: 'networkidle' });
    const hyshjtText = await page.locator('body').innerText();
    assert.ok(hyshjtText.includes('恒源集团'), '集团首页标题缺失');
    assert.ok(hyshjtText.includes('恒源碳材科技有限公司'), '集团产业卡片缺失碳材');
    assert.ok(hyshjtText.includes('恒源集团亮相国际碳材料与新能源供应链峰会'), '国际动态缺失');
    assert.ok(hyshjtText.includes('《恒源视界》2026年第1期'), '期刊架缺失测试期刊');
    assert.ok(hyshjtText.includes('恒源集团 2026 年绿色低碳与社会责任实践'), '社会责任缺失');
    assert.ok(hyshjtText.includes('集团 ESG 与合规管理专员'), '集团招聘缺失');
    await saveShot(page, 'hyshjt-home-desktop.png');

    // 从集团进入碳材
    const carbonLink = page.locator('.unit-card', { hasText: '恒源碳材科技有限公司' }).locator('.unit-card__visit');
    const carbonHref = await carbonLink.getAttribute('href');
    assert.ok(carbonHref && carbonHref.startsWith(urls.hytcl), `集团产业碳材链接异常: ${carbonHref}`);
    await carbonLink.click();
    await page.waitForLoadState('networkidle');
    assert.ok(page.url().startsWith(urls.hytcl), '未能从集团产业卡片进入碳材站点');

    // 集团无外链海外机构仍保留详细介绍
    await page.goto(`${urls.hyshjt}/industries/unit-overseas-hub/`, { waitUntil: 'networkidle' });
    const hubText = await page.locator('body').innerText();
    assert.ok(hubText.includes('独立分站暂未上线，本页保留完整业务介绍'), '目标不可用时未保留公司介绍');

    // 媒体期刊 PDF 预览与翻页
    await page.goto(`${urls.hyshjt}/news/hyshjt-journal-2026-01/`, { waitUntil: 'networkidle' });
    assert.ok(await page.locator('.js-pdf-viewer iframe').count() === 1, '期刊详情页缺少 PDF 预览 iframe');
    await page.locator('.js-pdf-next').click();
    const pageNumAfter = await page.locator('.js-pdf-page-num').innerText();
    assert.equal(pageNumAfter.trim(), '2', '期刊 PDF 翻页器未切换到第 2 页');
    await saveShot(page, 'hyshjt-journal-pdf.png');

    // 企业概况与荣誉证书点击放大灯箱
    await page.goto(`${urls.hyshjt}/about/`, { waitUntil: 'networkidle' });
    await page.locator('.js-cert-zoom').first().click();
    const dialogOpen = await page.locator('.js-cert-lightbox').evaluate((el) => el.open);
    assert.equal(dialogOpen, true, '荣誉证书放大灯箱未打开');
    await page.locator('.js-cert-lightbox-close').click();

    // 社会责任独立报告下载
    await page.goto(`${urls.hyshjt}/responsibility/hyshjt-esg-2026/`, { waitUntil: 'networkidle' });
    const csrDownloadHref = await page.locator('.product-docs a[download]').first().getAttribute('href');
    assert.ok(csrDownloadHref && csrDownloadHref.includes('.pdf'), '社会责任报告 PDF 下载链接缺失');

    record('C3', 'V11 集团主站完整主路径（公司关系→碳材、国际动态、期刊 PDF、证书放大、责任与招聘）', {
      carbon_jump_url: carbonHref,
      journal_pdf_next_page: pageNumAfter.trim(),
      cert_lightbox_opened: dialogOpen,
      csr_report_url: csrDownloadHref,
    });

    // C4: V11 瑞来新材（sdrlxc）全路径：两条产业链→产品与有效报价、排除过期报价、资料按类型/语言筛选下载
    await page.goto(`${urls.sdrlxc}/`, { waitUntil: 'networkidle' });
    const sdrlxcText = await page.locator('body').innerText();
    assert.ok(sdrlxcText.includes('芳烃精细化工产业链') && sdrlxcText.includes('特种树脂助剂产业链'), '瑞来首页缺少两条产业链');
    assert.ok(sdrlxcText.includes('8650.00') && sdrlxcText.includes('19200.00'), '瑞来有效报价总览缺少当期有效报价');
    assert.ok(!sdrlxcText.includes('7999.00'), '过期报价不应出现在有效报价总览中');
    await saveShot(page, 'sdrlxc-home-desktop.png');

    // 从瑞来产业链节点进入产品详情与报价框
    await page.locator('.chain-node__products a', { hasText: '瑞来芳烃溶剂 RL-S150' }).first().click();
    await page.waitForLoadState('networkidle');
    const rlProdText = await page.locator('body').innerText();
    assert.ok(rlProdText.includes('8650.00'), '瑞来产品详情页缺少当前有效报价');
    assert.ok(rlProdText.includes('以正式报价单为准'), '瑞来产品详情页缺少正式报价单声明');
    await saveShot(page, 'sdrlxc-product-price.png');

    // 资料下载页：按语言筛选 EN 与中文
    await page.goto(`${urls.sdrlxc}/downloads/?lang=en`, { waitUntil: 'networkidle' });
    const enDownloads = await page.locator('.downloads-group .doc-row').allInnerTexts();
    assert.ok(enDownloads.some((t) => t.includes('RL-EM82 Technical Manual')), 'EN 筛选未命中英文手册');
    assert.ok(!enDownloads.some((t) => t.includes('中文 SDS')), 'EN 筛选不应包含中文 SDS');
    const dlHref = await page.locator('.downloads-group a[download]').first().getAttribute('href');
    const dlResp = await page.request.get(dlHref);
    assert.equal(dlResp.status(), 200, '公开资料 PDF 下载返回非 200');
    await saveShot(page, 'sdrlxc-downloads.png');

    record('C4', 'V11 瑞来新材完整主路径（双产业链→产品与有效报价、排除过期报价、资料筛选下载）', {
      chains_rendered: 2,
      active_quotes_visible: ['8650.00', '19200.00'],
      expired_quote_excluded: true,
      en_download_status: dlResp.status(),
    });

    // C5: V11 模块停用隐藏入口/路由/区块/脚本，重启后完整保留数据
    const origHyshjtMods = parseJson(wpExec('hyshjt', ['option', 'get', 'group_enabled_modules', '--format=json']), 'orig hyshjt mods');
    const reducedHyshjtMods = origHyshjtMods.filter((m) => m !== 'M06' && m !== 'M14');
    wpExec('hyshjt', ['option', 'update', 'group_enabled_modules', JSON.stringify(reducedHyshjtMods), '--format=json']);
    wpExec('hyshjt', ['rewrite', 'flush']);

    await page.goto(`${urls.hyshjt}/`, { waitUntil: 'networkidle' });
    const navWhileDisabled = await page.locator('.site-nav--desktop ul li a').allInnerTexts();
    assert.ok(!navWhileDisabled.some((t) => t.includes('集团产业')), '停用 M06 后导航仍显示集团产业');
    assert.equal(await page.locator('.group-units').count(), 0, '停用 M06 后首页仍渲染集团产业区块');
    const respInd404 = await page.goto(`${urls.hyshjt}/industries/`, { waitUntil: 'networkidle' });
    assert.equal(respInd404.status(), 404, '停用 M06 后 /industries/ 应返回 404');
    const respDl404 = await page.goto(`${urls.hyshjt}/downloads/`, { waitUntil: 'networkidle' });
    assert.equal(respDl404.status(), 404, '停用 M14 后 /downloads/ 应返回 404');

    // 恢复 M06 & M14，验证数据与路由全部恢复
    wpExec('hyshjt', ['option', 'update', 'group_enabled_modules', JSON.stringify(origHyshjtMods), '--format=json']);
    wpExec('hyshjt', ['rewrite', 'flush']);
    const respInd200 = await page.goto(`${urls.hyshjt}/industries/`, { waitUntil: 'networkidle' });
    assert.equal(respInd200.status(), 200, '恢复 M06 后 /industries/ 应恢复 200');
    const restoredText = await page.locator('body').innerText();
    assert.ok(restoredText.includes('恒源碳材科技有限公司'), '恢复 M06 后原有产业数据应完整保留');
    const respDl200 = await page.goto(`${urls.hyshjt}/downloads/`, { waitUntil: 'networkidle' });
    assert.equal(respDl200.status(), 200, '恢复 M14 后 /downloads/ 应恢复 200');

    // 验证停用 M11 时产品详情页保留规格但移除询价按钮
    const origRlMods = parseJson(wpExec('sdrlxc', ['option', 'get', 'group_enabled_modules', '--format=json']), 'orig sdrlxc mods');
    wpExec('sdrlxc', ['option', 'update', 'group_enabled_modules', JSON.stringify(origRlMods.filter((m) => m !== 'M11')), '--format=json']);
    wpExec('sdrlxc', ['rewrite', 'flush']);
    await page.goto(`${urls.sdrlxc}/products/rl-aromatic-solvent-150/`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('.detail-inquiry-bar').count(), 0, '停用 M11 后产品详情页应移除询价栏');
    const respContact404 = await page.goto(`${urls.sdrlxc}/contact/`, { waitUntil: 'networkidle' });
    assert.equal(respContact404.status(), 404, '停用 M11 后 /contact/ 应返回 404');
    wpExec('sdrlxc', ['option', 'update', 'group_enabled_modules', JSON.stringify(origRlMods), '--format=json']);
    wpExec('sdrlxc', ['rewrite', 'flush']);

    record('C5', 'V11 模块停用隐藏入口/路由/区块，重新启用后完整保留数据', {
      m06_disabled_status: 404,
      m14_disabled_status: 404,
      m06_restored_status: 200,
      m14_restored_status: 200,
      m11_disabled_contact_status: 404,
      data_preserved: true,
    });

    await ctx.close();
  } finally {
    await browser.close();
  }

  fs.writeFileSync(path.join(evidenceDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log(`\nALL P08 CHECKS PASSED (${summary.checks.length} checks). Report -> ${path.join(evidenceDir, 'summary.json')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
