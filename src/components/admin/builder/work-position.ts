import type { BuilderAccess, PageSnapshot } from './contracts'
import { AccessChanged } from './reader'
import { requestKey } from './transport'
import { workbenchRequest } from './workbench-reader'

// One writer per mounted page. A late response cannot advance another
// editor's cursor. Coordinates never share the editorial save queue.
export function workPosition(access: BuilderAccess, page: PageSnapshot) {
  const controller = new AbortController()
  let version = page.positionVersion ?? 0
  let last = ''
  let pending = Promise.resolve(true)
  function remember(revision: number, blockKey?: string) {
    const token = revision + '/' + (blockKey ?? '')
    if (last === token || controller.signal.aborted) return pending
    last = token
    pending = pending.then(async () => {
      if (controller.signal.aborted) return false
      const signal = new AbortController()
      const abort = () => signal.abort()
      const timeout = setTimeout(abort, 4500)
      controller.signal.addEventListener('abort', abort, { once: true })
      try {
        const body = { requestId: requestKey(), siteId: page.siteId, pageId: page.id, locale: page.locale,
          revision, version, ...(blockKey && { blockKey }) }
        const result = await workbenchRequest(access.request, 'position', body, signal.signal, 'PATCH')
        if (signal.signal.aborted || result.version !== version + 1) return false
        version++
        return true
      } catch (reason) {
        if (reason instanceof AccessChanged && !controller.signal.aborted) access.session.onAccessLost()
        if (last === token) last = ''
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
