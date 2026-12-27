import type { Payload, PayloadRequest, Where } from 'payload'
import { liveSite, moduleEnabled, postEnabled } from '../../access/publicSite'
import type { Site } from '../../payload-types'
import { hasAsciiControl } from '../ascii-controls'
import { publicBrand } from '../builder/brand-identity'
import { brandProjection } from '../builder/editorial-image'
import { hasVisiblePublicationText as visible } from '../builder/publication-language'
import { database } from '../builder/store'
import { planLayout } from '../design/registry'
import { resolveDesign } from '../design/resolve'
import { readingLines, words } from '../design/text'
import { e9Text, projectApplications, publicFormNames } from '../site/applications'
import { bulletinPolicy, bulletinProjection, bulletinWindow, noticeFields } from '../site/bulletins'
import { expandModules } from '../site/context'
import { substanceIndex } from '../site/delivery-read'
import { projectJournal } from '../site/journal'
import { contactSummary } from '../site/legacy-intake-copy'
import { gradeOptions } from '../site/materials/grade-matrix'
import { projectNotice } from '../site/materials/procurement-notice'
import { newsCategory, postIdentity, visiblePost } from '../site/news'
import { addressableProducts, productFormHref, productPath } from '../site/product-routes'
import { encodeRouteSlug, pageRouteEnabled, validSlug } from '../site/routes'
import { projectTourStops } from '../site/tour-stops'
import { relId } from '../trust/records'
import { indexSections } from './projection-sections'
import { redirectPath } from './seo-path'

export type IndexEntry = {
  kind:'home'|'section'|'product'|'post'|'page'
  category?:string
  primaryOnly?:boolean
  id:number
  href:string
  title:string
  subtitle:string
  updatedAt:string
  terms:string[]
  badge:string
}
type Locale = 'zh'|'en'
type PublishedSite = Pick<Site,'id'|'slug'|'_status'|'siteStatus'|'updatedAt'>
const text = (...values:unknown[]) => values.map(words).filter(visible)
const fold = (value:string) => value.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()

// Retired mixed-intake labels can still be present in historical headings
// and paragraphs. Do not surface them as snippets or search matches.
function publicCopy(value:string) {
  return !/投诉|举报|合规反馈|合规监督窗口|\bcomplaints?\b|\bwhistleblow\w*|compliance feedback|suppliers & (?:ethics|integrity)/iu.test(fold(value))
}

/** The operator's gap check and the public endpoint use the same one-way,
 * exact aliases. A synonym can expand a query, never authorize a record. */
export function matchIndex(entries:IndexEntry[],query:string,aliases:{term:string;target:string}[]) {
  if (query.length > 120 || hasAsciiControl(query) || !visible(query)) return []
  const q = fold(query)
  const terms = new Set([q])
  for (const {term,target} of aliases) if (fold(term) === q && visible(target)) terms.add(fold(target))
  const matches = (value:string) => {
    const field = fold(value)
    for (const term of terms) if (field.includes(term)) return true
    return false
  }
  const titles:IndexEntry[] = [], other:IndexEntry[] = []
  for (const entry of entries) {
    if (entry.kind === 'home') continue
    if (matches(entry.title)) titles.push(entry)
    else if (matches(entry.subtitle) || entry.terms.some(matches)) other.push(entry)
  }
  return [...titles,...other]
}

function uniquePaths(rows:readonly {slug:string}[]) {
  const paths = new Map<string,number>()
  for (const row of rows) paths.set(row.slug,(paths.get(row.slug) ?? 0) + 1)
  return (slug:string) => paths.get(slug) === 1
}

/** Rebuild from the anonymous publication on each read. No preview, editor,
 * inbox, file URL or cached grant participates. Search settings are applied
 * by callers, so the website map does not depend on the search switch. */
export async function publicIndex(payload:Payload,site:PublishedSite,lang:Locale,req?:PayloadRequest,
  focus?:'page'|'product'|'post'|'section',slug?:string):Promise<IndexEntry[]> {
  if (site._status !== 'published' || site.siteStatus !== 'active' || !validSlug(site.slug) ||
      !Number.isSafeInteger(site.id) || site.id <= 0 || (lang !== 'zh' && lang !== 'en')) return []
  const en = lang === 'en'
  const context = {publicSiteScope:site.id}
  const base = () => ({overrideAccess:false,context:{...context},locale:lang,fallbackLocale:false,draft:false,depth:0,
    ...(req?.transactionID ? {req:{transactionID:req.transactionID}} : {}),
    pagination:false,limit:0} as const)
  const scope:Where = {and:[liveSite,{id:{equals:site.id}},{slug:{equals:site.slug}}]}
  const current = await payload.find({...base(),collection:'sites',where:scope,limit:2,
    context:{...context,...brandProjection},
    select:{slug:true,_status:true,siteStatus:true,updatedAt:true,name:true,shortName:true,
      designVersion:true,theme:true,themeVersion:true,enabledModules:true,catalogTerms:true,brandIdentity:true}})
  const live = current.docs[0]
  if (en && !live) return []
  if (current.docs.length !== 1 || live.id !== site.id || live.slug !== site.slug ||
      live._status !== 'published' || live.siteStatus !== 'active' || live.updatedAt !== site.updatedAt) {
    throw new Error('Public site changed during indexing')
  }
  if (!visible(live.name) || resolveDesign(live).kind === 'unsupported' ||
      (en && (!moduleEnabled(live,'bilingual') || !visible(live.shortName)))) return []
  const v1 = live.designVersion === 'v1'
  const enabled = expandModules(live)
  const where:Where = {and:[{site:{equals:site.id}},{_status:{equals:'published'}}]}
  // Metadata reads need only the owners of this exact spelling, except for
  // the home selector and a managed result's independently approved origin.
  const exact:Where = !focus || slug === undefined ? where : {and:[where,focus === 'page' && slug === 'home'
    ? {or:[{isHome:{equals:true}},{slug:{equals:'home'}}]} : {slug:{equals:slug}}]}
  const href = (path:string) => '/sites/' + site.slug + path + (en ? '?lang=en' : '')
  const catalogueHeading = focus === 'section' && (slug === undefined || slug === 'products')
  const [pages,products,posts,catalogue] = await Promise.all([
    !focus || focus === 'page' ? payload.find({...base(),collection:'pages',sort:['title','id'],where:exact,
      select:{site:true,slug:true,_status:true,title:true,isHome:true,pageRole:true,leadMode:true,
        pageHero:{summary:true},layout:true,featureKind:true,applicationBody:true,tourStops:true,
        journalKey:true,journalName:true,issueYear:true,issueNumber:true,issueTotal:true,issueDate:true,
        issueContents:true,updatedAt:true}}) : null,
    enabled.products && (!focus || focus === 'product')
      ? payload.find({...base(),collection:'products',sort:['name','id'],where:exact,
      select:{site:true,slug:true,_status:true,name:true,updatedAt:true,entryKind:true,seriesCode:true,
        subtitle:true,summary:true,standardCode:true,grades:true,applications:true,highlights:true,
        substanceId:true,forms:{key:true,name:true}}}) : null,
    (enabled.news || enabled.procurement) && (!focus || focus === 'post') ? payload.find({...base(),collection:'posts',
      context:{...context,...bulletinProjection},sort:['-publishedAt','-id'],where:exact,
      select:{...postIdentity,...noticeFields,summary:true,content:true,newsSource:true}}) : null,
    enabled.products && catalogueHeading ? payload.find({...base(),collection:'products',where,
      select:{site:true,slug:true,name:true,_status:true,entryKind:true}}) : null,
  ])
  const productRows = addressableProducts(products?.docs ?? [],site.id)
    .filter(row => row.site === site.id && visible(row.name))
  const substances = await substanceIndex(payload,site.id,lang,focus ? [] : productRows.filter(row => row.entryKind !== 'service'),
    req ? await database(req,true) : undefined)
  const entries:IndexEntry[] = []
  for (const row of productRows) {
    const {id,updatedAt} = row
    const relative = productPath(row.slug)
    if (!relative || !redirectPath(relative,false)) continue
    const path = href(relative)
    const service = row.entryKind === 'service'
    const substance = !service && row.substanceId ? substances.get(row.substanceId) : undefined
    const cas = substance?.cas && 'CAS ' + substance.cas
    const identity = text(substance?.name,cas,substance?.formula)
    const specifications = service ? [] : [row.standardCode,
      ...gradeOptions(row.grades).flatMap(grade => [grade.gradeCode,grade.gradeTag])]
    entries.push({kind:'product',id,updatedAt,href:path,title:row.name,
      badge:service ? (en ? 'Service' : '服务') : (en ? 'Product' : '核心产品'),
      subtitle:text(!service && row.seriesCode,row.subtitle,cas).join(' · '),
      terms:text(row.summary,...identity,...specifications,...(row.applications ?? []).map(item => item.label),
        ...(row.highlights ?? []).flatMap(item => [item.title,item.detail]))})
    if (service || !e9Text(row.name,256)) continue
    for (const [key,title] of publicFormNames(row.forms)) {
      if (!visible(title) || !redirectPath('/products/' + key,false)) continue
      entries.push({kind:'product',id,updatedAt,href:productFormHref(path,key),title,
        badge:en ? 'Delivery form' : '交付形态',subtitle:text(row.name,cas).join(' · '),terms:identity})
    }
  }

  const articles = posts?.docs ?? []
  const ownsPost = uniquePaths(articles)
  const origins = focus === 'post' && slug !== undefined ? articles.flatMap(row => {
    const id = relId(row.relatedPost)
    return row.bulletin != null && row.procurementStage === 'awarded' && typeof id === 'number' ? [id] : []
  }) : []
  const related = origins.length ? (await payload.find({...base(),collection:'posts',context:{...context,...bulletinProjection},
    where:{and:[where,{id:{in:origins}}]},select:noticeFields})).docs : articles
  const byId = new Map(related.map(row => [row.id,row] as const))
  for (const post of articles) {
    if (!ownsPost(post.slug) || !postEnabled(live,post.category) || !visiblePost(post,site.id,lang)) continue
    const relative = '/news/' + encodeURIComponent(post.slug)
    if (!redirectPath(relative,false)) continue
    const news = newsCategory(post.category)
    const window = bulletinWindow(post,lang)
    if (!window || (news && post.bulletin != null)) continue
    if (!news && post.bulletin != null && projectNotice({siteId:site.id,siteSlug:site.slug,locale:lang,
      procurementEnabled:enabled.procurement},post,byId.get(Number(relId(post.relatedPost)))).state !== 'available') continue
    const badge = news ? (en ? 'News' : '新闻动态') : post.category === 'procurement'
      ? (en ? 'Tender' : '招采公告') : (en ? 'Disclosure' : '公示披露')
    entries.push({kind:'post',id:post.id,category:post.category,primaryOnly:post.bulletin!=null,
      updatedAt:post.updatedAt,title:post.title,badge,
      href:href(relative),
      subtitle:text(!news && post.noticeCode,!window.archived && post.summary).join(' · '),
      terms:window.archived ? [] : text(post.content,news ? post.newsSource : bulletinPolicy(post.bulletin)?.correction)})
  }

  const published = (pages?.docs ?? []).filter(row => row.site === site.id && row._status === 'published')
  const ruilai = v1 && (!focus || focus==='page') &&
    (enabled.prices || published.some(page=>page.slug==='contact' || page.slug==='cooperation')) &&
    (await publicBrand(payload,{...live}))?.key==='ruilai'
  const ownsPage = uniquePaths(published)
  const homes = published.filter(row => row.isHome || row.slug === 'home')
  const topics = projectApplications({site:live,locale:lang,pages:published,products:[]}).applications
  const issues = projectJournal({...live,siteStatus:'active',_status:'published',
    downloads:enabled.downloads,bilingual:enabled.bilingual},lang,{pages:published.map(row => ({...row}))}).entries
  for (const page of published) {
    const home = !!page.isHome || page.slug === 'home'
    if (!visible(page.title) || !ownsPage(page.slug) || (home && homes.length !== 1) ||
        !pageRouteEnabled(live,page.slug,home) || (v1 && (!page.pageRole || !!page.isHome !== home ||
          (page.pageRole === 'home') !== home)) || (!home && page.pageRole === 'home')) continue
    const relative = home ? '' : '/' + encodeRouteSlug(page.slug)
    if (!home && !redirectPath(relative,false)) continue
    const path = href(relative)
    const plan = v1 && page.pageRole ? planLayout({pageRole:page.pageRole,leadMode:page.leadMode ?? 'auto',
      layout:page.layout ?? [],locale:lang,enabledModules:enabled}) : undefined
    if (ruilai && plan?.leadKey==='rd11-lead' && !enabled.procurement) continue
    const topic = topics.find(item => item.id === page.id)
    const issue = issues.find(item => item.href === path)
    const tour = page.slug === 'tour' ? projectTourStops({site:live,page,locale:lang,
      stops:(page.tourStops ?? []).map(row => ({...row,order:row.sortOrder}))}) : null
    const summary = plan?.leadKey ? topic?.summary : contactSummary(words(page.pageHero?.summary))
    // Never flatten raw blocks or relationships. Only the text rendered by
    // the current layout survives hidden rows, locale and module checks.
    const body = plan?.blocks.flatMap(({type,fields,key}) => {
      // R14 editorial examples and document error copy do not describe a public original.
      if ((plan?.leadKey==='rd04-lead' || plan?.leadKey==='rd16-lead') && /^rd(?:29|52|53|80)-/.test(key)) return []
      if (ruilai && plan?.leadKey==='rd18-lead' && (
        !enabled.inquiries && key.startsWith('rd39-') ||
        !enabled.procurement && (key==='rd18-raw' || key==='rd18-supplies') ||
        !enabled.careers && key==='rd18-careers')) return []
      if (ruilai && plan?.leadKey==='rd11-lead' && key.startsWith('rd12-') && !plan.blocks.some(b=>b.key==='rd12-lead')) return []
      if (type === 'richText') return [fields.title,...readingLines(fields.body).map(line => line.text)]
      if (type === 'intro' || type === 'contactInfo') return [fields.title,fields.body]
      return []
    }) ?? []
    entries.push({kind:home ? 'home' : 'page',id:home ? site.id : page.id,href:path,
      title:home ? live.name : page.title,updatedAt:page.updatedAt,
      badge:home ? (en ? 'Home' : '首页') : (en ? 'Page' : '专题页面'),subtitle:words(summary),
      terms:text(...body,topic?.body,issue?.journal,...(issue?.contents ?? []),
        ...(tour?.points ?? []).flatMap(point => [point.title,point.body]))})
  }
  if (!v1 && (!focus || (focus === 'page' && (slug === undefined || slug === 'home'))) &&
      !entries.some(entry => entry.kind === 'home')) {
    entries.push({kind:'home',id:site.id,updatedAt:site.updatedAt,href:href(''),title:live.name,
      badge:en ? 'Home' : '首页',subtitle:'',terms:[]})
  }

  if (!focus || focus === 'section') {
    const directory = catalogue ? addressableProducts(catalogue.docs,site.id) : productRows
    const hasServices = directory.some(row => visible(row.name) && row.entryKind === 'service')
    const sections = await indexSections(payload,live,lang,entries,hasServices,req?.transactionID,focus === 'section')
    // RD10 is a lookup even when empty. Never copy an amount, a supplier
    // reference or an expiring availability claim into a search snippet.
    if (ruilai && enabled.prices) {
      const catalogueEntry = sections.find(row=>row.href===href('/products'))
      catalogueEntry?.terms.push(...(en ? ['Product prices','Pricing','Quotes'] : ['产品价格','参考报价','价格查询']))
    }
    entries.push(...sections.filter(row => !focus || slug === undefined || row.href === href('/' + slug)))
  }
  const check = await payload.find({...base(),collection:'sites',where:scope,limit:2,select:{updatedAt:true}})
  if (check.docs.length !== 1 || check.docs[0].id !== site.id || check.docs[0].updatedAt !== site.updatedAt) {
    throw new Error('Public site changed during indexing')
  }
  return entries.filter(entry => publicCopy(entry.title)).map(entry => ({
    ...entry,subtitle:publicCopy(entry.subtitle) ? entry.subtitle : '',terms:entry.terms.filter(publicCopy),
  }))
}
