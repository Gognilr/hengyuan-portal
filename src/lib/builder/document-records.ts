import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can, positiveId, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { validSlug } from '../site/routes'
import type { Document } from '../../payload-types'
import { documentLink, fileCategories, fileLanguages, fileModes, targetLabels, validTargets,
  type DocumentLocale, type DocumentProduct } from '../trust/document-policy'
import { documentProducts } from '../trust/document-read'
import { documentById, fail, fields, positive, scoped } from './command-utils'
import type { DocumentDraft, DocumentItem, DocumentLibrary } from './document-contract'
import { isoExpiry, validPhotoText } from './editorial-image'
import { database } from './store'

export const invalidDocument = (message:string, path = '/documents'):never => fail('INVALID_PLAN',path,message)

function text(value:unknown, length:number, required = false, multiline = false) {
  if (typeof value !== 'string' || value.length > length) return invalidDocument('请核对文字内容和长度。')
  const result = value.trim()
  if (!required && !result) return ''
  if (!validPhotoText(multiline ? result.replace(/[\r\n\t]/g,' ') : result,length))
    return invalidDocument('请填写有效的编号、版次、名称或说明。')
  return result
}

function choice<T extends object>(options:T, value:unknown) {
  if (typeof value !== 'string' || !Object.hasOwn(options,value)) fail('FORMAT')
  return value as keyof T
}

export function parseDocument(value:unknown):DocumentDraft {
  const data = fields(value,['docCode','version','category','languageTag','title','titleEn','summary','summaryEn',
    'accessMode','sourceRef','license','issuedAt','expiresAt','fileId','applicability'])
  const languageTag = choice(fileLanguages,data.languageTag)
  const accessMode = choice(fileModes,data.accessMode)
  const { issuedAt,expiresAt,applicability } = data
  if ((issuedAt !== null && !isoExpiry(issuedAt)) || (expiresAt !== null && !isoExpiry(expiresAt))) fail('FORMAT')
  if (issuedAt && expiresAt && expiresAt <= issuedAt) invalidDocument('许可失效时间须晚于签发日期。','/expiresAt')
  if (!validTargets(applicability)) return invalidDocument('请逐项选择适用产品与形态，不能重复。','/applicability')
  if (accessMode === 'description' && data.fileId !== null) invalidDocument('仅公开说明时请移除原件。','/fileId')
  return {
    docCode:text(data.docCode,100,true), version:text(data.version,80,true),
    category:choice(fileCategories,data.category), languageTag, accessMode,
    title:languageTag === 'en' ? '' : text(data.title,160,true),
    titleEn:languageTag === 'zh' ? '' : text(data.titleEn,160,true),
    summary:languageTag === 'en' ? '' : text(data.summary,2000,false,true),
    summaryEn:languageTag === 'zh' ? '' : text(data.summaryEn,2000,false,true),
    sourceRef:text(data.sourceRef,300), license:text(data.license,300), issuedAt, expiresAt,
    fileId:data.fileId === null ? null : positive(data.fileId),
    applicability:applicability.map(({ productId,formKey }) => ({ productId,formKey })),
  }
}

export function snapshot(row:Document, en?:Document):DocumentDraft {
  return {
    docCode:row.docCode,version:row.version ?? '',category:row.category,languageTag:row.languageTag ?? 'zh',
    title:row.title ?? '',summary:row.summary ?? '',titleEn:en?.title ?? '',summaryEn:en?.summary ?? '',
    accessMode:row.accessMode ?? 'internal',issuedAt:row.issuedAt ?? null,expiresAt:row.expiresAt ?? null,
    sourceRef:row.sourceRef ?? '',license:row.license ?? '',fileId:positiveId(row.file) ? row.file : null,
    applicability:validTargets(row.applicability) ? row.applicability : [],
  }
}

export async function documentRows(req:PayloadRequest, siteId:string, target?:number) {
  const read = (locale:DocumentLocale) => req.payload.find({ ...scoped(req,locale), collection:'documents',
    where:{site:{equals:+siteId},...(target && {id:{equals:target}})},sort:'-id',pagination:false,limit:0 })
  const zh = (await read('zh')).docs
  const en = new Map((await read('en')).docs.map(row => [row.id,row]))
  return zh.map(row => {
    const english = en.get(row.id)
    if (row.site !== +siteId || (english && english.site !== +siteId) || (target && row.id !== target) ||
        !can(req.user,'read',siteId,'documents',row.id)) fail('DENIED')
    return { row,draft:snapshot(row,english) }
  })
}

export async function documentContext(req:PayloadRequest, siteId:string) {
  const live = await documentById(req,'site',siteId,'zh',false)
  const downloads = live.siteStatus === 'active' && live._status === 'published' && moduleEnabled(live,'downloads')
  const bilingual = moduleEnabled(live,'bilingual')
  return {downloads,bilingual,slug:String(live.slug)}
}

export function publicationIssues(draft:DocumentDraft, digest:string | null,
  context:{ downloads:boolean; bilingual:boolean }, products:Map<number,DocumentProduct>) {
  const errors:string[] = []
  if (draft.accessMode !== 'internal') {
    if (!context.downloads) errors.push('本站或下载模块未开放。')
    if (draft.languageTag !== 'zh' && !context.bilingual) errors.push('本站英文版未开放。')
  }
  if (!draft.sourceRef || !draft.license) errors.push('请补全签发依据和本版用途许可。')
  if (!draft.issuedAt || Date.parse(draft.issuedAt) > Date.now()) errors.push('请核对签发日期。')
  if (draft.expiresAt && Date.parse(draft.expiresAt) <= Date.now()) errors.push('原件许可已到期。')
  if ((draft.languageTag !== 'en' && !draft.summary) || (draft.languageTag !== 'zh' && !draft.summaryEn))
    errors.push('请补全所选语言的摘要。')
  if (draft.accessMode !== 'description' && (!draft.fileId || !digest)) errors.push('请登记本站的私有 PDF 原件。')
  if (!targetLabels(draft.category,draft.applicability,products)) errors.push('请核对本站在用产品和明确的适用形态。')
  return errors
}

async function references(req:PayloadRequest,siteId:string,ids:number[]) {
  const map = new Map<number,string[]>()
  if (!ids.length || !scopes(req.user,'read','pages').some(g => g.site === +siteId)) return map
  // A page nickname or pending placement is only visible with its own read grant.
  for (const draft of [false,true]) {
    const {docs} = await req.payload.find({ ...scoped(req,'zh'),collection:'pages',draft,limit:0,pagination:false,
      where:{site:{equals:+siteId},...(!draft && {_status:{equals:'published'}})},
      select:{ site:true,_status:true,title:true,relatedDocuments:true } })
    for (const page of docs) {
      if (page.site !== +siteId || page._status !== (draft ? 'draft' : 'published') ||
          !can(req.user,'read',siteId,'pages',page.id,'zh')) continue
      for (const target of page.relatedDocuments ?? []) {
        if (!positiveId(target) || !ids.includes(target)) continue
        const label = (draft ? '草稿 · ' : '公开版 · ') + (page.title || '#' + page.id)
        map.set(target,[...map.get(target) ?? [],label])
      }
    }
  }
  return map
}

export async function documentLibrary(req:PayloadRequest,siteId:string):Promise<DocumentLibrary> {
  const canUpload = can(req.user,'upload',siteId,'media')
  const canCreate = can(req.user,'edit',siteId,'documents')
  const reader = scopes(req.user,'read','documents').some(grant => grant.site === +siteId)
  if (!reader && !canUpload) fail('DENIED')
  const context = await documentContext(req,siteId)
  const {downloads,bilingual,slug} = context
  const docs = reader ? await documentRows(req,siteId) : []
  const links = await references(req,siteId,docs.map(({row}) => row.id))
  const db = await database(req)
  // Keep the address at approval time even if the site has since moved.
  // This history is for look-up only. It never participates in public routing.
  const issued = docs.length ? await db.all<{target:string;slug:string}>(sql`
    SELECT object_id AS target,CASE WHEN json_valid(details) THEN json_extract(details,'$.issuedSlug') END AS slug
    FROM builder_events WHERE site_id=${siteId} AND object_kind='document'
      AND action='document-approve' AND outcome='success'
      AND object_id IN (SELECT value FROM json_each(${JSON.stringify(docs.map(({row}) => String(row.id)))}))`) : []
  const addresses = new Map(issued.filter(item => validSlug(item.slug)).map(item => [Number(item.target),item.slug]))
  const products = reader ? await documentProducts(req.payload,+siteId,'zh',req.transactionID) : new Map<number,DocumentProduct>()
  const files = canUpload || canCreate ? await db.all<DocumentLibrary['files'][number]>(sql`
    SELECT m.id,l.alt AS name,m.filesize AS size FROM media m
    JOIN media_locales l ON l._parent_id=m.id AND l._locale='zh'
    WHERE m.site_id=${+siteId} AND m.category='document' AND m.purpose='editorial'
      AND m.visibility='private' AND m.mime_type='application/pdf' AND length(m.file_digest)=64
      AND NOT EXISTS(SELECT 1 FROM inquiries WHERE attachment_id=m.id)
    ORDER BY m.id DESC`) : []
  const entries = docs.map(({row,draft}):DocumentItem => {
    const state = row.publicationState ?? 'legacy'
    const current = state === 'approved' || state === 'withdrawn'
    const sites = [...new Set([addresses.get(row.id) ?? slug,slug])]
    const locales:DocumentLocale[] = draft.languageTag === 'zh-en' ? ['zh','en'] : [draft.languageTag]
    const digest = row.fileDigest ?? null
    const allowed = (action:'edit'|'publish'|'withdraw') => can(req.user,action,siteId,'documents',row.id)
    const blockers = state === 'legacy' ? ['旧版缺少完整用途登记，须另立版次并重新核准。']
      : publicationIssues(draft,digest,context,products)
    return {
      id:row.id,revision:row.revision ?? 0,state,draft,digest,blockers,
      previousId:row.previousId && can(req.user,'read',siteId,'documents',row.previousId) ? row.previousId : null,
      publishedAt:row.publishedAt ?? null,withdrawnAt:row.withdrawnAt ?? null,
      links:current && draft.accessMode === 'download'
        ? sites.flatMap(site => locales.flatMap(lang => [documentLink(site,row.id,draft.version,lang),
            ...draft.applicability.map(target => documentLink(site,row.id,draft.version,lang,target))]))
        : state === 'legacy' && row.file ? ['/api/documents/'+row.id+'/download?site='+encodeURIComponent(slug)] : [],
      references:links.get(row.id) ?? [],canEdit:state === 'pending' && allowed('edit'),
      canPublish:state === 'pending' && allowed('publish'),canWithdraw:state === 'approved' && allowed('withdraw'),
      canRestore:current && can(req.user,'restore',siteId,'documents'),
    }
  })
  return { siteId,canUpload,canCreate,downloads,bilingual,products:[...products.values()],files,entries }
}
