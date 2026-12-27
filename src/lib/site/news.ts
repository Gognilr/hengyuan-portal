import type { NewsCategory, NewsLocale } from '../builder/news-contract'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { relId } from '../trust/records'
import { readableSegment } from './routes'
import { bulletinWindow } from './bulletins'

export function newsCategory(category:unknown):category is NewsCategory {
  return category === 'company_news' || category === 'industry_news'
}

export function newsLabel(category:NewsCategory,lang:NewsLocale) {
  if (category === 'industry_news') return lang === 'en' ? 'Industry news' : '行业动态'
  return lang === 'en' ? 'Company news' : '公司新闻'
}

// Run on strict-locale projections only. Null readiness belongs to historical
// rows. An explicitly invalidated translation can still have a non-empty title.
export const postIdentity = {
  site:true, _status:true, title:true, slug:true, category:true, englishReady:true, publicUntil:true,
  bulletin:true, publishedAt:true,
} as const

type PostRow = {
  site?:unknown; _status?:unknown; title?:unknown; slug?:unknown; category?:unknown; englishReady?:unknown; publicUntil?:unknown
  bulletin?:unknown; publishedAt?:unknown
}
export function visiblePost(post:PostRow,siteId:number|string,lang:NewsLocale) {
  if (String(relId(post.site)) !== String(siteId) || post._status !== 'published' ||
      !readableSegment(post.slug) || !hasVisiblePublicationText(post.title)) return false
  if (!newsCategory(post.category)) return (post.category === 'procurement' || post.category === 'disclosure') &&
    (lang !== 'en' || post.englishReady !== false) && !!bulletinWindow(post,lang)
  if (post.publicUntil != null && (typeof post.publicUntil !== 'string' || !(Date.parse(post.publicUntil)>Date.now()))) return false
  return lang === 'zh' || post.englishReady === true || post.englishReady == null
}

// Keep editorial calendar days independent of the host's local time zone.
export function newsDate(value:unknown) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d(?:T|$)/.test(value) && Number.isFinite(Date.parse(value))
    ? value.slice(0,10).replaceAll('-','.') : undefined
}
