#!/usr/bin/env node
/**
 * P11 集成回归与个人项目交付验收脚本（T09 · V01–V12）。
 *
 * 覆盖：
 *   C1 三站同制品启动、版本/镜像摘要核对、三站夹具初始化与只读巡检（V01/V11/V12）
 *   C2 单站备份、校验与独立新实例恢复演练（V12，实测 RPO/RTO 与两卷 SHA-256）
 *   C3 单站应用版本升级与回退演练（V12，记录版本号、镜像摘要与旁站零影响）
 *   C4 关键页面性能测量（按 10-verification.md 口径：视口/冷热缓存/工具版本/3次原始值与中位数）与双端截图
 *
 * 用法：
 *   node tests/p11_integration_delivery.cjs \
 *     --project hengyuan-p11 \
 *     --hytcl-port 18951 --verify-port 18952 --hyshjt-port 18953 --sdrlxc-port 18954 --mailpit-port 18927 \
 *     --evidence-dir docs/evidence/P11
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { chromium } = require('playwright-core');

function parseArgs(argv) {
  const opts = {
    project: process.env.COMPOSE_PROJECT_NAME || 'hengyuan-p11',
    hytclPort: process.env.HYTCL_PORT || '18951',
    verifyPort: process.env.VERIFY_PORT || '18952',
    hyshjtPort: process.env.HYSHJT_PORT || '18953',
    sdrlxcPort: process.env.SDRLXC_PORT || '18954',
    mailpitPort: process.env.MAILPIT_PORT || '18927',
    evidenceDir: 'docs/evidence/P11',
    pythonBin: process.env.PYTHON_BIN || '',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (a === '--hytcl-port' && argv[i + 1]) opts.hytclPort = argv[++i];
    else if (a === '--verify-port' && argv[i + 1]) opts.verifyPort = argv[++i];
    else if (a === '--hyshjt-port' && argv[i + 1]) opts.hyshjtPort = argv[++i];
    else if (a === '--sdrlxc-port' && argv[i + 1]) opts.sdrlxcPort = argv[++i];
    else if (a === '--mailpit-port' && argv[i + 1]) opts.mailpitPort = argv[++i];
    else if (a === '--evidence-dir' && argv[i + 1]) opts.evidenceDir = argv[++i];
    else if (a === '--python' && argv[i + 1]) opts.pythonBin = argv[++i];
  }
  return opts;
}

const opts = parseArgs(process.argv);
const repoRoot = path.resolve(__dirname, '..');
const evidenceDir = path.resolve(opts.evidenceDir);
fs.mkdirSync(evidenceDir, { recursive: true });

const urls = {
  hytcl: `http://127.0.0.1:${opts.hytclPort}`,
  verify: `http://127.0.0.1:${opts.verifyPort}`,
  hyshjt: `http://127.0.0.1:${opts.hyshjtPort}`,
  sdrlxc: `http://127.0.0.1:${opts.sdrlxcPort}`,
  mailpit: `http://127.0.0.1:${opts.mailpitPort}`,
};

function detectPython() {
  if (opts.pythonBin) return opts.pythonBin;
  for (const cand of ['python', 'python3', 'py']) {
    const r = spawnSync(cand, ['--version'], { encoding: 'utf8' });
    if (r.status === 0) return cand;
  }
  throw new Error('python not found');
}
const pythonBin = detectPython();

function runCmd(bin, args, options = {}) {
  const r = spawnSync(bin, args, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    env: {
      ...process.env,
      COMPOSE_PROJECT_NAME: opts.project,
      HYTCL_PORT: String(opts.hytclPort),
      VERIFY_PORT: String(opts.verifyPort),
      HYSHJT_PORT: String(opts.hyshjtPort),
      SDRLXC_PORT: String(opts.sdrlxcPort),
      MAILPIT_PORT: String(opts.mailpitPort),
      PYTHONUTF8: '1',
      ...(options.env || {}),
    },
    ...(options.input !== undefined ? { input: options.input } : {}),
  });
  if (!options.allowFail && r.status !== 0) {
    throw new Error(`${bin} ${args.join(' ')} failed (exit ${r.status}):\nSTDOUT:\n${r.stdout}\nSTDERR:\n${r.stderr}`);
  }
  return r;
}

function docker(args, options = {}) {
  return runCmd('docker', args, options);
}

function wp(site, wpArgs, options = {}) {
  return docker(['exec', '--user', 'www-data', `${opts.project}-php-${site}-1`, 'wp', ...wpArgs], options).stdout.trim();
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function sha256Buf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function median(values) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? nums[mid] : Number(((nums[mid - 1] + nums[mid]) / 2).toFixed(2));
}

function makeTinyPng() {
  // Valid 1x1 dark green PNG
  return Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de' +
    '0000000c49444154789c6310543b0000009f0047a733552d0000000049454e44ae426082',
    'hex'
  );
}

async function fetchHttp(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { redirect: 'follow', signal: controller.signal });
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, url: res.url, buf, text: buf.toString('utf8'), headers: Object.fromEntries(res.headers.entries()) };
  } finally {
    clearTimeout(timer);
  }
}

async function waitForHttp200(url, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = '';
  while (Date.now() < deadline) {
    try {
      const r = await fetchHttp(url, 5000);
      if (r.status === 200) return r;
      lastErr = `HTTP ${r.status}`;
    } catch (e) {
      lastErr = String(e.message || e);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timed out waiting for 200 on ${url}: ${lastErr}`);
}

const report = {
  generated_at: new Date().toISOString(),
  project: opts.project,
  ports: {
    hytcl: Number(opts.hytclPort),
    verify: Number(opts.verifyPort),
    hyshjt: Number(opts.hyshjtPort),
    sdrlxc: Number(opts.sdrlxcPort),
    mailpit: Number(opts.mailpitPort),
  },
  environment: {},
  checks: [],
};

function recordCheck(id, name, details) {
  console.log(`[PASS] ${id} ${name}`);
  report.checks.push({ id, name, passed: true, details });
}

async function measurePagePerformance(browser, pageSpec, viewport, cacheMode, runs = 3) {
  const samples = [];
  let sharedContext = null;
  if (cacheMode === 'warm') {
    sharedContext = await browser.newContext({ viewport });
    await sharedContext.route('**/*', (route) => {
      const u = new URL(route.request().url());
      return u.hostname === '127.0.0.1' || !['http:', 'https:'].includes(u.protocol)
        ? route.continue() : route.abort();
    });
    // Warmup visit
    const warmPage = await sharedContext.newPage();
    await warmPage.goto(pageSpec.url, { waitUntil: 'networkidle' });
    await warmPage.close();
  }

  try {
    for (let i = 0; i < runs; i++) {
      const ctx = sharedContext || await browser.newContext({ viewport });
      if (!sharedContext) {
        await ctx.route('**/*', (route) => {
          const u = new URL(route.request().url());
          return u.hostname === '127.0.0.1' || !['http:', 'https:'].includes(u.protocol)
            ? route.continue() : route.abort();
        });
      }
      try {
        const page = await ctx.newPage();
        await page.addInitScript(() => {
          window.__p11Perf = { lcp: null, cls: 0, lcpElement: null };
          try {
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                window.__p11Perf.lcp = entry.startTime;
                window.__p11Perf.lcpElement = entry.element ? entry.element.tagName : null;
              }
            }).observe({ type: 'largest-contentful-paint', buffered: true });
          } catch {}
          try {
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                if (!entry.hadRecentInput) window.__p11Perf.cls += entry.value;
              }
            }).observe({ type: 'layout-shift', buffered: true });
          } catch {}
        });

        const resp = await page.goto(pageSpec.url, { waitUntil: 'load' });
        assert.equal(resp.status(), 200, `perf goto ${pageSpec.url}`);
        await page.waitForTimeout(350);

        const metrics = await page.evaluate(() => {
          const nav = performance.getEntriesByType('navigation')[0];
          const res = performance.getEntriesByType('resource');
          const transferBytes = (nav ? (nav.transferSize || 0) : 0) +
            res.reduce((acc, r) => acc + (r.transferSize || 0), 0);
          const imgs = Array.from(document.querySelectorAll('img')).map((img) => ({
            src: img.currentSrc || img.src,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            clientWidth: img.clientWidth,
            clientHeight: img.clientHeight,
          }));
          const largestImg = imgs.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight))[0] || null;
          return {
            ttfb_ms: nav ? Number((nav.responseStart - nav.requestStart).toFixed(2)) : null,
            dcl_ms: nav ? Number(nav.domContentLoadedEventEnd.toFixed(2)) : null,
            load_ms: nav ? Number(nav.loadEventEnd.toFixed(2)) : null,
            lcp_ms: window.__p11Perf.lcp !== null ? Number(window.__p11Perf.lcp.toFixed(2)) : null,
            lcp_element: window.__p11Perf.lcpElement,
            cls: Number(window.__p11Perf.cls.toFixed(4)),
            transfer_bytes: transferBytes,
            resource_count: res.length,
            largest_image: largestImg,
            overflow_px: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
          };
        });
        samples.push(metrics);
        await page.close();
      } finally {
        if (!sharedContext) await ctx.close();
      }
    }
  } finally {
    if (sharedContext) await sharedContext.close();
  }

  return {
    page_id: pageSpec.id,
    url: pageSpec.url,
    viewport: `${viewport.width}x${viewport.height}`,
    cache: cacheMode,
    runs: samples,
    median: {
      ttfb_ms: median(samples.map((s) => s.ttfb_ms)),
      dcl_ms: median(samples.map((s) => s.dcl_ms)),
      load_ms: median(samples.map((s) => s.load_ms)),
      lcp_ms: median(samples.map((s) => s.lcp_ms)),
      cls: median(samples.map((s) => s.cls)),
      transfer_bytes: median(samples.map((s) => s.transfer_bytes)),
      overflow_px: median(samples.map((s) => s.overflow_px)),
    },
  };
}

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const edgeVersion = browser.version();
  let restoreCleanup = null;
  let upgradeImageTag = null;
  let tmpWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hengyuan-p11-work-'));

  try {
    // ------------------------------------------------------------------
    // C1: 三站同制品启动、版本/镜像摘要核对、业务夹具初始化与只读巡检
    // ------------------------------------------------------------------
    console.log('\n--- C1: 环境版本、三站同制品核对与业务夹具 ---');
    const dockerVer = docker(['version', '--format', '{{.Server.Version}}']).stdout.trim();
    const composeVer = docker(['compose', 'version', '--short']).stdout.trim();
    const wpVer = wp('hytcl', ['core', 'version']);
    const phpVer = docker(['exec', `${opts.project}-php-hytcl-1`, 'php', '-r', 'echo PHP_VERSION;']).stdout.trim();
    const mariadbVer = docker(['exec', `${opts.project}-mariadb-1`, 'mariadb', '--version']).stdout.trim();
    const nginxVer = docker(['exec', `${opts.project}-nginx-1`, 'nginx', '-v'], { allowFail: true });
    const nginxVerStr = (nginxVer.stderr || nginxVer.stdout || '').trim();
    const composerVer = docker(['exec', `${opts.project}-php-hytcl-1`, 'composer', '--version']).stdout.trim();
    const groupCoreVer = wp('hytcl', ['plugin', 'get', 'group-core', '--field=version']);
    const polylangVer = wp('hytcl', ['plugin', 'get', 'polylang', '--field=version']);
    const lockSha = sha256File(path.join(repoRoot, 'app', 'composer.lock'));

    const siteImages = {};
    for (const s of ['hytcl', 'verify', 'hyshjt', 'sdrlxc']) {
      const ins = JSON.parse(docker(['container', 'inspect', `${opts.project}-php-${s}-1`]).stdout)[0];
      siteImages[s] = {
        container_id: ins.Id.slice(0, 12),
        image_ref: ins.Config.Image,
        image_id: ins.Image,
      };
    }
    const nginxIns = JSON.parse(docker(['container', 'inspect', `${opts.project}-nginx-1`]).stdout)[0];
    assert.equal(siteImages.hytcl.image_id, siteImages.hyshjt.image_id, 'hytcl & hyshjt share same image');
    assert.equal(siteImages.hytcl.image_id, siteImages.sdrlxc.image_id, 'hytcl & sdrlxc share same image');
    assert.equal(siteImages.hytcl.image_id, siteImages.verify.image_id, 'hytcl & verify share same image');

    report.environment = {
      os: `${os.platform()} ${os.release()} (${os.arch()})`,
      cpu: os.cpus()[0]?.model || 'unknown',
      cpu_cores: os.cpus().length,
      total_mem_gb: Number((os.totalmem() / 1024 / 1024 / 1024).toFixed(1)),
      docker_engine: dockerVer,
      docker_compose: composeVer,
      node: process.version,
      edge: edgeVersion,
      wordpress: wpVer,
      php: phpVer,
      mariadb: mariadbVer,
      nginx: nginxVerStr,
      composer: composerVer,
      group_core: groupCoreVer,
      polylang: polylangVer,
      composer_lock_sha256: lockSha,
      app_image_ref: siteImages.hytcl.image_ref,
      app_image_id: siteImages.hytcl.image_id,
      nginx_image_ref: nginxIns.Config.Image,
      nginx_image_id: nginxIns.Image,
    };

    // 灌入碳材（P06）与三站公共展示（P08）虚构夹具
    docker(['cp', path.join(repoRoot, 'tests/fixtures/p06-carbon.php'), `${opts.project}-php-hytcl-1:/tmp/p06-carbon.php`]);
    const p06FixtureRaw = wp('hytcl', ['eval-file', '/tmp/p06-carbon.php']);
    const p06Fixture = JSON.parse(p06FixtureRaw.slice(p06FixtureRaw.indexOf('{')));

    for (const s of ['hyshjt', 'sdrlxc']) {
      docker(['cp', path.join(repoRoot, 'tests/fixtures/p08-multisite.php'), `${opts.project}-php-${s}-1:/tmp/p08-multisite.php`]);
      wp(s, ['eval-file', '/tmp/p08-multisite.php', s, urls.hytcl]);
    }
    wp('hytcl', ['rewrite', 'flush', '--hard']);
    wp('hyshjt', ['rewrite', 'flush', '--hard']);
    wp('sdrlxc', ['rewrite', 'flush', '--hard']);

    // 核对三站首页 HTTP 200 与独立品牌
    const hytclHome = await fetchHttp(`${urls.hytcl}/`);
    const hyshjtHome = await fetchHttp(`${urls.hyshjt}/`);
    const sdrlxcHome = await fetchHttp(`${urls.sdrlxc}/`);
    assert.equal(hytclHome.status, 200);
    assert.equal(hyshjtHome.status, 200);
    assert.equal(sdrlxcHome.status, 200);
    assert.match(hytclHome.text, /#12543B/i);
    assert.match(hyshjtHome.text, /#134857/i);
    assert.match(sdrlxcHome.text, /#7A3E1D/i);

    recordCheck('C1', '三站同制品启动、版本/镜像摘要核对与业务夹具就绪', {
      shared_app_image_id: siteImages.hytcl.image_id,
      nginx_image_id: nginxIns.Image,
      p06_dual_grade_url: p06Fixture.needleUrl || null,
      brand_colors_verified: { hytcl: '#12543B', hyshjt: '#134857', sdrlxc: '#7A3E1D' },
    });

    // ------------------------------------------------------------------
    // C2: 单站备份、校验与独立新实例恢复演练（V12，实测 RPO & RTO）
    // ------------------------------------------------------------------
    console.log('\n--- C2: 备份、校验与独立新实例恢复演练（RPO/RTO） ---');
    const pubPngBuf = makeTinyPng();
    const pubShaExpected = sha256Buf(pubPngBuf);
    const privText = `P11 fictional private lead payload ${Date.now()}\n`;
    const privShaExpected = sha256Buf(Buffer.from(privText, 'utf8'));

    const localPng = path.join(tmpWorkDir, 'p11-backup-sample.png');
    fs.writeFileSync(localPng, pubPngBuf);
    docker(['cp', localPng, `${opts.project}-php-hytcl-1:/tmp/p11-backup-sample.png`]);
    const attId = wp('hytcl', ['media', 'import', '/tmp/p11-backup-sample.png', '--title=P11 备份测试图片', '--porcelain']);
    const attUrl = wp('hytcl', ['eval', `echo wp_get_attachment_url(${Number(attId)});`]);
    const attRelPath = new URL(attUrl).pathname;
    const sampleSlug = `p11-backup-news-${Date.now()}`;
    const sampleTitle = 'P11 虚构备份核对新闻';
    const postId = wp('hytcl', [
      'post', 'create',
      '--post_type=hg_news',
      '--post_status=publish',
      `--post_title=${sampleTitle}`,
      `--post_name=${sampleSlug}`,
      `--post_content=<p>备份一致性样本</p><img src="${attUrl}" alt="${sampleTitle}" />`,
      '--porcelain',
    ]);
    const samplePath = wp('hytcl', ['eval', `echo parse_url(get_permalink(${Number(postId)}), PHP_URL_PATH);`]);
    docker([
      'exec', '--user', 'www-data', `${opts.project}-php-hytcl-1`,
      'sh', '-lc', `mkdir -p /srv/private/p11-test && printf '%s' '${privText.replace(/'/g, "'\\''")}' > /srv/private/p11-test/sample.txt`,
    ]);

    // 执行备份并计时
    const backupDir = path.join(tmpWorkDir, 'backup-hytcl');
    const backupStart = Date.now();
    runCmd(pythonBin, ['ops/site-backup.py', 'backup', 'hytcl', '--project', opts.project, '--out', backupDir]);
    const backupElapsedS = Number(((Date.now() - backupStart) / 1000).toFixed(2));

    // 校验 SHA256SUMS 四份制品
    const sumsLines = fs.readFileSync(path.join(backupDir, 'SHA256SUMS'), 'utf8').trim().split(/\r?\n/);
    const backupArtifacts = {};
    for (const line of sumsLines) {
      const m = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/);
      assert.ok(m, `valid SHA256SUMS line: ${line}`);
      const actual = sha256File(path.join(backupDir, m[2]));
      assert.equal(actual, m[1], `SHA-256 mismatch for ${m[2]}`);
      backupArtifacts[m[2]] = actual;
    }

    // 运行只读巡检汇总三站状态与最近备份（归档到 evidence）
    const fleetJsonPath = path.join(evidenceDir, 'fleet-status.json');
    const fleetOut = runCmd(pythonBin, [
      'ops/fleet-status.py',
      '--project', opts.project,
      '--port', `hytcl=${opts.hytclPort}`,
      '--port', `hyshjt=${opts.hyshjtPort}`,
      '--port', `sdrlxc=${opts.sdrlxcPort}`,
      '--backup-dir', tmpWorkDir,
      '--json-out', fleetJsonPath,
    ]);
    fs.writeFileSync(path.join(evidenceDir, 'fleet-status.txt'), fleetOut.stdout, 'utf8');

    // 执行独立恢复并精确计时 RTO
    const rtoStart = Date.now();
    const restoreRes = runCmd(pythonBin, ['ops/site-backup.py', 'restore', backupDir]);
    const projMatch = restoreRes.stdout.match(/^project=(.+)$/m);
    const compMatch = restoreRes.stdout.match(/^compose=(.+)$/m);
    assert.ok(projMatch && compMatch, `unexpected restore stdout:\n${restoreRes.stdout}`);
    const restoreStateDir = path.dirname(compMatch[1].trim());
    const restoredJsonPath = path.join(restoreStateDir, 'restored.json');
    assert.ok(fs.existsSync(restoredJsonPath), `restored.json exists at ${restoredJsonPath}`);
    const restoredInfo = JSON.parse(fs.readFileSync(restoredJsonPath, 'utf8'));
    restoreCleanup = { project: restoredInfo.project, composeFile: path.join(restoreStateDir, 'compose.json') };
    const restoredOrigin = restoredInfo.origin;
    await waitForHttp200(`${restoredOrigin}/`, 30000);
    const rtoSeconds = Number(((Date.now() - rtoStart) / 1000).toFixed(2));

    // 核对恢复实例数据、公开卷与私密卷 SHA-256、私密直连 404 及表单可用
    const restoredPost = await fetchHttp(`${restoredOrigin}${samplePath}`);
    assert.equal(restoredPost.status, 200, `restored news page 200: ${restoredOrigin}${samplePath}`);
    assert.match(restoredPost.text, new RegExp(sampleTitle));

    const restoredImg = await fetchHttp(`${restoredOrigin}${attRelPath}`);
    assert.equal(restoredImg.status, 200, 'restored public PNG 200');
    assert.equal(sha256Buf(restoredImg.buf), pubShaExpected, 'restored public PNG SHA-256 matches');

    const restoredPhp = `${restoredInfo.project}-php-hytcl-1`;
    const restoredPrivSha = docker([
      'exec', '--user', 'www-data', restoredPhp,
      'sha256sum', '/srv/private/p11-test/sample.txt',
    ]).stdout.trim().split(/\s+/)[0];
    assert.equal(restoredPrivSha, privShaExpected, 'restored private file SHA-256 matches');

    const privDirect = await fetchHttp(`${restoredOrigin}/app/uploads/p11-test/sample.txt`);
    assert.equal(privDirect.status, 404, 'private file not exposed publicly');

    // 在恢复实例通过真实浏览器打开 /contact/ 提交询价表单并核对回执编号
    let restoredReceipt = '';
    const formCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    try {
      const fpage = await formCtx.newPage();
      const resp = await fpage.goto(`${restoredOrigin}/contact/`, { waitUntil: 'networkidle' });
      assert.equal(resp.status(), 200, 'restored /contact/ HTTP 200');
      await fpage.waitForFunction(() => {
        const el = document.querySelector('input[name="idem_key"]');
        return el && el.value && el.value.length > 8;
      }, { timeout: 10000 });
      await fpage.waitForTimeout(2200);
      await fpage.locator('form.js-group-lead-form input[name="contact_name"]').first().fill('P11 恢复站测试访客');
      await fpage.locator('form.js-group-lead-form input[name="contact_info"]').first().fill('p11-restore@example.test');
      await fpage.locator('form.js-group-lead-form textarea[name="message"]').first().fill('验证独立恢复实例询价表单写入可用');
      await fpage.locator('form.js-group-lead-form input[name="consent"]').first().check();
      await Promise.all([
        fpage.waitForLoadState('networkidle'),
        fpage.locator('form.js-group-lead-form button[type="submit"]').first().click(),
      ]);
      const receiptEl = fpage.locator('.lead-form__notice--ok code').first();
      assert.equal(await receiptEl.isVisible(), true, 'restored form submit should display .lead-form__notice--ok code');
      restoredReceipt = (await receiptEl.innerText()).trim();
      assert.ok(restoredReceipt.length >= 6, `valid receipt code: ${restoredReceipt}`);
    } finally {
      await formCtx.close();
    }

    // 核对源站与旁站稳定
    assert.equal((await fetchHttp(`${urls.hytcl}${samplePath}`)).status, 200);
    assert.equal((await fetchHttp(`${urls.hyshjt}/`)).status, 200);
    assert.equal((await fetchHttp(`${urls.sdrlxc}/`)).status, 200);

    // 清理独立恢复实例（显式指定 -p 避免受 COMPOSE_PROJECT_NAME 影响）
    docker(['compose', '-p', restoredInfo.project, '-f', path.join(restoreStateDir, 'compose.json'), 'down', '-v', '--remove-orphans']);
    restoreCleanup = null;

    recordCheck('C2', '单站备份、校验与独立恢复演练（RPO/RTO 实测）', {
      source_site: 'hytcl',
      sample_post_id: Number(postId),
      sample_slug: sampleSlug,
      public_file_sha256: pubShaExpected,
      private_file_sha256: privShaExpected,
      backup_elapsed_s: backupElapsedS,
      backup_artifacts_sha256: backupArtifacts,
      restore_project: restoredInfo.project,
      restore_url: restoredOrigin,
      rto_seconds: rtoSeconds,
      rpo_note: '静默业务写入窗口下单站 InnoDB 一致性逻辑导出 + 两卷顺序归档，实测 RPO = 0；若用于持续写入场景，RPO 上限等于定时备份周期。',
      restored_form_receipt: restoredReceipt,
      restored_instance_cleaned: true,
    });

    // ------------------------------------------------------------------
    // C3: 单站应用版本升级与回退演练（V12，记录版本号、镜像摘要与旁站零影响）
    // ------------------------------------------------------------------
    console.log('\n--- C3: 单站应用版本升级与回退演练 ---');
    const baselineRef = siteImages.hytcl.image_ref;
    const baselineId = siteImages.hytcl.image_id;
    const hyshjtBeforeId = siteImages.hyshjt.container_id;
    const sdrlxcBeforeId = siteImages.sdrlxc.container_id;

    upgradeImageTag = `${opts.project}-portal-app:p11-upgrade`;
    const upgBuildDir = path.join(tmpWorkDir, 'upgrade-build');
    fs.mkdirSync(upgBuildDir, { recursive: true });
    fs.writeFileSync(
      path.join(upgBuildDir, 'Dockerfile'),
      [
        `FROM ${baselineRef}`,
        `RUN php -r 'foreach (["/srv/packages/group-core/group-core.php", "/srv/app/web/app/plugins/group-core/group-core.php"] as $f) { if (file_exists($f)) { $c = file_get_contents($f); $c = preg_replace("/Version:\\s*0\\.4\\.0/", "Version:           0.4.1-p11upgrade", $c); $c = str_replace("define(\x27GROUP_CORE_VERSION\x27, \x270.4.0\x27)", "define(\x27GROUP_CORE_VERSION\x27, \x270.4.1-p11upgrade\x27)", $c); file_put_contents($f, $c); } }'`,
      ].join('\n') + '\n',
      'utf8'
    );
    docker(['build', '-t', upgradeImageTag, upgBuildDir]);
    const upgradeImageId = docker(['image', 'inspect', '--format', '{{.Id}}', upgradeImageTag]).stdout.trim();

    const overrideFile = path.join(tmpWorkDir, 'upgrade-override.yml');
    fs.writeFileSync(
      overrideFile,
      `services:\n  php-hytcl:\n    image: ${upgradeImageTag}\n`,
      'utf8'
    );

    const upgStart = Date.now();
    docker([
      'compose', '-p', opts.project, '--project-directory', 'deploy',
      '-f', 'deploy/docker-compose.yml', '-f', overrideFile,
      'up', '-d', '--no-deps', 'php-hytcl',
    ]);
    docker(['exec', `${opts.project}-nginx-1`, 'nginx', '-s', 'reload']);
    await waitForHttp200(`${urls.hytcl}/`, 30000);
    const upgElapsedS = Number(((Date.now() - upgStart) / 1000).toFixed(2));

    const hytclUpgVer = wp('hytcl', ['plugin', 'get', 'group-core', '--field=version']);
    const hytclUpgIns = JSON.parse(docker(['container', 'inspect', `${opts.project}-php-hytcl-1`]).stdout)[0];
    assert.equal(hytclUpgVer, '0.4.1-p11upgrade', 'hytcl upgraded to 0.4.1-p11upgrade');
    assert.equal(hytclUpgIns.Image, upgradeImageId, 'hytcl running upgrade image digest');

    // 验证旁站完全不受影响（版本、镜像与容器 ID 均未变）
    const hyshjtDuringVer = wp('hyshjt', ['plugin', 'get', 'group-core', '--field=version']);
    const sdrlxcDuringVer = wp('sdrlxc', ['plugin', 'get', 'group-core', '--field=version']);
    const hyshjtDuringIns = JSON.parse(docker(['container', 'inspect', `${opts.project}-php-hyshjt-1`]).stdout)[0];
    const sdrlxcDuringIns = JSON.parse(docker(['container', 'inspect', `${opts.project}-php-sdrlxc-1`]).stdout)[0];
    assert.equal(hyshjtDuringVer, groupCoreVer);
    assert.equal(sdrlxcDuringVer, groupCoreVer);
    assert.equal(hyshjtDuringIns.Id.slice(0, 12), hyshjtBeforeId);
    assert.equal(sdrlxcDuringIns.Id.slice(0, 12), sdrlxcBeforeId);
    assert.equal((await fetchHttp(`${urls.hyshjt}/`)).status, 200);
    assert.equal((await fetchHttp(`${urls.sdrlxc}/`)).status, 200);
    assert.equal((await fetchHttp(`${urls.hytcl}${samplePath}`)).status, 200);

    // 执行单站回退
    const rbStart = Date.now();
    docker([
      'compose', '-p', opts.project, '--project-directory', 'deploy',
      '-f', 'deploy/docker-compose.yml',
      'up', '-d', '--no-deps', '--force-recreate', 'php-hytcl',
    ]);
    docker(['exec', `${opts.project}-nginx-1`, 'nginx', '-s', 'reload']);
    await waitForHttp200(`${urls.hytcl}/`, 30000);
    const rbElapsedS = Number(((Date.now() - rbStart) / 1000).toFixed(2));

    const hytclRbVer = wp('hytcl', ['plugin', 'get', 'group-core', '--field=version']);
    const hytclRbIns = JSON.parse(docker(['container', 'inspect', `${opts.project}-php-hytcl-1`]).stdout)[0];
    assert.equal(hytclRbVer, groupCoreVer, 'hytcl rolled back to baseline version');
    assert.equal(hytclRbIns.Image, baselineId, 'hytcl rolled back to baseline image digest');
    assert.equal((await fetchHttp(`${urls.hytcl}${samplePath}`)).status, 200);
    assert.equal((await fetchHttp(`${urls.hyshjt}/`)).status, 200);
    assert.equal((await fetchHttp(`${urls.sdrlxc}/`)).status, 200);

    docker(['rmi', upgradeImageTag], { allowFail: true });
    upgradeImageTag = null;

    recordCheck('C3', '单站应用版本升级与回退演练（旁站零影响）', {
      pilot_site: 'hytcl',
      baseline_version: groupCoreVer,
      baseline_image_ref: baselineRef,
      baseline_image_id: baselineId,
      upgrade_version: hytclUpgVer,
      upgrade_image_id: upgradeImageId,
      upgrade_elapsed_s: upgElapsedS,
      rollback_version: hytclRbVer,
      rollback_image_id: hytclRbIns.Image,
      rollback_elapsed_s: rbElapsedS,
      peer_sites_unchanged: {
        hyshjt: { version: hyshjtDuringVer, container_id: hyshjtBeforeId },
        sdrlxc: { version: sdrlxcDuringVer, container_id: sdrlxcBeforeId },
      },
      irreversible_change_policy: '纯代码/兼容结构升级可直接切回基线镜像秒级回退；若涉及不可逆数据库结构或数据迁移，升级前必须先执行 ops/backup.sh 生成校验备份包，回退时通过 ops/restore.sh 从升级前备份恢复。',
    });

    // ------------------------------------------------------------------
    // C4: 关键页面性能测量（10-verification.md 口径）与双端截图
    // ------------------------------------------------------------------
    console.log('\n--- C4: 关键页面性能测量（3次原始值与中位数）与双端截图 ---');
    // 定位碳材双牌号产品详情 URL
    const detailUrl = p06Fixture.needleUrl || `${urls.hytcl}/products/p06-needle-coke/`;
    const detailCheck = await fetchHttp(detailUrl);
    assert.equal(detailCheck.status, 200, `carbon detail page 200: ${detailUrl}`);

    const pagesToMeasure = [
      { id: 'hytcl_home', label: '碳材首页', url: `${urls.hytcl}/` },
      { id: 'hytcl_finder', label: '碳材产品查找', url: `${urls.hytcl}/products/` },
      { id: 'hytcl_detail', label: '碳材产品详情（双牌号）', url: detailUrl },
      { id: 'hyshjt_home', label: '集团首页', url: `${urls.hyshjt}/` },
      { id: 'sdrlxc_home', label: '瑞来首页', url: `${urls.sdrlxc}/` },
    ];

    const viewports = [
      { key: 'desktop', width: 1440, height: 900 },
      { key: 'mobile', width: 390, height: 844 },
    ];

    const perfResults = [];
    for (const pg of pagesToMeasure) {
      for (const vp of viewports) {
        for (const cacheMode of ['cold', 'warm']) {
          const m = await measurePagePerformance(browser, pg, { width: vp.width, height: vp.height }, cacheMode, 3);
          perfResults.push(m);
          if (pg.id.endsWith('_home')) {
            if (m.median.lcp_ms !== null) {
              assert.ok(m.median.lcp_ms <= 2000, `${pg.id} ${vp.key} ${cacheMode} median LCP ${m.median.lcp_ms}ms <= 2000ms`);
            }
            assert.ok(m.median.cls <= 0.1, `${pg.id} ${vp.key} ${cacheMode} median CLS ${m.median.cls} <= 0.1`);
          }
          assert.ok(m.median.overflow_px <= 1, `${pg.id} ${vp.key} ${cacheMode} overflow ${m.median.overflow_px}px <= 1px`);
        }
      }
    }

    // 脚本交互延迟参考采样（碳材产品详情手机端牌号切换 3 次，非真实用户 P75）
    const interactionSamples = [];
    const intCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const page = await intCtx.newPage();
      await page.goto(detailUrl, { waitUntil: 'load' });
      const gradeBtns = page.locator('[data-grade-tab], .grade-tab, button[aria-controls*="grade"]');
      const btnCount = await gradeBtns.count();
      if (btnCount >= 2) {
        for (let i = 0; i < 3; i++) {
          const targetIdx = i % 2 === 0 ? 1 : 0;
          const ms = await page.evaluate(async (idx) => {
            const btns = document.querySelectorAll('[data-grade-tab], .grade-tab, button[aria-controls*="grade"]');
            const t0 = performance.now();
            btns[idx].click();
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            return Number((performance.now() - t0).toFixed(2));
          }, targetIdx);
          interactionSamples.push(ms);
        }
      }
    } finally {
      await intCtx.close();
    }

    // 截取关键页面双端截图
    const shotPlan = [
      { file: 'hytcl-home-desktop-1440.png', url: `${urls.hytcl}/`, viewport: { width: 1440, height: 900 } },
      { file: 'hytcl-home-mobile-390.png', url: `${urls.hytcl}/`, viewport: { width: 390, height: 844 } },
      { file: 'hytcl-finder-desktop-1440.png', url: `${urls.hytcl}/products/`, viewport: { width: 1440, height: 900 } },
      { file: 'hytcl-finder-mobile-390.png', url: `${urls.hytcl}/products/`, viewport: { width: 390, height: 844 } },
      { file: 'hytcl-detail-desktop-1440.png', url: detailUrl, viewport: { width: 1440, height: 900 } },
      { file: 'hytcl-detail-mobile-390.png', url: detailUrl, viewport: { width: 390, height: 844 } },
      { file: 'hyshjt-home-desktop-1440.png', url: `${urls.hyshjt}/`, viewport: { width: 1440, height: 900 } },
      { file: 'sdrlxc-home-desktop-1440.png', url: `${urls.sdrlxc}/`, viewport: { width: 1440, height: 900 } },
    ];
    for (const shot of shotPlan) {
      const ctx = await browser.newContext({ viewport: shot.viewport });
      try {
        const page = await ctx.newPage();
        await page.goto(shot.url, { waitUntil: 'networkidle' });
        await page.waitForTimeout(250);
        await page.screenshot({ path: path.join(evidenceDir, shot.file), fullPage: true });
      } finally {
        await ctx.close();
      }
    }

    const perfPayload = {
      generated_at: new Date().toISOString(),
      methodology: {
        tool: `Playwright (${edgeVersion}, headless)`,
        network: '本机回环 127.0.0.1（无人工节流）',
        viewports: ['1440x900 (desktop)', '390x844 (mobile)'],
        cache_modes: ['cold (每轮新建 BrowserContext)', 'warm (同 BrowserContext 预热后复访)'],
        runs_per_condition: 3,
        targets: { home_lcp_target_ms: 2000, home_lcp_baseline_ms: 2500, cls_target: 0.1 },
        caveat: '本记录为固定本地虚构数据与本机回环环境下的实验室诊断，不能等同真实用户的第 75 百分位（P75）字段数据。',
      },
      environment: report.environment,
      pages: perfResults,
      interaction_lab_reference: {
        action: '碳材产品详情 390px 牌号切换（3 次脚本点击至双帧渲染完成）',
        runs_ms: interactionSamples,
        median_ms: median(interactionSamples),
      },
    };
    fs.writeFileSync(path.join(evidenceDir, 'performance.json'), JSON.stringify(perfPayload, null, 2) + '\n', 'utf8');

    recordCheck('C4', '关键页面性能测量（3次原始结果与中位数）与 8 张双端截图', {
      measured_conditions: perfResults.length,
      home_lcp_median_range_ms: [
        Math.min(...perfResults.filter((p) => p.page_id.endsWith('_home') && p.median.lcp_ms !== null).map((p) => p.median.lcp_ms)),
        Math.max(...perfResults.filter((p) => p.page_id.endsWith('_home') && p.median.lcp_ms !== null).map((p) => p.median.lcp_ms)),
      ],
      max_median_cls: Math.max(...perfResults.map((p) => p.median.cls)),
      interaction_median_ms: median(interactionSamples),
      screenshots: shotPlan.map((s) => s.file),
    });

    report.overall_passed = true;
    fs.writeFileSync(path.join(evidenceDir, 'summary.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    console.log(`\nP11 integration & delivery suite PASSED. Report: ${path.join(evidenceDir, 'summary.json')}`);
  } finally {
    await browser.close();
    if (restoreCleanup && fs.existsSync(restoreCleanup.composeFile)) {
      docker(['compose', '-p', restoreCleanup.project, '-f', restoreCleanup.composeFile, 'down', '-v', '--remove-orphans'], { allowFail: true });
    }
    if (upgradeImageTag) {
      docker(['rmi', upgradeImageTag], { allowFail: true });
    }
    fs.rmSync(tmpWorkDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\nP11 integration & delivery suite FAILED:', err);
  process.exitCode = 1;
});
