import { getPayload } from 'payload'
import config from '@payload-config'
import type { Post, Site } from '../../payload-types'
import { moduleEnabled, postEnabled } from '../../access/publicSite'
import { rankNews } from '../builder/news-contract'
import { publicNewsRules } from '../builder/news-display-store'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { groupAsset } from '../design/group-layout'
import type { Locale, PortalItem, PortalLink } from '../design/public-model'
import { words } from '../design/text'
import { getNewsCovers, getPostBySlug, getSitePage } from '../portal-data'
import { bulletinWindow } from './bulletins'
import { groupNewsDate, groupNewsSection, groupStory, groupStoryCover } from './group-news'
import { projectJournal } from './journal'
import { newsCategory, visiblePost } from './news'
import { newsPage } from './operation-lists'
import { encodeRouteSlug, pageRouteEnabled } from './routes'

type ListingRow = Pick<Post,'id'|'site'|'slug'|'title'|'summary'|'publishedAt'|'category'|'recommended'|
  'newsSource'|'coverImage'|'coverRevision'|'_status'|'publicUntil'|'englishReady'|'bulletin'>

// Return to the precise local directory. Never propagate arbitrary query
// parameters or make an announcement readable through a news-only tab.
export function groupTab(tab:unknown,notices:boolean) {
  if (tab === 'company' || tab === 'responsibility' || tab === 'party' || tab === 'news') return tab
  if (notices && (tab === 'notices' || tab === 'procurement' || tab === 'disclosure')) return tab
  return ''
}

export function groupTabMatches(row:Pick<Post,'slug'|'category'>,tab:string) {
  if (!tab) return true
  if (tab === 'news') return newsCategory(row.category)
  if (tab === 'procurement' || tab === 'disclosure') return row.category === tab
  return groupNewsSection(row) === tab
}

export async function groupListing(site:Site,lang:Locale,rows:readonly ListingRow[],filters:{tab:string;year:string},page:unknown) {
  const eligible = rows.filter(row => postEnabled(site,row.category) && visiblePost(row,site.id,lang) &&
    groupTabMatches(row,filters.tab))
  const years = [...new Set(eligible.map(row => words(row.publishedAt).slice(0,4))
    .filter(year => /^\d{4}$/.test(year)))].sort().reverse()
  const matches = eligible.filter(row => !filters.year || row.publishedAt?.slice(0,4) === filters.year)
  // Promote just the live lead. All other items retain chronological order,
  // including notices. Move it before pagination so page two cannot repeat it.
  const news = matches.filter(row => newsCategory(row.category))
  const rules = news.length ? await publicNewsRules(await getPayload({config}),site.id) : undefined
  const lead = rankNews(news,rules)[0] ?? news[0]
  const ordered = lead ? [lead,...matches.filter(row => row.id !== lead.id)] : matches
  const result = newsPage(site,ordered,'all',page)
  const covers = await getNewsCovers(site.id,lang,result.docs.filter(row => newsCategory(row.category)))
  return {result,years,covers,leadId:result.page === 1 ? lead?.id : undefined}
}

// R14 teasers are separate image positions from the destination's own lead.
// Resolve the localized publication before supplying any label or link.
const pagePictures:Record<string,string> = {
  international:'G-M28',responsibility:'G-M27','industries/carbon':'G-M04',about:'G-M20',journal:'G-M13',
}

async function groupNewsPage(site:Site,path:string,lang:Locale):Promise<PortalItem|undefined> {
  if (!pageRouteEnabled(site,path,false)) return
  const page = await getSitePage(site.id,path,lang,undefined,site.slug,true)
  if (!page || page.isHome || !page.pageRole || page.pageRole === 'home' || !hasVisiblePublicationText(page.title)) return
  const title = words(page.title)
  const src = groupAsset(pagePictures[path])
  const href = '/sites/' + site.slug + '/' + encodeRouteSlug(path) + (lang === 'en' ? '?lang=en' : '')
  return {title,href,image:src ? {src,alt:title} : undefined}
}

export async function groupRelated(site:Site,lang:Locale,post:Post,journal?:PortalLink) {
  const keys = groupStory(post.slug)?.related ?? []
  const links = await Promise.all(keys.map(async (key):Promise<PortalItem|undefined> => {
    if (key === 'journal' && !journal) return
    if (!key.startsWith('story-')) return groupNewsPage(site,key,lang)
    const other = await getPostBySlug(site.id,key,lang) as Post|null
    if (!other || other.id === post.id || !postEnabled(site,other.category)) return
    const news = newsCategory(other.category)
    if (!news && !bulletinWindow(other,lang)) return
    const cover = news ? (await getNewsCovers(site.id,lang,[other])).get(other.id) : undefined
    if (!visiblePost(other,site.id,lang)) return
    const href = '/sites/' + site.slug + '/news/' + encodeURIComponent(other.slug) + (lang === 'en' ? '?lang=en' : '')
    return {title:other.title,href,date:groupNewsDate(other.publishedAt,lang),
      image:news ? groupStoryCover(other,lang,cover) : undefined}
  }))
  return links.filter((link):link is PortalItem => !!link)
}

// Project only issue identities and authorized report relationships. A
// reference to an article does not grant the article access to an issue PDF.
export async function groupArchive(site:Site,lang:Locale,post:Post,journal?:PortalLink) {
  if (!moduleEnabled(site,'news') || !journal?.href) return
  if (groupStory(post.slug)?.style === 'heritage') return journal
  if (await publishedArchiveReport(site,lang,post)) return journal
}

// GD56 may use the heritage layout independently of any issue. GD93 requires
// a real, public issue-to-report relationship, even for that same layout.
export async function publishedArchiveReport(site:Site,lang:Locale,post:Post) {
  if (!moduleEnabled(site,'news') || !newsCategory(post.category) || !visiblePost(post,site.id,lang)) return false
  const payload = await getPayload({config})
  const {docs} = await payload.find({collection:'pages',locale:lang,fallbackLocale:false,
    depth:0,draft:false,overrideAccess:false,context:{publicSiteScope:site.id},limit:0,pagination:false,
    where:{and:[{site:{equals:site.id}},{_status:{equals:'published'}},{featureKind:{equals:'journalIssue'}}]},
    select:{site:true,slug:true,_status:true,title:true,featureKind:true,journalKey:true,journalName:true,
      issueYear:true,issueNumber:true,issueTotal:true,archivePostIds:true}})
  if (!visiblePost(post,site.id,lang)) return false
  const data = projectJournal({id:site.id,slug:site.slug,_status:site._status ?? '',siteStatus:site.siteStatus ?? '',
    downloads:false,bilingual:moduleEnabled(site,'bilingual')},lang,{pages:docs.map(row => ({...row})),reports:[{...post}]})
  return data.entries.some(issue => issue.reports?.length)
}
