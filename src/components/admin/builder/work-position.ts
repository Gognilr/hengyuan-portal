import type { BuilderAccess, BuilderTransport, PageSnapshot } from './contracts'
import { AccessChanged } from './reader'
import { isObject, requestKey } from './transport'
import { workbenchRequest } from './workbench-reader'

const positionTimeoutMs = 4500
const retryDelayMs = 200
type PositionWrite = { token: string; cancelRetry?: () => void; onConfirmed?: () => void; check?: AbortController }
type PositionRequest = {
  requestId: string; siteId: string; pageId: string; locale: PageSnapshot['locale']
  revision: number; version: number; blockKey?: string
}

// One writer per mounted page. A late response cannot advance another
// editor's cursor. Coordinates never share the editorial save queue.
export function workPosition(access: BuilderAccess, page: PageSnapshot) {
  const controller = new AbortController()
  let version = page.positionVersion ?? 0
  let unconfirmed: PositionRequest | undefined
  let last: PositionWrite | undefined
  let pending = Promise.resolve(true)
  function accessFailure(reason: unknown) {
    if (reason instanceof AccessChanged && !controller.signal.aborted) {
      controller.abort()
      access.session.onAccessLost()
    }
  }
  async function checkReceipt(prior: PositionRequest, request: BuilderTransport, signal: AbortSignal, deadline: number) {
    const receipt = await workbenchRequest(request, 'position-receipt', prior, signal)
    if (signal.aborted || Date.now() >= deadline || unconfirmed !== prior || receipt.requestId !== prior.requestId ||
        typeof receipt.committed !== 'boolean' || prior.version !== version ||
        receipt.version !== prior.version + (receipt.committed ? 1 : 0)) return
    version = receipt.version
    unconfirmed = undefined
    return receipt.committed
  }
  // Never extend flush or write again. Only a still-mounted idle editor can
  // clear its timeout warning on proof of this exact position.
  async function checkWhileIdle(write: PositionWrite, prior: PositionRequest) {
    await pending
    if (controller.signal.aborted || last !== write) return
    const check = new AbortController()
    write.check = check
    const timeout = setTimeout(() => check.abort(), positionTimeoutMs)
    try {
      if (await checkReceipt(prior, access.request, check.signal, Date.now() + positionTimeoutMs) &&
          !check.signal.aborted && last === write) {
        pending = Promise.resolve(true)
        write.onConfirmed?.()
      }
    } catch (reason) {
      if (!check.signal.aborted) accessFailure(reason)
    } finally {
      clearTimeout(timeout)
      delete write.check
    }
  }
  function remember(revision: number, blockKey?: string, onConfirmed?: () => void) {
    const token = revision + '/' + (blockKey ?? '')
    if (controller.signal.aborted) return pending
    if (last?.token === token) {
      if (onConfirmed) last.onConfirmed = onConfirmed
      return pending
    }
    // Supersede queued work and backoff. An in-flight write may already
    // have committed, so consume its version before sending the next one.
    last?.cancelRetry?.()
    last?.check?.abort()
    const write: PositionWrite = { token, onConfirmed }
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
      const cancelled = new Promise<never>((_, reject) => {
        operation.signal.addEventListener('abort', () => reject(operation.signal.reason), { once: true })
      })
      const request: BuilderTransport = (command, signal) => Promise.race([access.request(command, signal), cancelled])
      let saved = false
      let issued: PositionRequest | undefined
      try {
        // An aborted fetch may still commit. Check only our last uncertain key
        // inside this successor's deadline; a fresh page version is not proof.
        if (unconfirmed) {
          const prior = unconfirmed
          const committed = await checkReceipt(prior, request, operation.signal, deadline)
          if (committed === undefined || operation.signal.aborted || last !== write) return false
          if (committed && prior.revision === revision && prior.blockKey === blockKey) {
            saved = true
            return true
          }
        }
        const body: PositionRequest = { requestId: requestKey(), siteId: page.siteId, pageId: page.id, locale: page.locale,
          revision, version, ...(blockKey && { blockKey }) }
        issued = body
        const send: BuilderTransport = async (command, signal) => {
          const attempt = async () => {
            unconfirmed = body
            const response = await request(command, signal)
            if (response.status >= 400 && response.status < 500 && response.status !== 408) unconfirmed = undefined
            return response
          }
          const reply = await attempt()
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
          return attempt()
        }
        const result = await workbenchRequest(send, 'position', body, operation.signal, 'PATCH')
        if (operation.signal.aborted || Date.now() >= deadline || result.version !== version + 1) return false
        version = result.version
        unconfirmed = undefined
        saved = true
        return true
      } catch (reason) {
        accessFailure(reason)
        return false
      } finally {
        if (!saved && last === write) {
          if (write.onConfirmed && issued && issued === unconfirmed && !controller.signal.aborted &&
              (operation.signal.aborted || Date.now() >= deadline)) void checkWhileIdle(write, issued)
          else last = undefined
        }
        controller.signal.removeEventListener('abort', abort)
        clearTimeout(timeout)
      }
    })
    return pending
  }
  return { remember, flush: () => pending, close: () => { controller.abort(); last?.check?.abort() } }
}
