import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { validPageSlug, validSlug } from '../site/routes'
import { canReadPage } from '../site/context'
import { documentById, fail, fields, id, needsBilingualGuard, positive, record, requireGrant, scoped, type Obj } from './command-utils'
import { appendEvent, expectRevision, getRevision } from './store'
import { editableText } from './reader'
import { pageDraft } from './draft'
import type { Mutation } from './request'

// Industry entry points also have a page row. Do not treat a role label alone
// as permission to replace or take down an application, tour or journal.
export function ordinaryPath(slug: unknown): slug is string {
  return typeof slug === 'string' && !/\s/u.test(slug) && validPageSlug(slug,false) &&
    !/^(journal|applications|research|procurement|tour|members)(\/|$)/.test(slug)
}
function ordinary(doc: Obj, siteId: string) {
  if (String(doc.site) !== siteId) fail('NOT_FOUND')
  if (doc.pageRole !== 'standard' || doc.isHome || doc.featureKind != null || !ordinaryPath(doc.slug) ||
      doc.intakePlacement !== 'none' || (Array.isArray(doc.tourStops) && doc.tourStops.length)) {
    fail('SCOPE_VIOLATION','/scope','这里只处理没有业务入口的普通页面')
  }
}

/** No object spread from source. Even a visible block may contain non-public
 * references, internal labels or an opaque editor state. Keep plain text only. */
export function copyOrdinaryText(layout: unknown) {
  if (!Array.isArray(layout) || layout.length > 24) fail('SCOPE_VIOLATION','/source','原页面的区块无法安全复制')
  const output: {blockKey:string;blockType:string;hidden:false;version:1;variant:string;body?:string;title?:string}[] = []
  for (const input of layout) {
    const row = record(input)
    if (row.hidden !== false || row.version !== 1) continue
    const intro = row.blockType === 'intro'
    if (!intro && row.blockType !== 'richText') continue
    const title = typeof row.title === 'string' && row.title.trim() ? row.title : undefined
    const body = intro ? (typeof row.body === 'string' ? row.body : undefined) : editableText(row.body)
    if (intro ? !title : !body?.trim()) continue
    output.push({ blockType:intro ? 'intro' : 'richText', variant:intro ? 'text' : 'reading', version:1,
      blockKey:'text-' + randomUUID(), hidden:false, ...(title ? {title} : {}), ...(body ? {body} : {}) })
  }
  return output
}

export async function createOrdinaryPage(req:PayloadRequest, siteId:string, input:Obj, requestId:string):Promise<Mutation> {
  requireGrant(req,siteId,'page')
  const { slug,title,baseRevision,source } = fields(input,['requestId','baseRevision','title','slug','source'])
  if (!ordinaryPath(slug)) fail('INVALID_PLAN','/slug','请选择未保留的普通路径，最多四段，不含开头斜线')
  if (typeof title !== 'string' || !title.trim() || /[\x00-\x1f\x7f]/.test(title)) fail('FORMAT','/title','请填写页面标题')
  const site = await documentById(req,'site',siteId)
  if (await getRevision(req,'site',siteId) !== positive(baseRevision)) fail('STALE','/baseRevision','站点有更新，请重新打开页面')
  if (site.primaryLocale !== 'zh' || !['active','staging'].includes(String(site.siteStatus))) fail('DENIED')
  // First publication is all pages and has a hard 24-page ceiling.
  if (site.siteStatus === 'staging') {
    const pages = await req.payload.find({ ...scoped(req), collection:'pages',draft:true,
      where:{site:{equals:+siteId}},limit:1,select:{site:true} })
    if (pages.totalDocs >= 24) fail('SCOPE_VIOLATION','/pages','首发最多 24 页，当前无法继续增加')
  }
  const layout: ReturnType<typeof copyOrdinaryText> = []
  if (source !== undefined) {
    const supplied = fields(source,['id','revision'])
    const sourceId = id(supplied.id)
    const original = await documentById(req,'page',sourceId)
    ordinary(original,siteId)
    if (await getRevision(req,'page',sourceId) !== positive(supplied.revision)) fail('STALE','/source','来源已变更，请重新核对')
    layout.push(...copyOrdinaryText(original.layout ?? []))
    if (!layout.length) fail('SCOPE_VIOLATION','/source','未找到可复制的可见中文导语或纯文本正文，请改为新建空白页')
  }
  const shell = {site:+siteId,pageRole:'standard',leadMode:'none',intakePlacement:'none',isHome:false} as const
  const { changes } = await pageDraft(req,site,shell,{title:title.trim(),slug,layout},'zh')
  // indexPage claims the route and creates revision 1 inside this transaction.
  const created = await req.payload.create({ ...scoped(req),locale:'zh',collection:'pages',draft:true,
    data:{ ...shell,...changes,title:title.trim(),slug,_status:'draft' } })
  const pageId = String(positive(created.id))
  const saved = await documentById(req,'page',pageId)
  ordinary(saved,siteId)
  const revision = await getRevision(req,'page',pageId)
  if (revision !== 1 || saved._status !== 'draft' || saved.title !== title.trim() || saved.slug !== slug ||
      (Array.isArray(saved.layout) ? saved.layout.length : 0) !== layout.length ||
      (await documentById(req,'page',pageId,'zh',false))._status === 'published') fail('RETRY_LATER')
  const eventId = await appendEvent(req,{actorId:req.user!.id,siteId,requestId,objectId:pageId,objectKind:'page',
    action:source ? 'page-copy' : 'page-create',fromRev:null,toRev:revision,outcome:'success'})
  return {siteId,result:{siteId,state:'ready',revision,pageIds:{page:pageId},eventId}}
}

/** Explicit relations, including hidden blocks, both levels of navigation, old
 * CTA fields, Lexical links and redirects. No HTTP fetch or text/label matching. */
export function hasPageReference(value:unknown, pageId:string, slug:string, siteSlug:string, sourceSlug?:string):boolean {
  function uncertain():never {
    fail('PUBLISH_BLOCKED','/references','发现无法安全核实的链接或嵌入引用，请核对本站导航、跳转规则与页面正文后再下架')
  }
  function matches(v:unknown):boolean {
    if (v == null || v === '') return false
    if (typeof v !== 'string') return uncertain()
    const raw = v.trim()
    if (!raw || /^[?#]/.test(raw) || /^(mailto|tel):/i.test(raw)) return false
    if (/[\\\x00-\x1f\x7f]/.test(raw) || (/^[a-z][a-z\d+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw))) return uncertain()
    // A navigation/redirect row may be used from many different pages.
    // A bare relative path is not safely resolvable without one known base.
    if (!/^(\/|https?:\/\/)/i.test(raw) && (sourceSlug == null || !validPageSlug(sourceSlug,sourceSlug==='home'))) return uncertain()
    const root = '/sites/' + siteSlug + '/'
    const from = root + (sourceSlug && sourceSlug !== 'home' ? sourceSlug : '')
    try {
      const url = new URL(raw,'https://example.invalid' + from)
      const path = decodeURIComponent(url.pathname).replace(/\/+$/,'')
      if (/%[\da-f]{2}|[\\\x00-\x1f\x7f]/i.test(path)) return uncertain()
      return path === '/' + slug || path === root + slug
    } catch { return uncertain() }
  }
  function target(v:unknown) {
    if (v && typeof v === 'object' && 'id' in v) v = v.id
    if ((typeof v !== 'string' && typeof v !== 'number') || !/^[1-9]\d*$/.test(String(v)) ||
        !Number.isSafeInteger(Number(v))) return uncertain()
    return String(v) === pageId
  }
  function scan(v:unknown,link = false):boolean {
    if (!v || typeof v !== 'object') return link && matches(v)
    if (Array.isArray(v)) return v.some(item=>scan(item,link))
    const row = record(v)
    if (link && !Object.keys(row).every(k=>k === 'zh' || k === 'en')) return uncertain()
    if (row.relationTo === 'pages' && target(row.value)) return true
    if (row.type === 'link' || row.type === 'autolink' || row.type === 'relationship') {
      const data = row.fields && typeof row.fields === 'object' && !Array.isArray(row.fields) ? record(row.fields) : row
      const doc = data.doc && typeof data.doc === 'object' && !Array.isArray(data.doc) ? record(data.doc) : data
      const relation = typeof doc.relationTo === 'string' && doc.value != null
      if (!relation && (data.linkType === 'internal' || row.type === 'relationship' ||
          (typeof data.url !== 'string' && typeof data.href !== 'string'))) return uncertain()
    }
    // Unknown editor embeds may encode references in custom fields.
    if (row.type != null && !['root','paragraph','text','linebreak','tab','heading','quote','list','listitem',
      'link','autolink','relationship','horizontalrule','upload'].includes(String(row.type))) return uncertain()
    return Object.entries(row).some(([k,item]) =>
      ((k === 'pageId' || k === 'targetPageId') && item != null && target(item)) ||
      scan(item,link || /(?:href|url|^from|^to)$/i.test(k)))
  }
  return scan(value)
}

async function checkIncoming(req:PayloadRequest, siteId:string, pageId:string, slug:string) {
  requireGrant(req, siteId, 'page', 'withdraw', pageId)
  for (const draft of [true,false]) {
    const site = await documentById(req,'site',siteId,'all',draft)
    const siteSlug = site.slug
    if (!validSlug(siteSlug)) fail('PUBLISH_BLOCKED','/site/slug','站点路径不可核验')
    const mode = draft ? '草稿' : '公开版'
    if (hasPageReference(site.navigation,pageId,slug,siteSlug)) {
      fail('PUBLISH_BLOCKED','/navigation',mode + '导航仍引用此页，请先调整并核对公开导航')
    }
    // A single-page grant must not turn other in-site links into false negatives.
    // This check returns no rows to the caller, including for hidden references.
    const pages = await req.payload.find({ ...scoped(req,'all'),overrideAccess:true,collection:'pages',draft,
      where:{and:[{site:{equals:+siteId}},...(draft ? [] : [{_status:{equals:'published'}}])]},
      select:{site:true,layout:true,slug:true,isHome:true},pagination:false,limit:0,sort:'id' })
    if (pages.docs.length !== pages.totalDocs) fail('PUBLISH_BLOCKED','/pages','页面引用范围不完整')
    for (const row of pages.docs) {
      if (String(row.site) !== siteId) fail('NOT_FOUND')
      if (String(row.id) !== pageId && hasPageReference(row.layout,pageId,slug,siteSlug,row.isHome ? 'home' : row.slug)) {
        if (!canReadPage(req.user, siteId, row.id)) fail('PUBLISH_BLOCKED','/references','请联系站点管理员核对本站引用')
        fail('PUBLISH_BLOCKED','/pages/' + row.id + '/layout',mode + '页面 #' + row.id + ' 仍引用此页，请先处理引用')
      }
    }
    if (!draft) {
      const redirects = await req.payload.find({ ...scoped(req),overrideAccess:true,collection:'redirects',pagination:false,limit:0,
        where:{and:[{site:{equals:+siteId}},{active:{equals:true}}]},select:{from:true,to:true} })
      if (redirects.docs.length !== redirects.totalDocs || hasPageReference(redirects.docs,pageId,slug,siteSlug)) {
        fail('PUBLISH_BLOCKED','/redirects','请先核对指向此页的有效重定向')
      }
    }
  }
}

function content({updatedAt:_updated,createdAt:_created,_status,_version,...fields}:Obj) { return fields }

export async function withdrawOrdinaryPage(req:PayloadRequest,siteId:string,pageId:string,input:Obj,requestId:string):Promise<Mutation> {
  requireGrant(req,siteId,'page','withdraw',pageId)
  const body = fields(input,['requestId','siteId','siteRevision','baseRevision','confirmSlug'])
  if (id(body.siteId) !== siteId) fail('NOT_FOUND')
  const base = positive(body.baseRevision)
  const site = await documentById(req,'site',siteId)
  const liveSite = await documentById(req,'site',siteId,'zh',false)
  if (await getRevision(req,'site',siteId) !== positive(body.siteRevision) ||
      await getRevision(req,'page',pageId) !== base) fail('STALE','/baseRevision','站点或页面版本已变化，请重新确认')
  if (liveSite._status !== 'published' || liveSite.siteStatus !== 'active' || await needsBilingualGuard(req,site)) {
    fail('SCOPE_VIOLATION','/scope','只可下架运行中的单语站点普通页')
  }
  const current = await documentById(req,'page',pageId,'all')
  const live = await documentById(req,'page',pageId,'all',false)
  ordinary(current,siteId)
  ordinary(live,siteId)
  if (current._status !== 'published' || live._status !== 'published' || typeof live.slug !== 'string' ||
      live.slug !== body.confirmSlug || !isDeepStrictEqual(content(current),content(live))) {
    fail('STALE','/confirmSlug','请核实公开路径；页面有未发布的更改时不允许直接下架')
  }
  await checkIncoming(req,siteId,pageId,live.slug)
  await expectRevision(req,'page',pageId,base)
  // draft:true would save an overlay but leave the live record visible.
  await req.payload.update({ ...scoped(req),locale:'zh',collection:'pages',id:+pageId,draft:false,overrideLock:false,
    data:{_status:'draft'},unpublishAllLocales:true })
  const revision = await getRevision(req,'page',pageId)
  if (revision !== base+1) fail('RETRY_LATER')
  for (const draft of [true,false]) {
    const saved = await documentById(req,'page',pageId,'all',draft)
    if (saved._status !== 'draft' || !isDeepStrictEqual(content(live),content(saved))) {
      fail('STALE','/scope','下架后页面内容或状态不符，已取消')
    }
  }
  const eventId = await appendEvent(req,{actorId:req.user!.id,siteId,requestId,action:'page-unpublish',
    objectKind:'page',objectId:pageId,fromRev:base,toRev:revision,outcome:'success'})
  return {siteId,result:{siteId,revision,eventId,pageIds:{page:pageId},state:'ready'}}
}
