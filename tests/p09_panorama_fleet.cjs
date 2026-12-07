#!/usr/bin/env node
/**
 * P09 全景与多站巡检端到端验收脚本（T06b · V11/V12）。
 *
 * 用法：
 *   node tests/p09_panorama_fleet.cjs \
 *     --project hengyuan-p09 \
 *     --hytcl-port 18941 --verify-port 18942 --hyshjt-port 18943 --sdrlxc-port 18944 \
 *     --evidence-dir docs/evidence/P09
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { chromium } = require('playwright-core');

function parseArgs(argv) {
  const opts = {
    project: 'hengyuan-p09',
    hytclPort: '18941',
    verifyPort: '18942',
    hyshjtPort: '18943',
    sdrlxcPort: '18944',
    evidenceDir: 'docs/evidence/P09',
    pythonBin: process.env.PYTHON_BIN || '',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (a === '--hytcl-port' && argv[i + 1]) opts.hytclPort = argv[++i];
    else if (a === '--verify-port' && argv[i + 1]) opts.verifyPort = argv[++i];
    else if (a === '--hyshjt-port' && argv[i + 1]) opts.hyshjtPort = argv[++i];
    else if (a === '--sdrlxc-port' && argv[i + 1]) opts.sdrlxcPort = argv[++i];
    else if (a === '--evidence-dir' && argv[i + 1]) opts.evidenceDir = argv[++i];
    else if (a === '--python' && argv[i + 1]) opts.pythonBin = argv[++i];
  }
  return opts;
}

const opts = parseArgs(process.argv);
const urls = {
  hytcl: `http://127.0.0.1:${opts.hytclPort}`,
  verify: `http://127.0.0.1:${opts.verifyPort}`,
  hyshjt: `http://127.0.0.1:${opts.hyshjtPort}`,
  sdrlxc: `http://127.0.0.1:${opts.sdrlxcPort}`,
};
const evidenceDir = path.resolve(opts.evidenceDir);
fs.mkdirSync(evidenceDir, { recursive: true });

function findPython() {
  if (opts.pythonBin && fs.existsSync(opts.pythonBin)) return opts.pythonBin;
  const candidates = [
    'C:\\Users\\Administrator\\AppData\\Local\\Programs\\Python\\Python311\\python.exe',
    'python3',
    'python',
    'py',
  ];
  for (const bin of candidates) {
    const r = spawnSync(bin, ['--version'], { encoding: 'utf8' });
    if (r.status === 0) return bin;
  }
  throw new Error('Python 3 binary not found');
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

function runCmd(bin, args, extraEnv = {}) {
  const r = spawnSync(bin, args, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, ...extraEnv },
  });
  if (r.status !== 0) {
    throw new Error(
      `${bin} ${args.join(' ')} failed (${r.status}):\nSTDOUT:\n${r.stdout}\nSTDERR:\n${r.stderr}`
    );
  }
  return r.stdout;
}

function wpExec(site, wpArgs) {
  const container = `${opts.project}-php-${site}-1`;
  return runCmd('docker', ['exec', '--user', 'www-data', container, 'wp', ...wpArgs]);
}

async function fetchStatus(url) {
  const resp = await fetch(url, { redirect: 'manual' });
  const text = await resp.text();
  return { status: resp.status, text };
}

async function main() {
  const pythonBin = findPython();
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

  const browser = await chromium.launch({
    executablePath: findBrowserExecutable(),
    headless: true,
  });

  try {
    // =========================================================================
    // C1: 全景脚本按需加载 & 零第三方嵌入
    // =========================================================================
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();

      // 首页不应加载 panorama.js / panorama.css
      const homeRes = await page.goto(`${urls.sdrlxc}/`, { waitUntil: 'networkidle' });
      assert.equal(homeRes.status(), 200, 'sdrlxc home should return 200');
      const homeHtml = await page.content();
      assert.ok(!homeHtml.includes('panorama.js'), 'sdrlxc home must NOT enqueue panorama.js');
      assert.ok(!homeHtml.includes('panorama.css'), 'sdrlxc home must NOT enqueue panorama.css');

      // 全景页只加载本地自托管资源，零外部域名请求
      const requestedUrls = [];
      page.on('request', (req) => requestedUrls.push(req.url()));

      const panoRes = await page.goto(`${urls.sdrlxc}/panorama/`, { waitUntil: 'networkidle' });
      assert.equal(panoRes.status(), 200, 'sdrlxc /panorama/ should return 200');
      await page.waitForFunction(
        () => document.querySelector('.panorama-app')?.getAttribute('data-panorama-state') === 'ready',
        { timeout: 10000 }
      );

      const externalUrls = requestedUrls.filter((u) => {
        if (!u.startsWith('http://') && !u.startsWith('https://')) return false;
        return !u.startsWith(urls.sdrlxc);
      });
      assert.equal(externalUrls.length, 0, `Unexpected third-party requests: ${externalUrls.join(', ')}`);
      assert.ok(
        requestedUrls.some((u) => u.includes('/assets/panorama.js')),
        'panorama.js must be loaded on /panorama/'
      );
      assert.ok(
        requestedUrls.some((u) => u.includes('/assets/panorama/scene-aromatics-zone.png')),
        'self-hosted equirectangular image must be loaded'
      );

      record('C1', 'M13 全景脚本按需加载与零第三方嵌入', {
        homeHasPanoramaScript: false,
        panoramaRequestCount: requestedUrls.length,
        externalRequestCount: externalUrls.length,
      });

      // =======================================================================
      // C2: 两处虚构场景热点往返、信息热点、平面导览图与桌面键盘操作
      // =======================================================================
      const initScene = await page.getAttribute('.panorama-app', 'data-scene');
      assert.equal(initScene, 'aromatics-zone', 'Initial scene should be aromatics-zone');
      await saveShot(page, 'sdrlxc-panorama-scene1.png');

      // 点击信息热点
      await page.click('[data-hotspot-id="hs-tower-info"]');
      await page.waitForSelector('.panorama-info-popover:not([hidden])');
      const popText = await page.textContent('.panorama-info-popover');
      assert.ok(popText.includes('精馏塔组'), 'Info hotspot popover should display details');
      await page.click('.panorama-info-popover__close');

      // 点击跳转热点 -> 场景二
      await page.click('[data-hotspot-id="hs-to-control"]');
      await page.waitForFunction(
        () =>
          document.querySelector('.panorama-app')?.getAttribute('data-scene') === 'control-loading' &&
          document.querySelector('.panorama-app')?.getAttribute('data-panorama-state') === 'ready',
        { timeout: 10000 }
      );
      const pin2Active = await page.getAttribute('.panorama-floorplan__pin[data-scene-id="control-loading"]', 'aria-current');
      assert.equal(pin2Active, 'true', 'Floorplan pin 2 should be active in scene 2');
      await saveShot(page, 'sdrlxc-panorama-scene2.png');

      // 点击场景二返回热点 -> 回到场景一（热点往返）
      await page.click('[data-hotspot-id="hs-to-aromatics"]');
      await page.waitForFunction(
        () =>
          document.querySelector('.panorama-app')?.getAttribute('data-scene') === 'aromatics-zone' &&
          document.querySelector('.panorama-app')?.getAttribute('data-panorama-state') === 'ready',
        { timeout: 10000 }
      );

      // 平面导览图点位切换验证
      await page.click('.panorama-floorplan__pin[data-scene-id="control-loading"]');
      await page.waitForFunction(
        () =>
          document.querySelector('.panorama-app')?.getAttribute('data-scene') === 'control-loading' &&
          document.querySelector('.panorama-app')?.getAttribute('data-panorama-state') === 'ready'
      );
      await page.click('.panorama-scene-btn[data-scene-id="aromatics-zone"]');
      await page.waitForFunction(
        () =>
          document.querySelector('.panorama-app')?.getAttribute('data-scene') === 'aromatics-zone' &&
          document.querySelector('.panorama-app')?.getAttribute('data-panorama-state') === 'ready'
      );

      // 桌面键盘操作验证（ArrowRight / ArrowUp / - / 0）
      await page.focus('.panorama-viewport');
      const yawBefore = Number(await page.getAttribute('.panorama-app', 'data-yaw'));
      const pitchBefore = Number(await page.getAttribute('.panorama-app', 'data-pitch'));
      const fovBefore = Number(await page.getAttribute('.panorama-app', 'data-fov'));

      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('-');

      const yawAfter = Number(await page.getAttribute('.panorama-app', 'data-yaw'));
      const pitchAfter = Number(await page.getAttribute('.panorama-app', 'data-pitch'));
      const fovAfter = Number(await page.getAttribute('.panorama-app', 'data-fov'));

      assert.notEqual(yawAfter, yawBefore, 'ArrowRight should change yaw');
      assert.ok(pitchAfter > pitchBefore, 'ArrowUp should increase pitch');
      assert.ok(fovAfter > fovBefore, 'Minus key should zoom out (increase fov)');

      await page.keyboard.press('0');
      const yawReset = Number(await page.getAttribute('.panorama-app', 'data-yaw'));
      assert.equal(yawReset, yawBefore, '0 key should reset yaw to initial value');

      record('C2', '两处虚构场景热点往返、平面导览图与桌面键盘操作', {
        roundTrip: 'aromatics-zone -> control-loading -> aromatics-zone',
        keyboard: { yawBefore, yawAfter, yawReset, pitchBefore, pitchAfter, fovBefore, fovAfter },
      });

      await ctx.close();
    }

    // =========================================================================
    // C3: 手机 390px 触摸手势与无横向溢出
    // =========================================================================
    {
      const mobileCtx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      const page = await mobileCtx.newPage();
      const res = await page.goto(`${urls.sdrlxc}/panorama/`, { waitUntil: 'networkidle' });
      assert.equal(res.status(), 200);
      await page.waitForFunction(
        () => document.querySelector('.panorama-app')?.getAttribute('data-panorama-state') === 'ready',
        { timeout: 10000 }
      );

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert.ok(overflow <= 1, `Mobile 390px has horizontal overflow: ${overflow}px`);

      const yawBefore = Number(await page.getAttribute('.panorama-app', 'data-yaw'));
      const box = await page.locator('.panorama-viewport').boundingBox();
      assert.ok(box && box.width > 200, 'Mobile viewport bounding box missing');

      // 在移动端全景视口派发真实 Pointer/Touch 水平拖动手势
      await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5, { steps: 8 });
      await page.mouse.up();

      const yawAfter = Number(await page.getAttribute('.panorama-app', 'data-yaw'));
      assert.notEqual(yawAfter, yawBefore, 'Mobile drag gesture should pan panorama yaw');
      await saveShot(page, 'sdrlxc-panorama-mobile-390.png');

      record('C3', '手机 390px 触摸手势与响应式布局检查', {
        viewport: '390x844',
        horizontalOverflowPx: overflow,
        yawBefore,
        yawAfter,
      });

      await mobileCtx.close();
    }

    // =========================================================================
    // C4: 模拟加载失败降级（全景图失败 + 禁用脚本），不白屏且文字可读
    // =========================================================================
    {
      // 4a: 拦截全景图模拟加载失败
      const ctxErr = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const pageErr = await ctxErr.newPage();
      await pageErr.route('**/assets/panorama/scene-*.png', (route) => route.abort('failed'));
      await pageErr.goto(`${urls.sdrlxc}/panorama/`, { waitUntil: 'domcontentloaded' });
      await pageErr.waitForFunction(
        () => document.querySelector('.panorama-app')?.getAttribute('data-panorama-state') === 'fallback-error',
        { timeout: 10000 }
      );
      const fallbackVisible = await pageErr.isVisible('.panorama-fallback');
      const fallbackStatusText = await pageErr.textContent('.panorama-fallback__status');
      const directoryText = await pageErr.textContent('.panorama-scenes-directory');
      assert.equal(fallbackVisible, true, 'Fallback panel must be visible on image load failure');
      assert.ok(fallbackStatusText.includes('降级'), 'Fallback status must explain degradation');
      assert.ok(
        directoryText.includes('芳烃精制装置区') && directoryText.includes('中控与储运装车区'),
        'Both scene text descriptions must remain readable in fallback mode'
      );
      await saveShot(pageErr, 'sdrlxc-panorama-fallback-img-error.png');
      await ctxErr.close();

      // 4b: 禁用 JS（模拟脚本加载失败/无脚本）
      const ctxNoJs = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        javaScriptEnabled: false,
      });
      const pageNoJs = await ctxNoJs.newPage();
      const noJsRes = await pageNoJs.goto(`${urls.sdrlxc}/panorama/`, { waitUntil: 'load' });
      assert.equal(noJsRes.status(), 200);
      const coverLoaded = await pageNoJs.evaluate(() => {
        const img = document.querySelector('.panorama-fallback__img');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      });
      const noJsDir = await pageNoJs.textContent('.panorama-scenes-directory');
      assert.equal(coverLoaded, true, 'Static cover image must load cleanly with JS disabled');
      assert.ok(noJsDir.includes('芳烃精制装置区'), 'Scene directory must be readable with JS disabled');
      await saveShot(pageNoJs, 'sdrlxc-panorama-fallback-nojs.png');
      await ctxNoJs.close();

      record('C4', '模拟全景图与脚本加载失败降级（静态封面与场景文字可读）', {
        imageFailureState: 'fallback-error',
        fallbackVisible,
        noJsCoverLoaded: coverLoaded,
      });
    }

    // =========================================================================
    // C5: M13 停用隐藏入口/路由/脚本、重启保留数据 + 另一站 hytcl 按配置启用
    // =========================================================================
    {
      // 5a: 写入自定义场景元数据以验证停用后保数据
      const panoPageId = wpExec('sdrlxc', [
        'post', 'list', '--post_type=page', '--name=panorama', '--field=ID',
      ]).trim();
      assert.ok(panoPageId && /^\d+$/.test(panoPageId), `Expected sdrlxc panorama page ID, got: ${panoPageId}`);

      const customScenes = [
        {
          id: 'aromatics-zone',
          title: '芳烃精制装置区（保数据验证）',
          summary: '自定义场景说明：停用并重新启用 M13 后本条数据仍完整保留。',
          initial_yaw: 102,
          initial_pitch: 2,
          fov: 75,
          map_x: 30,
          map_y: 36,
          hotspots: [
            { id: 'hs-to-control', type: 'scene', target: 'control-loading', yaw: 116, pitch: -2, label: '前往中控区', detail: '跳转测试' },
          ],
        },
        {
          id: 'control-loading',
          title: '中控与储运装车区（保数据验证）',
          summary: '自定义场景二说明。',
          initial_yaw: 68,
          initial_pitch: 0,
          fov: 75,
          map_x: 70,
          map_y: 68,
          hotspots: [
            { id: 'hs-to-aromatics', type: 'scene', target: 'aromatics-zone', yaw: 78, pitch: -2, label: '返回精制区', detail: '返回测试' },
          ],
        },
      ];
      wpExec('sdrlxc', ['post', 'meta', 'update', panoPageId, 'panorama_scenes', JSON.stringify(customScenes)]);

      // 备份并停用 M13
      const origSdrMods = JSON.parse(wpExec('sdrlxc', ['option', 'get', 'group_enabled_modules', '--format=json']));
      const withoutM13 = origSdrMods.filter((m) => m !== 'M13');
      wpExec('sdrlxc', ['option', 'update', 'group_enabled_modules', JSON.stringify(withoutM13), '--format=json']);

      const homeDisabled = await fetchStatus(`${urls.sdrlxc}/`);
      assert.equal(homeDisabled.status, 200);
      assert.ok(!homeDisabled.text.includes('/panorama/'), 'Nav must hide /panorama/ when M13 is disabled');

      const panoDisabled = await fetchStatus(`${urls.sdrlxc}/panorama/`);
      assert.equal(panoDisabled.status, 404, '/panorama/ must return 404 when M13 is disabled');
      assert.ok(!panoDisabled.text.includes('panorama.js'), 'Disabled M13 route must not load panorama.js');

      // 重新启用 M13 并验证数据与路由恢复
      wpExec('sdrlxc', ['option', 'update', 'group_enabled_modules', JSON.stringify(origSdrMods), '--format=json']);
      const panoRestored = await fetchStatus(`${urls.sdrlxc}/panorama/`);
      assert.equal(panoRestored.status, 200, '/panorama/ must return 200 after re-enabling M13');
      assert.ok(
        panoRestored.text.includes('芳烃精制装置区（保数据验证）'),
        'Custom panorama_scenes metadata must be preserved after disable/re-enable'
      );
      // 还原为默认场景元数据以便后续保持整洁
      wpExec('sdrlxc', ['post', 'meta', 'delete', panoPageId, 'panorama_scenes']);

      // 5b: 在另一站 hytcl 按配置启用 M13
      const origHytclMods = JSON.parse(wpExec('hytcl', ['option', 'get', 'group_enabled_modules', '--format=json']));
      assert.ok(!origHytclMods.includes('M13'), 'hytcl should have M13 disabled by default');
      const hytclWithM13 = [...origHytclMods, 'M13'];
      wpExec('hytcl', ['option', 'update', 'group_enabled_modules', JSON.stringify(hytclWithM13), '--format=json']);
      const createdHytclPanoId = wpExec('hytcl', [
        'post', 'create',
        '--post_type=page',
        '--post_status=publish',
        '--post_name=panorama',
        '--post_title=碳材园区全景（跨站启用验证）',
        '--porcelain',
      ]).trim();
      wpExec('hytcl', ['post', 'meta', 'update', createdHytclPanoId, '_wp_page_template', 'page-panorama.php']);

      const ctxHytcl = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const pageHytcl = await ctxHytcl.newPage();
      const hytclRes = await pageHytcl.goto(`${urls.hytcl}/panorama/`, { waitUntil: 'networkidle' });
      assert.equal(hytclRes.status(), 200, 'hytcl /panorama/ should return 200 once M13 is enabled');
      await pageHytcl.waitForFunction(
        () => document.querySelector('.panorama-app')?.getAttribute('data-panorama-state') === 'ready',
        { timeout: 10000 }
      );
      const hytclBrand = await pageHytcl.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue('--brand').trim().toUpperCase()
      );
      assert.equal(hytclBrand, '#12543B', 'hytcl panorama page must inherit hytcl brand color');
      await saveShot(pageHytcl, 'hytcl-panorama-enabled.png');
      await ctxHytcl.close();

      // 还原 hytcl 默认配置
      wpExec('hytcl', ['post', 'delete', createdHytclPanoId, '--force']);
      wpExec('hytcl', ['option', 'update', 'group_enabled_modules', JSON.stringify(origHytclMods), '--format=json']);

      record('C5', 'M13 停用隐藏与保数据 + 另一站 hytcl 按配置启用', {
        sdrlxcDisabledStatus: panoDisabled.status,
        sdrlxcRestoredStatus: panoRestored.status,
        customScenePreserved: true,
        hytclEnabledStatus: hytclRes.status(),
        hytclBrand,
      });
    }

    // =========================================================================
    // C6: 多站真实备份、只读巡检脚本与停止巡检后三站可读（V12）
    // =========================================================================
    {
      const tmpBackupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hengyuan-p09-backups-'));
      try {
        for (const site of ['hytcl', 'hyshjt', 'sdrlxc']) {
          const outDir = path.join(tmpBackupDir, `${site}-p09`);
          runCmd(pythonBin, [
            path.resolve(__dirname, '..', 'ops', 'site-backup.py'),
            'backup',
            site,
            '--project',
            opts.project,
            '--out',
            outDir,
          ]);
        }

        const fleetJsonPath = path.join(evidenceDir, 'fleet-status.json');
        const fleetTable = runCmd(pythonBin, [
          path.resolve(__dirname, '..', 'ops', 'fleet-status.py'),
          '--project',
          opts.project,
          '--sites',
          'hytcl,hyshjt,sdrlxc',
          '--port',
          `hytcl=${opts.hytclPort}`,
          '--port',
          `hyshjt=${opts.hyshjtPort}`,
          '--port',
          `sdrlxc=${opts.sdrlxcPort}`,
          '--backup-dir',
          tmpBackupDir,
          '--require-backups',
          '--json-out',
          fleetJsonPath,
        ]);

        console.log('\n--- fleet-status.py output ---\n' + fleetTable.trim() + '\n------------------------------\n');
        fs.writeFileSync(path.join(evidenceDir, 'fleet-status.txt'), fleetTable, 'utf8');

        const fleet = JSON.parse(fs.readFileSync(fleetJsonPath, 'utf8'));
        assert.equal(fleet.mode, 'read-only');
        assert.equal(fleet.sites.length, 3);
        const imgIds = new Set();
        for (const s of fleet.sites) {
          assert.equal(s.container.running, true, `${s.site} container should be running`);
          assert.equal(s.http.healthy, true, `${s.site} HTTP should be healthy`);
          assert.ok(s.versions.wordpress && s.versions.group_core, `${s.site} versions missing`);
          assert.equal(s.backup.status, 'valid', `${s.site} backup must be valid`);
          assert.ok(s.backup.completed_at, `${s.site} backup timestamp missing`);
          imgIds.add(s.image.id);
        }
        assert.equal(imgIds.size, 1, 'All three sites must run the exact same app image');

        const sdrEntry = fleet.sites.find((s) => s.site === 'sdrlxc');
        const hytclEntry = fleet.sites.find((s) => s.site === 'hytcl');
        assert.ok(sdrEntry.modules_enabled.includes('M13'), 'sdrlxc must report M13 enabled');
        assert.ok(!hytclEntry.modules_enabled.includes('M13'), 'hytcl must report M13 disabled after restore');

        // 验证巡检脚本退出后（无常驻管理面），三站前端均持续正常可访问
        const postInspect = {};
        for (const site of ['hytcl', 'hyshjt', 'sdrlxc']) {
          const r = await fetchStatus(`${urls[site]}/`);
          assert.equal(r.status, 200, `${site} must remain accessible after inspector exits`);
          postInspect[site] = r.status;
        }

        record('C6', '多站只读巡检汇总三站版本/模块/健康/备份及停止后三站可读', {
          sharedImageId: [...imgIds][0],
          sitesChecked: fleet.sites.map((s) => ({
            site: s.site,
            wp: s.versions.wordpress,
            groupCore: s.versions.group_core,
            modulesCount: s.modules_enabled.length,
            backupStatus: s.backup.status,
            backupAt: s.backup.completed_at,
          })),
          postInspectorHttpStatus: postInspect,
        });
      } finally {
        fs.rmSync(tmpBackupDir, { recursive: true, force: true });
      }
    }

    fs.writeFileSync(
      path.join(evidenceDir, 'summary.json'),
      JSON.stringify(summary, null, 2) + '\n',
      'utf8'
    );
    console.log(`\nAll ${summary.checks.length} P09 checks passed! Evidence written to ${evidenceDir}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('\n[FAIL]', err);
  process.exit(1);
});
