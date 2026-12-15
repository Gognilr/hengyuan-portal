import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PortalPage } from '../../src/components/site/PortalPage'
import { planLayout } from '../../src/lib/design/registry'
import { resolveMotion } from '../../src/lib/motion/options'
import { lookupEffect, motionRegistry, type MotionDefinition, type MotionPaint } from '../../src/lib/motion/registry'

test('T06-1 · SSR first frame keeps approved copy and destination regardless of motion', () => {
  for (const theme of ['enterprise-navy', 'industrial-blue-dark', 'modern-chemical', 'editorial-gallery']) {
    for (const motion of ['off', 'reveal', 'strata', 'ribbon']) {
      const html = renderToStaticMarkup(React.createElement(PortalPage, {
        lang: 'en', site: { designVersion: 'v1', themeVersion: 1, theme, name: 'Fixture', home: '/sites/fixture' },
        page: { pageRole: 'home', title: 'Home', layout: [{ type: 'intro', key: 'lead', title: 'Stay readable', motion }] },
        bindings: { lead: { action: { label: 'Open', href: '/sites/fixture/info' } } },
      }))
      assert.match(html, /Stay readable.*href="\/sites\/fixture\/info"/)
      assert.equal(html.includes('data-playback="still"'), motion !== 'off')
      assert.equal(html.includes('<canvas'), motion !== 'off')
      assert.doesNotMatch(html, /<script|type="range"/)
    }
  }
})

test('T06-2/3 · silent off, default reduction, native version and parameter boundaries', () => {
  for (const value of ['off', undefined, null, { key: 'off' }, { key: 'ribbon', version: 1, intensity: 0 }]) {
    assert.deepEqual(resolveMotion(value), { motion: null })
  }
  assert.equal(resolveMotion('reveal').motion?.mobile, 'reduce')
  assert.equal(resolveMotion('ribbon').motion?.periodMs, 12000)
  assert.equal(resolveMotion({ key: 'ribbon', version: 1, mobile: 'off' }).motion?.mobile, 'off')
  for (const delta of [{ key: 'unknown' }, { version: 2 }, { mobile: 'any' },
    { periodMs: 499 }, { periodMs: 30001 }, { intensity: NaN }, { intensity: 1.1 }]) {
    const result = resolveMotion({ key: 'ribbon', version: 1, ...delta })
    assert.equal(result.motion, null)
    assert.ok(result.issue)
  }
})

// Trace drawing commands, not pixels or browser resource accounting. Real canvas/RAF needs the final browser run.
function frame(fraction: number, trace: unknown[]): MotionPaint {
  const canvas = new Proxy({} as CanvasRenderingContext2D, {
    get(_target, key) { return (...args: number[]) => {
      assert.ok(args.every(Number.isFinite))
      trace.push([key, ...args])
    } },
    set(_target, key, value) { trace.push([key, value]); return true },
  })
  return { canvas, frame: fraction, width: 350, height: 72, intensity: .75, ink: '#111B24', accent: '#A7DBED' }
}

for (const [key, entry] of Object.entries(motionRegistry)) {
  test('T06-2/4 · ' + key + ' paints deterministic start, middle and end across fresh mounts', async () => {
    const mount = await entry.load()
    let baseline: unknown[][] | undefined
    for (let i = 0; i < 20; i++) {
      const effect = mount()
      const frames = [0, .5, 1].map(fraction => {
        const trace: unknown[] = []
        effect.paint(frame(fraction, trace))
        assert.ok(trace.length > 0)
        return trace
      })
      assert.notDeepEqual(frames[0], frames[1])
      if (baseline) assert.deepEqual(frames, baseline)
      baseline = frames
      effect.dispose()
    }
  })
}

test('T06-5 · a temporary local registration does not leak into production or mutate stored fields', async () => {
  let disposed = 0
  const fixture: MotionDefinition = { ...motionRegistry.reveal, version: 2,
    load: async () => () => ({ paint() {}, dispose() { disposed++ } }) }
  const extra = lookupEffect('test-only', 2, { ...motionRegistry, 'test-only': fixture })
  assert.ok(extra)
  const mount = await extra.load()
  mount().dispose()
  assert.equal(disposed, 1)
  assert.equal(lookupEffect('test-only', 2), undefined)
  assert.equal(lookupEffect('constructor', 1), undefined)
  const layout = [{ type: 'intro', key: 'lead', title: 'Title', motion: { key: 'test-only', version: 2 } }]
  const result = planLayout({ pageRole: 'home', layout, legacy: true })
  assert.equal(result.blocks[0].motion, null)
  assert.ok(result.issues.some(row => row.code === 'INVALID_MOTION' && row.severity === 'warning'))
  assert.equal(layout[0].motion.key, 'test-only')
})
