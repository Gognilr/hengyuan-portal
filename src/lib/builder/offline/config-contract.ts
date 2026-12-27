import type { OfflineConfig } from './policy'

export type { OfflineConfig }
export const candidateTTL = 15 * 60_000
export const assistTimeoutMaxMs = 30_000
export const assistConfigFields = [
  'enabled', 'provider', 'model', 'capabilities', 'credentialRef', 'timeoutMs',
  'maxCalls', 'maxRetries', 'budget', 'perRequest',
] as const satisfies readonly (keyof OfflineConfig)[]

export type AssistSimulation = {
  revision: number; ok: boolean; requests: 0; retries: 0; estimatedCost: 0
  issues: { path: string; code: string; message: string; severity: 'error' }[]
}
export type AssistConfigHistory = { revision: number; config: OfflineConfig }
export type AssistConfigAudit = {
  eventId: string; revision: number; actorId: string; createdAt: string; fields: string[]
  action: 'save' | 'restore' | 'activate' | 'disable' | 'simulate'
  result: 'ok' | 'timeout' | 'limit' | 'disabled' | 'invalid'
}
export type AssistConfigView = {
  revision: number; activeRevision: number; active: OfflineConfig; draft: OfflineConfig | null
  simulation: AssistSimulation | null; history: AssistConfigHistory[]; audit: AssistConfigAudit[]
}
export type AssistConfigReceipt = { revision: number; eventId: string } & (
  { state: 'draft' } | { activeRevision: number }
)

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function version(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0
}
function identifier(id: unknown) {
  return typeof id === 'string' && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))
}

// The browser and the server use the same closed registry. There are currently
// no provisioned credential aliases for the only registered local adapter.
export function isOfflineConfig(value: unknown): value is OfflineConfig {
  return object(value) && Object.keys(value).length === assistConfigFields.length &&
    assistConfigFields.every(k => Object.hasOwn(value, k)) &&
    typeof value.enabled === 'boolean' && value.provider === 'local-rules' && value.model === 'portal-fixed-v1' &&
    Array.isArray(value.capabilities) && value.capabilities.length === 2 &&
    value.capabilities[0] === 'text' && value.capabilities[1] === 'layout-description' &&
    value.credentialRef === null && version(value.timeoutMs) && value.timeoutMs <= assistTimeoutMaxMs &&
    value.maxCalls === 0 && value.maxRetries === 0 && value.budget === 0 && value.perRequest === 0
}

export function isAssistSimulation(value: unknown): value is AssistSimulation {
  return object(value) && version(value.revision) && typeof value.ok === 'boolean' &&
    value.requests === 0 && value.retries === 0 && value.estimatedCost === 0 &&
    Array.isArray(value.issues) && value.ok === (value.issues.length === 0) &&
    value.issues.every(issue => object(issue) && typeof issue.path === 'string' && typeof issue.code === 'string' &&
      typeof issue.message === 'string' && issue.severity === 'error')
}

export function isAssistConfigAudit(value: unknown): value is AssistConfigAudit {
  return object(value) && identifier(value.eventId) && identifier(value.actorId) && version(value.revision) &&
    typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt)) &&
    typeof value.action === 'string' && ['save','restore','activate','disable','simulate'].includes(value.action) &&
    typeof value.result === 'string' && ['ok','timeout','limit','disabled','invalid'].includes(value.result) &&
    Array.isArray(value.fields) && value.fields.every(f => assistConfigFields.some(name => name === f))
}

export function isAssistConfigView(value: unknown): value is AssistConfigView {
  return object(value) && version(value.revision) && version(value.activeRevision) && isOfflineConfig(value.active) &&
    (value.draft === null ? value.activeRevision === value.revision :
      value.activeRevision < value.revision && isOfflineConfig(value.draft)) &&
    (value.simulation === null || (isAssistSimulation(value.simulation) && value.simulation.revision === value.revision)) &&
    Array.isArray(value.history) && value.history.every(item => object(item) && version(item.revision) && isOfflineConfig(item.config)) &&
    Array.isArray(value.audit) && value.audit.every(isAssistConfigAudit)
}
