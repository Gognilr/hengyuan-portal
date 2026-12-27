import type { Metadata } from 'next'
import { getPayload } from 'payload'
import config from '@payload-config'
import { liveSite, moduleEnabled } from '../../access/publicSite'
import type { Site } from '../../payload-types'
import { publicImages } from '../builder/footage-public'
import { validPhotoText } from '../builder/editorial-image'
import type { Locale, PortalImage } from '../design/public-model'
import { words } from '../design/text'
import { visitorOrigin } from '../site/domain-request'
import { contactSummary } from '../site/legacy-intake-copy'
import { relId } from '../trust/records'
import { entryHref, indexable, languageLinks } from './seo-index'

type Source = {
  id?: number
  updatedAt?: string
  seo?: Site['seo']
  title?: string
  description?: string | null
  form?: string
  article?: { title: string; publishedAt?: string; cover?: PortalImage }
  archived?: boolean
}

export function hiddenMetadata(lang: Locale, title?: string): Metadata {
  return { title:title || (lang === 'en' ? 'Not found' : '未找到页面'), description:null,
    robots:{index:false,follow:false}, alternates:null, openGraph:null, twitter:null, referrer:'no-referrer' }
}

export function discoveryLanguage(value: unknown): Locale | null {
  return value === undefined || value === 'zh' ? 'zh' : value === 'en' ? 'en' : null
}

/** Only the public projection supplies an address. In particular, no list
 * filters, form input, preview capability or request host can enter a card. */
export async function siteMetadata(site: Site, query: {lang?: unknown; preview?: unknown},
  path: string, source: Source = {}): Promise<Metadata> {
  const lang = discoveryLanguage(query.lang)
  if (!lang || query.preview !== undefined) return hiddenMetadata(lang ?? 'zh')
  const payload = await getPayload({config})
  const current = await indexable(payload,site,lang,path).catch(() => null)
  const entry = current?.entries.get(entryHref(site.slug,path,lang,source.form))
  if (!current || !entry || (source.id !== undefined && entry.id !== source.id) ||
      (source.updatedAt !== undefined && entry.updatedAt !== source.updatedAt)) {
    return hiddenMetadata(lang,current ? site.shortName : undefined)
  }
  // Historical page rendering may use a fallback translation. Do not copy
  // its localized SEO fields into a different language's public metadata.
  const home = entry.kind === 'home'
  let defaults = site.seo
  if (home && lang === 'en' && site.designVersion !== 'v1') {
    const { docs } = await payload.find({collection:'sites',locale:lang,fallbackLocale:false,draft:false,
      overrideAccess:false,depth:0,limit:1,where:{and:[liveSite,{id:{equals:site.id}}]},
      select:{seo:true,updatedAt:true}})
    if (docs[0]?.id !== site.id || docs[0].updatedAt !== site.updatedAt) return hiddenMetadata(lang)
    defaults = docs[0].seo
  }
  const seo = source.seo
  const name = site.shortName || site.name
  const title = words(seo?.metaTitle) || (home && words(defaults?.metaTitle)) || words(source.title) ||
    (home ? entry.title : [entry.title,name].filter(Boolean).join(' | '))
  const description = source.archived ? undefined : contactSummary(words(seo?.metaDescription)) ||
    (home && words(defaults?.metaDescription)) || words(source.description) || entry.subtitle || current.description || undefined
  const keywords = words(seo?.metaKeywords) || (home && words(defaults?.metaKeywords)) || undefined
  let origin: string
  try { origin = await visitorOrigin(payload,site.id) } catch { return hiddenMetadata(lang,title) }
  const canonical = origin + entry.href
  const other = moduleEnabled(site,'bilingual')
    ? await indexable(payload,site,lang === 'zh' ? 'en' : 'zh',path).catch(() => null) : null
  const languages = other && (lang === 'zh'
    ? languageLinks(origin,entry,current.entries,other.entries)
    : languageLinks(origin,entry,other.entries,current.entries))

  // News cover revisions are checked by the article reader. An unapproved
  // image, a pasted URL or a stale cover must not choose a substitute.
  let picture = source.article?.cover
  const imageId = Number(relId(seo?.ogImage ?? defaults?.ogImage))
  if (!source.article && !source.archived && !source.form && Number.isSafeInteger(imageId) && imageId > 0) {
    const photo = (await publicImages(payload,site.id,lang,[imageId])).get(imageId)
    if (photo && validPhotoText(photo.alt,160) && (!photo.expiresAt || Date.parse(photo.expiresAt) > Date.now())) {
      picture = photo
    }
  }
  const images = picture ? [{url:origin + picture.src,alt:picture.alt,width:picture.width,height:picture.height}] : []
  const card = {title:source.article?.title || title,description,url:canonical,images,
    locale:lang === 'en' ? 'en_US' : 'zh_CN',siteName:name}
  return {
    title, description:description ?? null, keywords,
    alternates:{canonical,...(languages && {languages})},
    openGraph:source.article ? {...card,type:'article',publishedTime:source.article.publishedAt} : {...card,type:'website'},
    twitter:{card:images.length ? 'summary_large_image' : 'summary',title:card.title,description,images},
  }
}
