import type { Effect } from './registry'

/** Abstract cross-section, never a measurement or a replacement for a product photograph. */
export function mount(): Effect {
  return {
    paint({ canvas: c, width, height, frame, intensity, ink, accent }) {
      const spread = Math.sin(frame * Math.PI) * intensity
      const offset = (1 - frame) ** 2
      for (let i = 4; i >= 0; i--) {
        const y = height * (.5 + (i - 2) * (.1 + .06 * spread))
        const shift = width * .055 * (i - 2) * offset * intensity
        c.fillStyle = i === 2 ? accent : ink
        c.globalAlpha = .95 - i * .1
        c.beginPath()
        c.moveTo(width * .18 + shift, y)
        c.lineTo(width * .30 + shift, y - height * .09)
        c.lineTo(width * .82 + shift, y - height * .09)
        c.lineTo(width * .70 + shift, y)
        c.closePath()
        c.fill()
      }
    },
    dispose() {},
  }
}
