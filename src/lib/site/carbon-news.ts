import { getPayload } from 'payload'
import config from '@payload-config'
import type { Post, Site } from '../../payload-types'
import { moduleEnabled, postEnabled } from '../../access/publicSite'
import { rankNews } from '../builder/news-contract'
import { publicNewsRules } from '../builder/news-display-store'
import type { Locale } from '../design/public-model'
import { words } from '../design/text'
import { getNewsCovers, getPostBySlug, getSitePosts } from '../portal-data'
import { bulletinPolicy, bulletinWindow, eligibleBulletins } from './bulletins'
import { carbonStoryCover, carbonStoryOrigin } from './carbon-stories'
import { newsCategory, newsDate, newsLabel, visiblePost } from './news'
import { publicNewsMatches } from './news-body'
import { newsPage } from './operation-lists'

export type CarbonNewsRow = Pick<Post,'id'|'site'|'category'|'slug'|'title'|'publishedAt'|'updatedAt'|'_status'|
  'summary'|'recommended'|'newsSource'|'coverImage'|'coverRevision'|'publicUntil'|'englishReady'|'eventDate'|
  'bulletin'|'noticeCode'|'deadline'|'procurementStage'|'relatedPost'>
export type CarbonNewsTab = 'news'|'disclosure'|'procurement'
export type CarbonNewsFilters = {tab:CarbonNewsTab;year:string;kind:string;q:string}

export function carbonNewsTab(tab:string,news:boolean):CarbonNewsTab {
  if (tab === 'procurement' || tab === 'disclosure') return tab
  return news ? 'news' : 'procurement'
}

export function carbonHeading(tab:CarbonNewsTab,lang:Locale) {
  const en = lang === 'en'
  if (tab === 'procurement') return en ? 'Tender notices' : '采购公告'
  if (tab === 'disclosure') return en ? 'Environmental notices' : '环境公示'
  return en ? 'News centre' : '新闻中心'
}

export function carbonNewsLabel(row:CarbonNewsRow,lang:Locale) {
  const en = lang === 'en'
  const story = row.category === 'company_news' && carbonStoryOrigin(row)
  if (story) {
    if (story.scene === 'CD30') return en ? 'Smart manufacturing' : '智能制造'
    if (story.scene === 'CD72') return en ? 'Green development' : '绿色发展'
    return en ? 'Company news' : '企业新闻'
  }
  if (newsCategory(row.category)) return newsLabel(row.category,lang)
  if (bulletinWindow(row,lang)?.archived) return en ? 'Archived' : '已归档'
  if (row.category === 'disclosure') return en ? 'Disclosure' : '公示公告'
  switch (row.procurementStage) {
    case 'awarded': return en ? 'Award notice' : '中标 / 成交结果公示'
    case 'closed': return en ? 'Closed' : '已结束'
    case 'bidding': return en ? 'Bidding / quotation' : '招标 / 询比'
    default: return en ? 'Tender notices' : '采购公告'
  }
}

// The public posts read already enforces tenant, publication and relationship
// grants. Check uniqueness across columns before making any deep link.
function currentRows(site:Site,lang:Locale,rows:readonly CarbonNewsRow[]) {
  const visible = rows.filter(row => postEnabled(site,row.category) && visiblePost(row,site.id,lang))
  const slugs = new Set<string>()
  const ambiguous = new Set<string>()
  for (const row of visible) {
    if (slugs.has(row.slug)) ambiguous.add(row.slug)
    slugs.add(row.slug)
  }
  return eligibleBulletins(visible.filter(row => !ambiguous.has(row.slug)),site.id,lang)
}

// CD31 and CD64 refer to one historical publication. Its project data must
// never augment an arbitrary disclosure, correction or title-only archive.
const projectName = '退城入园转型升级项目'
export function completionRecord(row:CarbonNewsRow) {
  return row.category === 'disclosure' && newsDate(row.publishedAt) === '2024.05.08' &&
    (!row.eventDate || newsDate(row.eventDate) === '2024.03.06')
}

async function uncorrected(site:Site,lang:Locale,rows:readonly CarbonNewsRow[],row:CarbonNewsRow) {
  const policy = bulletinPolicy(row.bulletin)
  if (bulletinWindow(row,lang)?.archived !== false || policy?.correctionOf || policy?.correction ||
      rows.some(other => bulletinPolicy(other.bulletin)?.correctionOf === row.id)) return
  const post:Post | null = await getPostBySlug(site.id,row.slug,lang)
  if (post?.id === row.id && post.updatedAt === row.updatedAt && post.category === 'disclosure') return words(post.content)
}

export async function carbonProject(site:Site,lang:Locale,rows?:readonly CarbonNewsRow[]) {
  if (lang !== 'zh') return
  const published = rows ?? currentRows(site,lang,await getSitePosts(site.id,lang,0,'procurement'))
  const matches = published.filter(completionRecord)
  if (matches.length !== 1) return
  const original = matches[0]
  const content = await uncorrected(site,lang,published,original)
  if (!content || !content.includes(projectName)) return
  const dated = /竣工日期(?:为|是|：)?\s*(2024\s*年\s*3\s*月\s*6\s*日)/.exec(content)
  if (!dated) return
  return {...original,milestone:newsDate(original.eventDate) || dated[1]}
}

async function commissioningRecord(site:Site,lang:Locale,section:readonly CarbonNewsRow[],completionId:number) {
  const matches = section.filter(row => row.id!==completionId && row.category==='disclosure' &&
    (row.eventDate ? newsDate(row.eventDate)==='2024.06.06' : words(row.summary).includes(projectName)))
  if (matches.length !== 1) return
  const row = matches[0]
  const content = await uncorrected(site,lang,section,row)
  if (!content || !content.includes(projectName)) return
  const dated = /调试(?:开始)?(?:日期|时间)?(?:为|是|：)?\s*(2024\s*年\s*6\s*月\s*6\s*日)/.exec(content)
  if (!dated) return
  return {id:row.id,milestone:newsDate(row.eventDate) || dated[1]}
}

export async function carbonListing(site:Site,lang:Locale,rows:readonly CarbonNewsRow[],
  filters:CarbonNewsFilters,page:unknown) {
  const {tab,year,q,kind} = filters
  const all = currentRows(site,lang,rows)
  const section = all.filter(row => tab === 'news' ? newsCategory(row.category) : row.category === tab)
  const years = [...new Set(section.map(row => words(row.publishedAt).slice(0,4))
    .filter(y => /^\d{4}$/.test(y)))].sort().reverse()
  const query = moduleEnabled(site,'search') ? q.trim().toLowerCase() : ''
  const stories = tab==='news' && query ? await publicNewsMatches(await getPayload({config}),site.id,lang,query,section) : undefined
  const matches = section.filter(row => {
    if (year && row.publishedAt?.slice(0,4) !== year) return false
    if (tab==='news') return !stories || stories.has(row.id)
    if (tab !== 'procurement') return true
    if (kind && (bulletinWindow(row,lang)?.archived ||
        (kind === 'result') !== (row.procurementStage === 'awarded'))) return false
    return !query || [row.title,row.noticeCode].some(value => words(value).toLowerCase().includes(query))
  })
  // Move only the published lead before slicing. Neither a news rule nor a
  // list limit may change which tenders and disclosures can be found.
  const rules = tab === 'news' && matches.length ? await publicNewsRules(await getPayload({config}),site.id) : undefined
  const lead = tab === 'news' ? rankNews(matches,rules)[0] ?? matches[0] : undefined
  const ordered = lead ? [lead,...matches.filter(row => row.id !== lead.id)] : matches
  const result = newsPage(site,ordered,tab,page)
  const covers = tab === 'news' ? await getNewsCovers(site.id,lang,result.docs) : undefined
  const items = result.docs.filter(row => visiblePost(row,site.id,lang)).map(row => ({
    row, label:carbonNewsLabel(row,lang), date:newsDate(row.publishedAt),
    image:row.category === 'company_news' ? carbonStoryCover(row,lang,covers?.get(row.id)) : covers?.get(row.id),
  }))
  const project = tab === 'disclosure' && items.some(item => completionRecord(item.row))
    ? await carbonProject(site,lang,section) : undefined
  const commissioning = project && await commissioningRecord(site,lang,section,project.id)
  return {result,items,years,leadId:result.page === 1 ? lead?.id : undefined,project,commissioning}
}

export async function carbonNextStory(site:Site,post:Post,lang:Locale) {
  if (!moduleEnabled(site,'news')) return
  const rows = currentRows(site,lang,await getSitePosts(site.id,lang,0,'news'))
  const index = rows.findIndex(row => row.id === post.id && row.slug === post.slug && row.updatedAt === post.updatedAt)
  if (index >= 0) return rows[index + 1]
}
