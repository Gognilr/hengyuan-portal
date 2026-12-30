// Local HTTPS acceptance. Use a hardware-enabled Chrome / Edge executable
// (CHROMIUM_PATH), Playwright and pngjs. A software renderer alone cannot pass.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { PNG } = require('pngjs')

const home = 'https://127.0.0.1:3443/sites/hytcl'
const root = '.hy-display-structure'
const results = []
const waitForLayer = (page, name) => page.locator(root + '[data-layer="' + name + '"]').waitFor()

function difference(a, b) {
  assert.equal(a.data.length, b.data.length)
  let changed = 0
  for (let i = 2; i < a.data.length; i += 4) {
    if (Math.abs(a.data[i] - b.data[i]) >= 6) changed++
  }
  return changed
}

async function compare(page, label, moving = true) {
  const box = await page.locator(root).boundingBox()
  assert.ok(box && box.y >= 0, label)
  // Omit the navigation, playback controls and the product link.
  const clip = { x: box.x + box.width * .17, y: box.y + box.height * .18,
    width: box.width * .65, height: box.height * .48 }
  const read = async () => PNG.sync.read(await page.screenshot({ clip }))
  const first = await read()
  let changed = 0
  for (const interval of [510, 620]) {
    await page.waitForTimeout(interval)
    changed = Math.max(changed, difference(first, await read()))
  }
  const pixels = first.width * first.height
  results.push({ label, changed, pixels })
  assert.ok(moving ? changed > pixels * .01 : changed === 0, label + ' changed ' + changed + '/' + pixels)
}

async function exercise(browser, reduced) {
  const context = await browser.newContext({
    viewport: reduced ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    reducedMotion: reduced ? 'reduce' : 'no-preference'
  })
  try {
    const page = await context.newPage()
    // Observe the real worker messages without changing the frame inputs.
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage
      window.scene = { frames: [], drawn: 0, workers: 0 }
      Worker.prototype.postMessage = function (msg, ...args) {
        if (msg?.init && msg.canvas && msg.image && Array.isArray(msg.frame)) {
          window.scene.workers++
          this.addEventListener('message', event => {
            if (event.data === 'drawn') window.scene.drawn++
          })
        }
        if (Array.isArray(msg?.frame)) window.scene.frames.push(msg.frame)
        return send.call(this, msg, ...args)
      }
    })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(9000)
    const open = async () => {
      const response = await page.goto(home)
      assert.equal(response.status(), 200)
      await page.evaluate(() => document.fonts.ready)
    }
    await open()
    await waitForLayer(page, 'webgl')
    await page.waitForFunction(() => window.scene.drawn > 5)
    await compare(page, reduced ? 'WebGL autoplay with reduced preference' : 'WebGL autoplay')
    const canvas = await page.locator(root + ' canvas').elementHandle()
    const dimensions = page.viewportSize()
    await page.mouse.move(dimensions.width * .86, dimensions.height * .46)
    await page.waitForFunction(() => window.scene.frames.at(-1)?.[1] > .76)
    await page.mouse.move(dimensions.width * .14, dimensions.height * .38)
    await page.waitForFunction(() => window.scene.frames.at(-1)?.[1] < .24)
    await page.evaluate(() => window.scrollTo(0, 165))
    await page.waitForFunction(() => window.scene.frames.at(-1)?.[3] > .025)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForFunction(() => window.scene.frames.at(-1)?.[3] === 0)
    await page.getByRole('button', { name: '暂停动效' }).click()
    await page.emulateMedia({ reducedMotion: reduced ? 'no-preference' : 'reduce' })
    await page.getByRole('button', { name: '播放动效' }).waitFor()
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForFunction(() => window.scene.drawn === window.scene.frames.length - 1)
    const frozen = await page.evaluate(() => window.scene.frames.at(-1)[0])
    await compare(page, 'manual pause survives preference change', false)
    assert.equal(await page.evaluate(() => window.scene.frames.at(-1)[0]), frozen)
    await page.getByRole('button', { name: '播放动效' }).click()
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForFunction(last => window.scene.frames.at(-1)?.[0] > last, frozen)
    await waitForLayer(page, 'webgl')
    await compare(page, 'resume')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await waitForLayer(page, 'webgl')
    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 2))
    await page.waitForFunction(s => document.querySelector(s).getBoundingClientRect().bottom < 0, root)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForFunction(s => document.querySelector(s).getBoundingClientRect().top >= 0, root)
    await compare(page, 'return from below fold')
    assert.equal(await page.locator(root + ' canvas').count(), 1)
    assert.ok(await canvas.evaluate(node => node.isConnected))
    const trace = await page.evaluate(() => {
      const { frames, workers, drawn } = window.scene
      return { workers, drawn, minX: Math.min(...frames.map(f => f[1])),
        maxX: Math.max(...frames.map(f => f[1])), dolly: Math.max(...frames.map(f => f[3])) }
    })
    assert.equal(trace.workers, 1)
    results.push({ label: 'continuous camera, pointer and dolly', reduced, ...trace })
    if (reduced) {
      await page.goto(home + '/products')
      await page.goBack()
      await waitForLayer(page, 'webgl')
      await compare(page, 'history return')
      // A missing compatibility texture must not affect a working GPU.
      await page.route('**/industry/c2.webp', route => route.abort())
      await open()
      await waitForLayer(page, 'webgl')
      await compare(page, 'WebGL independent of compatibility textures')
      await page.getByRole('button', { name: '暂停动效' }).click()
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.waitForFunction(() => window.scene.drawn === window.scene.frames.length - 1)
      await compare(page, 'paused WebGL', false)
    }
    assert.deepEqual(errors, [])
  } finally { await context.close() }
}

async function main() {
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })
  try {
    await exercise(browser, true)
    await exercise(browser, false)
  } finally {
    await browser.close()
    console.log(JSON.stringify(results, null, 2))
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
