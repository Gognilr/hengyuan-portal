import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { accountPolicy, active } from '../../access/policy'
import { fail, fields, key, signature, type Obj, type Reply } from './command-utils'
import { preflight, provision } from './provision'
import { permission, replay, write } from './request'
import { checkSitePath } from './site-identity'
import { creationOwner, requireLifecycle } from './site-lifecycle'
import { database, firstRow, readRequest } from './store'

type Intent = { input_hash: string; grants_hash: string; proposal: string }
const actorKey = (req: PayloadRequest, requestId: string) => req.user!.id + '/' + requestId
const oneDay = 24 * 60 * 60 * 1000
const creationFields = ['requestId','plan','enterpriseId','enterpriseName','copyFrom']

function grantsHash(req: PayloadRequest) {
  const policy = accountPolicy(req.user)
  const grants = policy.grants.filter(g => active(g)).map(g => g.id).sort()
  return signature('site-intent', { version: policy.version, grants })
}

function checkOwnerAccess(req: PayloadRequest, body: Obj) {
  if ('enterpriseId' in body || 'enterpriseName' in body) requireLifecycle(req)
}

async function savedIntent(req: PayloadRequest, requestId: string) {
  const db = await database(req)
  const row = await firstRow<Intent>(db, sql`SELECT input_hash,grants_hash,proposal FROM site_intents
    WHERE actor_request=${actorKey(req, requestId)} AND expires_at>${new Date().toISOString()}`)
  if (!row) return
  permission(req, null)
  if (row.grants_hash !== grantsHash(req)) fail('STALE', '/requestId', '授权已变化，请重新核对站点列表和建站方案。')
  const body = fields(JSON.parse(row.proposal), creationFields)
  if (body.requestId !== requestId || signature('sites', body) !== row.input_hash) fail('STALE')
  checkOwnerAccess(req, body)
  return { body, hash: row.input_hash }
}

// Only the opaque key may be retained in the browser. Never return the
// temporary proposal through the request log or a cross-account lookup.
export async function preparedStatus(req: PayloadRequest, requestId: string): Promise<Reply> {
  const saved = await savedIntent(req, requestId)
  if (!saved) fail('NOT_FOUND')
  if (saved.body.copyFrom !== undefined) await preflight(req, saved.body.plan, undefined, saved.body.copyFrom)
  return { status: 200, body: { requestId, state: 'pending', step: 'prepared', retryable: true } }
}

// A separate, explicit final-confirmation step protects the form across a
// lost tab. It reserves no path and creates no tenant, grant or success event.
// Direct clients may still POST the complete original plan in one transaction.
export async function createSiteCommand(req: PayloadRequest, input: Obj, prepare: boolean): Promise<Reply> {
  permission(req, null)
  const body = fields(input, creationFields)
  const requestId = key(body.requestId)
  const resume = !('plan' in body)
  if (resume && (prepare || Object.keys(body).length !== 1)) fail('FORMAT')
  checkOwnerAccess(req, body)
  const db = await database(req)
  const actorRequest = actorKey(req, requestId)
  // Expiry is checked on every lookup, cleanup runs on the next creation
  // command. A GET never mutates a previous request.
  const now = Date.now()
  await db.run(sql`DELETE FROM site_intents WHERE expires_at<=${new Date(now).toISOString()}`)
  const receipt = await readRequest(req, { actorId: req.user!.id, requestId })
  if (receipt) {
    if (receipt.operation !== 'sites' || (!resume && receipt.inputHash !== signature('sites', body))) fail('KEY_REUSED')
    if (receipt.state === 'pending') return { status: 202, body: { requestId, state: 'pending' } }
    if (receipt.state !== 'ready') fail('RETRY_LATER')
    return { status: 200, body: replay(req, receipt.siteId, receipt.result) }
  }
  const saved = await savedIntent(req, requestId)
  if (resume && !saved) fail('NOT_FOUND')
  if (saved && !resume && saved.hash !== signature('sites', body)) fail('KEY_REUSED')
  if (prepare) {
    if (saved && body.copyFrom !== undefined) await preflight(req, body.plan, undefined, body.copyFrom)
    if (!saved) {
      const { plan, structure } = await preflight(req, body.plan, undefined, body.copyFrom)
      await creationOwner(req, body, plan.site.name)
      await checkSitePath(req, plan.site.slug)
      await db.run(sql`INSERT INTO site_intents(actor_request,grants_hash,input_hash,expires_at,proposal)
        VALUES(${actorRequest},${grantsHash(req)},${signature('sites', body)},
          ${new Date(structure?.copyFrom.expiresAt ?? now + oneDay).toISOString()},${JSON.stringify(body)})`)
    }
    return { status: 200, body: { requestId, state: 'prepared' } }
  }

  const source = saved?.body ?? body
  return write(req, 'sites', source, null, async k => {
    const created = await provision(req, k, source.plan, source)
    // Failure at any later step, including commit, also restores the intent.
    await db.run(sql`DELETE FROM site_intents WHERE actor_request=${actorRequest}`)
    return created
  })
}
