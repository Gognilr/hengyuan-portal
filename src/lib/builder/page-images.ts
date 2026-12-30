import { createHmac } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest, Where } from 'payload'
import { can, positiveId, scopes } from '../../access/policy'
import { photoManagement, photoTypes, validPhotoText } from './editorial-image'
import { projectionScope } from './session'
import { canReadPage, libraryPermissions } from '../site/context'
import { validSlug } from '../site/routes'
import { validFormKey } from '../trust/document-policy'
import type { DeliveryImageUse } from './delivery-contract'
import type { SampleImageUse } from './technical-contract'
import { technicalProjection } from '../site/materials/technical-access'
import { technicalDraft } from '../site/materials/technical-validation'
import { moduleEnabled, postEnabled } from '../../access/publicSite'
import { canonical, documentById, fail, fields, positive, record, scoped, type Issue, type Language, type Obj } from './command-utils'
import {
  addresses, addressKey, hasPlacement, placementsOf, resolveImage, slotLabel, slotsOf, validImageBlock, validPlacement,
  type ImageAddress, type ImageLocation, type ImagePlacement,
} from './image-slots'
import { readImageRevisions, readSiteImage, readSiteImageMap, type SiteImageChoice } from './media-picker'
import { omitFields } from './omit-fields'
import { database, firstRow, getRevision } from './store'
import { accountImageUsage } from './channel-records'
import { footageImageUsage } from './footage-records'
import { hasVisiblePublicationText } from './publication-language'

type Images = ReadonlyMap<number, SiteImageChoice>
const legacy = ['media','mobileMedia','focalX','focalY','mobileFocalX','mobileFocalY']
const layoutOf = (page: Obj) => Array.isArray(page.layout) ? page.layout.map(record) : []
const opposite = (lang: Language) => lang === 'zh' ? 'en' : 'zh'
const issueLabel = (block:Obj, address:ImageAddress) => slotLabel({blockType:block.blockType},address.slot,'zh')
const locationPath = (i: number, a: ImageAddress) => '/layout/' + i + '/' + a.slot + '/' + a.scope + '/' + a.device
const rowsByKey = (block?: Obj) => new Map((block ? placementsOf(block) : []).map(row => [addressKey(row),row]))
const stale = (): never => fail('STALE','/layout','图片、使用许可或取景已变化。请重新读取页面，核对图位后再保存。')

export function imageIds(layout: Obj[]) {
  return new Set(layout.flatMap(block => placementsOf(block).flatMap(row => row.media ? [row.media] : [])))
}

export function imageIssues(layout: Obj[], available: Images, locale?: Language) {
  const issues: Issue[] = []
  for (const [i, block] of layout.entries()) {
    if (!slotsOf(block).length) continue
    if (!validImageBlock(block)) fail('INVALID_PLAN','/layout/' + i,'无法识别原图位，已保留原稿。')
    for (const row of placementsOf(block)) {
      if (locale && row.scope !== 'shared' && row.scope !== locale) continue
      if (row.media && !available.has(row.media)) issues.push({
        code:'IMAGE_UNAVAILABLE', path:locationPath(i, row), severity:'error',
        message:'第 ' + (i + 1) + ' 个区段 · ' + issueLabel(block,row) +
          '的图片已不可用，请更换或移除该引用。',
      })
    }
    if (locale && block.blockType === 'intro' && !block.hidden) {
      for (const slot of slotsOf(block)) {
        for (const device of ['desk','tablet','phone'] as const) {
          const view = resolveImage(block,slot,locale,device)
          const image = view.media && available.get(view.media)
          if (image && !validPhotoText(view.alt ?? image.alt,160)) {
            issues.push({code:'MISSING_TRANSLATION',severity:'error',path:locationPath(i,{slot,scope:locale,device}),
              message:'第 ' + (i+1) + ' 个区段 · ' + issueLabel(block,{slot,scope:locale,device}) + '需要当前语言的替代文字。'})
            break
          }
        }
      }
    }
  }
  return issues
}

function projected(row: ImagePlacement, available: Images): ImagePlacement {
  const { revision: _revision, media, ...rest } = row
  if (!media) return rest
  const image = available.get(media)
  return image ? { ...rest, media, mediaVersion: image.revision } : { ...rest, unavailable:true }
}

function positions(block: Obj, locale: Language) {
  if (!Array.isArray(block.locations)) return
  return block.locations.map((item: ImageLocation) => ({
    key:item.key, title: { ...(item.title?.[locale] != null && { [locale]:item.title[locale] }) },
    ...(item.targetPageId != null && {targetPageId:item.targetPageId}),
  }))
}

// Only the client projection contains unavailable placeholders or file versions.
// The original ID stays on the server, never in an error, preview or recovery URL.
export async function projectPageImages(req: PayloadRequest, site: Obj, page: Obj, layout: Obj[], locale: Language) {
  const siteId = String(site.id)
  const available = await readSiteImageMap(req,siteId,locale,imageIds(layout))
  const visible = new Set<number>()
  const output = layout.map(block => {
    if (!slotsOf(block).length) return block
    const next = { ...block }
    for (const k of legacy) delete next[k]
    if (block.locations) next.locations = positions(block,locale)
    next.imageSlots = placementsOf(block).filter(row => hasPlacement(row) && row.scope !== opposite(locale))
      .map(row => {
        const item = projected(row,available)
        if (item.media) visible.add(item.media)
        return item
      })
    return next
  })
  return {
    layout:output, images:[...visible].map(id => available.get(id)!),
    imageBasis:await imageBasis(req,site,page,layout,available,locale),
    imageIssues:imageIssues(layout,available,locale),
    canEditShared:can(req.user,'edit',siteId,'pages',String(page.id)),
  }
}

export function sealImages(req: PayloadRequest, data: unknown) {
  // Opaque so even a single redacted reference cannot be guessed from a digest.
  return createHmac('sha256',req.payload.secret).update('qy/placement/v1\0')
    .update(projectionScope(req)).update('\0')
    .update(canonical(data)).digest('hex')
}

async function imageBasis(req: PayloadRequest, site: Obj, page: Obj, layout: Obj[], available: Images, locale: Language) {
  const blocks = layout.filter(b => slotsOf(b).length).map(b => ({
    key:b.blockKey, type:b.blockType, version:b.version, variant:b.variant, locations:b.locations ?? null,
    rows:placementsOf(b), alt:b.alt ?? null,
  }))
  const missing = [...imageIds(layout)].filter(id => !available.has(id))
  const unavailable = missing.length ? await readImageRevisions(req,String(site.id),missing) : new Map<number,number>()
  return sealImages(req, [req.user!.id, site.id, await getRevision(req,'site',String(site.id)), page.id, locale,
    blocks, [...available].sort(([a],[b]) => a-b),[...unavailable].sort(([a],[b]) => a-b)])
}

function storedValue(input?: ImagePlacement) {
  if (!input) return {}
  return omitFields(input, 'slot', 'scope', 'device', 'revision', 'mediaVersion', 'unavailable')
}

function mergeLocations(block: Obj, prior: Obj | undefined, locale: Language, arrange: boolean, restore: boolean) {
  if (block.variant !== 'locations') {
    if (block.locations != null || prior?.locations != null && !restore) fail('SCOPE_VIOLATION','/layout','不能在换图时移除两地位置。')
    return
  }
  if (!Array.isArray(block.locations) || block.locations.length !== 2) fail('FORMAT')
  const original = Array.isArray(prior?.locations) ? prior.locations : []
  block.locations = block.locations.map((raw,i) => {
    const row = fields(raw,['key','title','targetPageId'])
    if (row.key !== (i === 0 ? 'left' : 'right')) fail('FORMAT')
    const old = original[i]
    const title = fields(row.title,restore ? ['zh','en'] : [locale])
    for (const value of Object.values(title)) {
      if (typeof value !== 'string' || value.length > 80 || /[\uD800-\uDFFF]/u.test(value)) fail('FORMAT')
    }
    if (row.targetPageId != null) positive(row.targetPageId)
    if (!restore && !arrange && (!old || (old.targetPageId ?? null) !== (row.targetPageId ?? null) ||
        old.title?.[locale] !== title[locale])) fail('DENIED')
    return { ...row, title:restore ? title : { ...old?.title, ...title } }
  })
}

export type ImageChange = ImageAddress & { blockKey:string; before:number|null; after:number|null; revision:number }

export const placementKey = (siteId:string,pageId:string,blockKey:string,address:ImageAddress) =>
  'placement/' + [siteId,pageId,blockKey,addressKey(address)].join(':')

// A cleared address retains its revision on the block. If the block itself
// disappears, keep that last revision in the same transaction as the page.
export async function detachedRevisions(req:PayloadRequest,siteId:string,pageId:string) {
  const db = await database(req)
  const rows = await db.all<{object_key:string;revision:number}>(sql`SELECT object_key,revision
    FROM builder_revisions WHERE kind='placement' AND object_id=${siteId+':'+pageId}`)
  return new Map(rows.map(row => [row.object_key,positive(row.revision)] as const))
}

function containsSlot(layout:Obj[], block:Obj, address:ImageAddress) {
  const target = layout.find(b => b.blockKey === block.blockKey)
  return !!target && slotsOf(target).includes(address.slot)
}

export async function retainRemovedPositions(req:PayloadRequest,siteId:string,pageId:string,page:Obj,layout:unknown) {
  const next = layoutOf({layout})
  const db = await database(req)
  for (const block of layoutOf(page)) {
    const prior = rowsByKey(block)
    for (const address of addresses(block)) {
      if (containsSlot(next,block,address)) continue
      const key = placementKey(siteId,pageId,String(block.blockKey),address)
      const revision = (prior.get(addressKey(address))?.revision ?? 1) + 1
      if (!Number.isSafeInteger(revision)) stale()
      const result = await firstRow(db,sql`INSERT INTO builder_revisions(object_key,kind,object_id,revision,stamp)
        VALUES(${key},'placement',${siteId+':'+pageId},${revision},${new Date().toISOString()})
        ON CONFLICT(object_key) DO UPDATE SET revision=excluded.revision,stamp=excluded.stamp
        WHERE kind='placement' AND object_id=excluded.object_id AND revision<excluded.revision RETURNING revision`)
      if (!result) stale()
    }
  }
}

/** Called inside the page CAS. Compare each slot to the authoritative prior
 * row, preserve other translations, and advance only touched addresses. */
export async function prepareImageWrite(req: PayloadRequest, site: Obj, page: Obj, next: Obj[],
  locale: Language, restore: boolean, basis: unknown, arrange: boolean, recovered: ReadonlyMap<string,Obj>) {
  const siteId = String(site.id)
  const old = layoutOf(page)
  const proposed = next.filter(b => slotsOf(b).length)
  const current = old.filter(b => slotsOf(b).length)
  const prior = new Map(current.map(b => [b.blockKey,b]))
  const changes: ImageChange[] = []
  if (!proposed.length && !current.length) return changes
  const previous = await readSiteImageMap(req,siteId,locale,imageIds(current))
  const shared = can(req.user,'edit',siteId,'pages',String(page.id))
  const raw = !restore && basis == null
  if (raw && current.some(b => placementsOf(b).length && !proposed.some(p => p.blockKey === b.blockKey))) stale()
  if (!restore && !raw && basis !== await imageBasis(req,site,page,old,previous,locale)) stale()
  const attached = proposed.some(block => addresses(block).some(a => !containsSlot(current,block,a)))
  const detached = attached && page.id != null ? await detachedRevisions(req,siteId,String(page.id)) : undefined
  const added = [...imageIds([...proposed,...recovered.values()])].filter(id => !previous.has(id))
  const authorized = new Map(previous)
  if (added.length) for (const [id,image] of await readSiteImageMap(req,siteId,locale,added)) authorized.set(id,image)
  for (const block of proposed) {
    const recoveredRow = recovered.get(String(block.id))
    const before = prior.get(block.blockKey) ?? recoveredRow
    if (recoveredRow && (raw || !validImageBlock(recoveredRow))) stale()
    // Server-side text operations can pass through an unchanged native block.
    // A missing editor stamp is never authority to change a reference.
    if (raw) {
      if (addresses(block).some(a => !containsSlot(current,block,a) &&
          detached?.has(placementKey(siteId,String(page.id),String(block.blockKey),a)))) stale()
      if (['imageSlots','locations',...legacy].some(k => !isDeepStrictEqual(block[k] ?? null,before?.[k] ?? null)) ||
          before && block.alt !== before.alt && placementsOf(before).length) stale()
      continue
    }
    if (!validImageBlock(block) || block.variant === 'locations' && (page.pageRole !== 'home' || block.blockType !== 'intro')) fail('FORMAT')
    if (!restore && !before && block.imageSlots == null) block.imageSlots = []
    if (!restore && (legacy.some(k => block[k] != null) || !Array.isArray(block.imageSlots) ||
        !block.imageSlots.every(row => validPlacement(row,true) && hasPlacement(row) && row.scope !== opposite(locale)))) fail('FORMAT')
    if (restore && Array.isArray(block.imageSlots) && !block.imageSlots.every(row => validPlacement(row,false))) fail('FORMAT')
    mergeLocations(block,before,locale,arrange && shared,restore)
    const from = rowsByKey(before)
    const to = rowsByKey(block)
    const differentSlots = !!before && !isDeepStrictEqual(slotsOf(before),slotsOf(block))
    if (differentSlots && [...from.values()].some(hasPlacement) && !restore) {
      fail('SCOPE_VIOLATION','/layout','请先处理原图位，不能通过切换版式清空引用。')
    }
    const stored: ImagePlacement[] = []
    let changed = differentSlots
    const priorAlt = recoveredRow?.alt != null ? record(recoveredRow.alt)[locale] : before?.alt
    for (const address of addresses(block)) {
      const k = addressKey(address)
      const original = from.get(k)
      const incoming = to.get(k)
      const last = !containsSlot(current,block,address)
        ? detached?.get(placementKey(siteId,String(page.id),String(block.blockKey),address)) : undefined
      const advance = () => {
        const revision = Math.max(original?.revision ?? 1,last ?? 1) + (recoveredRow && !last ? 2 : 1)
        if (!Number.isSafeInteger(revision)) stale()
        return revision
      }
      if (last && !original && (!incoming || !hasPlacement(incoming))) {
        stored.push({...address,revision:advance()})
        changed = true
        continue
      }
      if (!restore && address.scope === opposite(locale)) {
        if (original && recoveredRow) {
          if (original.media && !authorized.has(original.media)) stale()
          stored.push({...original,revision:advance()})
          changed = true
        } else if (original) stored.push(original)
        continue
      }
      if (!restore && incoming?.unavailable && (!original?.media ||
          recoveredRow || !isDeepStrictEqual(projected(original,previous),incoming))) stale()
      const value = incoming?.unavailable ? original : incoming
      const altChange = address.slot === 'media' && address.scope === locale && address.device === 'common' &&
        (priorAlt ?? null) !== (block.alt ?? null)
      if (!altChange && !(original && recoveredRow) && isDeepStrictEqual(storedValue(original), storedValue(value))) {
        if (original) stored.push(original)
        continue
      }
      if (!restore && address.scope === 'shared' && !shared) fail('DENIED')
      if (!restore && value?.media && !value.unavailable && !incoming?.unavailable) {
        const image = authorized.get(value.media)
        if (!image) fail('INVALID_PLAN','/blocks/' + block.blockKey + '/' + address.slot,'请重新选择本站可用图片。')
        if (image.revision !== value.mediaVersion) stale()
        if (!validPhotoText(value.alt ?? block.alt ?? image.alt,160)) {
          fail('INVALID_PLAN','/blocks/' + block.blockKey + '/alt','请填写当前语言的替代文字。')
        }
      }
      const revision = advance()
      stored.push({ ...address, ...storedValue(value), revision })
      changed = true
      changes.push({ ...address, blockKey:String(block.blockKey), revision,
        before:!recoveredRow && original?.media && previous.has(original.media) ? original.media : null,
        after:value?.media && authorized.has(value.media) ? value.media : null })
    }
    if (!changed && before) {
      for (const k of ['imageSlots',...legacy]) {
        if (before[k] != null) block[k] = before[k]
        else delete block[k]
      }
    } else {
      block.imageSlots = stored
      // Keep native shared relations in sync. Neither locale writes through
      // into the other locale's fallback or into Media itself.
      const common = stored.find(row => row.slot === 'media' && row.scope === 'shared' && row.device === 'common')
      const phone = stored.find(row => row.slot === 'media' && row.scope === 'shared' && row.device === 'phone')
      Object.assign(block,{media:common?.media ?? null,mobileMedia:phone?.media ?? null,
        focalX:common?.x ?? .5,focalY:common?.y ?? .5,mobileFocalX:phone?.x ?? null,mobileFocalY:phone?.y ?? null})
    }
  }
  return changes
}

async function sampleImageUsage(req:PayloadRequest,siteId:string,locale:Language,mediaId:number) {
  const uses:SampleImageUse[] = []
  if (!libraryPermissions(req.user,+siteId).technical) return uses
  for (const draft of [true,false]) {
    const {docs} = await req.payload.find({...scoped(req,locale),collection:'products',draft,
      context:{...technicalProjection},where:{site:{equals:+siteId}},sort:'id',pagination:false,limit:0,
      select:{site:true,name:true,_status:true,entryKind:true,technicalData:true}})
    for (const product of docs) {
      if (product.site!==+siteId || product.entryKind==='service' || product._status!==(draft ? 'draft':'published') ||
          !can(req.user,'read',siteId,'products',product.id) || !can(req.user,'read',siteId,'technical',product.id)) continue
      const data:unknown = product.technicalData
      if (!technicalDraft(data)) continue
      for (const sample of data.samples) {
        if (sample.image!==mediaId || !sample.imageRevision) continue
        uses.push({productId:product.id,productName:product.name || '',sampleId:sample.id,name:sample.name[locale],
          revision:sample.imageRevision,stage:draft ? 'draft':'published'})
      }
    }
  }
  return uses
}

async function deliveryImageUsage(req:PayloadRequest,siteId:string,locale:Language,mediaId:number) {
  const uses:DeliveryImageUse[] = []
  if (!libraryPermissions(req.user,+siteId).delivery) return uses
  for (const draft of [true,false]) {
    const {docs} = await req.payload.find({...scoped(req,locale),collection:'products',draft,
      where:{site:{equals:+siteId}},sort:'id',pagination:false,limit:0,
      select:{site:true,name:true,_status:true,forms:{key:true,name:true,image:true,imageRevision:true}}})
    for (const product of docs) {
      if (product.site !== +siteId || product._status !== (draft ? 'draft' : 'published') ||
          !can(req.user,'read',siteId,'products',product.id,locale) ||
          !can(req.user,'read',siteId,'delivery',product.id)) continue
      for (const row of product.forms ?? []) {
        if (row.image !== mediaId || !row.imageRevision || !validFormKey(row.key)) continue
        uses.push({productId:product.id,productName:product.name || '',formKey:row.key,formName:row.name || '',
          revision:row.imageRevision,stage:draft ? 'draft':'published'})
      }
    }
  }
  return uses
}

export type RecordImageUse = {
  id:number; title:string; kind:'product'|'service'|'news'|'notice'|'page'
  position:'main'|'cover'|'body'|'share'|'stop'; stage:'draft'|'published'; revision:number|null
  stopIndex?:number
  englishUnpublished?:true
}

// The media relationships are shared across languages. Read only the title
// for the selected locale and never infer a public translation from a cover.
async function recordImageUsage(req:PayloadRequest,site:Obj,siteId:string,locale:Language,mediaId:number) {
  const records:RecordImageUse[] = []
  const grants = (resource:'products'|'posts') => scopes(req.user,'read',resource).filter(scope =>
    scope.site === +siteId && (!scope.locale || scope.locale === locale) && !scope.newsOnly)
  const products = grants('products'), posts = grants('posts')
  const query = (draft:boolean,field:'image'|'coverImage',bodyIds:number[]=[]) => {
    const uses:Where[]=[{[field]:{equals:mediaId}},{'seo.ogImage':{equals:mediaId}}]
    if (bodyIds.length) uses.push({id:{in:bodyIds}})
    const where:Where = {and:[{site:{equals:+siteId}},{or:uses}]}
    return {...scoped(req,locale),draft,sort:'id',pagination:false,limit:0,where}
  }
  const select = {site:true,_status:true,seo:{ogImage:true}} as const
  // A draft read also returns unchanged published records. Count each stored
  // position once per actual stage, including references with a missing clock.
  if (moduleEnabled(site,'products') && products.length) {
    for (const stage of ['draft','published'] as const) {
      const result = await req.payload.find({...query(stage==='draft','image'),collection:'products',
        select:{...select,name:true,entryKind:true,image:true,imageRevision:true}})
      for (const item of result.docs) {
        if (item.site!==+siteId || item._status!==stage || !positiveId(item.id) ||
            !can(req.user,'read',siteId,'products',item.id,locale)) continue
        const kind = item.entryKind==='service' ? 'service' as const : 'product' as const
        const row = {kind,stage,id:item.id,title:item.name || '',
          ...(stage==='published' && locale==='en' && !hasVisiblePublicationText(item.name)
            ? {englishUnpublished:true as const} : {})}
        if (item.image===mediaId) records.push({...row,position:'main',
          revision:positiveId(item.imageRevision) ? item.imageRevision : null})
        if (item.seo?.ogImage===mediaId) records.push({...row,position:'share',revision:null})
      }
    }
  }
  // News-translation grants are confined to the translation workspace and
  // cannot open a native post. Recheck ordinary grants for this exact record.
  if ((moduleEnabled(site,'news') || moduleEnabled(site,'procurement')) && posts.length) {
    for (const stage of ['draft','published'] as const) {
      const hits=moduleEnabled(site,'news') ? await (await database(req,true)).all<{id:number;revision:number}>(sql`
        SELECT p.id,json_extract(i.value,'$.revision') revision
        FROM news_records r JOIN posts p ON r.record_key='post/'||p.id,
          json_each(r.content,${stage==='draft' ? '$.body.images':'$.liveBody.images'}) i
        WHERE r.site_id=${siteId} AND p.site_id=${+siteId} AND json_extract(i.value,'$.id')=${mediaId}`) : []
      const bodyImages = new Map(hits.map(row=>[row.id,row.revision]))
      const result = await req.payload.find({...query(stage==='draft','coverImage',[...bodyImages.keys()]),collection:'posts',
        select:{...select,title:true,category:true,coverImage:true,coverRevision:true,englishReady:true}})
      for (const item of result.docs) {
        if (item.site!==+siteId || item._status!==stage || !positiveId(item.id) ||
            !postEnabled(site,item.category) || !posts.some(g => !g.objectId || g.objectId===item.id)) continue
        const kind = item.category==='company_news' || item.category==='industry_news' ? 'news' as const : 'notice' as const
        const row = {kind,stage,id:item.id,title:item.title || '',
          ...(stage==='published' && locale==='en' && (item.englishReady===false || !hasVisiblePublicationText(item.title))
            ? {englishUnpublished:true as const} : {})}
        if (item.coverImage===mediaId) records.push({...row,position:'cover',
          revision:positiveId(item.coverRevision) ? item.coverRevision : null})
        const revision = bodyImages.get(item.id)
        if (kind==='news' && positiveId(revision)) records.push({...row,position:'body',revision})
        if (item.seo?.ogImage===mediaId) records.push({...row,position:'share',revision:null})
      }
    }
  }
  return records
}

export async function imageUsage(req: PayloadRequest, siteId: string, locale: Language, mediaId: number) {
  const site = await documentById(req,'site',siteId)
  if (locale === 'en' && record(site.enabledModules).bilingual !== true) fail('NOT_FOUND')
  if (can(req.user,'upload',siteId,'media',mediaId)) {
    const found = await req.payload.find({...scoped(req,locale),collection:'media',limit:1,context:photoManagement,
      where:{and:[{id:{equals:mediaId}},{site:{equals:+siteId}},{purpose:{equals:'editorial'}},
        {category:{equals:'photo'}},{mimeType:{in:[...photoTypes]}}]},select:{site:true}})
    if (found.docs[0]?.id !== mediaId) fail('NOT_FOUND')
  } else if (!await readSiteImage(req,siteId,locale,mediaId)) fail('NOT_FOUND')
  const uses: Obj[] = []
  const accounts = await accountImageUsage(req,siteId,locale,mediaId)
  const footage = await footageImageUsage(req,siteId,locale,mediaId)
  const delivery = await deliveryImageUsage(req,siteId,locale,mediaId)
  const samples = moduleEnabled(site,'products') ? await sampleImageUsage(req,siteId,locale,mediaId) : []
  const records = await recordImageUsage(req,site,siteId,locale,mediaId)
  const response = {siteId,locale,mediaId,uses,accounts,footage,delivery,samples,records}
  if (!scopes(req.user,'read','pages').some(g => g.site === +siteId && (!g.locale || g.locale === locale))) {
    return response
  }
  const editable = new Set<string>()
  for (const draft of [true,false]) {
    const result = await req.payload.find({ ...scoped(req,locale),collection:'pages',draft,sort:'id',pagination:false,limit:0,
      where:{and:[{site:{equals:+siteId}},...(draft ? [] : [{_status:{equals:'published'}}])]},
      select:{site:true,title:true,slug:true,layout:true,_status:true,seo:{ogImage:true},
        featureKind:true,coverMedia:true,coverRevision:true,tourStops:{title:true,image:true,imageRevision:true}} })
    for (const page of result.docs) {
      if (String(page.site) !== siteId || !canReadPage(req.user,siteId,page.id,locale)) continue
      const stage = draft ? 'draft' : 'published'
      if (page._status===stage) {
        const row = {id:page.id,title:page.title || '',kind:'page',stage} as const
        if (page.seo?.ogImage===mediaId) records.push({...row,position:'share',revision:null})
        if (page.featureKind==='journalIssue' && page.coverMedia===mediaId) {
          records.push({...row,position:'cover',revision:positiveId(page.coverRevision) ? page.coverRevision : null})
        }
        for (const [index,stop] of (page.tourStops ?? []).entries()) {
          if (stop.image===mediaId) records.push({...row,position:'stop',stopIndex:index+1,
            title:[page.title,stop.title].filter(Boolean).join(' · '),
            revision:positiveId(stop.imageRevision) ? stop.imageRevision : null})
        }
      }
      const pageId = String(page.id)
      for (const block of layoutOf(record(page))) {
        if (!validSlug(block.blockKey)) continue
        for (const row of placementsOf(block)) {
          if (row.media !== mediaId || row.scope === opposite(locale)) continue
          const key = [pageId,block.blockKey,addressKey(row)].join(':')
          if (draft && can(req.user,'edit',siteId,'pages',pageId,locale)) editable.add(key)
          if (page._status !== stage) continue
          const devices = (['desk','tablet','phone'] as const).filter(device => {
            const image = resolveImage(block,row.slot,locale,device)
            return image.media === mediaId && image.scope === row.scope && image.device === row.device
          })
          uses.push({pageId,title:page.title || '/' + page.slug,blockKey:block.blockKey,slot:row.slot,
            scope:row.scope,device:row.device,label:slotLabel(block,row.slot,locale),hidden:block.hidden === true,
            revision:row.revision ?? 1,editable:editable.has(key),stage:draft ? 'draft':'published',devices})
        }
      }
    }
  }
  return response
}
