import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { database, firstRow } from '../builder/store'
import { inquirySource, type DeskEvent, type DeskQueue } from './desk-contract'

// The case stays in place after disposal. Only rows predating channel policy
// can lack a retention deadline. Use the same guard in every queue operation.
export const liveCase = sql`c.cleared_at IS NULL AND c.state IS NOT 'withdrawn' AND (
  (c.expires_at IS NULL AND c.notification='legacy') OR julianday(c.expires_at)>julianday('now'))`

export async function moveCase(req: PayloadRequest, site: number, kind: DeskQueue, id: number,
  event: DeskEvent, assignedTo: number) {
  const db = await database(req)
  const onCase = !inquirySource(kind)
  const assignment = onCase ? sql`assigned_to=${assignedTo},` : sql``
  return firstRow(db, sql`UPDATE intake_cases AS c SET ${assignment}
    state=${assignedTo ? 'claimed' : 'transfer'}, version=version+1,
    notes=json_insert(COALESCE(notes,'[]'),'$[#]',json(${JSON.stringify(event)}))
    WHERE c.kind=${kind} AND c.site_id=${site} AND c.record_id=${id} AND ${liveCase}
    ${onCase ? sql`AND COALESCE(assigned_to,claimed_by)=${event.from}` : sql``}
    RETURNING id`)
}
