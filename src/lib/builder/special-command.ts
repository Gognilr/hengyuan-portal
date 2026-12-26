import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { can, scopes } from '../../access/policy'
import { withStudioAction } from '../../access/tenantAccess'
import { specialPage } from '../site/routes'
import { documentById, fail, fields, id, language, needsBilingualGuard, positive, record, save, scoped,
  type Language, type Obj } from './command-utils'
import { withdrawPage } from './ordinary-page'
import { confirmPageWrite, planPageWrite } from './page-draft-effect'
import { write, type Mutation } from './request'
import { specialChanges, specialDraft, specialOptions } from './special-records'
import type { SpecialEntry, SpecialKind, SpecialLibrary } from './special-contract'
import { appendEvent, getRevision } from './store'

async function versionsFor(req:PayloadRequest,siteId:string,pageId:string,kind:SpecialKind,locale:Language) {
  if (!can(req.user,'restore',siteId,'pages',pageId)) return []
  const versions = await req.payload.findVersions({...scoped(req,locale),collection:'pages',
    where:{parent:{equals:+pageId}},sort:'-id',limit:20})
  return versions.docs.flatMap(row => {
    const page = row.version
    if (String(row.parent) !== pageId || !page || String(page.site) !== siteId || specialPage(page) !== kind ||
        !page.title || row.latest) return []
    return [{id:String(row.id),label:[page._status === 'published' ? '发布版' : '草稿',page.title,
      row.createdAt.slice(0,16).replace('T',' ')+' UTC'].join(' · ')}]
  })
}

export async function readSpecial(req:PayloadRequest,siteId:string,kind:SpecialKind):Promise<SpecialLibrary> {
  const site = await documentById(req,'site',siteId)
  const available:Language[] = await needsBilingualGuard(req,site) ? ['zh','en'] : ['zh']
  const locales = available.filter(locale => scopes(req.user,'read','pages')
    .some(s => s.site === +siteId && (!s.locale || s.locale === locale)))
  if (!locales.length) fail('DENIED')
  const entries:SpecialEntry[] = []
  for (const locale of locales) {
    const result = await req.payload.find({...scoped(req,locale),collection:'pages',draft:true,limit:0,
      pagination:false,sort:'-id',where:{site:{equals:+siteId},pageRole:{equals:'feature'},
        ...(kind === 'tour' ? {slug:{equals:'tour'}} :
          kind === 'application' ? {featureKind:{equals:'application'}} :
          {or:[{slug:{equals:'journal'}},{featureKind:{equals:'journalIssue'}}]})}})
    for (const page of result.docs) {
      const pageId = String(page.id)
      const allowed = (a:'read'|'edit'|'withdraw'|'publish') => can(req.user,a,siteId,'pages',pageId,locale)
      if (!allowed('read') || page.site !== +siteId || specialPage(page) !== kind) continue
      const live = await documentById(req,'page',pageId,locale,false)
      const published = live._status === 'published' && live.site === +siteId && live.slug === page.slug
      const draft = specialDraft({...page})
      const restricted = draft.type === 'application' &&
        draft.products.some(product => !can(req.user,'read',siteId,'products',product,locale))
      entries.push({id:pageId,revision:await getRevision(req,'page',pageId),locale,
        draft:restricted ? {...draft,products:[],forms:[]} : draft,...(restricted && {linksRestricted:true}),
        slug:page.slug,published,pending:page._status === 'draft',
        edit:!restricted && allowed('edit'),publish:!restricted && allowed('publish'),
        withdraw:allowed('withdraw') && published && page._status === 'published',
        versions:restricted ? [] : await versionsFor(req,siteId,pageId,kind,locale)})
    }
  }
  const canCreate = can(req.user,'edit',siteId,'pages')
  const options = canCreate || entries.some(e => e.edit || e.versions.length || e.publish) ||
    kind === 'application' && entries.length
    ? await specialOptions(req,site,kind,locales) : {documents:[],reports:[],pages:[],products:[]}
  return {siteId,siteRevision:await getRevision(req,'site',siteId),kind,locales,entries,canCreate,
    ...(kind === 'application' && {products:options.products}),
    documents:options.documents,reports:options.reports,pages:options.pages}
}

async function change(req:PayloadRequest,siteId:string,kind:SpecialKind,body:Obj,requestId:string,
  locale:Language,pageId?:string):Promise<Mutation> {
  const site = await documentById(req,'site',siteId)
  if (await getRevision(req,'site',siteId) !== positive(body.siteRevision)) {
    fail('STALE','/siteRevision','站点设置已变化，请重新核对。')
  }
  const before = pageId ? await documentById(req,'page',pageId,locale) : undefined
  if (before && (before.site !== +siteId || specialPage(before) !== kind)) fail('NOT_FOUND')
  if (pageId ? await getRevision(req,'page',pageId) !== positive(body.baseRevision) : body.baseRevision !== 0) {
    fail('STALE','/baseRevision','记录已更新，请重新打开核对。')
  }
  const restore = body.action === 'restore'
  let input = body.draft
  if (restore) {
    if (!pageId || !before) fail('FORMAT')
    const row = await req.payload.findVersionByID({...scoped(req,locale),collection:'pages',
      id:id(body.versionId),disableErrors:true})
    const historical = row?.version
    if (!row || !historical || String(row.parent) !== pageId || String(historical.site) !== siteId ||
        specialPage(historical) !== kind || historical.slug !== before.slug || row.latest) fail('NOT_FOUND')
    const version = specialDraft({...historical})
    // Restoring a translation cannot restore an older shared decision.
    input = version.type === 'application' && locale === 'en'
      ? {...specialDraft(before),title:version.title,summary:version.summary,body:version.body} : version
  }
  const {slug,changes,draft} = await specialChanges(req,site,kind,locale,input,before,restore)
  let target:string, revision:number
  if (pageId) {
    target = pageId
    const plan = await planPageWrite(req,pageId,locale,changes,new Map())
    revision = await save(req,'page',pageId,positive(body.baseRevision),plan.localized ?? changes,plan.localized ? 'all' : locale)
    if (revision !== positive(body.baseRevision)+1) fail('RETRY_LATER')
    await confirmPageWrite(req,pageId,plan,false)
  } else {
    if (locale !== 'zh' || site.primaryLocale !== 'zh' || !['active','staging'].includes(String(site.siteStatus))) fail('DENIED')
    if (site.siteStatus === 'staging') {
      const pages = await req.payload.find({...scoped(req),collection:'pages',draft:true,
        where:{site:{equals:+siteId}},limit:1,select:{site:true}})
      if (pages.totalDocs >= 24) fail('SCOPE_VIOLATION','/pages','首次发布最多 24 页。')
    }
    const created = await req.payload.create({...scoped(req),locale:'zh',collection:'pages',draft:true,
      data:{...changes,title:draft.title,slug,site:+siteId,isHome:false,pageRole:'feature',leadMode:'none',
        intakePlacement:'none',featureKind:draft.type === 'issue' ? 'journalIssue' :
          draft.type === 'application' ? 'application' : null,_status:'draft'}})
    target = String(positive(created.id))
    revision = await getRevision(req,'page',target)
    if (revision !== 1 || (await documentById(req,'page',target,'zh',false))._status === 'published') fail('RETRY_LATER')
  }
  const current = await documentById(req,'page',target,locale)
  if (current.site !== +siteId || current._status !== 'draft' || current.slug !== slug || specialPage(current) !== kind) {
    fail('RETRY_LATER')
  }
  const expected = draft.type === 'tour' && Array.isArray(changes.tourStops)
    ? {...draft,stops:draft.stops.map((stop,i) => ({...stop,key:record((changes.tourStops as unknown[])[i]).key}))} : draft
  if (!isDeepStrictEqual(specialDraft(current),expected)) fail('STALE','/draft','专题保存后的内容与提交不一致，已取消本次保存。')
  const eventId = await appendEvent(req,{actorId:req.user!.id,siteId,requestId,objectId:target,objectKind:'page',
    action:kind+'-'+(restore ? 'restore' : pageId ? 'save' : 'create'),fromRev:revision-1 || null,toRev:revision,
    outcome:'success',details:JSON.stringify({locale,slug,...(restore && {versionId:body.versionId})})})
  return {siteId,result:{siteId,revision,eventId,pageIds:{page:target},state:'ready'}}
}

export function writeSpecial(req:PayloadRequest,siteId:string,kind:SpecialKind,body:Obj) {
  const {action} = body
  if (action !== 'save' && action !== 'withdraw' && action !== 'restore') fail('FORMAT')
  fields(body,['action','requestId','siteRevision','baseRevision','pageId','locale',
    action === 'withdraw' ? 'confirmSlug' : action === 'restore' ? 'versionId' : 'draft'])
  const objectId = body.pageId === null ? undefined : id(body.pageId)
  if (!objectId && action !== 'save') fail('FORMAT')
  const locale = language(body.locale)
  const operation = 'sites/'+siteId+'/'+kind
  return write(req,operation,body,{siteId,kind:'page',objectId,locale,action:action === 'save' ? 'edit' : action},
    requestId => {
      if (action === 'withdraw') return withStudioAction(req,'withdraw',() => withdrawPage(req,siteId,id(body.pageId),
        {requestId,siteId,siteRevision:body.siteRevision,baseRevision:body.baseRevision,confirmSlug:body.confirmSlug},requestId,kind))
      const apply = () => change(req,siteId,kind,body,requestId,locale,objectId)
      return action === 'restore' ? withStudioAction(req,'restore',apply) : apply()
    })
}
