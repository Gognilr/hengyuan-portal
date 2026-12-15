import type { Effect } from './registry'

/** Identical first and last phases. No imagery, external fonts or synthetic business data. */
export function mount(): Effect {
  return {
    paint({ canvas: c, width, height, frame, intensity, ink, accent }) {
      const phase = frame * Math.PI * 2
      for (let i = 0; i < 15; i++) {
        const y = (i - 7) / 14
        const wave = Math.sin(phase + y * 2) * intensity
        const lift = Math.cos(phase + y) * intensity
        c.beginPath()
        c.moveTo(0, height * (.5 + .55 * y))
        c.bezierCurveTo(width * .39, height * (.25 + y * .4 + wave * .26),
          width * .60, height * (.8 + y * .44 + lift * .25), width, height * (.5 + .64 * y))
        c.globalAlpha = 1 - Math.abs(y) * 1.3
        c.strokeStyle = i % 3 ? ink : accent
        c.lineWidth = i === 7 ? 2 : 1
        c.stroke()
      }
    },
    dispose() {},
  }
}
