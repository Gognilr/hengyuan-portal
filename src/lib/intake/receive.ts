import { createHmac } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { NextResponse } from 'next/server'
import { inquirySelection } from '../../access/inquirySelection'
import { validTextFields } from '../../access/intake'
import { moduleEnabled } from '../../access/publicSite'
import { publicReceipt, privateHeaders } from '../../access/receipt'
import type { CustomForm } from '../../payload-types'
import { canonical, CommandError, fail, fields, language, type Obj } from '../builder/command-utils'
import { database, firstRow, withBuilderTransaction } from '../builder/store'
import { optionalFields, type PublicIntake, type IntakeKind } from './contract'
import { application, applicationFile, registration } from './applications'
import { retryNotification } from './notification'
import { formOptions, visitorSite } from './placements'
import { resolveIntake } from './public'
import { activeRecipient } from './rules'

const telephone = (v: string) => /^\+?[\d ().-]{4,40}$/.test(v) && v.replace(/\D/g,'').length >= 4
const email = (v: string) => v.length <= 254 && /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/u.test(v)
const clean = (value: unknown) => typeof value === 'string' ? value.trim() : ''
function customInput(body: Obj, form: CustomForm) {
  fields(body,['siteSlug','siteId','values','intake'])
  const values = fields(body.values,form.fields.map(f => f.name))
  const answers: Record<string,string> = {}
  let contactPhone = ''
  let legacyPhone = ''
  for (const f of form.fields) {
    const raw = values[f.name]
    if (raw !== undefined && (typeof raw !== 'string' || raw.length > 4000)) fail('FORMAT')
    const value = clean(raw)
    if (!value && f.required) fail('FORMAT')
    if (!value) continue
    if (f.fieldType === 'select' && !formOptions(f.optionsText).includes(value)) fail('FORMAT')
    if (f.fieldType === 'email' && !email(value)) fail('FORMAT')
    if (f.fieldType === 'tel') {
      if (!telephone(value)) fail('FORMAT')
      contactPhone ||= value
    } else if (/phone|tel|mobile/i.test(f.name) && telephone(value)) {
      legacyPhone ||= value
    }
    answers[f.name] = value
  }
  if (!Object.keys(answers).length) fail('FORMAT')
  return { submissionData:answers,contactPhone:contactPhone || legacyPhone }
}

async function businessInput(req: PayloadRequest, site: number, body: Obj, view: PublicIntake, source: string) {
  fields(body,['siteSlug','siteId','category','sourcePage','intake','contactName','phone','message','selection',...view.optional])
  if (!validTextFields(body,{contactName:120,phone:40,message:8000,companyName:200,
      email:160,companyAddress:240,productInterest:240,quantityOrBudget:160,sourcePage:500})) fail('FORMAT')
  const contactName = clean(body.contactName), phone = clean(body.phone), message = clean(body.message)
  if (!contactName || !telephone(phone) || !message || (body.email && !email(clean(body.email)))) fail('FORMAT')
  const selection = body.selection === undefined ? null : await inquirySelection(req.payload,site,body.selection,req)
  if (body.selection !== undefined && (!selection || selection.locale !== view.locale ||
      view.placement !== 'product:' + selection.productId || body.productInterest !== undefined ||
      selection.formKey && (selection.applicationId || selection.gradeCodes.length))) fail('FORMAT')
  const extra = Object.fromEntries(optionalFields.filter(k => view.optional.includes(k) && clean(body[k]))
    .map(k => [k,clean(body[k])]))
  return {
    contactName, phone, message, sourcePage:source, ...extra,
    ...(selection && {selection:{...selection},
      productInterest:[selection.productName,selection.formName,...selection.gradeCodes].filter(Boolean).join(' · ')}),
  }
}

type Received = {
  id:number; receipt:string; query:boolean; notification:string; replayed:boolean; status?:string
}
type Existing = {
  id:number; input_hash:string | null; receipt:string | null; notification:string
  expired:number; query:number | null; status:string | null; kind:string
}
function submission(body: Obj) {
  const meta = fields(body.intake,['placement','locale','version','consent'])
  const locale = language(meta.locale)
  const { placement, version } = meta
  if (typeof placement !== 'string' || placement.length > 48 || meta.consent !== true ||
      typeof version !== 'string' || !/^[a-f0-9]{64}$/.test(version)) fail('FORMAT')
  return {locale,placement,version}
}

async function receive(req: PayloadRequest, site: number, body: Obj, key: string, kind: IntakeKind, slug?: string): Promise<Received> {
  const { locale, placement, version } = submission(body)
  const digest = (scope: string, content: string) => createHmac('sha256',req.payload.secret)
    .update('portal:intake:' + scope + '\0' + site + '\0' + content).digest('hex')
  const requestKey = digest('key',key.toLowerCase())
  const inputHash = digest('values',canonical({kind,form:slug ?? null,body}))
  const db = await database(req)

  // Retrying a lost response is a read, even after withdrawal or a change of
  // version. Never reissue a notification, accept new content or revive expiry.
  const previous = await firstRow<Existing>(db,sql`SELECT c.id,c.kind,c.input_hash,c.notification,
    (c.cleared_at IS NOT NULL OR c.expires_at<=${new Date().toISOString()}) AS expired,
    json_extract(c.snapshot,'$.query') AS query,
    CASE WHEN c.state='withdrawn' THEN 'withdrawn' ELSE s.status END AS status,
    COALESCE(i.receipt_no,f.receipt_no,s.receipt_no) AS receipt
    FROM intake_cases c LEFT JOIN inquiries i ON i.id=c.record_id AND i.site_id=c.site_id
      AND c.kind IN ('career','inquiry') AND i.category=c.kind
    LEFT JOIN form_submissions f ON f.id=c.record_id AND f.site_id=c.site_id AND c.kind='form'
    LEFT JOIN suppliers s ON s.id=c.record_id AND s.site_id=c.site_id AND c.kind='supplier'
    WHERE c.site_id=${site} AND c.request_key=${requestKey}`)
  if (previous) {
    const current = await visitorSite(req,site,locale)
    if (!current || current.slug !== body.siteSlug) fail('NOT_FOUND')
    if (previous.kind !== kind || previous.expired || !previous.receipt || previous.input_hash !== inputHash) fail('KEY_REUSED')
    return {id:previous.id,receipt:previous.receipt,notification:previous.notification,replayed:true,
      ...(kind === 'supplier' && {status:previous.status === 'withdrawn' ? 'withdrawn' : 'pending'}),
      query:!!previous.query && moduleEnabled(current,'selfService')}
  }
  const route = await resolveIntake(req,site,locale,placement)
  if (!route || route.slug !== body.siteSlug || route.view.kind !== kind || route.view.form?.slug !== slug) fail('NOT_FOUND')
  const {view,recipientId,source} = route
  if (!view.open || !recipientId) fail('DENIED')
  if (view.version !== version) fail('STALE')
  const {form,query,purpose,notice,noticeVersion,reason,retentionDays,optional} = view
  const career = kind === 'career' ? await application(req,site,body,view,source) : undefined
  const supplier = kind === 'supplier' ? registration(body,view) : undefined
  const file = (career || supplier) && optional.includes('attachment') ? applicationFile(body.attachment) : undefined
  const now = Date.now()
  const snapshot = JSON.stringify({
    purpose,noticeVersion,notice,reason,retentionDays,query,optional,locale,placement,version,
    consentAt:new Date(now).toISOString(),attachments:!!file,disposal:'erase',notification:'workbench',
    ...(career && {job:career.snapshot}),
    ...(form && {form:{id:form.id,title:form.title,updatedAt:form.updatedAt,
      fields:form.fields.map(({name,label,fieldType,required,optionsText}) => ({name,label,fieldType,required,optionsText}))}}),
  })
  const expires = new Date(now + retentionDays * 86400000).toISOString()
  const common = { req,depth:0,overrideAccess:true } as const
  const created = supplier
    ? await req.payload.create({...common,collection:'suppliers',
        data:{site,receiptNo:'',status:'pending',...supplier}})
    : career
    ? await req.payload.create({...common,collection:'inquiries',
        data:{site,receiptNo:'',status:'new',category:'career',isAnonymous:false,...career.values}})
    : form
    ? await req.payload.create({ ...common,collection:'form-submissions',
        data:{ site,receiptNo:'',form:form.id,status:'new',...customInput(body,form) } })
    : await req.payload.create({ ...common,collection:'inquiries',
        data:{ site,receiptNo:'',category:'inquiry',status:'new',isAnonymous:false,
          ...await businessInput(req,site,body,view,source) } })
  if (!created.receiptNo) fail('RETRY_LATER')
  // A time-limited grant can expire even while other writes are locked out.
  if (!await activeRecipient(req,recipientId,site,form?.id,kind)) fail('DENIED')
  const row = await firstRow<{id:number}>(db,sql`INSERT INTO intake_cases
    (site_id,kind,record_id,form_id,recipient_id,request_key,input_hash,snapshot,expires_at,notification,attempts,version)
    VALUES(${site},${kind},${created.id},${form?.id ?? null},${recipientId},${requestKey},${inputHash},
      ${snapshot},${expires},'pending',0,1) RETURNING id`)
  if (!row) fail('RETRY_LATER')
  if (file) await db.run(sql`INSERT INTO intake_files (case_id,digest,content) VALUES (${row.id},${file.digest},${file.content})`)
  if (career && !(Date.parse(career.snapshot.deadline)>Date.now())) fail('NOT_FOUND')
  return {id:row.id,receipt:created.receiptNo,query,notification:'pending',replayed:false,
    ...(supplier && {status:'pending'})}
}

const failure = (status: number, error: string) => NextResponse.json({error},{status,headers:privateHeaders})
export async function acceptSubmission(payload: Payload, request: Request, site: number, body: Obj,
  target?: string | {kind:'career'|'supplier'}) {
  const slug = typeof target === 'string' ? target : undefined
  const kind = typeof target === 'string' ? 'form' : target?.kind ?? 'inquiry'
  const key = request.headers.get('Idempotency-Key')
  if (!key || !/^\d{8}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    return failure(400,'请求标识无效。')
  }
  try {
    const req = await createLocalReq({fallbackLocale:false},payload)
    const result = await withBuilderTransaction(req,tx => receive(tx,site,body,key,kind,slug))
    if (!result.replayed) {
      // Receipt and pending reminder were committed together. A transport or
      // transaction failure here cannot roll back or duplicate that receipt.
      try { result.notification = await withBuilderTransaction(req,tx => retryNotification(tx,result.id)) }
      catch { result.notification = 'pending' }
    }
    return NextResponse.json({
      ok:true,receiptNo:publicReceipt(payload.secret,site,result.receipt),
      ...(kind === 'supplier' ? {status:result.status} : kind !== 'form' && {category:kind}),
      query:result.query,notification:result.notification,
    },{status:result.replayed ? 200 : 201,headers:privateHeaders})
  } catch (error) {
    if (error instanceof CommandError) {
      if (error.code === 'FORMAT') return failure(400,'请核对本次填写的内容与告知。')
      if (error.code === 'STALE' || error.code === 'KEY_REUSED') return failure(409,'请刷新页面并重新核对受理规则。')
      if (error.code === 'NOT_FOUND' || error.code === 'DENIED') return failure(404,'该入口暂不受理。')
    }
    return failure(503,'暂时无法确认，请使用原请求核对结果。')
  }
}
