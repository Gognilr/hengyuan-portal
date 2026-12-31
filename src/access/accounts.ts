import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import type { User, AccountPolicy } from '../payload-types'
import { appendEvent, beginRequest, completeRequest, database, firstRow, isNewBuilderSite, withBuilderTransaction } from '../lib/builder/store'
import { builderSessionScope, sessionMatches } from '../lib/builder/session'
import { signature } from '../lib/builder/command-utils'
import { accountFields, currentAccount, parsePolicy, refreshSiteInventory, validSession, withSiteAuthority, type Actor } from './current'
import { inquiryQueue } from './inbox'
import { accountPolicy, active, can, covers, creatorEligible, fullGrant, hasPlatform, isPolicy, positiveId, siteIds, validGrant, type Grant, type Policy } from './policy'
import type { AccountCommand, AccountRow, AccountView } from './account-contract'
import { verification } from './security'
import { liveCase, moveCase } from '../lib/intake/desk-history'
import { handoverProtected } from '../lib/intake/protected-handover'

export class AccessProblem extends Error {
  constructor(message: string, readonly status = 403) { super(message) }
}
const deny = (): never => { throw new AccessProblem('当前授权不允许此操作。') }
const missing = (): never => { throw new AccessProblem('未找到可操作的记录。', 404) }
const stale = (): never => { throw new AccessProblem('账号授权已变化，请刷新后再操作。', 409) }
const invalid = (): never => { throw new AccessProblem('请检查职责、站点、范围、期限和操作说明。', 400) }

async function actorFor(req: PayloadRequest) {
  const user = await currentAccount(req)
  if (!user?._sid) throw new AccessProblem('请重新登录。', 401)
  return user as Actor & { _sid: string }
}
async function directory(req: PayloadRequest) {
  const { docs } = await req.payload.db.find<User>({
    req, collection: 'users', pagination: false, limit: 0, select: accountFields,
  })
  const stored = await req.payload.db.find<AccountPolicy>({
    req, collection: 'account-policies', pagination: false, limit: 0,
  })
  const policies = new Map(stored.docs.map(row => [row.userKey, parsePolicy(row)]))
  return Promise.all(docs.map(user => withSiteAuthority<Actor>(req, { ...user, collection: 'users', accessPolicy: policies.get(String(user.id)) })))
}
async function savePolicy(req: PayloadRequest, target: Actor, next: Policy, invalidate = true) {
  const db = await database(req)
  if (next.version !== accountPolicy(target).version + 1 || !isPolicy(next)) return stale()
  if (invalidate) {
    next.revokedAt = Date.now()
    await db.run(sql`DELETE FROM users_sessions WHERE _parent_id=${target.id}`)
  }
  const stored = JSON.stringify(next)
  const key = String(target.id)
  await db.run(sql`INSERT INTO account_policies (user_key,policy) VALUES (${key},${stored})
    ON CONFLICT(user_key) DO UPDATE SET policy=excluded.policy`)
  const read = await firstRow<{policy: string}>(db, sql`SELECT policy FROM account_policies WHERE user_key=${key}`)
  if (read?.policy !== stored) return stale()
}

// Only called immediately after the builder has created this site, before
// creating its pages. Store only explicit founder duties.
export async function bindFounder(req: PayloadRequest, siteId: string | number) {
  const actor = await actorFor(req)
  const site = Number(siteId)
  if (!hasPlatform(actor, 'site.create') || !positiveId(site) || !await isNewBuilderSite(req, site)) return deny()
  const policy = accountPolicy(actor)
  const grants = (['site_admin', 'site_editor', 'designer', 'publisher', 'uploader'] as const)
    .map(duty => fullGrant(randomUUID(), duty, site))
  const next = { ...policy, grants: [...policy.grants, ...grants], version: policy.version + 1 }
  await savePolicy(req, actor, next, false)
  refreshSiteInventory(req)
  req.user = await withSiteAuthority(req, { ...actor, accessPolicy: next })
  await appendEvent(req, { actorId: actor.id, requestId: randomUUID(), action: 'founder', siteId: site,
    objectKind: 'account', objectId: actor.id, fromRev: policy.version, toRev: next.version, outcome: 'success' })
}

type Audit = { actor_id: string; object_id: string; action: string; time: string; details: string | null }
function details(row: Audit): { reason: string; grant?: Grant; successor?: number } {
  if (row.details) return JSON.parse(row.details)
  return { reason: row.action === 'founder' ? '创建站点并登记首位管理员' : '新建账号，尚未绑定职责' }
}
const authorized = (actor: Actor, site: number) =>
  can(actor, 'people', site, 'sites') || can(actor, 'handover', site, 'sites')

export async function accountView(req: PayloadRequest): Promise<AccountView> {
  return withBuilderTransaction(req, async tx => {
    const actor = await actorFor(tx)
    const sessionScope = builderSessionScope(tx.payload.secret, actor, actor._sid)
    const manage = hasPlatform(actor, 'accounts')
    const security = hasPlatform(actor, 'security')
    const platform = manage || security
    const ownSites = siteIds(actor)
    const visible = ownSites.filter(id => authorized(actor, id))
    const { docs } = platform || ownSites.length ? await tx.payload.find({
      collection: 'sites', req: tx, overrideAccess: true, depth: 0, draft: true, locale: 'zh',
      pagination: false, limit: 0, select: { name: true, shortName: true },
      ...(platform ? {} : { where: { id: { in: ownSites } } }),
    }) : { docs: [] }
    const sites = docs.map(s => ({ id: s.id, name: s.name || s.shortName || String(s.id),
      shortName: s.shortName || undefined, people: manage || visible.includes(s.id), handover: manage || can(actor, 'handover', s.id, 'sites') }))
    const db = await database(tx)
    const outstanding = manage ? await db.all<Audit>(sql`SELECT e.object_id,e.details FROM builder_events e
      WHERE e.object_kind='account' AND e.action='request' AND e.outcome='success'
      AND NOT EXISTS (SELECT 1 FROM builder_events f WHERE f.object_kind='account'
        AND f.object_id=e.object_id AND f.id>e.id AND f.action IN ('request','dismiss','bind') AND f.outcome='success')`) : []
    const requests = new Map(outstanding.map(e => [Number(e.object_id), details(e).reason]))
    const accounts: AccountRow[] = []
    for (const user of platform || visible.length ? await directory(tx) : [actor]) {
      const p = accountPolicy(user)
      const own = actor.id === user.id
      const grants = platform ? p.grants : p.grants.filter(g => (own || (!!g.site && visible.includes(g.site))) && active(g))
      if (!platform && !own && !grants.length) continue
      accounts.push({ id: user.id, name: user.displayName, version: p.version, frozen: p.frozen, grants,
        ...(platform && p.version === 0 ? { legacyRole: user.role } : {}),
        ...(manage || grants.some(g => g.duty === 'creator') ? { creatorEligible: creatorEligible(user) } : {}),
        ...(manage ? { email: user.email, request: requests.get(user.id) } : {}),
        ...(security ? { sessions: user.sessions?.filter(s => validSession(s, user.accessPolicy)).length ?? 0 } : {}),
      })
    }
    const log = platform ? await db.all<Audit>(sql`SELECT actor_id,object_id,action,time,details FROM builder_events
      WHERE object_kind='account' AND outcome='success' ORDER BY id DESC LIMIT 40`) : []
    const events = log.filter(e => e.action !== 'request' || manage).map(e => {
      const { grant, reason, successor } = details(e)
      return { actor: Number(e.actor_id), target: Number(e.object_id), time: e.time, action: e.action,
        reason, successor, duty: grant?.duty, site: grant?.site }
    })
    const strong = (platform || sites.some(s => s.handover)) ? (await verification(tx)).state : 'unconfigured' as const
    if (sessionScope !== builderSessionScope(tx.payload.secret, actor, actor._sid)) return stale()
    return { actorId: actor.id, sessionScope, manage, security, sites, accounts, events, strong }
  })
}

function command(body: unknown): AccountCommand {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid()
  const c = body as AccountCommand
  const fields = ['action', 'requestId', 'target', 'version', 'reason', 'proof', 'sessionScope']
  if (c.action === 'bind') fields.push('grant')
  if (c.action === 'handover') fields.push('successor', 'successorVersion')
  if (c.action === 'handover' || c.action === 'revoke') fields.push('grantId')
  if (!['bind','revoke','handover','freeze','unfreeze','signOut','request','dismiss','convert','requireStrong'].includes(c.action) ||
      !positiveId(c.target) || !Number.isSafeInteger(c.version) || c.version < 0 ||
      typeof c.requestId !== 'string' || !/^[a-zA-Z0-9_-]{8,64}$/.test(c.requestId) ||
      typeof c.reason !== 'string' || !c.reason.trim() || c.reason.length > 200 ||
      (c.proof !== undefined && (typeof c.proof !== 'string' || c.proof.length > 2048)) ||
      Object.keys(body).some(k => !fields.includes(k))) return invalid()
  if (c.action === 'bind') {
    const g = c.grant
    if (!validGrant(g) || Object.keys(g).some(k => !['site','duty','actions','resource','objectId','locale','expiresAt'].includes(k))) return invalid()
    if (g.expiresAt && (!active(g) || Date.parse(g.expiresAt) > Date.now() + 30 * 86400000)) return invalid()
  }
  return c
}

function protectResponsibility(all: Actor[], target: Actor, next: Policy) {
  const before = accountPolicy(target)
  if (before.frozen) return
  const others = all.filter(u => u.id !== target.id).concat({ ...target, accessPolicy: next })
  const permanent = (p: Policy) => p.frozen ? [] : p.grants.filter(g => !g.expiresAt)
  for (const g of permanent(before)) {
    const administrative = g.duty === 'site_admin' && g.actions.includes('configure') &&
      (!g.resource || g.resource === 'sites') && !g.objectId
    if (!administrative && g.duty !== 'accounts' && g.duty !== 'security') continue
    const action = administrative ? 'configure' : g.duty
    if (!others.some(u => permanent(accountPolicy(u)).some(other => other.duty === g.duty &&
        other.site === g.site && (!other.resource || other.resource === 'sites') &&
        other.actions.some(a => a === action)))) {
      throw new AccessProblem('请先为这项职责指定另一位长期管理员。', 409)
    }
  }
}

// A handover changes only the current handler. The original receipt and first
// claim remain immutable. A zero handler denotes the same queue's unassigned pool.
async function reassign(req: PayloadRequest, owner: Actor, after: Actor, grant: Grant, successor?: Actor) {
  if (!grant.site || !grant.actions.some(a => a === 'process' || a === 'receive' || a === 'claim')) return
  const db = await database(req)
  const to = successor?.id ?? 0
  const event = { action:'handover', actor:Number(req.user?.id), from:owner.id, to, at:new Date().toISOString() } as const
  if (grant.duty === 'reporter' || grant.duty === 'compliance') {
    if (!await handoverProtected(req,event.actor,owner,after,grant,successor)) return deny()
    return
  }
  if (grant.resource === 'form' && grant.objectId) {
    const handles = (person: Actor) => can(person, 'receive', grant.site, 'form', grant.objectId) &&
      can(person, 'process', grant.site, 'form', grant.objectId)
    if (!successor && handles(after)) return
    const claims = await db.all<{id:number}>(sql`SELECT f.id FROM form_submissions f JOIN intake_cases c
      ON c.record_id=f.id AND c.kind='form' AND c.site_id=f.site_id AND c.form_id=f.form_id
      WHERE f.site_id=${grant.site} AND f.form_id=${grant.objectId} AND f.status='processing'
      AND COALESCE(c.assigned_to,c.claimed_by)=${owner.id} AND ${liveCase}`)
    if (claims.length && successor && !handles(successor)) return deny()
    for (const {id} of claims) {
      if (!await moveCase(req,grant.site,'form',id,event,to)) return stale()
    }
    return
  }
  if (grant.duty === 'procurement') {
    const rows = await db.all<{id:number}>(sql`SELECT s.id FROM suppliers s JOIN intake_cases c
      ON c.kind='supplier' AND c.record_id=s.id AND c.site_id=s.site_id
      WHERE s.site_id=${grant.site} AND s.status='reviewing'
        ${grant.objectId ? sql`AND s.id=${grant.objectId}` : sql``}
        AND COALESCE(c.assigned_to,c.claimed_by)=${owner.id} AND ${liveCase}`)
    for (const {id} of rows) {
      const handles = (person: Actor) => can(person,'receive',grant.site,'supplier',id) &&
        can(person,'process',grant.site,'supplier',id)
      if (!successor && handles(after)) continue
      if (successor && !handles(successor)) return deny()
      if (!await moveCase(req,grant.site,'supplier',id,event,to)) return stale()
    }
    return
  }
  if (grant.duty !== 'business' && grant.duty !== 'hr') return
  const rows = await db.all<{id: number; category: string; is_anonymous: number; source_page: string; caseId:number|null}>(sql`
    SELECT i.id,i.category,i.is_anonymous,i.source_page,c.id AS caseId FROM inquiries i
    LEFT JOIN intake_cases c ON c.kind=i.category AND c.record_id=i.id
    WHERE i.site_id=${grant.site} AND i.category IN ('inquiry','career') AND i.status='processing'
      AND COALESCE(i.assigned_to,i.claimed_by)=${owner.id}
    AND (c.id IS NULL OR (c.site_id=i.site_id AND ${liveCase}))`)
  for (const row of rows) {
    const queue = inquiryQueue({ category: row.category, isAnonymous: !!row.is_anonymous, sourcePage: row.source_page })
    const scope = { id: owner.id, accessPolicy: { version: 1, frozen: false, grants: [grant] } }
    if (!queue || !grant.actions.some(action => can(scope, action, grant.site, queue, row.id))) continue
    if (!successor && can(after, 'process', grant.site, queue, row.id) && can(after, 'receive', grant.site, queue, row.id)) continue
    if (successor && (!can(successor, 'process', grant.site, queue, row.id) ||
        !can(successor, 'receive', grant.site, queue, row.id))) return deny()
    const changed = await firstRow(db, sql`UPDATE inquiries SET assigned_to=${successor?.id ?? 0}
      WHERE id=${row.id} AND site_id=${grant.site} AND status='processing'
      AND COALESCE(assigned_to,claimed_by)=${owner.id} RETURNING id`)
    if (!changed) return stale()
    if (row.caseId && (queue === 'inquiry' || queue === 'career') &&
        !await moveCase(req,grant.site,queue,row.id,event,to)) return stale()
  }
}

async function challenge(req: PayloadRequest, actor: Actor, c: AccountCommand, commandHash: string) {
  if (c.action === 'request') return
  const { state, provider } = await verification(req)
  if (state === 'unavailable') throw new AccessProblem('强验证服务不可用，管理操作已暂停。', 503)
  if (c.action !== 'requireStrong' && state !== 'required') return
  if (!provider || !actor._sid || !c.proof) throw new AccessProblem('此操作需要可用的强验证服务和一次性凭证。')
  const ok = await provider.consume({ actor: actor.id, session: actor._sid, proof: c.proof, commandHash })
  if (ok !== true) throw new AccessProblem('强验证未通过，请获取新的凭证。')
}
export async function changeAccount(req: PayloadRequest, input: unknown) {
  const c = command(input)
  const { proof: _proof, sessionScope, ...intent } = c
  const inputHash = signature('account', intent)
  return withBuilderTransaction(req, async tx => {
    const actor = await actorFor(tx)
    const sameSession = () => sessionMatches(builderSessionScope(tx.payload.secret, actor, actor._sid), sessionScope, false)
    if (!sameSession()) return stale()
    const manage = hasPlatform(actor, 'accounts')
    const security = hasPlatform(actor, 'security')
    const action = c.action
    const self = c.target === actor.id
    if (action === 'request' ? !self :
        action === 'requireStrong' ? !security || !self :
        ['signOut', 'freeze', 'unfreeze'].includes(action) ? !security :
        action === 'handover' ? !manage && !siteIds(actor).some(site => can(actor, 'handover', site, 'sites')) :
        action === 'revoke' ? !manage && !security : !manage) return deny()
    if (action === 'bind' && self) throw new AccessProblem('不能为自己增加权限，请由另一位授权人办理。')
    // Check the stored role even for an old successful bind receipt. Reuse
    // this transaction's directory for the policy and version checks below.
    const recipients = action === 'bind' && c.grant?.duty === 'creator' ? await directory(tx) : undefined
    if (recipients && !creatorEligible(recipients.find(user => user.id === c.target))) {
      throw new AccessProblem('建站人职责仅可授予平台管理员。')
    }
    const key = { actorId: actor.id, requestId: c.requestId }
    const receipt = await beginRequest(tx, { ...key, inputHash, operation: 'account/' + action })
    if (receipt.state === 'ready') return { ok: true }
    if (receipt.state !== 'claimed') throw new AccessProblem('请求编号已使用，请刷新后重试。', 409)
    const all = action === 'request' || action === 'requireStrong' ? [actor] : recipients ?? await directory(tx)
    const target = all.find(u => u.id === c.target)
    if (!target) return missing()
    const prior = accountPolicy(target)
    const selected = prior.grants.find(g => g.id === c.grantId)
    if (action === 'revoke' || action === 'handover') {
      if (!selected) return missing()
      if (!manage && action === 'revoke' && (!security || !selected.expiresAt)) return deny()
      if (action === 'handover' && (!selected.site || !active(selected) ||
          (!manage && !can(actor, 'handover', selected.site, 'sites')))) return missing()
    }
    if (prior.version !== c.version) return stale()
    await challenge(tx, actor, c, inputHash)
    if (!sameSession()) return stale()
    const next: Policy = { ...prior, grants: prior.grants.slice() }
    let changed: Grant | undefined
    let successor: Actor | undefined
    switch (action) {
      case 'requireStrong': case 'request': case 'dismiss': break
      case 'bind': {
        if (prior.frozen || !c.grant || !active(c.grant)) return deny()
        if (c.grant.site && !await tx.payload.db.findOne({ req: tx, collection: 'sites', select: { id: true },
          where: { id: { equals: c.grant.site } } })) return missing()
        if (c.grant.expiresAt && c.grant.duty === 'site_admin' && c.grant.actions.includes('configure') &&
            c.grant.resource !== 'redirects' && !all.some(user => {
              const p = accountPolicy(user)
              return !p.frozen && p.grants.some(g => g.duty === 'site_admin' && g.site === c.grant?.site &&
                g.resource !== 'redirects' && !g.expiresAt && g.actions.includes('configure'))
            })) throw new AccessProblem('请先为本站指定长期管理员。', 409)
        changed = { ...c.grant, id: randomUUID() }
        if (prior.grants.some(g => covers(g, changed!))) throw new AccessProblem('已有授权覆盖这项职责。', 409)
        next.grants.push(changed)
        break
      }
      case 'revoke': case 'handover': {
        if (!selected) return missing()
        if (action === 'handover') {
          successor = all.find(u => u.id === c.successor)
          if (!successor || successor.id === target.id) return missing()
          const replacement = accountPolicy(successor)
          if (!manage && !replacement.grants.some(g => g.site === selected.site && active(g))) return missing()
          if (replacement.frozen || !replacement.grants.some(g => covers(g, selected))) {
            throw new AccessProblem('接手人须已有同站、同职责且范围和期限足够的授权。', 409)
          }
          if (replacement.version !== c.successorVersion) return stale()
        }
        changed = selected
        next.grants = prior.grants.filter(g => g.id !== selected.id)
        await reassign(tx, target, { ...target, accessPolicy: { ...next, version: prior.version + 1 } }, selected, successor)
        break
      }
      case 'signOut': break
      case 'convert': if (prior.version !== 0) return stale(); break
      case 'freeze': case 'unfreeze':
        next.frozen = action === 'freeze'
        if (prior.frozen === next.frozen) return stale()
        if (next.frozen) {
          const frozen = { ...target,accessPolicy:{...next,version:prior.version+1} }
          for (const grant of prior.grants) {
            if (grant.duty === 'reporter' || grant.duty === 'compliance') {
              await reassign(tx,target,frozen,grant)
            }
          }
        }
        break
      default: return invalid()
    }
    if (!['request', 'dismiss', 'requireStrong'].includes(action)) {
      next.version++
      protectResponsibility(all, target, next)
      await savePolicy(tx, target, next)
    }
    const siteId = changed?.site ?? 'platform'
    const event = await appendEvent(tx, { ...key, objectKind: 'account', objectId: target.id, action, siteId,
      fromRev: prior.version, toRev: next.version, outcome: 'success' })
    const details = JSON.stringify({ reason: c.reason.trim(), grant: changed, successor: successor?.id })
    const db = await database(tx)
    await db.run(sql`UPDATE builder_events SET details=${details} WHERE id=${event} AND object_kind='account'`)
    if (!sameSession()) return stale()
    await completeRequest(tx, { ...key, siteId: 'account', result: { kind: 'account', event } })
    return { ok: true }
  })
}
