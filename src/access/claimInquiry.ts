import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { database, firstRow, withBuilderTransaction } from '../lib/builder/store'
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
  return withBuilderTransaction(req, async tx => {
    const actor = await currentAccount(tx)
    if (!actor?._sid) return denied(401, 'LOGIN_REQUIRED')
    const binding = tx.headers.get('x-portal-account')
    if (binding !== null && binding !== `${actor.id}/${policyVersion(actor)}`) return denied(403, 'DENIED')
    if (!hasAction(actor, 'claim')) return denied(403, 'DENIED')
    const db = await database(tx)
    const row = await firstRow<RecordScope>(db, sql`
      SELECT site_id AS site, category, is_anonymous AS isAnonymous, source_page AS sourcePage,
        status, claimed_by AS claimedBy, assigned_to AS assignedTo, claimed_at AS claimedAt
      FROM inquiries WHERE id = ${id}`)
    const queue = row && inquiryQueue(row)
    if (!row || !queue || !can(actor, 'receive', row.site, queue, id)) return denied(404, 'NOT_FOUND')
    if (!can(actor, 'claim', row.site, queue, id)) return denied(403, 'DENIED')
    if (row.status === 'processing' && (row.assignedTo ?? row.claimedBy) === actor.id) {
      return receipt(row, true)
    }

    const returning = sql`RETURNING status, claimed_by AS claimedBy,
      assigned_to AS assignedTo, claimed_at AS claimedAt`
    const now = sql`strftime('%Y-%m-%dT%H:%M:%fZ','now')`
    const previous = row.assignedTo ?? row.claimedBy
    const reassign = row.status === 'processing' && await needsHandler(tx, previous, row.site, queue, id)
    const change = reassign
      ? sql`UPDATE inquiries SET assigned_to = ${actor.id}, updated_at = ${now}
          WHERE id = ${id} AND status = 'processing' AND COALESCE(assigned_to, claimed_by) = ${previous} ${returning}`
      : sql`UPDATE inquiries SET status = 'processing', claimed_by = ${actor.id},
          claimed_by_name = ${actor.displayName}, assigned_to = ${actor.id},
          claimed_at = ${now}, updated_at = ${now}
          WHERE id = ${id} AND status = 'new' AND claimed_by IS NULL
          AND assigned_to IS NULL AND claimed_at IS NULL ${returning}`
    const updated = await firstRow<Claim>(db, change)
    return updated ? receipt(updated, false) : denied(409, 'NOT_CLAIMABLE')
  })
}
