import type { MotionConfig } from './options'

export type MotionState = 'still' | 'playing' | 'paused' | 'ended'
export type MotionControls = { play(): void; pause(): void; seek(fraction: number): void }
export type MotionViewport = {
  width?: number
  fallback?: 'none' | 'weak' | 'reduced' | 'waiting'
  speed?: 1 | 0.5
}
type Settings = MotionViewport & Pick<MotionConfig, 'periodMs' | 'intensity' | 'mobile'>
type Size = { width: number; height: number; scale: number }
export type MotionDriver = {
  resize(size: Size): void
  /** Return true only after drawing a usable frame. The poster stays in place until then. */
  draw(fraction: number, intensity: number): boolean
  video?: HTMLVideoElement
  dispose(): void
}
export type MotionSource = {
  devices: readonly ('desktop' | 'mobile')[]
  loops: boolean
  onSelection?(element: HTMLElement, select: () => void): (() => void) | undefined
  open(signal: AbortSignal, fail: () => void): Promise<MotionDriver>
}
export type Playback = MotionControls & { update(settings: Settings): void; dispose(): void }
type Network = EventTarget & { saveData?: boolean; effectiveType?: string }

const firstFrameMs = 2000
const low = (value?: number) => value !== undefined && value > 0 && value <= 2

/** The same clock owns the public strip, design timeline and optional scene.
 * Manual intent/position survive a suspended driver. No driver owns a RAF loop. */
export function attachPlayback(
  element: HTMLElement, source: MotionSource, report: (fraction: number, state: MotionState) => void,
): Playback | undefined {
  if (typeof IntersectionObserver === 'undefined' || typeof ResizeObserver === 'undefined' ||
      typeof AbortController === 'undefined' ||
      !window.matchMedia || !window.requestAnimationFrame || !window.cancelAnimationFrame) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const small = window.matchMedia('(max-width: 767px)')
  if (!reduced.addEventListener || !small.addEventListener) return
  const hardware = navigator as Navigator & { deviceMemory?: number; connection?: Network }
  const connection = hardware.connection
  let options: Settings | undefined
  let disposed = false, failed = false, inView = false, pageHidden = false, manual = false
  let position = 0, last = 0, deadline = 0, playAttempt = 0
  let timeout: number | undefined, raf: number | undefined
  let session: AbortController | undefined, driver: MotionDriver | undefined
  let ready = false, pendingSeek = false
  let selected = !source.onSelection

  const mobile = () => options?.width == null ? small.matches : options.width < 768
  const permitted = () => !!options && (!options.fallback || options.fallback === 'none') &&
    !reduced.matches && !low(hardware.deviceMemory) && !low(hardware.hardwareConcurrency) &&
    !connection?.saveData && connection?.effectiveType !== 'slow-2g' && connection?.effectiveType !== '2g' &&
    !(mobile() && options.mobile === 'off') && source.devices.includes(mobile() ? 'mobile' : 'desktop')
  const visible = () => inView && !pageHidden && !document.hidden

  function stop() {
    if (raf !== undefined) window.cancelAnimationFrame(raf)
    raf = undefined
    last = 0
    playAttempt++
    driver?.video?.pause()
  }
  function clearDeadline() {
    window.clearTimeout(timeout)
    timeout = undefined
  }
  function release() {
    stop()
    clearDeadline()
    session?.abort()
    session = undefined
    const previous = driver
    driver = undefined
    ready = false
    try { previous?.dispose() } finally {
      if (!disposed) report(0, 'still')
    }
  }
  function fail() {
    if (disposed || failed) return
    failed = true
    disconnect()
    release()
  }
  function open() {
    const attempt = new AbortController()
    session = attempt
    const reject = () => { if (!attempt.signal.aborted) fail() }
    deadline = performance.now() + firstFrameMs
    timeout = window.setTimeout(reject, firstFrameMs)
    source.open(attempt.signal, reject).then(result => {
      if (attempt.signal.aborted) { result.dispose(); return }
      driver = result
      sync(true)
    }).catch(reject)
  }
  function draw() {
    if (!driver || !options) return false
    const intensity = options.intensity * (mobile() && options.mobile === 'reduce' ? .4 : 1)
    if (!driver.draw(position, intensity)) {
      if (ready) fail()
      return false
    }
    if (!ready) {
      // A synchronous draw can itself overrun the timer before its callback gets a turn.
      if (performance.now() >= deadline) { fail(); return false }
      clearDeadline()
      ready = true
    }
    return true
  }
  function tick(now: number) {
    raf = undefined
    if (disposed || failed || !driver || !options) return
    if (!visible() || !permitted() || manual) { sync(); return }
    const video = driver.video
    if (video) {
      position = video.ended ? 1 : Math.min(1, video.currentTime / video.duration)
    } else {
      if (last) position += Math.max(0, Math.min(100, now - last)) * (options.speed ?? 1) / options.periodMs
      if (position >= 1) position = source.loops ? position % 1 : 1
    }
    last = now
    try {
      if (!draw()) return
      if (position === 1) {
        stop()
        report(position, 'ended')
      } else {
        report(position, 'playing')
        raf = window.requestAnimationFrame(tick)
      }
    } catch { fail() }
  }
  function sync(seek = false) {
    if (disposed || failed || !options) return
    if (seek) pendingSeek = true
    if (!selected || !permitted()) { if (session) release(); return }
    if (!visible()) {
      if (!ready) { if (session) release(); return }
      stop()
      report(position, position === 1 ? 'ended' : 'paused')
      return
    }
    if (!driver) {
      if (!session) open()
      return
    }
    try {
      const { width, height } = element.getBoundingClientRect()
      if (!(width > 0 && height > 0)) {
        stop()
        if (ready) report(position, position === 1 ? 'ended' : 'paused')
        return
      }
      const scale = Math.min(window.devicePixelRatio || 1, mobile() ? 1.5 : 2, 3200 / Math.max(width, height))
      driver.resize({ width, height, scale })
      const video = driver.video
      if (video && pendingSeek && video.currentTime !== position * video.duration) {
        video.currentTime = position * video.duration
      }
      pendingSeek = false
      if (!draw()) return
      if (manual || position === 1) {
        stop()
        report(position, position === 1 ? 'ended' : 'paused')
        return
      }
      if (video && raf === undefined) {
        const current = ++playAttempt
        video.play().catch(() => { if (current === playAttempt) fail() })
      }
      report(position, 'playing')
      if (raf === undefined) raf = window.requestAnimationFrame(tick)
    } catch { fail() }
  }

  const watch = new IntersectionObserver(entries => {
    inView = entries.at(-1)?.isIntersecting === true
    sync()
  })
  const changed = () => sync()
  const sizing = new ResizeObserver(changed)
  const hide = () => { pageHidden = true; sync() }
  const show = () => { pageHidden = false; sync() }
  const unfollow = source.onSelection?.(element, () => {
    if (disposed || failed || manual) return
    selected = true
    position = last = 0
    sync()
  })
  watch.observe(element)
  sizing.observe(element)
  document.addEventListener('visibilitychange', changed)
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', show)
  reduced.addEventListener('change', changed)
  small.addEventListener('change', changed)
  connection?.addEventListener?.('change', changed)
  function disconnect() {
    unfollow?.()
    watch.disconnect()
    sizing.disconnect()
    document.removeEventListener('visibilitychange', changed)
    window.removeEventListener('pagehide', hide)
    window.removeEventListener('pageshow', show)
    reduced.removeEventListener('change', changed)
    small.removeEventListener('change', changed)
    connection?.removeEventListener?.('change', changed)
  }
  return {
    update(next) { options = next; sync() },
    play() {
      if (position === 1) position = 0
      manual = false
      sync(true)
    },
    pause() { manual = true; sync() },
    seek(value) {
      if (!Number.isFinite(value)) return
      manual = true
      position = Math.max(0, Math.min(value, 1))
      sync(true)
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (failed) return
      disconnect()
      release()
    },
  }
}
