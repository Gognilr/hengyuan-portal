import { sql } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'
import { firstRow } from '../builder/store'

type Progress = {
  receiptNo:string
  category:string
  isAnonymous:number
  phone:string | null
  subject:string | null
  status:string
  publicReply:string | null
  createdAt:string
  updatedAt:string
}

// Select only the receipt projection. The phone is compared on the server.
// Do not use a mutable form title, intake notes, submitted values or a contact
// detail as the public subject. Historical records keep their existing rules.
export async function receiptProgress(payload: Payload, site: number, receipt: string) {
  const form = receipt.startsWith('FM-')
  const kind = form ? 'form' : receipt.startsWith('ZP-') ? 'career' :
    receipt.startsWith('TS-') ? 'complaint' : 'inquiry'
  const source = form ? sql`form_submissions` : sql`inquiries`
  const columns = form
    ? sql`'form' AS category,0 AS isAnonymous,r.contact_phone AS phone,
        json_extract(c.snapshot,'$.form.title') AS subject`
    : sql`r.category,r.is_anonymous AS isAnonymous,r.phone,NULL AS subject`
  const match = form ? sql`c.form_id=r.form_id` : sql`c.form_id IS NULL`
  return firstRow<Progress>(payload.db.drizzle,sql`SELECT ${columns},r.receipt_no AS receiptNo,
    r.status,r.public_reply AS publicReply,r.created_at AS createdAt,r.updated_at AS updatedAt
    FROM ${source} r LEFT JOIN intake_cases c ON c.kind=${kind} AND c.record_id=r.id
    WHERE r.receipt_no=${receipt} AND r.site_id=${site}
      ${form ? sql`` : sql`AND r.category=${kind}`}
      ${kind === 'career' ? sql`AND COALESCE(r.is_anonymous,0)=0` : sql``} AND
      (c.id IS NULL OR (c.site_id=r.site_id AND ${match} AND c.cleared_at IS NULL AND
        ((c.notification='legacy' AND c.expires_at IS NULL) OR
         (c.expires_at>${new Date().toISOString()} AND json_extract(c.snapshot,'$.query')=1))))`)
}

// Never load audit comments, contacts other than the phone check or qualifications.
export async function supplierProgress(payload: Payload, site: number, receipt: string) {
  type Result = Pick<Progress,'receiptNo'|'phone'|'status'|'createdAt'|'updatedAt'>
  return firstRow<Result>(payload.db.drizzle,sql`SELECT r.receipt_no AS receiptNo,r.phone,
    CASE WHEN c.state='withdrawn' THEN 'withdrawn' ELSE r.status END AS status,
    r.created_at AS createdAt,r.updated_at AS updatedAt
    FROM suppliers r LEFT JOIN intake_cases c ON c.kind='supplier' AND c.record_id=r.id
    WHERE r.receipt_no=${receipt} AND r.site_id=${site} AND
      (c.id IS NULL OR (c.site_id=r.site_id AND c.cleared_at IS NULL AND
        ((c.notification='legacy' AND c.expires_at IS NULL) OR
         (c.expires_at>${new Date().toISOString()} AND json_extract(c.snapshot,'$.query')=1))))`)
}
