import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { currentAccount } from '../../../access/current'
import { hasPlatform } from '../../../access/policy'
import {
  canonical, CommandError, fail, fields, id, key, positive, record, signature, type Obj, type Reply,
} from '../command-utils'
import { beginRequest, completeRequest, database, firstRow, isBuilderTransaction } from '../store'
import {
  assistConfigFields, assistTimeoutMaxMs, isAssistConfigAudit, isOfflineConfig,
  type AssistConfigAudit, type AssistConfigHistory, type AssistConfigReceipt, type AssistConfigView,
  type AssistSimulation, type OfflineConfig,
} from './config-contract'
import { readTranslation } from './policy'

type DB = Awaited<ReturnType<typeof database>>
type VersionRow = { revision: number; content: string; state: 'draft' | 'active' }
type Version = AssistConfigHistory & { state: VersionRow['state'] }
type Outcome = AssistConfigAudit['result']
type Action = 'read' | 'save' | 'simulate' | 'activate'

function requireAdmin(user: PayloadRequest['user']) {
  if (user?.role !== 'super_admin' || !hasPlatform(user, 'assistant')) fail('DENIED')
  return user.id
}

// Replay uses today's authority and a closed projection, never the configuration
// snapshot. A tenant receipt cannot be interpreted as a platform result.
export function replayAssistConfig(req: PayloadRequest, siteId: unknown, stored: Obj): Obj {
  requireAdmin(req.user)
  if (siteId != null || stored.kind !== 'assist-config') fail('NOT_FOUND')
  const receipt = record(stored.receipt)
  const revision = positive(receipt.revision)
  const eventId = id(receipt.eventId)
  if (receipt.state === 'draft' && !('activeRevision' in receipt)) return { revision, eventId, state: 'draft' }
  if (receipt.activeRevision === revision && !('state' in receipt)) return { revision, eventId, activeRevision: revision }
  fail('NOT_FOUND')
}

function decode(row: VersionRow | undefined): Version {
  if (!row) fail('RETRY_LATER')
  const config: unknown = JSON.parse(row.content)
  if (!isOfflineConfig(config) || !Number.isSafeInteger(row.revision) || row.revision < 1 ||
      (row.state !== 'draft' && row.state !== 'active')) fail('RETRY_LATER')
  return { config, state: row.state, revision: row.revision }
}

// Only the runtime may consume this projection without configuration rights.
// It must also enforce the process switch and its own per-site permissions.
export async function readActiveAssist(req: PayloadRequest): Promise<{activeRevision: number; active: OfflineConfig}> {
  const db = await database(req, true)
  const row = decode(await firstRow<VersionRow>(db, sql`SELECT revision,state,content FROM assist_config_versions
    WHERE state='active' ORDER BY revision DESC LIMIT 1`))
  return { activeRevision: row.revision, active: row.config }
}

// Reads used to show optional controls fail closed, independently of the
// manual editor. Actual commands always re-read the version in their own transaction.
export async function assistAvailable(req: PayloadRequest) {
  if (process.env.PORTAL_OFFLINE_ASSIST !== '1') return false
  try { return (await readActiveAssist(req)).active.enabled } catch { return false }
}

async function latest(db: DB): Promise<Version> {
  return decode(await firstRow<VersionRow>(db, sql`SELECT revision,state,content FROM assist_config_versions
    ORDER BY revision DESC LIMIT 1`))
}

function digest(version: AssistConfigHistory) {
  return signature('assist/config/snapshot', { revision: version.revision, config: version.config })
}

async function event(db: DB, actorId: number, version: Version, action: AssistConfigAudit['action'],
  result: Outcome, previous?: OfflineConfig) {
  const changed = previous ? assistConfigFields.filter(k => canonical(previous[k]) !== canonical(version.config[k])) : []
  const row = await firstRow<{ id: number }>(db, sql`INSERT INTO assist_config_events
    (revision,actor_id,created_at,action,result,fields,digest) VALUES
    (${version.revision},${actorId},${new Date().toISOString()},${action},${result},${JSON.stringify(changed)},${digest(version)})
    RETURNING id`)
  if (!row?.id) fail('RETRY_LATER')
  return id(String(row.id))
}

const simulationErrors = {
  timeout: { path: '/timeoutMs', code: 'TIMEOUT', message: '已超时，可继续手工编辑' },
  limit: { path: '/budget', code: 'LIMIT', message: '模拟费用超出预算' },
  disabled: { path: '/enabled', code: 'DISABLED', message: '助手已停用，可继续手工编辑' },
  invalid: { path: '/model', code: 'BAD_RESPONSE', message: '离线结果无效，可继续手工编辑' },
}

function simulation(revision: number, result: Outcome): AssistSimulation {
  return { revision, ok: result === 'ok', requests: 0, retries: 0, estimatedCost: 0,
    issues: result === 'ok' ? [] : [{ ...simulationErrors[result], severity: 'error' }] }
}

async function lastSimulation(db: DB, version: Version) {
  if (version.state !== 'draft') return null
  // A later failed attempt supersedes any earlier success, even for the same draft.
  const row = await firstRow<{ digest: string; result: Outcome }>(db, sql`SELECT digest,result FROM assist_config_events
    WHERE revision=${version.revision} AND action='simulate' ORDER BY id DESC LIMIT 1`)
  if (!row || row.digest !== digest(version)) return null
  return simulation(version.revision, row.result)
}

async function readEditor(req: PayloadRequest, db: DB): Promise<AssistConfigView> {
  const version = await latest(db)
  const { activeRevision, active } = await readActiveAssist(req)
  const history = await db.all<VersionRow>(sql`SELECT revision,state,content FROM assist_config_versions
    WHERE state='active' AND revision<${activeRevision} ORDER BY revision DESC LIMIT 20`)
  const audit = await db.all<{ id: number; revision: number; actor_id: number; created_at: string;
    action: string; result: string; fields: string }>(sql`SELECT id,revision,actor_id,created_at,action,result,fields
    FROM assist_config_events ORDER BY id DESC LIMIT 50`)
  return {
    revision: version.revision, activeRevision, active, draft: version.state === 'draft' ? version.config : null,
    simulation: await lastSimulation(db, version),
    history: history.map(row => ({ revision: row.revision, config: decode(row).config })),
    audit: audit.map(row => {
      const item = { eventId: String(row.id), actorId: String(row.actor_id), createdAt: row.created_at,
        revision: row.revision, action: row.action, result: row.result, fields: JSON.parse(row.fields) }
      if (!isAssistConfigAudit(item)) fail('RETRY_LATER')
      return item
    }),
  }
}

function stale(path = '/baseRevision'): never {
  fail('STALE', path, '配置版本已变化')
}

async function simulate(db: DB, actorId: number, body: Obj): Promise<AssistSimulation> {
  fields(body, ['revision','scenario'])
  const { scenario } = body
  if (scenario !== 'ok' && scenario !== 'timeout' && scenario !== 'limit') fail('FORMAT')
  const version = await latest(db)
  if (positive(body.revision) !== version.revision) stale('/revision')
  if (version.state !== 'draft') fail('INVALID_PLAN', '/revision', '请先保存配置草稿')
  // Exercise the actual offline adapter with a fixed glossary pair, synthetic
  // elapsed time and quote. The client cannot supply a prompt or an endpoint.
  const response = readTranslation('首页', { title: 'Home' }, {
    config: version.config, started: 0, now: scenario === 'timeout' ? version.config.timeoutMs : 0,
    estimatedCost: scenario === 'limit' ? 1 : 0,
  })
  const result: Outcome = response.ok ? 'ok' : response.code === 'TIMEOUT' ? 'timeout'
    : response.code === 'LIMIT' ? 'limit' : response.code === 'DISABLED' ? 'disabled' : 'invalid'
  await event(db, actorId, version, 'simulate', result)
  return simulation(version.revision, result)
}

function invalidLimit(field: string, message: string): never {
  throw new CommandError('INVALID_PLAN', [{ path: '/changes/' + field, code: 'LIMIT', severity: 'error', message }])
}

function edited(previous: OfflineConfig, input: unknown) {
  const changes = fields(input, assistConfigFields)
  if (!Object.keys(changes).length) fail('FORMAT')
  const candidate = { ...previous, ...changes }
  if (candidate.budget !== 0) invalidLimit('budget', '真实预算上限为零')
  if (candidate.perRequest !== 0) invalidLimit('perRequest', '单次预算上限为零')
  if (candidate.maxCalls !== 0) invalidLimit('maxCalls', '真实调用上限为零')
  if (candidate.maxRetries !== 0) invalidLimit('maxRetries', '重试上限为零')
  if (!Number.isSafeInteger(candidate.timeoutMs) || candidate.timeoutMs <= 0 || candidate.timeoutMs > assistTimeoutMaxMs) {
    invalidLimit('timeoutMs', `超时须为 1 至 ${assistTimeoutMaxMs} 的整数毫秒`)
  }
  if (!isOfflineConfig(candidate)) fail('INVALID_PLAN', '/changes', '请使用已登记的本地规则、文本与布局说明能力，凭据引用须为空')
  return candidate
}

async function writeVersion(req: PayloadRequest, db: DB, action: 'save' | 'activate', actorId: number,
  body: Obj): Promise<AssistConfigReceipt> {
  const current = await latest(db)
  if (current.revision !== body.baseRevision) stale()
  const revision = positive(current.revision + 1)
  let config: OfflineConfig
  let previous = current.config
  let eventAction: AssistConfigAudit['action']
  if (action === 'activate') {
    if (current.state !== 'draft') fail('INVALID_PLAN', '/baseRevision', '请先保存配置草稿')
    config = current.config
    if (config.enabled && !(await lastSimulation(db, current))?.ok) {
      fail('INVALID_PLAN', '/baseRevision', '启用前须在当前草稿上通过离线模拟')
    }
    previous = (await readActiveAssist(req)).active
    eventAction = config.enabled ? 'activate' : 'disable'
  } else if ('restoreRevision' in body) {
    const source = positive(body.restoreRevision)
    const row = await firstRow<VersionRow>(db, sql`SELECT revision,state,content FROM assist_config_versions
      WHERE state='active' AND revision=${source}
        AND revision<(SELECT MAX(revision) FROM assist_config_versions WHERE state='active')`)
    if (!row) fail('NOT_FOUND')
    config = decode(row).config
    eventAction = 'restore'
  } else {
    config = edited(current.config, body.changes)
    eventAction = 'save'
  }
  const state = action === 'save' ? 'draft' : 'active'
  const inserted = await firstRow(db, sql`INSERT INTO assist_config_versions (revision,state,content)
    SELECT ${revision},${state},${JSON.stringify(config)}
    WHERE (SELECT MAX(revision) FROM assist_config_versions)=${current.revision} RETURNING revision`)
  if (!inserted) stale()
  const eventId = await event(db, actorId, { revision, state, config }, eventAction, 'ok', previous)
  return state === 'draft' ? { revision, state, eventId } : { revision, activeRevision: revision, eventId }
}

export async function runAssistConfig(req: PayloadRequest, action: Action, body: Obj): Promise<Reply> {
  if (!await isBuilderTransaction(req)) fail('RETRY_LATER')
  const actorId = requireAdmin(req.user)
  if (requireAdmin(await currentAccount(req)) !== actorId) fail('DENIED')
  const db = await database(req)
  if (action === 'read') {
    fields(body, [])
    return { status: 200, body: await readEditor(req, db) }
  }
  if (action === 'simulate') return { status: 200, body: await simulate(db, actorId, body) }
  if (action !== 'save' && action !== 'activate') fail('NOT_FOUND')
  const operation = action === 'save' ? 'assist/config' : 'assist/config/activate'
  fields(body, action === 'activate' ? ['requestId','baseRevision'] :
    ['requestId','baseRevision','restoreRevision' in body ? 'restoreRevision' : 'changes'])
  positive(body.baseRevision)
  const requestId = key(body.requestId)
  const claim = await beginRequest(req, { actorId, requestId, operation, inputHash: signature(operation, body) })
  if (claim.state === 'conflict') fail('KEY_REUSED', '/requestId', '请求键已用于其他操作，请重新分配')
  if (claim.state === 'pending') return { status: 202, body: { requestId, state: 'pending' } }
  if (claim.state === 'ready') return { status: 200, body: replayAssistConfig(req, null, record(claim.result)) }
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const receipt = await writeVersion(req, db, action, actorId, body)
  await completeRequest(req, { actorId, requestId, siteId: null, result: { kind: 'assist-config', receipt } })
  return { status: 200, body: receipt }
}
