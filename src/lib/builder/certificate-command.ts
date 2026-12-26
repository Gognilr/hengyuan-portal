import { sql } from '@payloadcms/db-sqlite'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { can, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import type { Certificate } from '../../payload-types'
import { hasAsciiControl } from '../ascii-controls'
import { calendarDay, certificateCategories, certificateDay, certificateTerm } from '../trust/certificate'
import { completeCertificateCopy, type CertificateContent, type CertificateCopy, type CertificateEntry,
  type CertificateList, type CertificateState } from './certificate-contract'
import { documentById, fail, fields, id, key, positive, record, scoped, signature, type Obj, type Reply } from './command-utils'
import { appendEvent, beginRequest, completeRequest, database, firstRow } from './store'

type DB = Awaited<ReturnType<typeof database>>
type Action = 'edit' | 'publish' | 'withdraw'
const invalid = (message:string, field = ''):never => fail('INVALID_PLAN','/qualifications' + field,message)
const stale = ():never => fail('STALE','/qualifications','资质或待核内容已更新，请重新读取后核对。')

function requireAccess(req:PayloadRequest, siteId:string, action:Action, target?:number) {
  if (!scopes(req.user,'read','certificates').some(s => s.site === +siteId)) fail('NOT_FOUND')
  if (!can(req.user,action,siteId,'certificates',target)) fail('DENIED')
}

function text(value:unknown, limit:number, multiline = false) {
  if (typeof value !== 'string' || value.length > limit ||
      hasAsciiControl(value,'TAB+LF') || value.includes('\t') ||
      /[\u202a-\u202e\u2066-\u2069]/u.test(value) ||
      (!multiline && value.includes('\n'))) return invalid('请核对输入长度与不可见字符。')
  if (/-----BEGIN [^-]*(?:KEY|CERTIFICATE)|\b(?:SSL|TLS|HTTPS)\b|网站安全证书|域名证书/iu.test(value)) {
    return invalid('这里只维护企业资质、专利和荣誉，请勿填写网站安全证书或密钥。')
  }
  return value.replace(/[\p{Default_Ignorable_Code_Point}]/gu,'').trim()
}

function copy(value:unknown): CertificateCopy {
  const v = fields(value,['title','holder','issuer','scope'])
  return { title:text(v.title,200),holder:text(v.holder,200),issuer:text(v.issuer,200),scope:text(v.scope,2000,true) }
}

function content(input:unknown): CertificateContent {
  const row = fields(input,['category','certCode','issuedAt','validUntil','hideWhenExpired','sortOrder','zh','en'])
  const { category,issuedAt,validUntil,hideWhenExpired,sortOrder } = row
  if (typeof category !== 'string' || !Object.hasOwn(certificateCategories,category) ||
      typeof hideWhenExpired !== 'boolean' || typeof sortOrder !== 'number' || !Number.isSafeInteger(sortOrder)) fail('FORMAT')
  const certCode = text(row.certCode,128)
  const zh = copy(row.zh), en = copy(row.en)
  if (!certCode || !completeCertificateCopy(zh)) return invalid('请填写编号、中文名称、获证主体、颁发机构与适用范围。')
  if (!calendarDay(issuedAt) || (validUntil !== '' && (!calendarDay(validUntil) || validUntil < issuedAt))) {
    return invalid('请核对发证日期和有效期，截止日不能早于发证日期。','/issuedAt')
  }
  return { category:category as Certificate['category'],certCode,issuedAt,validUntil,hideWhenExpired,sortOrder,zh,en }
}

function localText(row?:Certificate):CertificateCopy {
  return { title:row?.title ?? '',holder:row?.holder ?? '',issuer:row?.issuer ?? '',scope:row?.scope ?? '' }
}

function privateState(raw?:string):CertificateState {
  if (!raw) return { revision:1,draft:null,previous:null }
  const stored = fields(JSON.parse(raw),['revision','draft','previous'])
  const draft = stored.draft === null ? null : fields(stored.draft,['content','renewal','by','at'])
  if (draft && (typeof draft.renewal !== 'boolean' || typeof draft.at !== 'string' ||
      !Number.isFinite(Date.parse(draft.at)))) fail('RETRY_LATER')
  return { revision:positive(stored.revision),draft:draft && { content:content(draft.content),
    renewal:draft.renewal === true,by:id(draft.by),at:String(draft.at) },
    previous:stored.previous === null ? null : content(stored.previous) }
}

async function review(req:PayloadRequest, siteId:string, target?:number):Promise<CertificateList> {
  if (!scopes(req.user,'read','certificates').some(s => s.site === +siteId)) fail('NOT_FOUND')
  const site = await documentById(req,'site',siteId,'zh',false)
  const enabled = site.siteStatus === 'active' && site._status === 'published' && moduleEnabled(site,'certificates')
  const bilingual = moduleEnabled(site,'bilingual')
  const today = certificateDay()
  const localized = (locale:'en'|'zh') => req.payload.find({
    ...scoped(req,locale), collection:'certificates', pagination:false,limit:0,sort:['sortOrder','id'],
    where:{ site:{ equals:+siteId }, ...(target && { id:{ equals:target } }) },
  })
  const zh = (await localized('zh')).docs
  const english = new Map((await localized('en')).docs.map(doc => [doc.id,doc]))
  // Scope private rows to the exact object IDs returned under tenant access, including object-only grants.
  const db = await database(req)
  const drafts = await db.all<{ certificate_id:number; content:string }>(sql`
    SELECT certificate_id,content FROM certificate_drafts WHERE site_id=${+siteId}
      AND certificate_id IN (SELECT value FROM json_each(${JSON.stringify(zh.map(doc => doc.id))}))`)
  const states = new Map(drafts.map(row => [row.certificate_id,row.content]))
  const rows = zh.map((row):CertificateEntry => {
    const en = english.get(row.id)
    const allowed = (action:Action | 'read') => can(req.user,action,siteId,'certificates',row.id)
    if (row.site !== +siteId || (en && en.site !== row.site) || !allowed('read')) fail('DENIED')
    const current:CertificateContent = {
      category:row.category,certCode:row.certCode,issuedAt:row.issuedAt?.slice(0,10) ?? '',
      validUntil:row.validUntil?.slice(0,10) ?? '',hideWhenExpired:row.hideWhenExpired !== false,
      sortOrder:row.sortOrder ?? 10,zh:localText(row),en:localText(en),
    }
    const state = privateState(states.get(row.id))
    const publication = row.publicationState ?? 'pending'
    const basis = signature('certificate',{ siteId,id:row.id,publication,current,state,enabled,bilingual,today,updatedAt:row.updatedAt })
    return { ...state,id:row.id,basis,publication,current,term:certificateTerm(current,today),
      permissions:{ edit:allowed('edit'),publish:allowed('publish'),withdraw:allowed('withdraw') } }
  })
  return { siteId,bilingual,enabled,today,rows,create:can(req.user,'edit',siteId,'certificates') }
}

export async function readCertificates(req:PayloadRequest, siteId:string):Promise<Obj> {
  return { ...await review(req,siteId) }
}

export function replayCertificate(req:PayloadRequest, siteId:unknown, stored:Obj):Obj {
  const receipt = record(stored.receipt)
  const site = id(receipt.siteId), certificateId = positive(receipt.certificateId)
  const { action } = stored
  if (stored.kind !== 'certificate' || site !== siteId ||
      (action !== 'edit' && action !== 'publish' && action !== 'withdraw')) fail('NOT_FOUND')
  requireAccess(req,site,action,certificateId)
  return { siteId:site,certificateId,revision:positive(receipt.revision),eventId:id(receipt.eventId) }
}

// Never overwrite the current public values when submitting an edit or a renewal.
// A first submission reserves its permanent site-owned ID with no publication rights.
async function reserve(db:DB, siteId:number, row:CertificateContent) {
  const result = await firstRow<{id:number}>(db,sql`INSERT INTO certificates
    (site_id,category,cert_code,publication_state,sort_order)
    SELECT id,${row.category},${row.certCode},'pending',${row.sortOrder} FROM sites WHERE id=${siteId} RETURNING id`)
  if (!result) fail('NOT_FOUND')
  return result.id
}

async function project(db:DB, siteId:number, objectId:number, row:CertificateContent, approved:boolean) {
  const saved = await firstRow(db,sql`UPDATE certificates SET category=${row.category},cert_code=${row.certCode},
    issued_at=${row.issuedAt + 'T00:00:00.000Z'},valid_until=${row.validUntil ? row.validUntil + 'T00:00:00.000Z' : null},
    hide_when_expired=${+row.hideWhenExpired},sort_order=${row.sortOrder},
    publication_state=${approved ? 'approved' : 'pending'},updated_at=${new Date().toISOString()}
    WHERE id=${objectId} AND site_id=${siteId} RETURNING id`)
  if (!saved) fail('NOT_FOUND')
  for (const locale of ['zh','en'] as const) {
    const { title,holder,issuer,scope } = row[locale]
    // An omitted translation must not leave a previous English certificate attached to new dates.
    const localized = await firstRow(db,sql`INSERT INTO certificates_locales (_parent_id,_locale,title,holder,issuer,scope)
      SELECT id,${locale},${title},${holder},${issuer},${scope} FROM certificates WHERE id=${objectId} AND site_id=${siteId}
      ON CONFLICT(_locale,_parent_id) DO UPDATE SET title=excluded.title,holder=excluded.holder,
        issuer=excluded.issuer,scope=excluded.scope RETURNING id`)
    if (!localized) fail('RETRY_LATER')
  }
}

async function storeState(db:DB, siteId:number, target:number, state:CertificateState) {
  const body = JSON.stringify(state)
  const saved = await firstRow<{content:string}>(db,sql`INSERT INTO certificate_drafts(site_id,certificate_id,content)
    SELECT site_id,id,${body} FROM certificates WHERE site_id=${siteId} AND id=${target}
    ON CONFLICT(certificate_id) DO UPDATE SET content=excluded.content
      WHERE certificate_drafts.site_id=excluded.site_id
        AND json_extract(certificate_drafts.content,'$.revision')=${state.revision - 1} RETURNING content`)
  if (saved?.content !== body) stale()
}

export async function writeCertificate(req:PayloadRequest, siteId:string, body:Obj):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const op = body.operation
  if (op !== 'submit' && op !== 'renew' && op !== 'publish' && op !== 'withdraw' && op !== 'discard') fail('FORMAT')
  const submitting = op === 'submit' || op === 'renew'
  const creating = op === 'submit' && body.certificateId === undefined
  fields(body,['requestId','operation',...(creating ? [] : ['certificateId','baseRevision','basis']),
    ...(submitting ? ['content'] : [])])
  const target = creating ? undefined : positive(body.certificateId)
  const action:Action = op === 'publish' || op === 'withdraw' ? op : 'edit'
  requireAccess(req,siteId,action,target)
  const actorId = req.user.id,requestId = key(body.requestId)
  const operation = 'sites/' + siteId + '/qualifications'
  const claim = await beginRequest(req,{ actorId,requestId,operation,inputHash:signature(operation,body) })
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'pending') return { status:202,body:{ state:'pending',requestId } }
  if (claim.state === 'ready') return { status:200,body:replayCertificate(req,siteId,record(claim.result)) }
  if (claim.state !== 'claimed') fail('RETRY_LATER')

  const db = await database(req)
  const view = await review(req,siteId,target)
  const row = view.rows.find(entry => entry.id === target)
  if (target && !row) fail('NOT_FOUND')
  if (row && (row.revision !== positive(body.baseRevision) || row.basis !== body.basis)) return stale()
  const state:CertificateState = { revision:positive((row?.revision ?? 0) + 1),
    previous:row?.previous ?? null,draft:row?.draft ?? null }
  let certificateId = target
  let expected = row?.current
  let publication = row?.publication ?? 'pending'
  if (submitting) {
    const candidate = content(body.content)
    const renewal = op === 'renew' || !!(row && row.publication !== 'pending' && row.current.validUntil &&
      (!candidate.validUntil || candidate.validUntil > row.current.validUntil) && row.current.category !== 'honor')
    if (renewal && (!row || row.publication === 'pending' || row.current.category === 'honor' ||
        row.current.category !== candidate.category || !row.current.validUntil ||
        candidate.issuedAt <= row.current.issuedAt || (candidate.validUntil && candidate.validUntil <= row.current.validUntil))) {
      return invalid('续证请保留资质类别，填写新发证日期并延长有效期。')
    }
    if (row && isDeepStrictEqual(candidate,row.draft?.content ?? (row.publication === 'approved' ? row.current : null))) {
      return invalid('没有需要送核的改动。')
    }
    if (!certificateId) certificateId = await reserve(db,+siteId,candidate)
    if (publication === 'pending') {
      await project(db,+siteId,certificateId,candidate,false)
      expected = candidate
    }
    state.draft = { content:candidate,renewal,by:String(actorId),at:new Date().toISOString() }
  } else {
    if (!row || !certificateId) fail('NOT_FOUND')
    if (op === 'withdraw') {
      if (row.publication !== 'approved') return invalid('当前没有已核准的资质。')
      const changed = await firstRow(db,sql`UPDATE certificates SET publication_state='withdrawn',
        updated_at=${new Date().toISOString()}
        WHERE site_id=${+siteId} AND id=${certificateId} AND publication_state='approved' RETURNING id`)
      if (!changed) return stale()
      publication = 'withdrawn'
    } else {
      if (!row.draft) return invalid('当前没有待核草稿。')
      if (op === 'publish') {
        if (!view.enabled) fail('PUBLISH_BLOCKED','/qualifications','请先启用本站和资质模块。')
        expected = row.draft.content
        const term = certificateTerm(expected,certificateDay())
        if (term === 'hidden' || term === 'future' || term === 'incomplete') {
          fail('PUBLISH_BLOCKED','/qualifications','请核对证书期限，尚未生效或到期应隐藏的资料不能发布。')
        }
        if (Object.values(expected.en).some(Boolean) && !completeCertificateCopy(expected.en)) {
          return invalid('请补齐英文名称、主体、机构与范围，或全部留空仅发布中文。','/en')
        }
        if (row.publication !== 'pending') state.previous = row.current
        await project(db,+siteId,certificateId,expected,true)
        publication = 'approved'
      } else if (row.publication === 'pending') return invalid('首份记录请直接修改后重新送核。')
      state.draft = null
    }
  }
  if (!certificateId) fail('RETRY_LATER')
  await storeState(db,+siteId,certificateId,state)
  const after = (await review(req,siteId,certificateId)).rows[0]
  if (!after || after.id !== certificateId || after.publication !== publication || after.revision !== state.revision ||
      !isDeepStrictEqual(after.draft,state.draft) || !isDeepStrictEqual(after.current,expected) ||
      !isDeepStrictEqual(after.previous,state.previous) || (op === 'publish' && certificateDay() !== view.today)) {
    fail('RETRY_LATER')
  }
  const eventId = await appendEvent(req,{ actorId,requestId,siteId,objectKind:'certificate',objectId:certificateId,
    action:'certificate-' + (state.draft?.renewal && submitting ? 'renew' : op),
    fromRev:row?.revision ?? null,toRev:state.revision,outcome:'success' })
  const receipt = { siteId,certificateId,revision:state.revision,eventId }
  await completeRequest(req,{ actorId,requestId,siteId,result:{ kind:'certificate',action,receipt } })
  requireAccess(req,siteId,action,certificateId)
  return { status:creating ? 201 : 200,body:receipt }
}
