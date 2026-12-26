import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-sqlite'
import { privateMediaDir } from '../../access/mediaStorage'
import { positiveId } from '../../access/policy'
import { database, firstRow } from '../builder/store'
import { addressableProducts } from '../site/product-routes'
import { approvedDocumentFile, approvedTargets, currentDocument, documentProjection, validFormKey, validTargets,
  type DocumentLocale, type DocumentProduct } from './document-policy'
import { readOriginalBytes } from './original-response'

type OriginalFile = { id:number; filename:string; filesize:number; fileDigest:string | null }
// An exact, private editorial PDF is selectable only when the uploader
// explicitly classified it for document registration. Inbox files never qualify.
export async function registeredPdf(req:PayloadRequest, siteId:number, mediaId:unknown) {
  if (!positiveId(mediaId)) return
  const db = await database(req,true)
  const file = await firstRow<OriginalFile>(db,sql`
    SELECT id,filename,filesize,file_digest AS fileDigest FROM media
    WHERE id=${mediaId} AND site_id=${siteId} AND purpose='editorial' AND category='document'
      AND visibility='private' AND mime_type='application/pdf'
      AND NOT EXISTS (SELECT 1 FROM inquiries WHERE attachment_id=media.id)`)
  if (!file || file.filesize > 32 * 1024 * 1024 || !file.filename?.toLowerCase().endsWith('.pdf')) return
  const read = await readOriginalBytes(privateMediaDir(),file.filename)
  if (read && read.bytes.length === file.filesize && file.fileDigest === read.digest) return read
}

export async function documentProducts(payload:Payload, siteId:number, locale:DocumentLocale,
  transactionID?:PayloadRequest['transactionID']) {
  const { docs } = await payload.find({ collection:'products', locale, fallbackLocale:false,
    depth:0, draft:false, overrideAccess:false, ...(transactionID && { req:{ transactionID } }),
    context:{ publicSiteScope:siteId }, pagination:false, limit:0, sort:'id',
    where:{ and:[{ site:{ equals:siteId } },{ _status:{ equals:'published' } }] } })
  const products = new Map<number,DocumentProduct>()
  for (const row of addressableProducts(docs,siteId)) {
    if (!row.name?.trim()) continue
    // The form registry is owned by P03. Do not infer a form from a
    // product name, an old URL or another product of the same substance.
    const source = row.forms
    if (source != null && !Array.isArray(source)) continue
    const forms:DocumentProduct['forms'] = [], keys = new Set<string>()
    for (const form of source ?? []) {
      if (!form || !validFormKey(form.key) || keys.has(form.key)) break
      keys.add(form.key)
      if (form.name?.trim()) forms.push({key:form.key,name:form.name.trim()})
    }
    if (source && source.length !== keys.size) continue
    products.set(row.id,{id:row.id,name:row.name.trim(),forms,...(keys.size && !forms.length ? {hasForms:true} : {})})
  }
  return products
}

// Server-only. The link and displayed metadata are projected separately
// from the private source, file relation, licence and attestation.
export async function publicDocuments(payload:Payload, siteId:number, locale:DocumentLocale,
  options:{ ids?:number[]; journal?:boolean; transactionID?:PayloadRequest['transactionID'] } = {}) {
  const { ids,journal,transactionID } = options
  if (!positiveId(siteId) || (ids && (!ids.length || !ids.every(positiveId)))) return []
  const req = await createLocalReq({ locale,fallbackLocale:false,req:{ transactionID } },payload)
  const { docs } = await payload.find({ req, collection:'documents', locale, fallbackLocale:false, depth:0,
    draft:false, overrideAccess:false, context:{ publicSiteScope:siteId,...documentProjection },
    pagination:false, limit:0, sort:'-publishedAt', where:{ site:{ equals:siteId },
      ...(ids && { id:{ in:ids } }), ...(journal && { category:{ equals:'journal' } }) } })
  // Only an explicit empty array can describe an unscoped document.
  const candidates = docs.flatMap(row => {
    const { applicability } = row
    return validTargets(applicability) ? [{ row,applicability }] : []
  })
  const products = candidates.some(({applicability}) => applicability.length > 0)
    ? await documentProducts(payload,siteId,locale,transactionID) : new Map<number,DocumentProduct>()
  const result = []
  for (const { row,applicability } of candidates) {
    if (!currentDocument(row,siteId,locale) || (ids && !ids.includes(row.id))) continue
    const scope = approvedTargets(row.category,applicability,products)
    if (!scope) continue
    const ready = approvedDocumentFile(row)
    // Keep an approved description when the separately licensed bytes are
    // absent. Neither the picker nor the journal gets a broken original link.
    const file = ready ? await registeredPdf(req,siteId,row.file) : undefined
    const available = !!file && file.digest === row.fileDigest
    if (currentDocument(row,siteId,locale) && (!journal || available)) result.push({
      row:{...row,applicability:scope.active},targets:scope.labels,available,
      target:scope.active.length === 1 ? scope.active[0] : undefined,
    })
  }
  if (!result.length) return []
  // A withdrawal or a disabled site can race a long series of file reads.
  // Resolve only the grants again, never the title from an intervening edit.
  const { docs:current } = await payload.find({ req, collection:'documents', locale, fallbackLocale:false,
    depth:0, draft:false, overrideAccess:false, context:{ publicSiteScope:siteId,...documentProjection },
    pagination:false,limit:0,select:{site:true,revision:true},
    where:{ site:{equals:siteId},id:{in:result.map(item => item.row.id)} } })
  const versions = new Map(current.filter(row => row.site === siteId).map(row => [row.id,row.revision]))
  return result.filter(({row}) => versions.get(row.id) === row.revision && currentDocument(row,siteId,locale))
}
