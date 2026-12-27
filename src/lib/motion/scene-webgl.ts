import type { MotionDriver } from './playback'
import type { SceneAdapter } from './scenes'

/** Each session gets a fresh context, including after a device policy change.
 * Aborting during a model import or upload must also free the provisional context. */
export async function openWebGL(
  host: HTMLElement, adapter: SceneAdapter, signal: AbortSignal, fail: () => void,
): Promise<MotionDriver> {
  signal.throwIfAborted()
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true, powerPreference: 'low-power' })
  if (!gl) throw new Error('WebGL2 unavailable')
  canvas.addEventListener('webglcontextlost', fail, { signal })
  const lose = gl.getExtension('WEBGL_lose_context')
  let released = false
  let model: { dispose(): void } | undefined
  function dispose() {
    if (released) return
    released = true
    try { model?.dispose() } finally {
      canvas.remove()
      canvas.width = canvas.height = 0
      lose?.loseContext()
    }
  }
  signal.addEventListener('abort', dispose, { once: true })
  host.append(canvas)
  const module = await adapter.load()
  signal.throwIfAborted()
  const renderer = await module.mount(gl, signal)
  if (signal.aborted) {
    renderer.dispose()
    signal.throwIfAborted()
  }
  model = renderer
  return {
    resize({ width, height, scale }) {
      const w = Math.max(1, Math.round(width * scale))
      const h = Math.max(1, Math.round(height * scale))
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    },
    draw(fraction, intensity) {
      return renderer.draw(fraction, intensity) && !gl.isContextLost() && gl.getError() === gl.NO_ERROR
    },
    dispose,
  }
}
