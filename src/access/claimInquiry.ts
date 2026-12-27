import { setTimeout as delay } from 'node:timers/promises'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { BuilderStoreError, database, firstRow, withBuilderTransaction } from '../lib/builder/store'
import { liveCase, moveCase } from '../lib/intake/desk-history'
import { currentAccount } from './current'
import { inquiryQueue, needsHandler } from './inbox'
import { can, hasAction, policyVersion } from './policy'

type Claim = {
  status: string
  claimedBy: number | null
  assignedTo: number | null
  claimedAt: string | null
}
type RecordScope = Claim & {
  caseId: number | null
  site: number
  category: string
  isAnonymous: number | null
  sourcePage: string | null
}

const denied = (http: number, code: string) => ({ http, body: { ok: false, code } })
const receipt = (row: Claim, replayed: boolean) => ({
  http: 200,
  body: {
    ok: true, status: row.status, claimedAt: row.claimedAt, claimedBy: row.claimedBy,
    assignedTo: row.assignedTo ?? row.claimedBy, replayed,
  },
})

/** The session, current grants, queue and assignment belong to the same SQLite
 * write transaction. A repeat by the current assignee returns the original receipt. */
export async function claimInquiry(req: PayloadRequest, id: number) {
  const adapter = req.payload.db
  const { drizzle, sessions } = adapter
  const canRetry = () => !req.transactionID && !req.signal?.aborted && req.payload.db === adapter &&
    !!drizzle && !!sessions && adapter.drizzle === drizzle && adapter.sessions === sessions
  let entered = false
  const attempt = () => withBuilderTransaction(req, tx => {
    entered = true
    return claimInTransaction(tx, id)
  })

  // Let a concurrent writer finish before opening a fresh transaction. Once
  // the callback ran, even an unconfirmed commit must never replay the claim.
  for (const ms of [10, 20, 40]) {
    try {
      return await attempt()
    } catch (error) {
      if (entered || !(error instanceof BuilderStoreError) || error.code !== 'RETRY_LATER' || !canRetry()) throw error
      await delay(ms)
      if (!canRetry()) throw error
    }
  }
  return attempt()
}

export async function claimInTransaction(tx: PayloadRequest, id: number) {
    const actor = await currentAccount(tx)
    if (!actor?._sid) return denied(401, 'LOGIN_REQUIRED')
    const binding = tx.headers.get('x-portal-account')
    if (binding !== null && binding !== `${actor.id}/${policyVersion(actor)}`) return denied(403, 'DENIED')
    if (!hasAction(actor, 'claim')) return denied(403, 'DENIED')
    const db = await database(tx)
    const row = await firstRow<RecordScope>(db, sql`
      SELECT i.site_id AS site, i.category, i.is_anonymous AS isAnonymous, i.source_page AS sourcePage,
        i.status, i.claimed_by AS claimedBy, i.assigned_to AS assignedTo, i.claimed_at AS claimedAt, c.id AS caseId
      FROM inquiries i LEFT JOIN intake_cases c ON c.kind=i.category AND c.record_id=i.id
      WHERE i.id = ${id} AND (c.id IS NULL OR (i.category IN ('inquiry','career')
        AND c.site_id=i.site_id AND ${liveCase}))`)
    const queue = row && inquiryQueue(row)
    if (!row || !queue || queue === 'complaint' || queue === 'report' ||
        !can(actor, 'receive', row.site, queue, id)) return denied(404, 'NOT_FOUND')
    if (!can(actor, 'claim', row.site, queue, id)) return denied(403, 'DENIED')
    if (row.status === 'processing' && (row.assignedTo ?? row.claimedBy) === actor.id) {
      return receipt(row, true)
    }

    const returning = sql`RETURNING status, claimed_by AS claimedBy,
      assigned_to AS assignedTo, claimed_at AS claimedAt`
    const now = sql`strftime('%Y-%m-%dT%H:%M:%fZ','now')`
    const previous = row.assignedTo ?? row.claimedBy
    // The desk adopts unassigned legacy records under a revision check before taking them over.
    const reassign = row.status === 'processing' && ((previous == null && row.caseId != null) ||
      await needsHandler(tx, previous, row.site, queue, id))
    const change = reassign
      ? sql`UPDATE inquiries SET assigned_to = ${actor.id}, updated_at = ${now}
          WHERE id = ${id} AND status = 'processing' AND COALESCE(assigned_to, claimed_by) IS ${previous} ${returning}`
      : sql`UPDATE inquiries SET status = 'processing', claimed_by = ${actor.id},
          claimed_by_name = ${actor.displayName}, assigned_to = ${actor.id},
          claimed_at = ${now}, updated_at = ${now}
          WHERE id = ${id} AND status = 'new' AND claimed_by IS NULL
          AND assigned_to IS NULL AND claimed_at IS NULL ${returning}`
    const updated = await firstRow<Claim>(db, change)
    if (updated && row.caseId && (queue === 'inquiry' || queue === 'career') && !await moveCase(tx,row.site,queue,id,{
      action:'claim',at:new Date().toISOString(),actor:actor.id,from:previous,to:actor.id,
    },actor.id)) throw new Error('INTAKE_CLAIM_CONFLICT')
    return updated ? receipt(updated, false) : denied(409, 'NOT_CLAIMABLE')
}
