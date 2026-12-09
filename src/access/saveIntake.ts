import { createHmac } from 'node:crypto'
import type { Payload } from 'payload'
type Inbox = 'inquiries' | 'suppliers' | 'form-submissions'
// The database UNIQUE receipt number is the serialization point, not process-local memory.
// A key is scoped to the submitted values, site, type, and original submit date.
export async function saveIntake(payload: Payload, req: Request, collection: Inbox, values: any) {
  const key = req.headers.get('Idempotency-Key')
  if (!key) return payload.create({ collection, data: values, overrideAccess: true })
  const m = /^(\d{8})-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.exec(key)
  if (!m) throw new TypeError('Invalid submission identifier')
  const prefix =
    collection === 'suppliers'
      ? 'SRM'
      : collection === 'form-submissions'
        ? 'FM'
        : { inquiry: 'XJ', career: 'ZP', complaint: 'TS' }[String(values.category)] || 'XJ'
  const hash = createHmac('sha256', payload.secret)
    .update('portal:intake:v1\0' + key + '\0' + collection + '\0' + JSON.stringify(values))
    .digest('hex')
    .slice(0, 32)
    .toUpperCase()
  const receiptNo = prefix + '-' + m[1] + '-' + hash
  const existing = async () =>
    (
      await payload.find({
        collection,
        where: { and: [{ receiptNo: { equals: receiptNo } }, { site: { equals: values.site } }] },
        depth: 0,
        limit: 1,
        overrideAccess: true,
      })
    ).docs[0]
  const prev = await existing()
  if (prev) return prev
  try {
    return await payload.create({ collection, data: { ...values, receiptNo }, overrideAccess: true })
  } catch (e) {
    const won = await existing()
    if (won) return won
    throw e
  }
}
