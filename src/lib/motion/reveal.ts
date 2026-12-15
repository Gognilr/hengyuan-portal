import type { Effect } from './registry'

/** Draw a progressively offset section index. The actual labels and links never move. */
export function mount(): Effect {
  return {
    paint({ canvas: c, width, height, frame, intensity, ink, accent }) {
      const progress = 1 - (1 - frame) ** 3
      for (let i = 0; i < 4; i++) {
        const y = (i + 1) * height / 5
        const x = i * width * .075 + (1 - progress) * (3 - i) * 4 * intensity
        c.fillStyle = i === 0 ? accent : ink
        c.globalAlpha = 1 - i * .16
        c.fillRect(x, y - 1, width - x, 1)
        c.fillRect(x, y - 3, width * .08, 5)
      }
    },
    dispose() {}, // No retained resources. The stage owns the canvas and observer.
  }
}
