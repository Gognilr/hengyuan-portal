import type {Payload,PayloadRequest} from 'payload'
import type {Product} from '../../../payload-types'
import {publicImages} from '../../builder/footage-public'
import {readSiteImageMap,type SiteImageChoice} from '../../builder/media-picker'
import type {PublicTechnical} from './technical-contract'
import {technicalTables} from './technical-projection'
import {technicalDraft,technicalIssue} from './technical-validation'

type Snapshot = Pick<Product,'site'|'_status'|'applications'|'grades'|'entryKind'> & {technicalData?:unknown}
export async function publishedTechnical(payload:Payload,site:number,locale:'zh'|'en',product:Snapshot,
  preview?:{req:PayloadRequest;media:Map<number,SiteImageChoice>},firstSampleOnly = false):
Promise<PublicTechnical|undefined> {
  const data = product.technicalData
  if (product.site!==site || product._status!=='published' || product.entryKind==='service' || !technicalDraft(data)) return
  const sheets = technicalTables(product,locale)
  if (!data.samples.length) return sheets.length ? {sheets,samples:[]} : undefined
  if (!sheets.length && technicalIssue(data,{applications:(product.applications ?? []).map(a=>({id:a.id ?? ''})),
    grades:product.grades ?? []},true)) return
  const eligible = data.samples.filter(s=>s.name[locale].trim() && (!s.sheetId ||
    sheets.some(t=>t.id===s.sheetId && (!s.columnId || t.columns.some(c=>c.id===s.columnId)))))
  const visible = firstSampleOnly ? eligible.slice(0,1) : eligible
  const ids = [...new Set(visible.flatMap(s=>s.image ? [s.image] : []))]
  const photos = preview ? await readSiteImageMap(preview.req,String(site),locale,ids)
    : await publicImages(payload,site,locale,ids)
  const samples = visible.map(s=>{
    const photo = s.image ? photos.get(s.image) : undefined
    const image = photo && photo.revision===s.imageRevision && photo.width && photo.height &&
      (!photo.expiresAt || Date.parse(photo.expiresAt)>Date.now()) ?
      {src:photo.src,alt:photo.alt || s.name[locale],width:photo.width,height:photo.height} : undefined
    if (image && photo) preview?.media.set(photo.id,photo)
    return {id:s.id,name:s.name[locale],processing:s.processing[locale],particleSize:s.particleSize,
      sheetId:s.sheetId,columnId:s.columnId,image}
  })
  if (sheets.length || samples.length) return {sheets,samples}
}
