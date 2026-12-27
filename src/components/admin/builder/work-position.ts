import type { BuilderAccess, BuilderTransport, PageSnapshot } from './contracts'
import { AccessChanged } from './reader'
import { isObject, requestKey } from './transport'
import { workbenchRequest } from './workbench-reader'

const positionTimeoutMs = 4500
const retryDelayMs = 200
type PositionWrite = { token: string; cancelRetry?: () => void }

// One writer per mounted page. A late response cannot advance another
// editor's cursor. Coordinates never share the editorial save queue.
export function workPosition(access: BuilderAccess, page: PageSnapshot) {
  const controller = new AbortController()
  let version = page.positionVersion ?? 0
  let last: PositionWrite | undefined
  let pending = Promise.resolve(true)
  function remember(revision: number, blockKey?: string) {
    const token = revision + '/' + (blockKey ?? '')
    if (last?.token === token || controller.signal.aborted) return pending
    // Supersede queued work and backoff. An in-flight write may already
    // have committed, so consume its version before sending the next one.
    last?.cancelRetry?.()
    const write: PositionWrite = { token }
    last = write
    pending = pending.then(async () => {
      if (controller.signal.aborted || last !== write) return false
      const operation = new AbortController()
      const abort = () => {
        operation.abort()
        write.cancelRetry?.()
      }
      const deadline = Date.now() + positionTimeoutMs
      const timeout = setTimeout(abort, positionTimeoutMs)
      controller.signal.addEventListener('abort', abort, { once: true })
      try {
        const body = { requestId: requestKey(), siteId: page.siteId, pageId: page.id, locale: page.locale,
          revision, version, ...(blockKey && { blockKey }) }
        const send: BuilderTransport = async (command, signal) => {
          const reply = await access.request(command, signal)
          if (reply.status !== 503 || !isObject(reply.body) || reply.body.code !== 'RETRY_LATER' ||
              reply.body.retryable !== true || signal.aborted || last !== write ||
              Date.now() + retryDelayMs >= deadline) return reply
          await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, retryDelayMs)
            write.cancelRetry = () => { clearTimeout(timer); resolve() }
          })
          delete write.cancelRetry
          if (signal.aborted || last !== write || Date.now() >= deadline) return reply
          // Replay once with the original request ID, expected version and timeout.
          return access.request(command, signal)
        }
        const result = await workbenchRequest(send, 'position', body, operation.signal, 'PATCH')
        if (operation.signal.aborted || result.version !== version + 1) return false
        version++
        return true
      } catch (reason) {
        if (reason instanceof AccessChanged && !controller.signal.aborted) access.session.onAccessLost()
        if (last === write) last = undefined
        return false
      } finally {
        controller.signal.removeEventListener('abort', abort)
        clearTimeout(timeout)
      }
    })
    return pending
  }
  return { remember, flush: () => pending, close: () => controller.abort() }
}
