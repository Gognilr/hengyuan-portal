import type {Payload} from 'payload'
import type {Product} from '../../../payload-types'
import {publicImages} from '../../builder/footage-public'
import type {PublicTechnical} from './technical-contract'
import {technicalTables} from './technical-projection'
import {technicalDraft,technicalIssue} from './technical-validation'

type Snapshot = Pick<Product,'site'|'_status'|'applications'|'grades'|'entryKind'> & {technicalData?:unknown}
export async function publishedTechnical(payload:Payload,site:number,locale:'zh'|'en',product:Snapshot):
Promise<PublicTechnical|undefined> {
  const data = product.technicalData
  if (product.site!==site || product._status!=='published' || product.entryKind==='service' || !technicalDraft(data)) return
  const sheets = technicalTables(product,locale)
  if (!data.samples.length) return sheets.length ? {sheets,samples:[]} : undefined
  if (!sheets.length && technicalIssue(data,{applications:(product.applications ?? []).map(a=>({id:a.id ?? ''})),
    grades:product.grades ?? []},true)) return
  const visible = data.samples.filter(s=>s.name[locale].trim() && (!s.sheetId ||
    sheets.some(t=>t.id===s.sheetId && (!s.columnId || t.columns.some(c=>c.id===s.columnId)))))
  const photos = await publicImages(payload,site,locale,[...new Set(visible.flatMap(s=>s.image ? [s.image] : []))])
  const samples = visible.map(s=>{
    const photo = s.image ? photos.get(s.image) : undefined
    const image = photo && photo.revision===s.imageRevision && photo.width && photo.height &&
      (!photo.expiresAt || Date.parse(photo.expiresAt)>Date.now()) ?
      {src:photo.src,alt:photo.alt || s.name[locale],width:photo.width,height:photo.height} : undefined
    return {id:s.id,name:s.name[locale],processing:s.processing[locale],particleSize:s.particleSize,
      sheetId:s.sheetId,columnId:s.columnId,image}
  })
  if (sheets.length || samples.length) return {sheets,samples}
}
