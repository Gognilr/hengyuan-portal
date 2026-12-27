import type { MotionDriver } from './playback'

/** This module is requested only for a visible, permitted, pre-rendered scene. */
export function openVideo(host: HTMLElement, src: string, signal: AbortSignal, fail: () => void) {
  signal.throwIfAborted()
  const video = document.createElement('video')
  video.playsInline = true
  video.muted = true
  video.disablePictureInPicture = true
  video.disableRemotePlayback = true
  let released = false
  function dispose() {
    if (released) return
    released = true
    video.pause()
    video.removeAttribute('src')
    video.load()
    video.remove()
  }
  return new Promise<MotionDriver>((resolve, reject) => {
    signal.addEventListener('abort', () => {
      dispose()
      reject(signal.reason)
    }, { once: true })
    video.addEventListener('error', fail, { signal })
    video.addEventListener('loadeddata', () => {
      if (!video.videoWidth || !video.videoHeight || !Number.isFinite(video.duration) || video.duration <= 0) {
        fail()
        return
      }
      // No time-based slideshow. Advance and seek using the decoded video's own clock.
      resolve({ video, resize() {}, draw: () => !video.error && video.videoWidth > 0, dispose })
    }, { signal, once: true })
    host.append(video)
    video.src = src
    video.load()
  })
}
