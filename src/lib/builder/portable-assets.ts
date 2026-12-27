import { createHash } from 'node:crypto'
import { lstat, open } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import sharp from 'sharp'
import { privateMediaDir } from '../../access/mediaStorage'
import { brandAssets } from '../design/brand-assets'
import type { Language } from './command-utils'
import { permittedPhotos, photoProjection, validPhotoText } from './editorial-image'
import { maxPhotoBytes } from './image-command'
import { siteImageCandidate, siteImageSelect } from './media-picker'
import { anonymous, type PortableAudit } from './portable-policy'
import { database } from './store'

export type ImageUse = {
  entry:string; locale:Language; slot:string; media:number; revision?:number|null
  alt?:string; x?:number; y?:number
}
type Candidate = NonNullable<ReturnType<typeof siteImageCandidate>>
type Use = {entry:string; slot:string; alt:string; x:number|null; y:number|null}
type Original = {
  id:string; revision:number; mimeType:string; size:number; sha256:string; license:string
  expiresAt:string|null; encoding:'base64'; data:string; uses:Use[]
}

// A public display grant, a cross-site grant or a quoted clause is not a
// migration grant. Match only the complete licence on the current original.
const grants = new Set(['允许原件随站迁出','允许随站迁出原件','CC0-1.0'])
const masters = new Set(Object.values(brandAssets).flatMap(asset=>[asset.digest,asset.footer.digest]))

async function original(file:Candidate) {
  if (file.size>maxPhotoBytes) return
  const path = join(privateMediaDir(),file.filename)
  const info = await lstat(path)
  if (!info.isFile() || info.isSymbolicLink() || info.size!==file.size) return
  const handle = await open(path,'r')
  try {
    const current = await handle.stat()
    if (!current.isFile() || current.size!==file.size || current.dev!==info.dev || current.ino!==info.ino) return
    const bytes = Buffer.alloc(file.size)
    let offset = 0
    while (offset<bytes.length) {
      const {bytesRead} = await handle.read(bytes,offset,bytes.length-offset,offset)
      if (!bytesRead) return
      offset += bytesRead
    }
    if (createHash('sha256').update(bytes).digest('hex')!==file.digest) return
    // Do not strip or re-encode signed bytes. Originals containing authorship,
    // geolocation or free-form metadata stay in the source library.
    const meta = await sharp(bytes,{failOn:'warning',limitInputPixels:50_000_000}).metadata()
    if (meta.format!==file.choice.mimeType.slice(6) || (meta.pages ?? 1)!==1) return
    if (meta.exif || meta.iptc || meta.xmp || meta.comments?.length) return 'metadata'
    return bytes
  } finally { await handle.close() }
}

export async function portableAssets(req:PayloadRequest,siteId:string,transfer:number,
  uses:ImageUse[],audit:PortableAudit,budget:number) {
  const db = await database(req,true)
  const assets = new Map<number,Original>()
  const excluded = new Set<number>()
  for (const locale of ['zh','en'] as const) {
    const byId = new Map<number,ImageUse[]>()
    for (const use of uses) if (use.locale===locale) {
      const list = byId.get(use.media) ?? []
      list.push(use)
      byId.set(use.media,list)
    }
    const ids = [...byId.keys()].sort((a,b)=>a-b)
    for (let start=0;start<ids.length;start+=50) {
      const batch = ids.slice(start,start+50)
      const {docs} = await req.payload.find({...anonymous(req,+siteId,locale),collection:'media',
        context:{publicSiteScope:+siteId,...photoProjection},select:siteImageSelect,limit:batch.length,
        where:{and:[{site:{equals:+siteId}},{id:{in:batch}},permittedPhotos()]}})
      // A previous enterprise's registration cannot be revived by a transfer
      // back. Only an upload or renewed grant in this ownership period counts.
      const grantsSinceTransfer = transfer ? await db.all<{id:string;revision:number}>(sql`
        SELECT object_id AS id,to_rev AS revision FROM builder_events
        WHERE site_id=${siteId} AND id>${transfer} AND object_kind='media' AND outcome='success'
          AND action IN ('image-upload','image-license')
          AND object_id IN (SELECT value FROM json_each(${JSON.stringify(batch.map(String))}))`) : []
      for (const id of batch) {
        if (excluded.has(id)) continue
        const matches = docs.filter(row=>row.id===id)
        const file = matches.length===1 && siteImageCandidate(matches[0],siteId,locale)
        if (!file || file.choice.brandBackground || masters.has(file.digest) || !grants.has(file.choice.license) ||
            (transfer && !grantsSinceTransfer.some(grant=>grant.id===String(id) && grant.revision===file.choice.revision))) {
          if (assets.has(id)) audit.errors.add('图片授权已变化，请重新生成移交包。')
          excluded.add(id)
          audit.omit('图片未取得本站当前版次的原件迁出许可')
          continue
        }
        const {revision,license,expiresAt,mimeType} = file.choice
        const locations:Use[] = []
        for (const use of byId.get(id) ?? []) {
          const alt = audit.text(use.alt ?? file.choice.alt)
          if (use.revision!=null && use.revision!==revision || !validPhotoText(alt,160)) {
            audit.omit('图位版次或当前语言的替代文字不可用')
            continue
          }
          locations.push({entry:use.entry,slot:use.slot,alt,x:use.x ?? null,y:use.y ?? null})
        }
        if (!locations.length) continue
        const existing = assets.get(id)
        if (existing) {
          if (existing.revision!==revision || existing.sha256!==file.digest || existing.license!==license ||
              existing.expiresAt!==expiresAt) audit.errors.add('原件或授权已变化，请重新生成移交包。')
          else existing.uses.push(...locations)
          continue
        }
        const size = 4*Math.ceil(file.size/3)
        if (size>budget) {
          audit.errors.add('移交包超过 32 MiB，请缩小范围后重新生成。')
          return []
        }
        const bytes = await original(file).catch(()=>undefined)
        if (bytes==='metadata') {
          excluded.add(id)
          audit.omit('原图含附加元数据，未随包移交')
          continue
        }
        if (!bytes) {
          audit.errors.add('已获准迁出的图片无法读取或原件摘要不符，请核对本站原件。')
          continue
        }
        budget -= size
        assets.set(id,{id:'photo/'+id,revision,mimeType,size:file.size,sha256:file.digest,license,expiresAt,
          encoding:'base64',data:bytes.toString('base64'),uses:locations})
      }
    }
  }
  const result = [...assets.values()]
  if (result.some(asset=>asset.expiresAt && Date.parse(asset.expiresAt)<=Date.now())) {
    audit.errors.add('图片授权已到期，请重新核对。')
    return []
  }
  return result
}
