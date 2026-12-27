import type { MetadataRoute } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'
import config from '@payload-config'
import { liveSite, moduleEnabled } from '@/access/publicSite'
import { DomainUnavailable } from '@/lib/builder/domain-public'
import { indexable, languageLinks } from '@/lib/discovery/seo-index'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'
import { requestDomain, visitorOrigin } from '@/lib/site/domain-request'

export const dynamic = 'force-dynamic'

// Next inserts both loc and hreflang href verbatim in the XML. The only
// unescaped delimiter in our encoded paths is the English product form's &.
const xmlURL = (url: string) => url.replaceAll('&','&amp;')
const priority = { home:0.95, section:0.8, product:0.85, page:0.8, post:0.8 }

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const payload = await getPayload({ config })
  const entry = await requestDomain(payload)
  if (!entry) notFound()
  const scope = entry === 'platform' ? null : entry
  if (scope?.alias) redirect('https://' + scope.primary + '/sitemap.xml')
  const out: MetadataRoute.Sitemap = scope ? [] : [{url:portalPublicOrigin() + '/',priority:1}]
  const seen = new Set<string>()
  let cursor = 0
  for (;;) {
    const { docs } = await payload.find({
      collection:'sites', where:{ and:[liveSite,{id:{greater_than:cursor}},
        ...(scope ? [{id:{equals:scope.siteId},slug:{equals:scope.slug}}] : [])] },
      locale:'zh', fallbackLocale:false, draft:false, overrideAccess:false, depth:0, sort:'id', limit:50,
      select:{ slug:true, updatedAt:true, siteStatus:true, _status:true, designVersion:true, enabledModules:true },
    })
    if (!docs.length) return out
    for (const site of docs) {
      if (!Number.isSafeInteger(site.id) || site.id <= cursor) throw Error('PORTAL_SITEMAP_SCOPE_OR_CURSOR_MISMATCH')
      cursor = site.id
      if (scope && (site.id !== scope.siteId || site.slug !== scope.slug)) notFound()
      let origin:string
      try {
        origin = scope ? 'https://' + scope.primary : await visitorOrigin(payload,site.id)
      } catch (error) {
        if (!scope && error instanceof DomainUnavailable) continue
        throw error
      }
      const zh = (await indexable(payload,site,'zh')).entries
      const en = moduleEnabled(site,'bilingual') ? (await indexable(payload,site,'en')).entries : new Map<string,never>()
      for (const entries of [zh,en]) for (const entry of entries.values()) {
        if (seen.has(entry.href)) continue
        if (out.length >= 50000) throw Error('PORTAL_SITEMAP_INDEX_REQUIRED')
        seen.add(entry.href)
        const languages = languageLinks(origin,entry,zh,en)
        const changed = Date.parse(entry.updatedAt)
        out.push({
          url:xmlURL(origin + entry.href), priority:priority[entry.kind],
          ...(Number.isFinite(changed) && {lastModified:new Date(changed)}),
          ...(languages && {alternates:{languages:{'zh-CN':xmlURL(languages['zh-CN']),en:xmlURL(languages.en)}}}),
        })
      }
    }
  }
}
