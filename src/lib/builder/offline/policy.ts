import { hasAsciiControl } from '../../ascii-controls'
import { readPlanJson } from '../site-plan-input'
import { layoutAreas, validAreas, type LayoutReference } from './planner'

export type OfflineConfig = {
  enabled: boolean
  provider: 'local-rules'
  model: 'portal-fixed-v1'
  capabilities: readonly ['text', 'layout-description']
  credentialRef: null
  maxCalls: 0
  maxRetries: 0
  budget: 0
  perRequest: 0
  timeoutMs: number
}
export const localRules: OfflineConfig = {
  enabled: true, provider: 'local-rules', model: 'portal-fixed-v1',
  capabilities: ['text', 'layout-description'], credentialRef: null,
  maxCalls: 0, maxRetries: 0, budget: 0, perRequest: 0, timeoutMs: 5000,
}

const reasons = {
  DISABLED: '离线助手已停用，可继续手工编辑。',
  LIMIT: '当前方案超出预算。未发起请求，可继续手工编辑。',
  TIMEOUT: '生成超时，已放弃结果，可继续手工编辑。',
  CANCELLED: '已取消，原稿保持不变。',
  BAD_RESPONSE: '离线结果无效，请重新选择范围或手工编辑。',
}
type Rejection = keyof typeof reasons
const usage = () => ({ requests: 0, retries: 0, estimatedCost: 0 } as const)
type Limit = { config: OfflineConfig; started: number; now: number; signal?: AbortSignal; estimatedCost: number }

// A local, synchronous adapter. No URL, arbitrary callback, credential or provider fallback.
export function offlineLimit({ config, started, now, signal, estimatedCost }: Limit) {
  const no = (code: Rejection) => ({ ok: false as const, code, message: reasons[code], ...usage() })
  if (signal?.aborted) return no('CANCELLED')
  if (!config.enabled || config.provider !== 'local-rules' || config.model !== 'portal-fixed-v1' ||
      config.maxCalls !== 0 || config.maxRetries !== 0 || config.credentialRef !== null) return no('DISABLED')
  if (config.perRequest !== 0 || config.budget !== 0 || estimatedCost !== 0) return no('LIMIT')
  if (![started, now, config.timeoutMs].every(Number.isSafeInteger) || now < started ||
      config.timeoutMs <= 0 || now - started >= config.timeoutMs) return no('TIMEOUT')
  return { ok: true as const, ...usage() }
}

// No free-text rewriting: translate only known generic labels. Unknown text, URLs,
// names, quantities and units are not submitted or transformed.
const glossary = new Map([
  ['项目档案', 'Project archive'], ['联系', 'Contact'], ['联系我们', 'Contact us'],
  ['关于我们', 'About us'], ['产品目录', 'Product catalog'], ['精选项目', 'Selected projects'],
  ['首页', 'Home'], ['新闻', 'News'], ['服务', 'Services'], ['应用', 'Applications'],
])
export function fixedEnglish(source: unknown) {
  return typeof source === 'string' ? glossary.get(source) : undefined
}

export function readTranslation(source: unknown, response: unknown, limit: Limit) {
  const check = offlineLimit(limit)
  if (!check.ok) return check
  const expected = fixedEnglish(source)
  if (!expected || typeof response !== 'object' || !response || Array.isArray(response) ||
      Object.keys(response).length !== 1 || !Object.hasOwn(response, 'title') ||
      (response as {title: unknown}).title !== expected) {
    return { ok: false as const, code: 'BAD_RESPONSE' as const, message: reasons.BAD_RESPONSE, ...usage() }
  }
  return { ...check, result: { title: expected } }
}

type Binding = { actor: string; slug: string; key: string; device: 'desktop' | 'mobile'; now: number }
type Grant = LayoutReference & { owner: string; purpose: 'new-site'; grantVersion: string; areas: typeof layoutAreas }
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

// Server provisioning only. Never take a grant, active flag, scope or time from the body.
export function layoutGrant(raw: string | undefined, binding: Binding): Grant | undefined {
  if (!raw || !Number.isSafeInteger(binding.now) || binding.now < 0) return
  let all: unknown
  try { all = readPlanJson(raw) } catch { return }
  if (!Array.isArray(all) || all.length > 256) return
  const list = all.filter(row => plain(row) && row.key === binding.key)
  if (list.length !== 1) return
  const g: unknown = list[0]
  if (!plain(g) || g.actorId !== binding.actor || g.slug !== binding.slug || g.active !== true ||
      g.scope !== 'layout' || g.purpose !== 'new-site' || g.device !== binding.device ||
      (g.device !== 'desktop' && g.device !== 'mobile') ||
      typeof g.owner !== 'string' || !g.owner.trim() || g.owner.length > 80 || hasAsciiControl(g.owner) ||
      typeof g.grantVersion !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(g.grantVersion) ||
      typeof g.expiresAt !== 'number' || !Number.isSafeInteger(g.expiresAt) || g.expiresAt > 8640000000000000 || g.expiresAt <= binding.now ||
      !plain(g.layout) || Object.keys(g.layout).some(k => k !== 'tone' && k !== 'index')) return
  const areas = g.areas === undefined ? layoutAreas : g.areas
  if (!validAreas(areas) ||
      (areas.includes('tone') && g.layout.tone !== 'dark' && g.layout.tone !== 'light') ||
      (areas.includes('index') && g.layout.index !== 'rows' && g.layout.index !== 'gallery')) return
  return {
    key: binding.key, device: g.device, active: true, purpose: 'new-site', owner: g.owner,
    scope: 'layout', expiresAt: g.expiresAt, grantVersion: g.grantVersion, areas,
    layout: {
      tone: areas.includes('tone') && g.layout.tone === 'dark' ? 'dark' : 'light',
      index: areas.includes('index') && g.layout.index === 'gallery' ? 'gallery' : 'rows',
    },
  }
}
