import { createHmac, randomInt } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import { createLocalReq, getPayload, type PayloadRequest } from 'payload'
import config from '@payload-config'
import { moduleEnabled } from '../../access/publicSite'
import { hasAsciiControl } from '../ascii-controls'
import { canonical, fail, fields, type Language, type Obj } from '../builder/command-utils'
import { database, firstRow, withPreviewRead } from '../builder/store'
import { applicationFile } from './applications'
import { visitorSite } from './placements'
import type { ProtectedQueue, PublicProtected } from './protected-contract'
import { newProtectedReceipt, signProtectedReceipt, verifyProtectedReceipt } from './protected-receipt'
import { eligible, protectedAudit, protectedRules } from './protected-rules'

async function resolve(req:PayloadRequest, siteId:number, locale:Language, queue:ProtectedQueue) {
  const site = await visitorSite(req,siteId,locale)
  if (!site) return
  const { owner, revision, routes } = await protectedRules(req,siteId,queue)
  const route = routes.find(r => r.locale === locale)
  if (!route?.approved || !route.guidance) return
  const { guidance, recipientId, purpose, notice, noticeVersion, retentionDays, attachment } = route
  const open = moduleEnabled(site,'inquiries') && route.open && !!recipientId &&
    (await eligible(req,siteId,queue)).some(r => r.id === recipientId)
  const query = open && route.query && moduleEnabled(site,'selfService')
  const view:PublicProtected = open ? {
    queue,locale,guidance,open,purpose,reason:route.reason,notice,noticeVersion,retentionDays,query,attachment,
    anonymous:route.anonymous,
    version:createHmac('sha256',req.payload.secret).update(canonical({
      domain:'portal:protected:rules:v1',owner,siteId,slug:site.slug,queue,revision,route,query,
    })).digest('hex'),
  } : {
    queue,locale,guidance,open:false,version:'',purpose:'',reason:'',notice:'',noticeVersion:'',
    retentionDays:0,query:false,attachment:false,anonymous:false,
  }
  return {view,owner,recipientId,slug:site.slug}
}

export async function publicProtected(siteId:number, locale:Language, queue:ProtectedQueue):Promise<PublicProtected|null> {
  try {
    const payload = await getPayload({config})
    const req = await createLocalReq({locale,fallbackLocale:false},payload)
    return await withPreviewRead(req,async tx => (await resolve(tx,siteId,locale,queue))?.view ?? null)
  } catch {
    return null
  }
}

const common = ['action','siteId','siteSlug','locale']
function text(value:unknown, limit:number, multiline = false) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit ||
      hasAsciiControl(value,multiline ? 'TAB+LF' : undefined)) fail('FORMAT')
  return value.trim()
}

async function lookup(req:PayloadRequest, site:number, owner:string, view:PublicProtected, body:Obj) {
  fields(body,[...common,'receiptNo','phoneLast4'])
  const {queue,locale} = view
  const receipt = verifyProtectedReceipt(req.payload.secret,site,owner,queue,locale,body.receiptNo)
  if (!view.query || !receipt) fail('NOT_FOUND')
  type Status = {
    id:number; state:'new'|'working'|'resolved'; anonymous:number; phone:string|null; reply:string|null
  }
  const reply = queue === 'complaint' ? sql`CASE WHEN state='resolved' THEN reply END` : sql`NULL`
  const row = await firstRow<Status>(await database(req),sql`SELECT id,state,anonymous,phone,${reply} AS reply
    FROM protected_cases WHERE receipt=${receipt} AND queue=${queue} AND locale=${locale}
      AND site_id=${site} AND owner=${owner} AND legacy_id IS NULL AND cleared_at IS NULL
      AND state IN ('new','working','resolved') AND expires_at>${new Date().toISOString()}
      AND json_type(snapshot,'$.query')='true'`)
  if (!row) fail('NOT_FOUND')
  if (row.anonymous === 1) {
    if (!view.anonymous || body.phoneLast4 !== undefined) fail('NOT_FOUND')
  } else {
    const last = body.phoneLast4
    if (row.anonymous !== 0 || typeof last !== 'string' || !/^\d{4}$/.test(last) ||
        !row.phone?.replace(/\D/g,'').endsWith(last)) fail('NOT_FOUND')
  }
  await protectedAudit(req,site,queue,row.id,null,'query')
  return {status:200,body:{ok:true,state:row.state,...(row.reply && {reply:row.reply})}}
}

// Caller holds one write transaction for live authorisation, receipt and audit.
// No generic inbox, media upload, contact notification or search index is used.
export async function protectedRequest(req:PayloadRequest, site:number, locale:Language,
  queue:ProtectedQueue, body:Obj, key:string|null) {
  const route = await resolve(req,site,locale,queue)
  if (!route?.view.open || !route.recipientId || route.slug !== body.siteSlug || body.siteId !== site) fail('NOT_FOUND')
  const {view,owner,recipientId} = route
  if (body.action === 'query') return lookup(req,site,owner,view,body)
  fields(body,[...common,'consent','version','message','anonymous','contactName','phone','attachment'])
  if (body.action !== 'submit' || body.consent !== true || typeof body.anonymous !== 'boolean' ||
      !key || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) fail('FORMAT')
  if (body.version !== view.version) fail('STALE')
  const anonymous = body.anonymous
  if (anonymous && (!view.anonymous || body.contactName !== undefined || body.phone !== undefined)) fail('FORMAT')
  const name = anonymous ? null : text(body.contactName,120)
  const phone = anonymous ? null : text(body.phone,40)
  if (phone && (!/^\+?[\d ().-]+$/.test(phone) || phone.replace(/\D/g,'').length < 4)) fail('FORMAT')
  const message = text(body.message,8000,true)
  if (body.attachment !== undefined && !view.attachment) fail('FORMAT')
  const file = applicationFile(body.attachment)
  const digest = (purpose:string, data:unknown) => createHmac('sha256',req.payload.secret)
    .update(canonical(['portal:protected:v1',site,owner,queue,purpose,data])).digest('hex')
  const requestKey = digest('key',key.toLowerCase())
  const inputHash = digest('input',{...body,attachment:file?.digest ?? null})
  const db = await database(req)
  const received = (receipt:string, replayed:boolean) => ({
    status:replayed ? 200 : 201,
    body:{ok:true,query:view.query,receiptNo:signProtectedReceipt(req.payload.secret,site,owner,queue,locale,receipt)},
  })
  const previous = await firstRow<{receipt:string|null}>(db,sql`SELECT CASE
    WHEN locale=${locale} AND input_hash=${inputHash} AND legacy_id IS NULL AND cleared_at IS NULL
      AND expires_at>${new Date().toISOString()} AND state IN ('new','working','resolved') THEN receipt END AS receipt
    FROM protected_cases WHERE site_id=${site} AND owner=${owner} AND queue=${queue} AND request_key=${requestKey}`)
  if (previous) {
    if (!previous.receipt) fail('KEY_REUSED')
    return received(previous.receipt,true)
  }

  const now = new Date()
  const receipt = newProtectedReceipt(queue,now)
  const at = now.toISOString()
  const expires = new Date(now.getTime() + view.retentionDays * 86400000).toISOString()
  const snapshot = JSON.stringify({
    locale,version:view.version,purpose:view.purpose,reason:view.reason,notice:view.notice,noticeVersion:view.noticeVersion,
    consentAt:at,retentionDays:view.retentionDays,query:view.query,attachment:!!file,notification:'protected',
  })
  const id = randomInt(2**40,2**47)
  const created = await firstRow<{id:number}>(db,sql`INSERT INTO protected_cases
    (id,site_id,owner,queue,locale,receipt,request_key,input_hash,snapshot,recipient_id,anonymous,
      contact_name,phone,message,expires_at,created_at,updated_at)
    VALUES(${id},${site},${owner},${queue},${locale},${receipt},${requestKey},${inputHash},${snapshot},
      ${recipientId},${anonymous ? 1 : 0},${name},${phone},${message},${expires},${at},${at}) RETURNING id`)
  if (created?.id !== id) fail('RETRY_LATER')
  if (file) await db.run(sql`INSERT INTO protected_files (case_id,digest,content) VALUES (${id},${file.digest},${file.content})`)
  await protectedAudit(req,site,queue,id,null,'submit',recipientId)
  // A time-limited grant can lapse while data is being written.
  if (!(await eligible(req,site,queue)).some(r => r.id === recipientId)) fail('DENIED')
  return received(receipt,false)
}
