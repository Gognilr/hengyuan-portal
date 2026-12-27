import { randomBytes } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { positiveId } from '../../access/policy'
import { deliveryProjection } from '../site/delivery-projection'
import { technicalProjection } from '../site/materials/technical-access'
import type { ChannelOwner } from './channel-access'
import { fail, record, scoped, signature, type Obj } from './command-utils'
import { deliveryDraft, type DeliveryDraft, type DeliveryText } from './delivery-contract'
import { readSiteImageMap } from './media-picker'
import { database, firstRow } from './store'
import { substanceRows } from './substance-records'

function text(v:unknown):string {
  if (v == null) return ''
  if (typeof v !== 'string') fail('FORMAT')
  return v
}
function pair(v:unknown):DeliveryText {
  const input = record(v ?? {})
  return {zh:text(input.zh),en:text(input.en)}
}
export function formRows(product:Obj) {
  if (product.forms == null) return []
  if (!Array.isArray(product.forms)) fail('FORMAT')
  return product.forms.map(record)
}

export function productDelivery(product:Obj):DeliveryDraft {
  const value = {substanceId:product.substanceId ?? null,forms:formRows(product).map(f => ({
    key:f.key,name:pair(f.name),packaging:pair(f.packaging),inquiry:pair(f.inquiry),
    productionRef:text(f.productionRef),producedAt:text(f.producedAt),image:f.image ?? null,imageRevision:f.imageRevision ?? null,
  }))}
  if (!deliveryDraft(value)) fail('INVALID_PLAN','/forms','形态记录需要核对，原始版本已保留。')
  return value
}

// A form key identifies a delivery scope across publications and restores.
// Neither a duplicated row nor a translated name can allocate an old scope.
export function prepareDelivery(product:Obj,draft:DeliveryDraft,restore:boolean) {
  const stored = new Map(formRows(product).map(row => [row.key,row.id]))
  const forms = draft.forms.map(row => {
    if (!restore && row.key !== null && !stored.has(row.key)) fail('STALE','/forms','形态已变化，请重开后再选。')
    const id = row.key === null ? undefined : stored.get(row.key)
    if (id != null && typeof id !== 'string') fail('RETRY_LATER')
    return {...row,id:id ?? randomBytes(12).toString('hex'),key:row.key ?? 'f-'+randomBytes(12).toString('hex'),
      producedAt:row.producedAt || null,productionRef:row.productionRef || null}
  })
  return {substanceId:draft.substanceId,forms}
}

export async function checkDelivery(req:PayloadRequest,owner:ChannelOwner,draft:DeliveryDraft) {
  const {substanceId,forms} = draft
  if (substanceId !== null && !(await substanceRows(await database(req),owner))
    .some(s => s.id === substanceId && s.value.live)) {
    fail('INVALID_PLAN','/substanceId','请重新选择本站已核准的物质，未知时留空。')
  }
  const selected = forms.flatMap(row => row.image === null ? [] : [row.image])
  if (!selected.length) return
  const images = await readSiteImageMap(req,String(owner.id),'zh',selected)
  if (forms.some(row => row.image && images.get(row.image)?.revision !== row.imageRevision)) {
    fail('INVALID_PLAN','/forms/image','形态图片已变更或未授权，请重新选择或移除。')
  }
}

export async function versionNumber(req:PayloadRequest,site:number,product:number) {
  const row = await firstRow<{id:number}>(await database(req),sql`SELECT id FROM _products_v
    WHERE parent_id=${product} AND version_site_id=${site} AND latest=1 ORDER BY id DESC LIMIT 1`)
  return row?.id ?? 0
}

export async function readProduct(req:PayloadRequest,site:string,id:number,draft:boolean) {
  const {context,locale,fallbackLocale} = req
  try {
    const row = await req.payload.findByID({...scoped(req,'all'),context:{...deliveryProjection,...technicalProjection},collection:'products',
      id,draft,disableErrors:true})
    if (!row || row.id !== id || row.site !== +site) fail('NOT_FOUND')
    return record(row)
  } finally { Object.assign(req,{context,locale,fallbackLocale}) }
}
export function productStamp(owner:ChannelOwner,product:Obj,live:Obj,version:number) {
  return signature('product/delivery',JSON.parse(JSON.stringify({owner:owner.owner,product,live,version})))
}

// Payload may omit an unset localized gradeTag on the live row and
// materialize nulls in a version. Keep populated tags and every other field exact.
function archiveGrade(row:unknown) {
  if (!row || typeof row !== 'object' || Array.isArray(row) || !Object.hasOwn(row,'gradeTag')) return row
  const {gradeTag,...grade} = row as Obj
  if (gradeTag == null || typeof gradeTag === 'object' && Object.getPrototypeOf(gradeTag) === Object.prototype &&
      Object.entries(gradeTag).every(([locale,value]) => (locale === 'zh' || locale === 'en') && value == null)) {
    return grade
  }
  return row
}

// The delivery panel can release a delivery-only change. Other pending
// product edits need full review in the existing product editor.
function rest(product:Obj) {
  const {forms:_forms,substanceId:_identity,updatedAt:_time,createdAt:_created,_status,_version,...content} = product
  if (Array.isArray(content.grades)) content.grades = content.grades.map(archiveGrade)
  return content
}
export function sameArchive(a:Obj,b:Obj) {
  return isDeepStrictEqual(rest(a),rest(b))
}
export function assertDelivery(actual:Obj,base:Obj,expected:DeliveryDraft) {
  if (!sameArchive(base,actual) || !isDeepStrictEqual(productDelivery(actual),expected)) {
    fail('STALE','/forms','产品、译文或交付形态与预期不符，本次写入已取消。')
  }
}
export function productTitle(product:Obj) {
  return pair(product.name).zh || (positiveId(product.id) ? '#'+product.id : '未命名产品')
}
