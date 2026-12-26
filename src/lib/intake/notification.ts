import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { database, firstRow } from '../builder/store'
import { activeRecipient } from './rules'

type Notice = {
  site_id:number; recipient_id:number | null; form_id:number | null
  notification:string; attempts:number
}

// The notification is a badge on the designated person's private workbench.
// There is no email fallback and no copy of the message or contact details.
export async function retryNotification(req: PayloadRequest, caseId: number): Promise<'failed' | 'sent'> {
  const db = await database(req)
  const at = new Date().toISOString()
  const row = await firstRow<Notice>(db,sql`SELECT site_id,recipient_id,form_id,notification,attempts
    FROM intake_cases WHERE id=${caseId} AND cleared_at IS NULL AND expires_at>${at}
    AND notification IN ('pending','failed','sent')`)
  if (!row) return 'failed'
  if (row.notification === 'sent') return 'sent'
  const sent = await activeRecipient(req,row.recipient_id,row.site_id,row.form_id)
  const outcome = sent ? 'sent' : 'failed'
  const changed = await firstRow(db,sql`UPDATE intake_cases SET notification=${outcome},
    attempts=attempts+1,notified_at=${at} WHERE id=${caseId} AND attempts=${row.attempts}
    AND cleared_at IS NULL AND notification IN ('pending','failed') RETURNING id`)
  if (!changed) throw new Error('INTAKE_NOTICE_CONFLICT')
  await db.run(sql`INSERT INTO intake_attempts(case_id,attempt,at,outcome,reason)
    VALUES(${caseId},${row.attempts+1},${at},${outcome},${sent ? 'WORKBENCH' : 'RECIPIENT_UNAVAILABLE'})`)
  return outcome
}
