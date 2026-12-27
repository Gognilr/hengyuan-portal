import { createLocalReq, getPayload, type PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-sqlite'
import config from '@payload-config'
import { readJson } from '@/access/intake'
import { resolveVisitorSite } from '@/lib/site/domain-request'
import { hiddenReceipt, privateHeaders, verifyReceipt } from '@/access/receipt'
import { withinBudget, slowDown } from '@/access/traffic'
import { database, firstRow, withBuilderTransaction } from '@/lib/builder/store'
import { visitorSite } from '@/lib/intake/placements'

type Registration = {
  id:number; status:string; phone:string; caseId:number|null; state:string|null; version:number|null
}

async function withdraw(req:PayloadRequest,site:number,slug:string,receipt:string,phone:string) {
  if ((await visitorSite(req,site,'zh'))?.slug !== slug) return 'hidden'
  const db = await database(req)
  const now = new Date().toISOString()
  const row = await firstRow<Registration>(db,sql`SELECT s.id,s.status,s.phone,c.id AS caseId,c.state,c.version
    FROM suppliers s LEFT JOIN intake_cases c ON c.kind='supplier' AND c.record_id=s.id
    WHERE s.receipt_no=${receipt} AND s.site_id=${site}
      AND (c.id IS NULL OR (c.site_id=s.site_id AND c.cleared_at IS NULL
        AND (c.expires_at>${now} OR (c.notification='legacy' AND c.expires_at IS NULL))))`)
  // The last four digits used for progress lookup do not authorize a withdrawal.
  if (!row || row.phone.replace(/\D/g,'') !== phone) return 'hidden'
  if (row.state === 'withdrawn') return 'done'
  if (!['pending','reviewing','rejected'].includes(row.status)) return 'final'
  if (row.caseId) {
    const changed = await firstRow(db,sql`UPDATE intake_cases SET state='withdrawn',version=version+1,
      recipient_id=NULL,assigned_to=NULL,snapshot=json_set(snapshot,'$.withdrawnAt',${now})
      WHERE id=${row.caseId} AND site_id=${site} AND kind='supplier' AND record_id=${row.id}
      AND version=${row.version} AND cleared_at IS NULL RETURNING id`)
    if (!changed) throw new Error('WITHDRAWAL_CONFLICT')
    await db.run(sql`DELETE FROM intake_files WHERE case_id=${row.caseId}`)
  } else {
    // Do not invent policy, consent or a retention period for a legacy application.
    await db.run(sql`INSERT INTO intake_cases
      (site_id,kind,record_id,snapshot,notification,attempts,version,state)
      VALUES(${site},'supplier',${row.id},${JSON.stringify({withdrawnAt:now})},'legacy',0,1,'withdrawn')`)
  }
  await db.run(sql`UPDATE suppliers SET updated_at=${now} WHERE site_id=${site} AND id=${row.id}`)
  return 'done'
}

export async function POST(request:Request) {
  try {
    const body = await readJson(request,2048)
    if (!body || typeof body.siteSlug !== 'string' || typeof body.phone !== 'string' ||
        !/^\+?[\d ().-]{4,40}$/.test(body.phone.trim()) ||
        Object.keys(body).some(k => !['siteSlug','receiptNo','phone'].includes(k))) return hiddenReceipt()
    const phone = body.phone.replace(/\D/g,'')
    if (phone.length<4) return hiddenReceipt()
    const payload = await getPayload({config})
    const site = await resolveVisitorSite(request,payload,{siteSlug:body.siteSlug})
    if (!site) return hiddenReceipt()
    if (!withinBudget(site.id,'lookup')) return slowDown()
    const receipt = verifyReceipt(payload.secret,site.id,body.receiptNo)
    if (!receipt?.startsWith('SRM-')) return hiddenReceipt()
    const req = await createLocalReq({fallbackLocale:false},payload)
    const result = await withBuilderTransaction(req,tx => withdraw(tx,site.id,site.slug,receipt,phone))
    if (result === 'hidden') return hiddenReceipt()
    if (result === 'final') return Response.json({error:'该申请已准入，无法撤回。'},{status:409,headers:privateHeaders})
    return Response.json({ok:true},{headers:privateHeaders})
  } catch {
    return Response.json({error:'无法确认撤回结果，请使用同一回执重试。'},{status:503,headers:privateHeaders})
  }
}
