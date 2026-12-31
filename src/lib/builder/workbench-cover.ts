import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import type { PayloadRequest } from 'payload'
import { privateMediaDir } from '../../access/mediaStorage'
import { can, positiveId } from '../../access/policy'
import type { Site } from '../../payload-types'
import { planLayout } from '../design/registry'
import { record, records } from '../design/text'
import { expandModules } from '../site/context'
import { publicDirectory } from '../site/directory-language'
import { photoProjection } from './editorial-image'
import { resolveImage, slotsOf } from './image-slots'
import { isLegacySite, usesComparison } from './legacy'
import { availableSiteImage, siteImageCandidate, siteImageSelect } from './media-picker'
import { hasVisiblePublicationText } from './publication-language'
import { issuePagePreview } from './page-preview'
import { CommandError, scoped, type Language } from './command-utils'
import type { WorkbenchSite, WorkPosition } from './workbench-contract'
import { pageRouteEnabled } from '../site/routes'

type PublishedSite = Pick<Site, 'id' | 'designVersion' | 'theme' | 'themeVersion' | 'name' | 'slug' |
  'enabledModules' | 'updatedAt' | 'siteStatus' | '_status' | 'coverImageUrl'>

// The current editing position wins over the home page only when it is
// readable and previewable in this exact language. No other page's title,
// bindings or grant is returned to the workbench.
export async function workbenchThumbnail(req:PayloadRequest,site:PublishedSite,locale:Language,
  position?:WorkPosition):Promise<WorkbenchSite['thumbnail']> {
  const {docs} = await req.payload.find({ ...scoped(req,locale), collection:'pages', draft:true,
    where:{site:{equals:site.id}}, sort:'id', pagination:false,limit:0,
    select:{site:true,slug:true,pageRole:true,isHome:true} })
  const allowed = docs.filter(page => page.site === site.id && can(req.user,'preview',site.id,'pages',page.id,locale) &&
    can(req.user,'read',site.id,'pages',page.id,locale) && pageRouteEnabled(site,page.slug,!!page.isHome))
  const row = allowed.find(p => position?.locale === locale && String(p.id) === position.pageId)
    ?? allowed.find(p => p.slug === 'home' && p.isHome) ?? allowed[0]
  if (!row) return
  const pageId = String(row.id)
  try {
    const grant = await issuePagePreview(req,String(site.id),pageId,{locale},'thumbnail')
    return { pageId,locale,slug:row.slug,path:grant.previewPath,expiresAt:grant.expiresAt,
      candidateId:grant.candidateId,revisionSet:grant.revisionSet }
  } catch (e) {
    // An incompatible saved layout must not conceal the entire site card.
    if (!(e instanceof CommandError) || !['INVALID_PLAN','STALE','NOT_FOUND'].includes(e.code)) throw e
  }
}

// Keep the transaction, but never inherit editorial access, a preview or the
// logged-in request's data loader when resolving a public destination.
function visitor(req: PayloadRequest) {
  return { req: { transactionID: req.transactionID }, overrideAccess: false, locale: 'zh',
    fallbackLocale: false, draft: false, depth: 0, pagination: false, limit: 0 } as const
}

// Inventory access alone cannot authorize an editor preview or an unpublished home.
export async function publicOverviewSites(req: PayloadRequest, ids: number[]) {
  if (!ids.length) return []
  const { docs } = await req.payload.find({ ...visitor(req), collection: 'sites',
    where: { id: { in: ids } },
    select: { slug: true, name: true, shortName: true, designVersion: true, theme: true, themeVersion: true,
      siteStatus: true, _status: true, listed: true, updatedAt: true, enabledModules: true, coverImageUrl: true },
  })
  return docs
}

export async function publicDestinations(req: PayloadRequest, rows: PublishedSite[]) {
  const live = rows.filter(site => site._status === 'published' && site.siteStatus === 'active')
  const ids = live.filter(site => site.designVersion === 'v1').map(site => site.id)
  const homes = ids.length ? (await req.payload.find({ ...visitor(req), collection: 'pages',
    select: { site: true, _status: true, isHome: true, slug: true, title: true, pageRole: true },
    where: { and: [{ site: { in: ids } }, { _status: { equals: 'published' } },
      { or: [{ isHome: { equals: true } }, { slug: { equals: 'home' } }] }] },
  })).docs : []
  // Apply the directory's design and unique-home rules independently of
  // opt-in. Only the real live listed flag may indicate directory membership.
  const candidates = live.map(site => ({ ...site, listed: true }))
  return new Set(publicDirectory(candidates, homes).map(site => site.id))
}

async function boundCover(value: unknown) {
  if (typeof value !== 'string' || !/^\/images\/[a-zA-Z0-9_-]+\.(?:jpe?g|webp|png)$/i.test(value)) return
  try {
    const file = await lstat(join(process.cwd(), 'public', value))
    if (file.isFile() && !file.isSymbolicLink() && file.size > 0) return value
  } catch {
    // A removed static cover cannot be used as evidence of an active binding.
  }
}

/** Only called for the visible page's authorized, publicly reachable sites. */
export async function workbenchCovers(req: PayloadRequest, sites: PublishedSite[]) {
  const result = new Map<number, string>()
  const current = new Map<number, PublishedSite>()
  for (const site of sites) {
    const value = await boundCover(site.coverImageUrl)
    if (value) result.set(site.id, value)
    else if (site.designVersion === 'v1' || isLegacySite(site) &&
        !(usesComparison(site) && site.enabledModules?.products !== false)) current.set(site.id, site)
  }
  if (!current.size) return result
  const { docs } = await req.payload.find({ ...visitor(req), collection: 'pages',
    where: { and: [{ site: { in: [...current.keys()] } }, { _status: { equals: 'published' } },
      { or: [{ slug: { equals: 'home' } }, { isHome: { equals: true } }] }] },
    select: { site: true, layout: true, leadMode: true, _status: true },
  })
  const choices = new Map<number, { id: number; alt?: string }[]>()
  const ids = new Set<number>()
  const seen = new Set<number>()
  for (const page of docs) {
    if (typeof page.site !== 'number' || page._status !== 'published') continue
    const site = current.get(page.site)
    if (!site) continue
    if (seen.has(site.id)) {
      // Never pick an arbitrary image when two legacy documents claim home.
      choices.delete(site.id)
      result.delete(site.id)
      continue
    }
    seen.add(site.id)
    if (isLegacySite(site)) {
      const hero = records(page.layout).find(block => block.blockType === 'heroSlider' && !block.hidden)
      const slide = records(hero?.slides)[0]
      if (slide && positiveId(slide.image)) {
        choices.set(site.id, [{ id: slide.image }])
        ids.add(slide.image)
      } else if (slide && slide.image == null) {
        const cover = await boundCover(slide.imageUrl)
        if (cover) result.set(site.id, cover)
      }
      continue
    }
    const plan = planLayout({ layout: page.layout ?? [], pageRole: 'home', locale: 'zh',
      leadMode: page.leadMode ?? 'auto', enabledModules: expandModules(site) })
    const options: { id: number; alt?: string }[] = []
    for (const { fields } of plan.blocks) {
      for (const slot of slotsOf(fields)) {
        if (slot !== 'media') {
          const key = slot === 'locations.left.media' ? 'left' : 'right'
          const rows = records(fields.locations).filter(row => row.key === key)
          if (rows.length !== 1 || !hasVisiblePublicationText(record(rows[0].title)?.zh)) continue
        }
        const image = resolveImage(fields, slot, 'zh', 'desk')
        if (!image.media || image.unavailable) continue
        options.push({ id: image.media, alt: image.alt })
        ids.add(image.media)
      }
    }
    choices.set(site.id, options)
  }
  if (!ids.size) return result
  const media = await req.payload.find({ ...visitor(req), collection: 'media', context: photoProjection,
    select: siteImageSelect, where: { and: [{ id: { in: [...ids] } }, { site: { in: [...current.keys()] } }] } })
  const files = new Map(media.docs.map(file => [file.id, file]))
  for (const [site, options] of choices) {
    for (const option of options) {
      const file = files.get(option.id)
      const candidate = file && siteImageCandidate(file, String(site), 'zh')
      if (!candidate || !hasVisiblePublicationText(option.alt ?? candidate.choice.alt)) continue
      const image = await availableSiteImage(privateMediaDir(), candidate)
      if (image) {
        result.set(site, image.src)
        break
      }
    }
  }
  return result
}
