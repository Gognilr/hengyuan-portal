import { getPayload } from 'payload'
import config from '@payload-config'
import type { Page, Post, Site } from '../../payload-types'
import { moduleEnabled, postEnabled } from '../../access/publicSite'
import { field, listingHref, type SearchParams } from '../../components/site/operation-paths'
import type { PublicFootage } from '../builder/footage-contract'
import { publishedFootage } from '../builder/footage-public'
import { rankNews } from '../builder/news-contract'
import { publicNewsRules } from '../builder/news-display-store'
import { hasVisiblePublicationText } from '../builder/publication-language'
import type { Locale, PortalSite } from '../design/public-model'
import { words } from '../design/text'
import { getNewsCovers, getSitePage, getSitePosts, getSiteRedirect } from '../portal-data'
import { bulletinWindow, eligibleBulletins } from './bulletins'
import { readIndustryPage } from './industry-read'
import { newsCategory, newsDate, visiblePost } from './news'
import { pageNumber, pageRouteEnabled } from './routes'
import { drillAlbum, ruilaiStoryCover, ruilaiStoryOrigin, type NewsAlbum } from './ruilai-news'

export type RuilaiNewsRow = Pick<Post,'id'|'site'|'slug'|'title'|'summary'|'publishedAt'|'category'|'updatedAt'|
  'englishReady'|'publicUntil'|'eventDate'|'recommended'|'coverImage'|'coverRevision'|'newsSource'|'_status'|
  'bulletin'|'noticeCode'|'procurementStage'|'relatedPost'|'deadline'>
export type NewsFilters = {tab:string;year:string;q:string}
type Owner = Site & Pick<PortalSite,'identity'>

export function ruilaiNewsFilters(site:Site,sp:SearchParams,post?:Post):NewsFilters {
  const tab = field(sp.tab), year = field(sp.year)
  const news = moduleEnabled(site,'news')
  const notices = moduleEnabled(site,'procurement')
  const list = news && (tab==='news' || tab==='media' || tab==='publications' || tab==='videos') ||
    notices && (tab==='procurement' || tab==='disclosure') ? tab : ''
  const valid = !post || !tab || tab==='all' || (newsCategory(post.category) ? tab==='news' : tab===post.category)
  return {
    tab:post && !newsCategory(post.category) && (!tab || !valid) ? post.category : valid ? list : '',
    year:valid && /^\d{4}$/.test(year) ? year : '',
    q:valid && moduleEnabled(site,'search') ? field(sp.q) : '',
  }
}

export function publishedRows(site:Pick<Site,'id'|'designVersion'|'enabledModules'>,lang:Locale,rows:readonly RuilaiNewsRow[]) {
  const available = rows.filter(row=>postEnabled(site,row.category) && visiblePost(row,site.id,lang))
  const seen = new Set<string>(),duplicates = new Set<string>()
  for (const row of available) {
    if (seen.has(row.slug)) duplicates.add(row.slug)
    seen.add(row.slug)
  }
  return eligibleBulletins(available.filter(row=>!duplicates.has(row.slug)),site.id,lang)
}

function matches(row:RuilaiNewsRow,lang:Locale,{tab,year,q}:NewsFilters) {
  if (tab && (tab==='news' ? !newsCategory(row.category) : row.category!==tab)) return false
  if (year && newsDate(row.publishedAt)?.slice(0,4)!==year) return false
  const rule = bulletinWindow(row,lang)
  if (!rule) return false
  const values = rule.archived ? [row.title] : [row.title,row.summary,row.noticeCode]
  return !q || values.some(value=>words(value).toLowerCase().includes(q.toLowerCase()))
}

async function ordered(site:Site,lang:Locale,rows:readonly RuilaiNewsRow[],filters:NewsFilters) {
  const selected = rows.filter(row=>matches(row,lang,filters))
  const news = selected.filter(row=>newsCategory(row.category))
  if (!news.length) return selected
  const rules = await publicNewsRules(await getPayload({config}),site.id)
  // Promote before slicing. The home display limit never truncates the archive.
  const lead = rankNews(news,rules)[0] ?? news[0]
  return [lead,...selected.filter(row=>row.id!==lead.id)]
}

const pageSize = 4 // corp.cjs, RD13 and RD54: one feature and three rows
export async function ruilaiNewsList(site:Site,lang:Locale,rows:readonly RuilaiNewsRow[],filters:NewsFilters,value:unknown) {
  const selected = await ordered(site,lang,rows,filters)
  const page = pageNumber(value), offset = (page-1)*pageSize
  const docs = selected.slice(offset,offset+pageSize)
  const lead = docs[0] && newsCategory(docs[0].category) ? docs[0] : undefined
  const covers = lead ? await getNewsCovers(site.id,lang,[lead]) : undefined
  const image = lead && ruilaiStoryCover(lead,lang,covers?.get(lead.id))
  return {page,totalPages:Math.ceil(selected.length/pageSize),totalDocs:selected.length,lead,image,
    rows:docs.filter(row=>row.id!==lead?.id)}
}

export async function nextRuilaiStory(site:Site,lang:Locale,post:Post,filters:NewsFilters) {
  const rows = publishedRows(site,lang,await getSitePosts(site.id,lang))
  const selected = await ordered(site,lang,rows,filters)
  const index = selected.findIndex(row=>row.id===post.id && row.updatedAt===post.updatedAt && row.slug===post.slug)
  if (index<0 || index+1>=selected.length) return
  return {row:selected[index+1],page:Math.floor((index+1)/pageSize)+1}
}

async function visiblePage(site:Owner,lang:Locale,slug:string) {
  if (!pageRouteEnabled(site,slug,false)) return
  const [page,redirect] = await Promise.all([
    getSitePage(site.id,slug,lang,undefined,site.slug,true) as Promise<Page|null>,
    getSiteRedirect(site.id,'/'+slug,site,lang),
  ])
  if (!redirect && page && page.site===site.id && !page.isHome && page.pageRole && page.pageRole!=='home' &&
      page.slug===slug && page._status==='published' && hasVisiblePublicationText(page.title)) return page
}

// The archive is owned by the current journal page. Reuse C05's duplicate,
// language, release and approved-original projection, including its deep links.
export async function ruilaiIssues(site:Owner,lang:Locale) {
  if (!moduleEnabled(site,'news') || !await visiblePage(site,lang,'journal')) return []
  const journal = await readIndustryPage(site,'journal',lang)
  return journal?.kind==='journal' ? journal.data.entries : []
}

export async function ruilaiFootage(site:Owner,lang:Locale):Promise<PublicFootage[]> {
  if (!moduleEnabled(site,'news')) return []
  const pages = await Promise.all(['media','videos','journal'].map(slug=>visiblePage(site,lang,slug)))
  const payload = await getPayload({config})
  const collections = await Promise.all(pages.flatMap(page=>page ? [publishedFootage(payload,site.id,page.id,lang)] : []))
  return collections.flat()
}

export function ruilaiAlbums(path:string,lang:Locale,rows:readonly RuilaiNewsRow[],entries:readonly PublicFootage[]) {
  const en = lang==='en'
  const albums:NewsAlbum[] = []
  for (const entry of entries) {
    const photos = entry.photos.map(photo=>({src:photo.src,alt:photo.alt,title:photo.caption || photo.alt,caption:''}))
    const cover = photos[entry.photos.findIndex(photo=>photo.id===entry.coverId)] ?? photos[0]
    if (cover) albums.push({slug:'album-'+entry.id,title:entry.title,category:en?'Photo gallery':'媒体图库',cover,photos})
  }
  for (const row of rows) {
    const source = ruilaiStoryOrigin(row)
    if (!source || row.coverImage!=null || row.coverRevision!=null) continue
    const report = listingHref(path+'/'+encodeURIComponent(row.slug),lang)
    const drill = drillAlbum(row,lang,report)
    if (drill) {albums.unshift(drill);continue}
    const figure = ruilaiStoryCover(row,lang)
    if (!figure || source.slug!=='green-factory' && source.slug!=='first-batch') continue
    const aerial = source.slug==='green-factory'
    const photo = {...figure,title:figure.alt,caption:''}
    albums.push({slug:source.slug,category:aerial ? en?'Production site':'生产基地' : en?'Project':'项目纪实',
      title:aerial ? en?'Aerial view of the Linyi site':'从空中看临邑基地' : en?'Maleic anhydride unit':'顺酐装置现场',
      photos:[photo],cover:photo,report,year:newsDate(row.publishedAt)?.slice(0,4)})
  }
  return albums
}
