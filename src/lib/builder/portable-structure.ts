import type { PayloadRequest, Where } from 'payload'
import { positiveId } from '../../access/policy'
import type { Site } from '../../payload-types'
import type { BrandKey } from '../design/brand-assets'
import { carbonLayout } from '../design/carbon-layout'
import { groupLayout, groupPageMatches } from '../design/group-layout'
import type { PortalMenu } from '../design/public-model'
import { blockRegistry, planLayout } from '../design/registry'
import { ruilaiLayout } from '../design/ruilai-layout'
import { readingLines, record, records, words } from '../design/text'
import type { IndexEntry } from '../discovery/projection'
import { bulletinPolicy, bulletinProjection, bulletinWindow } from '../site/bulletins'
import { carbonStoryOrigin } from '../site/carbon-stories'
import { expandModules } from '../site/context'
import { groupStoryOrigin } from '../site/group-news'
import { newsCategory } from '../site/news'
import { completeModuleLocale } from '../site/module-locale'
import { visitorMenu } from '../site/public-navigation'
import { decodeRoutePath, encodeRouteSlug, validSlug } from '../site/routes'
import { ruilaiStoryOrigin } from '../site/ruilai-news'
import { projectTourStops } from '../site/tour-stops'
import { approvedTargets, currentDocument, documentProjection, type DocumentProduct } from '../trust/document-policy'
import type { Language } from './command-utils'
import { resolveImage, slotsOf } from './image-slots'
import { localizedHref } from './navigation-destinations'
import type { ImageUse } from './portable-assets'
import { anonymous, type PortableAudit } from './portable-policy'

export type PortableEntry = {
  key:string; locale:Language; kind:IndexEntry['kind']; id:number; path:string; form:string|null
  category:string|null; updatedAt:string; title:string; subtitle:string; body:string[]
}
type PublicSite = Pick<Site,'id'|'slug'|'designVersion'|'enabledModules'|'navigation'|'_status'|'siteStatus'>
type Target = {label:string;entry:string;anchor:string|null;tab:string|null}

// Attachments and unverified syndicated copy do not inherit the publication
// grant. Only accept a local source or the site's exact registered origin.
export async function portablePosts(req:PayloadRequest,site:Pick<Site,'id'|'name'|'shortName'>,pack:BrandKey|undefined,
  locale:Language,entries:PortableEntry[],uses:ImageUse[],audit:PortableAudit) {
  const requested = new Map(entries.filter(row=>row.kind==='post').map(row=>[row.id,row]))
  if (!requested.size) return entries
  const rows = await req.payload.find({...anonymous(req,site.id,locale),collection:'posts',sort:'id',
    where:{and:[{site:{equals:site.id}},{_status:{equals:'published'}}]},
    context:{publicSiteScope:site.id,...bulletinProjection},
    select:{site:true,_status:true,slug:true,category:true,updatedAt:true,coverImage:true,coverRevision:true,
      publicUntil:true,bulletin:true,publishedAt:true,newsSource:true}})
  const accepted = new Set<string>()
  for (const item of rows.docs) {
    const row = requested.get(item.id)
    if (!row || item.site!==site.id || item._status!=='published' || row.path!=='/news/'+item.slug ||
        row.updatedAt!==item.updatedAt || item.category!==row.category) continue
    if (newsCategory(item.category)) {
      const original = pack==='group' ? groupStoryOrigin(item) : pack==='carbon'
        ? carbonStoryOrigin(item) : pack==='ruilai' ? ruilaiStoryOrigin(item) : undefined
      const source = words(item.newsSource)
      if (!original && (!source || ![site.name,site.shortName,'本站原创'].includes(source))) continue
      audit.expires(item.publicUntil)
      if (positiveId(item.coverImage)) {
        uses.push({entry:row.key,locale,slot:'cover',media:item.coverImage,revision:item.coverRevision})
      }
    } else {
      const window = bulletinWindow(item,locale)
      if (!window || window.archived && row.body.length) audit.errors.add('公告公开范围已变化，请重新生成移交包。')
      if (window && !window.archived) audit.expires(bulletinPolicy(item.bulletin)?.until)
    }
    accepted.add(row.key)
  }
  audit.omit('稿件缺少可核对的本站来源或当前公开版次',requested.size-accepted.size)
  return entries.filter(entry=>entry.kind!=='post' || accepted.has(entry.key))
}

async function descriptions(req:PayloadRequest,site:number,locale:Language,entries:PortableEntry[],audit:PortableAudit) {
  const directory = entries.find(entry=>entry.kind==='section' && entry.path==='/downloads')
  if (!directory) return []
  // The document projection is for licence and applicability checks only.
  // Never open a PDF or select a storage identifier or an approval document.
  const {docs} = await req.payload.find({...anonymous(req,site,locale),collection:'documents',sort:'id',
    context:{publicSiteScope:site,...documentProjection},where:{site:{equals:site}},
    select:{site:true,publicationState:true,accessMode:true,revision:true,sourceRef:true,license:true,issuedAt:true,
      expiresAt:true,withdrawnAt:true,applicability:true,category:true,docCode:true,version:true,title:true,
      summary:true,languageTag:true,publishedAt:true,updatedAt:true,createdAt:true}})
  const products = new Map<number,DocumentProduct>()
  const targets = new Map<string,string>()
  for (const row of entries) if (row.kind==='product') {
    if (!row.form) products.set(row.id,{id:row.id,name:row.title,forms:[]})
    targets.set(row.id+'/'+(row.form ?? ''),row.key)
  }
  for (const row of entries) if (row.kind==='product' && row.form) {
    products.get(row.id)?.forms.push({key:row.form,name:row.title})
  }
  return docs.flatMap(row=>{
    if (row.site!==site || !currentDocument(row,site,locale) || !completeModuleLocale('documents',row)) return []
    if (/(?:禁止|不得|不可|不许|严禁)(?:随站)?(?:移交|转移|迁出|导出|转载|复制)|仅限本站|no (?:transfer|redistribution)/iu.test(row.license ?? '')) {
      audit.omit('资料许可限制迁出')
      return []
    }
    const scope = approvedTargets(row.category,row.applicability,products)
    if (!scope) { audit.omit('资料适用对象未纳入移交范围'); return [] }
    const title = audit.text(row.title), code = audit.text(row.docCode), version = audit.text(row.version)
    if (!title || !code || !version) return []
    if (row.accessMode==='download') audit.omit('公开下载不授予私有 PDF 原件迁出权')
    audit.expires(row.expiresAt)
    return [{id:row.id,entry:directory.key,code,title,version,revision:row.revision,summary:audit.text(row.summary),
      category:row.category,license:'仅公开说明',issuedAt:row.issuedAt,expiresAt:row.expiresAt ?? null,
      appliesTo:scope.active.map(target=>targets.get(target.productId+'/'+(target.formKey ?? ''))!)}]
  })
}

async function menu(req:PayloadRequest,site:PublicSite,lang:Language,entries:PortableEntry[],
  pages:Map<number,PortableEntry>,audit:PortableAudit) {
  const local = (row:Readonly<Record<string,unknown>>) => {
    if (row.hidden===true) return false
    if (row.targetKind!=='external' && row.targetKind!=='site') return true
    audit.omit('跨站及外部导航需在接收站另行核准')
    return false
  }
  const navigation = records(site.navigation).filter(local).map(row=>({...row,children:records(row.children).filter(local)}))
  const rows = await visitorMenu({payload:req.payload,site:{...site},visitor:{...site},slug:site.slug,lang,
    path:'',pageId:null,req,navigation,contacts:new Set(),disabledReason:'不可用',
    action:(id,label)=>{
      const target = pages.get(id)
      if (target) return {label,href:localizedHref(site.slug,encodeRouteSlug(target.path),lang)}
    }})
  const root = '/sites/'+site.slug
  const routes = new Map(entries.filter(row=>!row.form).map(row=>[row.path,row.key]))
  function target(row:PortalMenu):Target[] {
    const [address,fragment] = row.href.split('#')
    const [base,query] = address.split('?')
    const path = base===root ? '/' : base.startsWith(root+'/') && decodeRoutePath(base.slice(root.length))
    const entry = path && routes.get(path)
    const label = audit.text(row.label)
    if (!entry || !label || row.disabledReason) {
      audit.omit('导航去向未纳入移交范围')
      return []
    }
    const tab = new URLSearchParams(query).get('tab')
    return [{label,entry,anchor:fragment && validSlug(fragment) ? fragment : null,
      tab:tab==='news' || tab==='procurement' ? tab : null}]
  }
  return rows.flatMap(row=>target(row).map(item=>({...item,children:row.children.flatMap(target)})))
}

export async function portableStructure(req:PayloadRequest,site:PublicSite,pack:BrandKey|undefined,
  locale:Language,entries:PortableEntry[],uses:ImageUse[],audit:PortableAudit) {
  const enabledModules = expandModules(site)
  const base = () => anonymous(req,site.id,locale)
  const where:Where = {and:[{site:{equals:site.id}},{_status:{equals:'published'}}]}
  const home = entries.find(entry=>entry.kind==='home')
  const byId = (kind:PortableEntry['kind']) => new Map(entries.filter(row=>row.kind===kind && !row.form)
    .map(row=>[row.id,row]))
  const pages = byId('page'), products = byId('product')
  const published = home || pages.size ? (await req.payload.find({...base(),collection:'pages',where,sort:'id',
    select:{site:true,slug:true,isHome:true,pageRole:true,leadMode:true,layout:true,_status:true,updatedAt:true,
      featureKind:true,coverMedia:true,coverRevision:true,relatedProducts:true,relatedDocuments:true,tourStops:true}})).docs : []
  const matched = published.flatMap(page=>{
    const isHome = page.isHome || page.slug==='home'
    const entry = isHome ? home : pages.get(page.id)
    if (!entry || page.site!==site.id || page._status!=='published' ||
        entry.path!==(isHome ? '/' : '/'+page.slug) || entry.updatedAt!==page.updatedAt) return []
    return [{entry,page}]
  })
  if (matched.length!==pages.size+Number(!!home) && site.designVersion==='v1') {
    audit.errors.add('公开页面和移交清单的版本不一致，请重新读取。')
  }
  for (const {entry,page} of matched) if (entry.kind==='home') pages.set(page.id,entry)
  const navigation = await menu(req,site,locale,entries,pages,audit)
  const documents = await descriptions(req,site.id,locale,entries,audit)
  const documentIds = new Set(documents.map(row=>row.id))
  const layouts = matched.map(({page,entry})=>{
    const pageRole = page.pageRole ?? (entry.kind==='home' ? 'home' : 'standard')
    const leadMode = page.leadMode ?? 'auto'
    const plan = planLayout({layout:page.layout ?? [],pageRole,locale,leadMode,enabledModules,legacy:site.designVersion!=='v1'})
    const source = {slug:page.slug,role:pageRole}
    const group = pack==='group' && plan.leadKey && !plan.finder ? groupLayout(plan.blocks,!!page.isHome,locale) : undefined
    const template = !plan.leadKey || plan.finder ? undefined :
      group && groupPageMatches(group,page.slug,pageRole) ? group : pack==='carbon'
        ? carbonLayout(plan.blocks,locale,source) : pack==='ruilai' ? ruilaiLayout(plan.blocks,locale,source) : undefined
    if (plan.issues.some(issue=>issue.severity==='error')) audit.omit('页面含未通过公开布局检查的字段')
    const body = new Set(entry.body)
    const blocks = plan.blocks.filter(({key})=>{
      // Keep the same module and sample exclusions as the public index.
      if ((plan.leadKey==='rd04-lead' || plan.leadKey==='rd16-lead') && /^rd(?:29|52|53|80)-/.test(key)) return false
      if (pack!=='ruilai') return true
      if (plan.leadKey==='rd18-lead' && (!enabledModules.inquiries && key.startsWith('rd39-') ||
          !enabledModules.procurement && (key==='rd18-raw' || key==='rd18-supplies') ||
          !enabledModules.careers && key==='rd18-careers')) return false
      return plan.leadKey!=='rd11-lead' || !key.startsWith('rd12-') || plan.blocks.some(b=>b.key==='rd12-lead')
    }).map(({type,variant,key,fields},index)=>{
      const position = validSlug(key) && audit.text(key) ? key : 'block-'+(index+1)
      const links:{entry:string;label:string}[] = []
      const link = (id:unknown,label?:unknown)=>{
        if (id==null) return
        const row = positiveId(id) && pages.get(id)
        if (row) links.push({entry:row.key,label:audit.text(label) || row.title})
        else audit.omit('页面引用的去向未纳入移交范围')
      }
      if (type==='intro' && variant!=='locations') link(fields.targetPageId)
      if (type==='contentList' && fields.source==='manual') {
        for (const item of records(fields.items).slice(0,positiveId(fields.limit) ? fields.limit : 0)) link(item.pageId,item.label)
      }
      if (!plan.finder || key!==plan.leadKey) for (const slot of slotsOf(fields)) {
        if (slot!=='media') {
          const locations = records(fields.locations).filter(item=>item.key===slot.split('.')[1])
          const title = audit.text(record(locations[0]?.title)?.[locale])
          if (locations.length!==1 || !title) continue
          link(locations[0].targetPageId,title)
        }
        for (const screen of ['desk','tablet','phone'] as const) {
          const image = resolveImage(fields,slot,locale,screen)
          if (image.media && !image.unavailable) uses.push({locale,entry:entry.key,media:image.media,
            slot:position+'/'+slot+'/'+screen,alt:image.alt,x:image.x,y:image.y})
        }
      }
      // Join against the public text, never serialize raw layout JSON, form
      // definitions, editor bindings or hidden translations.
      const lines = type==='richText' ? readingLines(fields.body) : [{kind:'p',text:words(fields.body)}]
      return {position,type,variant,version:blockRegistry[type].version,links,
        title:body.has(words(fields.title)) ? words(fields.title) : '',
        lines:lines.filter(line=>body.has(line.text)),
        source:type==='contentList' && ['manual','products','pages','news','procurement'].includes(words(fields.source))
          ? words(fields.source) : null,limit:type==='contentList' && positiveId(fields.limit) ? fields.limit : null}
    })
    if (page.featureKind==='journalIssue' && positiveId(page.coverMedia) && positiveId(page.coverRevision)) {
      uses.push({entry:entry.key,locale,slot:'cover',media:page.coverMedia,revision:page.coverRevision})
    }
    const tour = page.slug==='tour' && projectTourStops({site,page,locale,
      stops:(page.tourStops ?? []).map(row=>({...row,order:row.sortOrder}))})
    const stops = !tour ? [] : tour.points.flatMap(point=>{
      if (!body.has(point.title) || !body.has(point.body) || !audit.text(point.key)) return []
      const stop = page.tourStops?.find(row=>row.key===point.key)
      if (positiveId(stop?.image) && positiveId(stop?.imageRevision)) {
        uses.push({entry:entry.key,locale,slot:'tour/'+point.key,media:stop.image,revision:stop.imageRevision})
      }
      const target = positiveId(stop?.readingPageId) && pages.get(stop.readingPageId)
      return [{key:point.key,title:point.title,body:point.body,reading:target && target!==entry ? target.key : null}]
    })
    const related = (page.relatedProducts ?? []).flatMap(id=>{
      const row = positiveId(id) && products.get(id)
      return row ? [row.key] : []
    })
    const references = (page.relatedDocuments ?? []).filter(id=>positiveId(id) && documentIds.has(id))
    return {entry:entry.key,pageRole,leadMode,scene:template?.scene ?? null,blocks,stops,related,documents:references}
  })
  if (products.size) {
    const rows = await req.payload.find({...base(),collection:'products',where,sort:'id',
      select:{site:true,_status:true,slug:true,updatedAt:true,image:true,imageRevision:true,
        forms:{key:true,image:true,imageRevision:true}}})
    const forms = new Map(entries.filter(row=>row.kind==='product' && row.form).map(row=>[row.id+'/'+row.form,row]))
    for (const item of rows.docs) {
      const row = products.get(item.id)
      if (!row || item.site!==site.id || item._status!=='published' || row.path!=='/products/'+item.slug ||
          row.updatedAt!==item.updatedAt) continue
      if (positiveId(item.image)) uses.push({entry:row.key,locale,slot:'cover',media:item.image,revision:item.imageRevision})
      for (const form of item.forms ?? []) {
        const target = forms.get(item.id+'/'+form.key)
        if (target && positiveId(form.image) && positiveId(form.imageRevision)) {
          uses.push({entry:target.key,locale,slot:'form',media:form.image,revision:form.imageRevision})
        }
      }
    }
  }
  return {navigation,layouts,documents}
}
