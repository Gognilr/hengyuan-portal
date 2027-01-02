import { randomBytes, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { can, positiveId, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { e9Text, publicFormNames } from '../site/applications'
import { issueIdentity, projectJournal } from '../site/journal'
import { addressableProducts } from '../site/product-routes'
import { pageRouteEnabled, readableSegment, specialPage, validSlug } from '../site/routes'
import { publicDocuments } from '../trust/document-read'
import { fail, fields, positive, record, scoped, signature, type Language, type Obj } from './command-utils'
import { featureIds } from './feature-contract'
import { readSiteImageMap, type SiteImageChoice } from './media-picker'
import { hasVisiblePublicationText } from './publication-language'
import { specialLimits, validApplicationForms, type ApplicationProduct, type SpecialDraft, type SpecialImage,
  type SpecialKind, type SpecialOption } from './special-contract'

const invalid = (path:string,message:string):never => fail('INVALID_PLAN','/'+path,message)
const text = (input:unknown) => typeof input === 'string' ? input.trim() : ''
function line(value:unknown,max:number,required = false,path = 'title') {
  if (typeof value !== 'string' || value.length > max || /\p{Cc}/u.test(value.replace(/[\r\n\t]/g,'')) ||
      required && !hasVisiblePublicationText(value)) invalid(path,'请补齐内容，并检查文字长度。')
  return text(value).replace(/\r\n?/g,'\n')
}
function photo(id:unknown,revision:unknown) {
  return positiveId(id) ? {id,revision:positiveId(revision) ? revision : 0} : null
}
function selected(input:unknown):SpecialImage|null {
  if (input === null) return null
  const row = fields(input,['id','revision'])
  return {id:positive(row.id),revision:positive(row.revision)}
}
function chosen(input:unknown,max:number) {
  if (!featureIds(input) || input.length > max) fail('FORMAT')
  return input
}
function rows(page:Obj) {
  return (Array.isArray(page.tourStops) ? page.tourStops.map(record) : [])
    .sort((a,b) => Number(a.sortOrder)-Number(b.sortOrder) || text(a.key).localeCompare(text(b.key)))
}
function applicationLinks(products:unknown,forms:unknown) {
  if (!featureIds(products)) fail('INVALID_PLAN','/relatedProducts','请按本站记录选择产品，不能重复。')
  if (!validApplicationForms(forms,products)) {
    fail('INVALID_PLAN','/applicationForms','每个形态必须属于已关联的产品，同一形态只能选择一次。')
  }
  return {products,forms}
}
export function specialDraft(page:Obj):SpecialDraft {
  const kind = specialPage(page)
  if (!kind || page.isHome || typeof page.slug !== 'string') fail('NOT_FOUND')
  const base = {title:text(page.title),summary:text(page.pageHero && record(page.pageHero).summary)}
  if (kind === 'application') return {...base,type:'application',slug:page.slug.slice('applications/'.length),
    body:text(page.applicationBody),source:text(page.applicationSource),
    ...applicationLinks(page.relatedProducts ?? [],page.applicationForms ?? [])}
  if (kind === 'tour') return {...base,type:'tour',stops:rows(page).map(p => ({
    key:text(p.key),title:text(p.title),body:text(p.body),image:photo(p.image,p.imageRevision),
    readingPageId:positiveId(p.readingPageId) ? p.readingPageId : null,
  }))}
  if (page.slug === 'journal') return {...base,type:'archive'}
  return {...base,type:'issue',slug:page.slug.slice(8),journalKey:text(page.journalKey) || 'main',
    journalName:text(page.journalName),issueTotal:positiveId(page.issueTotal) ? page.issueTotal : null,
    issueYear:positiveId(page.issueYear) ? page.issueYear : null,
    issueNumber:positiveId(page.issueNumber) ? page.issueNumber : null,
    issueDate:text(page.issueDate),issueContents:text(page.issueContents),cover:photo(page.coverMedia,page.coverRevision),
    documents:chosen(page.relatedDocuments ?? [],specialLimits.documents),
    reports:chosen(page.archivePostIds ?? [],specialLimits.reports)}
}

function parse(input:unknown,kind:SpecialKind):SpecialDraft {
  const type = record(input).type
  const base = ['type','title','summary']
  const value = fields(input,[...base,...(type === 'issue' ? ['slug','journalKey','journalName','issueTotal',
    'issueYear','issueNumber','issueDate','issueContents','documents','reports','cover'] : type === 'tour' ? ['stops'] :
    type === 'application' ? ['slug','source','body','products','forms'] : [])])
  const head = { title:line(value.title,120,true),summary:line(value.summary,600) }
  if (kind === 'application') {
    if (type !== 'application') fail('FORMAT')
    if (!validSlug(value.slug)) fail('INVALID_PLAN','/slug','应用地址请使用小写字母、数字和连字符。')
    const source = line(value.source,500,true,'applicationSource')
    if (/\p{Cc}/u.test(source)) invalid('applicationSource','请用一行注明选型依据和版本。')
    return {...head,type,slug:value.slug,source,body:line(value.body,6000,true,'applicationBody'),
      ...applicationLinks(value.products,value.forms)}
  }
  if (kind === 'tour') {
    if (type !== 'tour' || !Array.isArray(value.stops) || !value.stops.length ||
        value.stops.length > specialLimits.stops) fail('INVALID_PLAN','/tourStops','请保留 1 至 32 个文字点位。')
    const keys = new Set<string>()
    const stops = value.stops.map(item => {
      const {key,title,body,image,readingPageId} = fields(item,['key','title','body','image','readingPageId'])
      if (key !== null) {
        if (!validSlug(key) || keys.has(key)) fail('FORMAT')
        keys.add(key)
      }
      return {key,title:line(title,120,true),body:line(body,5000,true),image:selected(image),
        readingPageId:readingPageId === null ? null : positive(readingPageId)}
    })
    return {...head,type,stops}
  }
  if (type === 'archive') return {...head,type}
  if (type !== 'issue') fail('FORMAT')
  const {slug,journalKey,issueTotal,issueYear,issueNumber} = value
  if (!validSlug(slug) || !validSlug(journalKey)) fail('INVALID_PLAN','/slug','请使用小写字母、数字和连字符填写刊物标识与单期地址。')
  if (!issueIdentity(value)) invalid('issueTotal','请填写总期号或完整的年份和当年期号。期号应为正整数。')
  const issueDate = line(value.issueDate,10)
  if (issueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate) || !Number.isFinite(Date.parse(issueDate)) ||
      new Date(issueDate).toISOString().slice(0,10) !== issueDate)) invalid('issueDate','请核对出版日期。')
  return {...head,type,slug,journalKey,journalName:line(value.journalName,100,true),
    issueTotal:issueTotal === null ? null : positive(issueTotal),issueYear:issueYear === null ? null : positive(issueYear),
    issueNumber:issueNumber === null ? null : positive(issueNumber),issueDate,issueContents:line(value.issueContents,6000),
    cover:selected(value.cover),documents:chosen(value.documents,specialLimits.documents),
    reports:chosen(value.reports,specialLimits.reports)}
}

export async function specialOptions(req:PayloadRequest,site:Obj,kind:SpecialKind,languages:Language[],
  draft?:SpecialDraft) {
  const siteId = positive(site.id)
  const documents = new Map<number,SpecialOption>(), reports = new Map<number,SpecialOption>()
  const pages = new Map<number,SpecialOption>()
  const products:ApplicationProduct[] = []
  const permitted = (collection:string) => scopes(req.user,'read',collection).some(g => g.site === siteId)
  const versions:Record<string,string|number> = {}
  for (const locale of languages) {
    const base = {...scoped(req,locale),draft:false,limit:0,pagination:false,sort:'id'}
    const where = {site:{equals:siteId},_status:{equals:'published'}}
    if (kind === 'application' && moduleEnabled(site,'products') && permitted('products') &&
        (!draft || draft.type === 'application' && draft.products.length)) {
      // Read the complete public namespace before narrowing it to the actor's
      // choices. A second owner of a slug makes both products unaddressable.
      const found = await req.payload.find({req:{transactionID:req.transactionID},collection:'products',
        locale,depth:0,draft:false,overrideAccess:false,fallbackLocale:false,context:{publicSiteScope:siteId},
        pagination:false,limit:0,sort:'id',where,
        select:{site:true,slug:true,name:true,seriesCode:true,forms:true,updatedAt:true,_status:true}})
      for (const row of addressableProducts(found.docs,siteId)) {
        const name = e9Text(row.name,256)
        if (row.site !== siteId || !can(req.user,'read',siteId,'products',row.id,locale) ||
            !name || !hasVisiblePublicationText(name) || !row.updatedAt ||
            (draft?.type === 'application' && !draft.products.includes(row.id))) continue
        const forms = [...publicFormNames(row.forms)].map(([key,name]) => ({key,name}))
        const label = [name,text(row.seriesCode),row.slug].filter(Boolean).join(' · ')
        products.push({id:row.id,locale,label,forms})
        versions['product/'+row.id+'/'+locale] = signature('application-product',{label,forms,updatedAt:row.updatedAt})
      }
    }
    if (kind === 'journal' && moduleEnabled(site,'downloads') && permitted('documents') &&
        (!draft || draft.type === 'issue' && draft.documents.length)) {
      const originals = await publicDocuments(req.payload,siteId,locale,{journal:true,transactionID:req.transactionID,
        ids:draft?.type === 'issue' ? draft.documents : undefined})
      for (const {row,available} of originals) {
        if (!available || !can(req.user,'read',siteId,'documents',row.id,locale)) continue
        documents.set(row.id,{id:row.id,label:[row.title,row.docCode,row.version,row.languageTag].join(' · ')})
        versions['document/'+row.id] = positive(row.revision)
      }
    }
    if (kind === 'journal' && moduleEnabled(site,'news') && permitted('posts') &&
        (!draft || draft.type === 'issue' && draft.reports.length)) {
      const found = await req.payload.find({...base,collection:'posts',select:{site:true,slug:true,title:true,
        publishedAt:true,updatedAt:true,_status:true,category:true},where:{...where,
        category:{in:['company_news','industry_news']},...(draft?.type === 'issue' && {id:{in:draft.reports}})}})
      for (const row of found.docs) {
        if (row.site !== siteId || !can(req.user,'read',siteId,'posts',row.id,locale) || !readableSegment(row.slug) ||
            row._status !== 'published' || !hasVisiblePublicationText(row.title)) continue
        reports.set(row.id,{id:row.id,label:[row.title,row.publishedAt?.slice(0,10)].filter(Boolean).join(' · ')})
        versions['post/'+row.id] = row.updatedAt
      }
    }
    if (kind === 'tour') {
      const selection = draft?.type === 'tour' ? draft.stops.flatMap(p => p.readingPageId ? [p.readingPageId] : []) : undefined
      if (selection && !selection.length) continue
      const found = await req.payload.find({...base,collection:'pages',where:{...where,...(selection && {id:{in:selection}})},
        select:{site:true,slug:true,title:true,updatedAt:true,_status:true,isHome:true}})
      for (const row of found.docs) {
        if (row.site !== siteId || row.slug === 'tour' || row._status !== 'published' || !hasVisiblePublicationText(row.title) ||
            !pageRouteEnabled(site,row.slug,!!row.isHome) || !can(req.user,'read',siteId,'pages',row.id,locale)) continue
        pages.set(row.id,{id:row.id,label:row.title+' · /'+row.slug})
        versions['page/'+row.id] = row.updatedAt
      }
    }
  }
  return {documents:[...documents.values()],reports:[...reports.values()],pages:[...pages.values()],products,versions}
}

async function references(req:PayloadRequest,site:Obj,draft:SpecialDraft,languages:Language[]) {
  const kind = draft.type === 'tour' || draft.type === 'application' ? draft.type : 'journal'
  const options = await specialOptions(req,site,kind,languages,draft)
  const missing = (ids:number[],values:SpecialOption[]) => ids.some(id => !values.some(o => o.id === id))
  if (draft.type === 'application') {
    if (missing(draft.products,options.products)) invalid('relatedProducts','产品已撤回、地址冲突或无权使用，请核对本站公开产品。')
    if (draft.forms.some(({productId,formKey}) => !options.products.some(row => row.id === productId &&
        row.forms.some(form => form.key === formKey)))) {
      invalid('applicationForms','所选形态已失效，请按对应产品重新选择或解除关联。')
    }
  }
  if (draft.type === 'issue' && missing(draft.documents,options.documents)) {
    invalid('relatedDocuments','请移除已撤回、无权使用或未核准的期刊原件，重新选择相应语种和版次。')
  }
  if (draft.type === 'issue' && missing(draft.reports,options.reports)) invalid('archivePostIds','请核对往期报道的公开状态和来源。')
  if (draft.type === 'tour' && missing(draft.stops.flatMap(s => s.readingPageId ? [s.readingPageId] : []),options.pages)) {
    invalid('tourStops','延伸阅读已失效，请重选本站公开页面。')
  }
  const photos = draft.type === 'tour' ? draft.stops.map(s => s.image) : draft.type === 'issue' ? [draft.cover] : []
  const refs = photos.filter((p):p is SpecialImage => !!p)
  if (refs.length) {
    const available = await readSiteImageMap(req,String(site.id),'zh',refs.map(p => p.id))
    for (const ref of refs) {
      if (available.get(ref.id)?.revision !== ref.revision) invalid('image','图片已换版、授权已失效或无权使用，请移除或重选。')
      options.versions['image/'+ref.id] = ref.revision
    }
  }
  return options.versions
}

export async function reviewSpecial(req:PayloadRequest,site:Obj,page:Obj,locale:Language,versions:Record<string,number>) {
  const kind = specialPage(page)
  if (!kind) return
  const draft = parse(specialDraft(page),kind)
  const refs = kind === 'application' ? await references(req,site,draft,[locale]) :
    locale === 'zh' ? await references(req,site,draft,moduleEnabled(site,'bilingual') ? ['zh','en'] : ['zh']) : {}
  versions['special/'+page.id+'/'+locale+'/'+signature('special',{draft,refs})] = 1
  if (draft.type === 'application') return draft
}

function visibleFields(page?:Obj) {
  const result = new Map<string,string>()
  if (!page || !specialPage(page)) return result
  const draft = specialDraft(page)
  if (draft.type === 'application') {
    result.set('应用与选型说明',draft.body)
  } else if (draft.type === 'issue') {
    result.set('刊物名称',draft.journalName)
    result.set('总期号',String(draft.issueTotal ?? ''))
    result.set('年度期号',[draft.issueYear,draft.issueNumber].map(v => v ?? '未填').join(' / '))
    result.set('出版日期',draft.issueDate)
    result.set('本期目录',draft.issueContents)
  } else if (draft.type === 'tour') {
    draft.stops.forEach((stop,i) => result.set('第 '+(i+1)+' 站',stop.title+'\n'+stop.body))
  }
  return result
}

// Compare changed positions without disclosing private relation or media IDs.
export function specialDifferences(live:Obj|undefined,page:Obj) {
  const a = visibleFields(live), b = visibleFields(page)
  const delta = [...new Set([...a.keys(),...b.keys()])].flatMap(label =>
    a.get(label) === b.get(label) ? [] : [{label,before:a.get(label) || '未设置',after:b.get(label) || '未设置'}])
  const refs = (source?:Obj) => {
    if (!source || !specialPage(source)) return []
    const d = specialDraft(source)
    if (d.type === 'application' && (d.products.length || d.forms.length)) return [d.products,d.forms]
    if (d.type === 'issue' && (d.cover || d.documents.length || d.reports.length)) return [d.cover,d.documents,d.reports]
    return d.type === 'tour' ? d.stops.filter(s => s.image || s.readingPageId)
      .map(s => [s.key,s.image,s.readingPageId]) : []
  }
  if (!isDeepStrictEqual(refs(live),refs(page))) delta.push({label:'专题关联',before:live ? '公开版' : '尚未公开',
    after:specialPage(page) === 'application' ? '适用产品或形态有变化，请核对选型范围。' : '图片或关联记录有变化，请在所属栏目核对已选记录。'})
  if (specialPage(page) === 'application' && page.applicationSource !== live?.applicationSource) {
    delta.push({label:'选型依据',before:live ? '公开版所用依据' : '尚未公开',after:'依据已更新，请在应用与选型指南中核对。'})
  }
  return delta
}

export async function previewSpecial(req:PayloadRequest,site:Obj,page:Obj,locale:Language,media:Map<number,SiteImageChoice>) {
  const kind = specialPage(page)
  if (!kind) return
  const draft = specialDraft(page)
  if (draft.type === 'application') {
    const {products} = await specialOptions(req,site,kind,[locale],draft)
    const links = draft.products.flatMap(id => {
      const row = products.find(product => product.id === id)
      if (!row) return []
      const keys = draft.forms.filter(f => f.productId === id)
      if (!keys.length) return [row.label]
      return keys.flatMap(({formKey}) => {
        const form = row.forms.find(f => f.key === formKey)
        return form ? [row.label+' · '+form.name] : []
      })
    })
    return [{title:locale === 'en' ? 'Selection guide' : '选型说明',body:draft.body,image:undefined,links}]
  }
  if (draft.type === 'archive') {
    // An archive preview may list public issues, never another editor's draft.
    const owner = positive(site.id)
    const publicSite = site.siteStatus === 'active' && site._status === 'published'
    const pages = publicSite ? (await req.payload.find({req:{transactionID:req.transactionID},collection:'pages',
      locale,depth:0,draft:false,overrideAccess:false,fallbackLocale:false,context:{publicSiteScope:owner},
      pagination:false,limit:0,where:{site:{equals:owner},_status:{equals:'published'},featureKind:{equals:'journalIssue'}},
      select:{site:true,slug:true,_status:true,title:true,featureKind:true,journalKey:true,journalName:true,
        issueTotal:true,issueYear:true,issueNumber:true}})).docs.map(p => ({...p})) : []
    const {entries} = projectJournal({id:owner,slug:text(site.slug),siteStatus:text(site.siteStatus),
      _status:text(site._status),downloads:false,bilingual:moduleEnabled(site,'bilingual')},locale,{pages})
    const en = locale === 'en'
    return [{title:en ? 'Issue archive' : '期刊归档',image:undefined,
      body:entries.length ? '' : en ? 'No issues have been published yet.' : '暂无公开期刊。',
      links:entries.map(row => [row.journal,row.total && (en ? 'No. '+row.total : '总第 '+row.total+' 期'),
        row.year && row.number && row.year+' / '+row.number,row.title].filter(Boolean).join(' · '))}]
  }
  const requested = draft.type === 'tour' ? draft.stops.map(p => p.image) : [draft.cover]
  const photos = await readSiteImageMap(req,String(site.id),locale,requested.flatMap(p => p ? [p.id] : []))
  const image = (ref:SpecialImage|null,title:string) => {
    const choice = ref && photos.get(ref.id)
    if (!choice || choice.revision !== ref?.revision) return
    media.set(choice.id,choice)
    return {src:choice.src,alt:choice.alt || title}
  }
  const options = await specialOptions(req,site,kind,[locale],draft)
  const labels = (ids:number[],items:SpecialOption[]) => ids.flatMap(id => {
    const row = items.find(item => item.id === id)
    return row ? [row.label] : []
  })
  if (draft.type === 'tour') return draft.stops.map(stop => ({
    key:stop.key ?? undefined,title:stop.title,body:stop.body,image:image(stop.image,stop.title),
    links:labels(stop.readingPageId ? [stop.readingPageId] : [],options.pages),
  }))
  return [{
    title:[draft.journalName,draft.issueTotal && (locale === 'en' ? 'No. '+draft.issueTotal : '总第 '+draft.issueTotal+' 期'),
      draft.issueYear && draft.issueNumber && draft.issueYear+' / '+draft.issueNumber,draft.issueDate].filter(Boolean).join(' · '),
    body:draft.issueContents,image:image(draft.cover,draft.title),
    links:[...labels(draft.documents,options.documents),...labels(draft.reports,options.reports)],
  }]
}

export async function specialChanges(req:PayloadRequest,site:Obj,kind:SpecialKind,locale:Language,
  input:unknown,before?:Obj,restore = false) {
  const draft = parse(input,kind)
  const prior = before && specialDraft(before)
  if (prior && draft.type !== prior.type) fail('SCOPE_VIOLATION')
  const translating = locale === 'en'
  const languages:Language[] = moduleEnabled(site,'bilingual') ? ['zh','en'] : ['zh']
  if (translating && (!before || !languages.includes('en'))) fail('DENIED')
  const next:Obj = {title:draft.title,pageHero:{summary:draft.summary}}
  if (draft.type === 'application') {
    if (prior?.type === 'application' && prior.products.some(id => !can(req.user,'read',positive(site.id),'products',id,locale))) {
      fail('DENIED','/relatedProducts','原关联超出当前产品权限，已保留原稿。')
    }
    if (prior?.type === 'application' && draft.slug !== prior.slug) {
      invalid('slug','应用地址在建立后保持不变，请保留原地址。')
    }
    const shared = (p:typeof draft) => ({relatedProducts:p.products,applicationForms:p.forms,applicationSource:p.source})
    if (translating && prior?.type === 'application' && !isDeepStrictEqual(shared(draft),shared(prior))) {
      fail('SCOPE_VIOLATION','/applicationForms','产品、形态与选型依据由中文稿维护。')
    }
    if (!translating) Object.assign(next,shared(draft))
    next.applicationBody = draft.body
  }
  if (draft.type === 'issue') {
    if (prior?.type === 'issue' && (draft.slug !== prior.slug || draft.journalKey !== prior.journalKey)) {
      invalid('slug','补齐期号不会改变刊物标识或单期地址。')
    }
    const shared = (p:typeof draft) => ({issueYear:p.issueYear,issueNumber:p.issueNumber,issueTotal:p.issueTotal,
      issueDate:p.issueDate || null,relatedDocuments:p.documents,archivePostIds:p.reports,
      coverMedia:p.cover?.id ?? null,coverRevision:p.cover?.revision ?? null,journalKey:p.journalKey})
    if (translating && prior?.type === 'issue' && !isDeepStrictEqual(shared(draft),shared(prior))) fail('SCOPE_VIOLATION')
    if (!translating) Object.assign(next,shared(draft))
    Object.assign(next,{journalName:draft.journalName,issueContents:draft.issueContents})
  }
  if (draft.type === 'tour') {
    const old = before ? rows(before) : []
    if (translating && draft.stops.length !== old.length) fail('SCOPE_VIOLATION')
    next.tourStops = draft.stops.map((s,index) => {
      const existing = s.key ? old.find(p => p.key === s.key) : undefined
      if (s.key && !existing && !restore) fail('STALE','/tourStops','点位已变动，请重新打开。')
      if (translating && (!existing || existing !== old[index] ||
          !isDeepStrictEqual(photo(existing.image,existing.imageRevision),s.image) ||
          (existing.readingPageId ?? null) !== s.readingPageId)) fail('SCOPE_VIOLATION')
      return {id:existing?.id ?? randomBytes(12).toString('hex'),key:s.key || 'p-'+randomUUID(),
        sortOrder:translating ? old[index].sortOrder : index,
        title:s.title,body:s.body,image:s.image?.id ?? null,imageRevision:s.image?.revision ?? null,readingPageId:s.readingPageId}
    })
  }
  await references(req,site,draft,kind === 'application' ? [locale] : languages)
  const slug = draft.type === 'tour' ? 'tour' : draft.type === 'archive' ? 'journal' :
    draft.type === 'application' ? 'applications/'+draft.slug : 'journal/'+draft.slug
  return {slug,changes:next,draft}
}
