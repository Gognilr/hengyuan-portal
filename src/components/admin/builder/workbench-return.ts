import type { WorkbenchQuery } from '../../../lib/builder/workbench-contract'
import { isObject, isRevision, numericId } from './transport'

// One return to D in this tab. The search text can contain a company name.
// Keep it out of URLs and bind the hint to the current login and grants.
const key = 'builder:workbench:return'
const ttl = 30 * 60_000
type Point = { siteId?: string; query: WorkbenchQuery }

export function clearWorkbenchReturn() {
  try { sessionStorage.removeItem(key) } catch { /* Optional tab storage. */ }
}

export function workbenchReturn(binding: string) {
  const bytes = new TextEncoder()
  async function secret() {
    const raw = await crypto.subtle.digest('SHA-256', bytes.encode(key + '/' + binding))
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  }
  return {
    async save(point: Point, active: () => boolean) {
      clearWorkbenchReturn()
      try {
        const iv = crypto.getRandomValues(new Uint8Array(12))
        const input = bytes.encode(JSON.stringify({ ...point, until: Date.now() + ttl }))
        const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await secret(), input)
        if (active()) sessionStorage.setItem(key, btoa(String.fromCharCode(...iv, ...new Uint8Array(data))))
      } catch { /* Native maintenance remains available without storage. */ }
    },
    async take(signal: AbortSignal): Promise<Point | undefined> {
      try {
        const raw = sessionStorage.getItem(key)
        if (!raw || raw.length > 4096) return
        const data = Uint8Array.from(atob(raw), c => c.charCodeAt(0))
        const decoded = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) },
          await secret(), data.slice(12))
        const point: unknown = JSON.parse(new TextDecoder().decode(decoded))
        if (signal.aborted || sessionStorage.getItem(key) !== raw) return
        clearWorkbenchReturn()
        if (!isObject(point) || !isRevision(point.until) || point.until <= Date.now() ||
            (point.siteId !== undefined && !numericId(point.siteId)) || !isObject(point.query)) return
        const { page, size, search, enterprise, locale, state, favorite, draft, sort } = point.query
        if (!isRevision(page) || (size !== 3 && size !== 5) || typeof search !== 'string' || search.length > 160 ||
            (enterprise !== '' && !numericId(enterprise)) || (locale !== '' && locale !== 'zh' && locale !== 'en') ||
            (state !== '' && state !== 'active' && state !== 'paused' && state !== 'staging') ||
            typeof favorite !== 'boolean' || typeof draft !== 'boolean' ||
            (sort !== 'updated' && sort !== 'recent' && sort !== 'name')) return
        return { siteId: point.siteId, query: { page, size, search, enterprise, locale, state, favorite, draft, sort } }
      } catch {
        if (!signal.aborted) clearWorkbenchReturn()
      }
    },
  }
}
