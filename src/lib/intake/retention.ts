import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { fail } from '../builder/command-utils'
import { database, firstRow } from '../builder/store'

type Expired = { id:number; record_id:number; kind:string; version:number }
export async function expiredBatch(req: PayloadRequest, site: number) {
  const db = await database(req)
  return db.all<Expired>(sql`SELECT id,record_id,kind,version FROM intake_cases
    WHERE site_id=${site} AND cleared_at IS NULL AND expires_at IS NOT NULL
      AND expires_at<=${new Date().toISOString()} ORDER BY expires_at,id LIMIT 100`)
}

// No read of a message is needed. Retain the opaque deduplication key, dates,
// immutable first-handler audit and row identity so a cleared item cannot come
// back as a legacy submission. Private PDFs are disposed of in the same transaction.
export async function clearBatch(req: PayloadRequest, site: number, rows: Expired[]) {
  const db = await database(req)
  const now = new Date().toISOString()
  for (const row of rows) {
    const changed = await firstRow(db,sql`UPDATE intake_cases SET cleared_at=${now},snapshot='{}',
      input_hash=NULL,notes=NULL,recipient_id=NULL,assigned_to=NULL,version=version+1
      WHERE id=${row.id} AND version=${row.version} AND site_id=${site}
        AND cleared_at IS NULL AND expires_at<=${now} RETURNING id`)
    if (!changed) fail('STALE')
    if (row.kind === 'supplier' || row.kind === 'career') {
      await db.run(sql`DELETE FROM intake_files WHERE case_id=${row.id}`)
    }
    const result = row.kind === 'supplier'
      ? await firstRow(db,sql`UPDATE suppliers SET company_name='已清理',credit_code='',contact_name='已清理',
          phone='',email=NULL,qualifications='已清理',internal_notes=NULL,review_note=NULL,updated_at=${now}
          WHERE site_id=${site} AND id=${row.record_id} RETURNING id`)
      : row.kind === 'inquiry' || row.kind === 'career'
      ? await firstRow(db,sql`UPDATE inquiries SET contact_name='已清理',company_name=NULL,company_address=NULL,
          phone='',email=NULL,product_interest=NULL,quantity_or_budget=NULL,source_page=NULL,
          message='已清理',selection=NULL,attachment_note=NULL,public_reply=NULL,internal_notes=NULL,
          updated_at=${now} WHERE site_id=${site} AND id=${row.record_id} AND category=${row.kind}
          AND attachment_id IS NULL RETURNING id`)
      : row.kind === 'form' && await firstRow(db,sql`UPDATE form_submissions SET contact_phone=NULL,
          submission_data='{}',public_reply=NULL,updated_at=${now}
          WHERE site_id=${site} AND id=${row.record_id} RETURNING id`)
    if (!result) fail('STALE','/cleanup','来件范围已变化，本批未清理。')
  }
  return rows.length
}
