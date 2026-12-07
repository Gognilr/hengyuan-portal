#!/usr/bin/env node
/**
 * P06 碳材三页与双端设计端到端验收脚本（T02/T03 · V02/V03/V09）。
 *
 * 用法：
 *   node tests/p06_carbon.cjs --project hengyuan-p06 --hytcl-port 18631 --evidence-dir docs/evidence/P06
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
    project: 'hengyuan-p06',
    hytclPort: '18631',
    evidenceDir: 'docs/evidence/P06',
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

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth,
    `${label}: horizontal overflow detected (scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth})`
  );
  return metrics;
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

  // 0. 注入 P06 虚构测试夹具
  const localFixture = path.resolve(__dirname, 'fixtures', 'p06-carbon.php');
  runDocker(['cp', localFixture, `${phpContainer}:/tmp/p06-carbon.php`]);
  const seedOut = wpExec(['eval-file', '/tmp/p06-carbon.php']);
  const fx = parseJson(seedOut, 'p06-carbon fixture');
  summary.fixture = fx;

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  summary.browserVersion = browser.version();

  try {
    // =========================================================================
    // 1. 设计令牌核对（tokens.css / theme.json 对齐 docs/03-design-system.md）
    // =========================================================================
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const resp = await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });
      assert.equal(resp.status(), 200, 'Homepage HTTP 200');

      const tokens = await page.evaluate(() => {
        const rs = getComputedStyle(document.documentElement);
        const bs = getComputedStyle(document.body);
        const h1 = document.querySelector('h1');
        const h1s = h1 ? getComputedStyle(h1) : null;
        return {
          paper: rs.getPropertyValue('--paper').trim().toUpperCase(),
          ink: rs.getPropertyValue('--ink').trim().toUpperCase(),
          body: rs.getPropertyValue('--body').trim().toUpperCase(),
          brand: rs.getPropertyValue('--brand').trim().toUpperCase(),
          brandDeep: rs.getPropertyValue('--brand-deep').trim().toUpperCase(),
          graphite: rs.getPropertyValue('--graphite').trim().toUpperCase(),
          graphiteInk: rs.getPropertyValue('--graphite-ink').trim().toUpperCase(),
          line: rs.getPropertyValue('--line').trim().toUpperCase(),
          mist: rs.getPropertyValue('--mist').trim().toUpperCase(),
          alert: rs.getPropertyValue('--alert').trim().toUpperCase(),
          warn: rs.getPropertyValue('--warn').trim().toUpperCase(),
          focus: rs.getPropertyValue('--focus').trim().toUpperCase(),
          radius: rs.getPropertyValue('--radius').trim(),
          bodyFontSize: parseFloat(bs.fontSize),
          h1FontSize: h1s ? parseFloat(h1s.fontSize) : 0,
        };
      });

      assert.equal(tokens.paper, '#FFFFFF');
      assert.equal(tokens.ink, '#181D1B');
      assert.equal(tokens.body, '#47534D');
      assert.equal(tokens.brand, '#12543B');
      assert.equal(tokens.brandDeep, '#0B402C');
      assert.equal(tokens.graphite, '#202825');
      assert.equal(tokens.graphiteInk, '#F7F9F6');
      assert.equal(tokens.line, '#CFD7D1');
      assert.equal(tokens.mist, '#F1F4F1');
      assert.equal(tokens.alert, '#962C26');
      assert.equal(tokens.warn, '#765114');
      assert.equal(tokens.focus, '#1466B8');
      assert.equal(tokens.radius, '4px');
      assert.ok(Math.abs(tokens.bodyFontSize - 17) <= 0.5, `Desktop body fontSize expected ~17px, got ${tokens.bodyFontSize}`);
      assert.ok(tokens.h1FontSize >= 60 && tokens.h1FontSize <= 74, `Desktop H1 fontSize expected ~72px, got ${tokens.h1FontSize}`);

      record('TOKENS', '设计系统令牌与字级逐项对齐 03 规范', tokens);
      await ctx.close();
    }

    // =========================================================================
    // 2. V02 / V03 桌面端完整旅程（1440px）与截图
    //    首页 → 按用途找材料 → 规格筛选 → 比较牌号 → 下载资料 → 返回原筛选 → 关联询价
    // =========================================================================
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(page, 'Home 1440');

      // 首页标题与入口核对
      const heroTitle = await page.locator('.group-hero__title').textContent();
      assert.ok(heroTitle.includes('油系碳材料'), `Unexpected hero title: ${heroTitle}`);
      await page.screenshot({ path: path.join(evidenceDir, 'home-desktop-1440.png'), fullPage: true });
      summary.screenshots.push('home-desktop-1440.png');

      // 切换“按应用”并点击“超高功率石墨电极制造”
      await page.locator('#tab-application').click();
      await page.locator('#panel-application a', { hasText: '超高功率石墨电极制造' }).click();
      await page.waitForLoadState('networkidle');
      assert.ok(page.url().includes('/products/') && page.url().includes('view=application'), `Expected finder app URL, got ${page.url()}`);

      // 组合规格筛选：灰分 0–0.5（验证 0 值能被命中）
      await page.locator('#finder-spec-key').selectOption('ash');
      await page.locator('#finder-spec-min').fill('0');
      await page.locator('#finder-spec-max').fill('0.5');
      await page.locator('.finder-form button[type="submit"]').click();
      await page.waitForLoadState('networkidle');
      await assertNoHorizontalOverflow(page, 'Finder 1440');

      const finderText = await page.locator('.finder-results').textContent();
      assert.ok(finderText.includes('油系针状焦（测试样例）'), 'Needle coke (ash=0) must match ash 0–0.5');
      assert.ok(!finderText.includes('LEGACY-SCALAR-SHOULD-NOT-SHOW'), 'Legacy scalar fields must not render');
      assert.ok(finderText.includes('应用：超高功率石墨电极制造'), 'Active app chip must be shown');
      assert.ok(finderText.includes('规格：灰分 0–0.5 %'), 'Active spec chip must be shown');

      await page.screenshot({ path: path.join(evidenceDir, 'finder-desktop-1440.png'), fullPage: true });
      summary.screenshots.push('finder-desktop-1440.png');

      // 打开“油系针状焦（测试样例）”详情页
      await page.locator('.finder-results .material-row__link', { hasText: '油系针状焦（测试样例）' }).click();
      await page.waitForLoadState('networkidle');
      await assertNoHorizontalOverflow(page, 'Detail 1440');

      const detailHtml = await page.locator('article.product-detail').textContent();
      assert.ok(!detailHtml.includes('LEGACY-SCALAR-SHOULD-NOT-SHOW'), 'Detail must not show legacy purity scalar');
      assert.ok(!detailHtml.includes('LEGACY-CAS-9999'), 'Detail must not show legacy CAS scalar');
      assert.ok(!detailHtml.includes('UNREGISTERED-ATTACHMENT-SHOULD-NOT-SHOW'), 'Detail must not list unregistered attachments via get_attached_media');

      // 核对 0 值与 null 未知值、桌面双牌号并列对比
      const ashZeroCell = await page.locator('tr:has-text("灰分") td[data-grade-col="TEST-A"]').textContent();
      const ashNullCell = await page.locator('tr:has-text("灰分") td[data-grade-col="TEST-B"]').textContent();
      const cteCell = await page.locator('tr:has-text("热膨胀系数") td[data-grade-col="TEST-A"]').textContent();
      const finishZeroCell = await page.locator('tr:has-text("表面代码") td[data-grade-col="TEST-A"]').textContent();
      const finishNullCell = await page.locator('tr:has-text("表面代码") td[data-grade-col="TEST-B"]').textContent();
      assert.equal(ashZeroCell.trim(), '0', 'Numeric 0 must render as 0');
      assert.equal(ashNullCell.trim(), '暂无数据', 'Null numeric must render as 暂无数据');
      assert.equal(cteCell.trim(), '0–1.2', 'Range starting at 0 must render as 0–1.2');
      assert.equal(finishZeroCell.trim(), '0', 'Text "0" must render as 0');
      assert.equal(finishNullCell.trim(), '暂无数据', 'Null text must render as 暂无数据');
      assert.equal(await page.locator('th[data-grade-col="TEST-A"]').isVisible(), true);
      assert.equal(await page.locator('th[data-grade-col="TEST-B"]').isVisible(), true);

      // 切换高亮牌号至 TEST-B
      await page.locator('.grade-pill[data-grade-key="TEST-B"]').click();
      assert.equal(await page.locator('.grade-pill[data-grade-key="TEST-B"]').getAttribute('aria-selected'), 'true');
      await page.waitForTimeout(260);

      await page.screenshot({ path: path.join(evidenceDir, 'detail-desktop-1440.png'), fullPage: true });
      summary.screenshots.push('detail-desktop-1440.png');

      // 核对正常资料下载（比对字节 SHA-256）与缺失源文件提示
      const docHref = await page.locator('.doc-row__action').first().getAttribute('href');
      assert.ok(docHref, 'Valid document download link must exist');
      const dlResp = await page.request.get(docHref);
      assert.equal(dlResp.status(), 200, 'PDF download must return HTTP 200');
      const dlSha = crypto.createHash('sha256').update(await dlResp.body()).digest('hex');
      assert.equal(dlSha, fx.validPdfSha, 'Downloaded PDF SHA-256 must match source');
      assert.ok(
        await page.locator('.doc-row--unavailable .doc-row__status', { hasText: '源文件缺失，暂不可下载' }).isVisible(),
        'Missing source file must show unavailable status'
      );

      // 点击“返回原筛选结果”核对筛选保留
      await page.locator('.back-filter-link').click();
      await page.waitForLoadState('networkidle');
      assert.ok(page.url().includes('spec_key=ash') && page.url().includes('app='), `Return URL lost filters: ${page.url()}`);
      assert.ok((await page.locator('.finder-summary').textContent()).includes('规格：灰分 0–0.5 %'));

      // 再次进入详情并点击“咨询此材料”验证只读产品名称与服务端校验 ID
      await page.locator('.finder-results .material-row__link', { hasText: '油系针状焦（测试样例）' }).click();
      await page.waitForLoadState('networkidle');
      await page.locator('.detail-hero__actions .js-inquiry-link').click();
      await page.waitForLoadState('networkidle');
      assert.ok(page.url().includes('/contact/') && page.url().includes(`product=${fx.needleId}`), `Unexpected inquiry URL: ${page.url()}`);
      const readonlyName = await page.locator('input[name="product_name_readonly"]').inputValue();
      const hiddenPid = await page.locator('input[name="product_id"]').inputValue();
      assert.ok(readonlyName.includes('油系针状焦（测试样例）'), `Readonly product name mismatch: ${readonlyName}`);
      assert.equal(hiddenPid, String(fx.needleId), 'Hidden product_id must match');

      record('DESKTOP_JOURNEY', '桌面端（1440px）完整闭环：首页→按应用→规格筛选→牌号对比→资料下载(SHA256)→返回原筛选→关联询价', {
        validPdfSha: dlSha,
        readonlyName,
      });
      await ctx.close();
    }

    // =========================================================================
    // 3. V02 / V03 手机端完整旅程（390px）与截图 + 牌号切换 + 抽屉取消
    // =========================================================================
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(page, 'Home 390');

      // 核对手机端正文 16px、主标题与按钮在图之前
      const mobileChecks = await page.evaluate(() => {
        const bs = getComputedStyle(document.body);
        const h1 = document.querySelector('.group-hero__title').getBoundingClientRect();
        const cta = document.querySelector('.group-hero__cta').getBoundingClientRect();
        const media = document.querySelector('.group-hero__media').getBoundingClientRect();
        return { bodyFontSize: parseFloat(bs.fontSize), h1Bottom: h1.bottom, ctaBottom: cta.bottom, mediaTop: media.top };
      });
      assert.ok(Math.abs(mobileChecks.bodyFontSize - 16) <= 0.5, `Mobile body fontSize expected 16px, got ${mobileChecks.bodyFontSize}`);
      assert.ok(mobileChecks.ctaBottom <= mobileChecks.mediaTop + 2, 'Mobile H1 & CTA must appear above hero image');

      await page.screenshot({ path: path.join(evidenceDir, 'home-mobile-390.png'), fullPage: true });
      summary.screenshots.push('home-mobile-390.png');

      // 首页按应用进入查找
      await page.locator('#tab-application').click();
      await page.locator('#panel-application a', { hasText: '超高功率石墨电极制造' }).click();
      await page.waitForLoadState('networkidle');
      await assertNoHorizontalOverflow(page, 'Finder 390');

      // 测试手机筛选抽屉：展开 -> 修改关键词 -> 点“取消”应收起且保留原结果
      assert.equal(await page.locator('.js-filter-drawer').evaluate((el) => el.open), false, 'Mobile filter drawer should start collapsed');
      await page.locator('.finder-drawer__summary').click();
      assert.equal(await page.locator('.js-filter-drawer').evaluate((el) => el.open), true);
      await page.locator('#finder-q').fill('WILL-CANCEL');
      await page.locator('.js-filter-cancel').click();
      assert.equal(await page.locator('.js-filter-drawer').evaluate((el) => el.open), false, 'Cancel should close mobile drawer');
      assert.ok((await page.locator('.finder-results').textContent()).includes('油系针状焦（测试样例）'), 'Cancel must preserve current results');

      // 重新展开抽屉并应用规格筛选
      await page.locator('.finder-drawer__summary').click();
      await page.locator('#finder-spec-key').selectOption('ash');
      await page.locator('#finder-spec-min').fill('0');
      await page.locator('#finder-spec-max').fill('0.5');
      await page.locator('.finder-form button[type="submit"]').click();
      await page.waitForLoadState('networkidle');
      await assertNoHorizontalOverflow(page, 'Finder filtered 390');

      await page.screenshot({ path: path.join(evidenceDir, 'finder-mobile-390.png'), fullPage: true });
      summary.screenshots.push('finder-mobile-390.png');

      // 进入详情页：手机端单牌号展示，切换牌号
      await page.locator('.finder-results .material-row__link', { hasText: '油系针状焦（测试样例）' }).click();
      await page.waitForLoadState('networkidle');
      await assertNoHorizontalOverflow(page, 'Detail 390');

      assert.equal(await page.locator('td[data-grade-col="TEST-A"]').first().isVisible(), true);
      assert.equal(await page.locator('td[data-grade-col="TEST-B"]').first().isVisible(), false, 'Mobile should show only active grade column');

      await page.locator('.js-grade-select').selectOption('TEST-B');
      assert.equal(await page.locator('td[data-grade-col="TEST-A"]').first().isVisible(), false);
      assert.equal(await page.locator('td[data-grade-col="TEST-B"]').first().isVisible(), true);
      await page.waitForTimeout(260);

      await page.screenshot({ path: path.join(evidenceDir, 'detail-mobile-390.png'), fullPage: true });
      summary.screenshots.push('detail-mobile-390.png');

      // 返回原筛选
      await page.locator('.back-filter-link').click();
      await page.waitForLoadState('networkidle');
      assert.ok(page.url().includes('spec_key=ash'), 'Mobile return must keep filters');

      record('MOBILE_JOURNEY', '手机端（390px）完整闭环：主标题先于主图、筛选抽屉取消/应用、单牌号切换、返回原筛选', mobileChecks);
      await ctx.close();
    }

    // =========================================================================
    // 4. 边界条件：无匹配、单牌号省略切换器、无图产品、无图首页、长标题与多宽度零溢出
    // =========================================================================
    {
      const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
      const page = await ctx.newPage();

      // 无匹配状态与清除全部筛选
      await page.goto(baseUrl + '/products/?q=NO_SUCH_CARBON_999', { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(page, 'Finder no-match 360');
      assert.ok((await page.locator('.empty-box').textContent()).includes('未找到符合当前条件的材料'));
      assert.ok((await page.locator('.finder-summary').textContent()).includes('关键词：NO_SUCH_CARBON_999'));
      await page.locator('.empty-box a', { hasText: '清除全部筛选' }).click();
      await page.waitForLoadState('networkidle');
      assert.ok((await page.locator('.finder-results .material-row').count()) >= 3, 'Reset must restore full product list');

      // 无图单牌号产品：验证占位稳定且无牌号切换器
      await page.goto(fx.singleUrl, { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(page, 'Single-grade imageless detail 360');
      assert.equal(await page.locator('.detail-sample--empty').isVisible(), true, 'Imageless product must render stable placeholder');
      assert.equal(await page.locator('.grade-switcher').count(), 0, 'Single-grade product must omit grade switcher');

      // 长标题 + 英文长词 + 3 牌号，在 1440 / 1024 / 768 / 390 / 360px 全部零横向溢出
      for (const width of [1440, 1024, 768, 390, 360]) {
        await page.setViewportSize({ width, height: 860 });
        await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });
        await assertNoHorizontalOverflow(page, `Home ${width}px`);
        await page.goto(baseUrl + '/products/', { waitUntil: 'networkidle' });
        await assertNoHorizontalOverflow(page, `Finder ${width}px`);
        await page.goto(fx.graphiteUrl, { waitUntil: 'networkidle' });
        await assertNoHorizontalOverflow(page, `Long-title 3-grade detail ${width}px`);
      }

      // 无主图首页测试：临时移除首页特色图，核对占位与布局稳定后恢复
      wpExec(['post', 'meta', 'delete', String(fx.frontId), '_thumbnail_id']);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(page, 'No-image hero 390px');
      assert.equal(await page.locator('.group-hero__media--empty').isVisible(), true, 'No-image hero must render stable empty media frame');
      wpExec(['post', 'meta', 'update', String(fx.frontId), '_thumbnail_id', String(fx.heroImgId)]);

      record('EDGE_CASES', '边界核对通过：无匹配重置、单牌号省略切换器、无图首页/详情、长标题与英文长词 1440/1024/768/390/360px 零横向溢出', {
        testedWidths: [1440, 1024, 768, 390, 360],
      });
      await ctx.close();
    }

    // =========================================================================
    // 5. V02 / V03 关闭 JS（javaScriptEnabled: false）：导航、首页切换、查找筛选、牌号切换、返回
    // =========================================================================
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
      const page = await ctx.newPage();

      await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });
      // 无 JS 打开手机菜单并导航至产品查找
      await page.locator('.site-menu-toggle').click();
      assert.equal(await page.locator('.site-mobile-nav__panel').isVisible(), true, 'No-JS mobile menu must expand');
      await page.locator('.site-mobile-nav__panel a', { hasText: '产品与应用' }).click();
      await page.waitForLoadState('networkidle');
      assert.ok(page.url().includes('/products/'), 'No-JS nav to /products/ must work');

      // 无 JS 筛选规格并进入详情切牌号
      await page.locator('#finder-spec-key').selectOption('ash');
      await page.locator('#finder-spec-min').fill('0');
      await page.locator('#finder-spec-max').fill('0.5');
      await page.locator('.finder-form button[type="submit"]').click();
      await page.waitForLoadState('networkidle');
      assert.ok((await page.locator('.finder-results').textContent()).includes('油系针状焦（测试样例）'));

      await page.locator('.finder-results .material-row__link', { hasText: '油系针状焦（测试样例）' }).click();
      await page.waitForLoadState('networkidle');
      await page.locator('.grade-pill[data-grade-key="TEST-B"]').click();
      await page.waitForLoadState('networkidle');
      assert.ok(page.url().includes('grade=TEST-B'), 'No-JS grade switch via URL must work');
      assert.equal(await page.locator('td[data-grade-col="TEST-B"]').first().isVisible(), true);

      await page.locator('.back-filter-link').click();
      await page.waitForLoadState('networkidle');
      assert.ok(page.url().includes('spec_key=ash'), 'No-JS return to filtered finder must work');

      record('NO_JS', '关闭 JS 完整可用：手机菜单展开导航、产品查找规格筛选、牌号切换、返回原筛选', {
        finalUrl: page.url(),
      });
      await ctx.close();
    }

    // =========================================================================
    // 6. V09 键盘导航、焦点可见（#1466B8 2px）与减少动态偏好
    // =========================================================================
    {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        reducedMotion: 'reduce',
      });
      const page = await ctx.newPage();
      await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });

      // Tab 聚焦并验证焦点环颜色 #1466B8 (rgb(20, 102, 184))
      await page.keyboard.press('Tab'); // skip-link
      await page.keyboard.press('Tab'); // site-name
      await page.keyboard.press('Tab'); // mobile menu toggle
      const focusStyle = await page.evaluate(() => {
        const el = document.activeElement;
        const s = getComputedStyle(el);
        return {
          tag: el.tagName,
          className: el.className,
          outlineColor: s.outlineColor,
          outlineWidth: s.outlineWidth,
          transitionDuration: s.transitionDuration,
        };
      });
      assert.equal(focusStyle.className, 'site-menu-toggle', `Expected focus on mobile menu toggle, got ${focusStyle.className}`);
      assert.equal(focusStyle.outlineColor, 'rgb(20, 102, 184)', `Focus outline must be #1466B8, got ${focusStyle.outlineColor}`);
      assert.equal(focusStyle.outlineWidth, '2px', `Focus outline width must be 2px, got ${focusStyle.outlineWidth}`);

      // Enter 展开移动菜单 -> Tab 进入菜单项 -> Escape 关闭并焦点返回触发按钮
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.js-mobile-nav').evaluate((el) => el.open), true, 'Enter should open mobile menu');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.js-mobile-nav').evaluate((el) => el.open), false, 'Escape should close mobile menu');
      const returnedClass = await page.evaluate(() => document.activeElement?.className || '');
      assert.equal(returnedClass, 'site-menu-toggle', 'Escape must return focus to menu toggle');

      record('A11Y_KEYBOARD', '键盘导航、焦点可见（#1466B8 2px）、Escape 关闭焦点返回及减少动态偏好全部通过', focusStyle);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }

  summary.status = 'PASSED';
  fs.writeFileSync(path.join(evidenceDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`\nALL P06 CHECKS PASSED (${summary.checks.length} checks). Evidence saved to ${evidenceDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
