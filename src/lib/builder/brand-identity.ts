import { sql } from '@payloadcms/db-sqlite'
import type { Payload, PayloadRequest, Where } from 'payload'
import { join } from 'node:path'
import { lstat } from 'node:fs/promises'
import { can, positiveId } from '../../access/policy'
import { privateMediaDir } from '../../access/mediaStorage'
import { brandAssets, type BrandKey } from '../design/brand-assets'
import { assignedBrand, brandKeys, isBrandIdentity, textIdentity, type BrandIdentity, type BrandMark,
  type BrandOption, type BrandReview, type PublicBrand } from '../design/brand-contract'
import { record, records, words } from '../design/text'
import { permittedPhotos, photoProjection } from './editorial-image'
import { availableSiteImage, originalDigest, siteImageCandidate, siteImageSelect, type SiteImageChoice } from './media-picker'
import { database, firstRow } from './store'
import { publicCopyright } from './filing-contract'
import { fail, scoped, type Issue, type Obj } from './command-utils'

type Scope = { site: number; pack?: BrandKey; stamp: number }
type Selection = { header: string; footer: string }
type Catalog = { options: BrandOption[]; scope: Scope }
const slots = ['header','footer'] as const

// A transfer or withdrawal invalidates old published and historical selections,
// including reassigning the same pack to the same site later.
async function scopeFor(db: Awaited<ReturnType<typeof database>>, site: Obj): Promise<Scope | undefined> {
  if (!positiveId(site.id)) return
  const row = await firstRow<{ brand_pack: string | null; cover: string | null; stamp: number }>(db, sql`
    SELECT o.brand_pack,s.cover_image_url AS cover,COALESCE((SELECT MAX(id) FROM builder_events WHERE site_id=${String(site.id)}
      AND object_kind='site' AND action IN ('transfer','brand') AND outcome='success'),0) AS stamp
    FROM sites s LEFT JOIN site_ownerships o ON o.site_key=CAST(s.id AS TEXT) WHERE s.id=${site.id}`)
  if (row) return { site:site.id, pack:assignedBrand(row.brand_pack,row.cover), stamp:row.stamp }
}

export async function assignedDesignPack(req:PayloadRequest,site:Obj) {
  return (await scopeFor(await database(req),site))?.pack
}

async function original(scope: Scope): Promise<BrandOption | undefined> {
  const { pack } = scope
  if (!pack) return
  const asset = brandAssets[pack]
  const path = join(process.cwd(),'public',asset.src)
  try {
    const file = await lstat(path)
    if (!file.isFile() || file.isSymbolicLink() || await originalDigest(path) !== asset.digest) return
  } catch { return }
  const background = asset.background === '#fff' ? 'light' : 'dark'
  return {
    ref: [scope.site,scope.stamp,'asset',pack,asset.version,asset.digest,background].join(':'),
    label:asset.label, src:asset.src, width:asset.width, height:asset.height, source:asset.source,
    version:asset.version, license:'本站定稿原件，仅限原色及指定底色', expiresAt:null, background, combined:asset.lockup === 'combined',
  }
}

function imageIds(selection: Selection) {
  return [...new Set(slots.map(slot => {
    const ref = selection[slot].split(':')
    return ref[2] === 'image' ? Number(ref[3]) : undefined
  }).filter(positiveId))]
}

async function catalog(payload: Payload, site: Obj, identity: BrandIdentity, req?: PayloadRequest, editing = false,
  media?: Map<number, SiteImageChoice>):
  Promise<Catalog | undefined> {
  const scope = await scopeFor(req ? await database(req) : payload.db.drizzle,site)
  if (!scope) return
  const options: BrandOption[] = []
  if (scope.pack && (editing || slots.some(slot => identity[slot].includes(':asset:')))) {
    const asset = await original(scope)
    if (asset) options.push(asset)
  }
  const ids = imageIds(identity)
  if (!editing && !ids.length) return { options, scope }
  const filters: Where[] = [{ site:{ equals:scope.site } }, permittedPhotos(), { brandBackground:{ in:['light','dark'] } }]
  if (!editing) filters.push({ id:{ in:ids } })
  const { docs } = await payload.find({
    ...(req ? scoped(req) : { overrideAccess:false, depth:0, locale:'zh' as const, fallbackLocale:false as const }),
    collection:'media', context:{ ...photoProjection, publicSiteScope:scope.site }, select:siteImageSelect,
    where:{ and:filters }, sort:'-id', limit:0, pagination:false,
  })
  for (const file of docs) {
    if (req && !can(req.user,'read',scope.site,'media',file.id)) continue
    const candidate = siteImageCandidate(file, String(scope.site), 'zh')
    if (!candidate || !candidate.choice.brandBackground) continue
    // A copy in the photo library cannot override an R14 master's site or background.
    const master = brandKeys.find(key => brandAssets[key].digest === candidate.digest)
    if (master && (master !== scope.pack ||
      candidate.choice.brandBackground !== (brandAssets[master].background === '#fff' ? 'light' : 'dark'))) continue
    const image = await availableSiteImage(privateMediaDir(),candidate).catch(() => undefined)
    if (!image || !image.brandBackground) continue
    const { id, label, src, width, height, source, expiresAt, revision, brandBackground:background } = image
    const ref = [scope.site,scope.stamp,'image',id,revision,background].join(':')
    if (slots.some(slot => identity[slot] === ref)) media?.set(id,image)
    options.push({ ref, label, src, width, height,
      source, license:image.license, version:'v' + revision, expiresAt, background,
      combined:master ? brandAssets[master].lockup === 'combined' : false })
  }
  return { options, scope }
}

function option(choices: Catalog, ref: string) {
  return choices.options.find(item => item.ref === ref && (!item.expiresAt || Date.parse(item.expiresAt) > Date.now()))
}

export async function brandEditor(req: PayloadRequest, site: Obj) {
  const identity = isBrandIdentity(site.brandIdentity) ? site.brandIdentity : undefined
  const choices = await catalog(req.payload,site,identity ?? textIdentity,req,true)
  if (!choices) fail('NOT_FOUND')
  const { pack } = choices.scope
  const brandReview: BrandReview = {
    shortName:words(site.shortName) || words(site.name), options:choices.options, pack,
    labels:records(site.navigation).map(row => words(row.label)).filter(Boolean),
    copyright:publicCopyright(record(site.footer)?.copyright), hasLegacyLogo:site.logo != null && !identity,
    cover:pack ? brandAssets[pack].cover : undefined,
    unavailable:site.brandIdentity != null && (!identity || slots.some(slot =>
      identity[slot] !== 'text' && !option(choices,identity[slot]))),
  }
  return { brandReview, brandIdentity:identity ?? null }
}

export async function brandIssues(req: PayloadRequest, site: Obj): Promise<Issue[]> {
  const identity = site.brandIdentity
  if (identity == null && site.logo == null) return []
  const choices = isBrandIdentity(identity) && await catalog(req.payload,site,identity,req)
  if (choices && isBrandIdentity(identity) && slots.every(slot =>
    identity[slot] === 'text' || option(choices,identity[slot]))) return []
  return [{ path:'/site/brandIdentity', code:'BRAND_UNAVAILABLE', severity:'error',
    message:'标志原件、版本、本站许可或获准底色已变化。请在品牌与页眉页脚重新选择，或改用本站简称。' }]
}

export async function publicBrand(payload: Payload, site: Obj,
  preview?: { req:PayloadRequest; media:Map<number,SiteImageChoice> }): Promise<PublicBrand | undefined> {
  const identity = site.brandIdentity
  if (!isBrandIdentity(identity)) return
  const choices = await catalog(payload,site,identity,preview?.req,false,preview?.media)
  if (!choices) return
  function mark(item?: BrandOption): BrandMark | undefined {
    if (!item) return
    const { src, width, height, background, combined } = item
    return { src, width, height, background, combined }
  }
  const header = mark(option(choices,identity.header))
  const footer = mark(option(choices,identity.footer))
  return { key:header || footer ? choices.scope.pack : undefined, header, footer }
}
