import { createLocalReq, type Payload } from 'payload'
import { editorialMediaFilter } from '../../access/inbox'
import { hasOriginal, relId } from './records'

type Original = {file?:unknown; originalApproval?:Parameters<typeof hasOriginal>[0]}

// Resolve approved private originals in one batch. No public URL, inbox
// attachment or file belonging to the independent document library qualifies.
export async function bulletinFiles(payload:Payload, siteId:number|string, rows:readonly Original[]) {
  const ids = [...new Set(rows.flatMap(row => {
    const approval = row.originalApproval
    return approval?.mediaId && hasOriginal(approval) && relId(row.file) === approval.mediaId ? [approval.mediaId] : []
  }))]
  if (!ids.length) return () => undefined
  const editorial = await editorialMediaFilter(await createLocalReq({},payload),ids.length === 1 ? ids[0] : undefined)
  const {docs} = await payload.find({collection:'media',overrideAccess:true,depth:0,limit:0,pagination:false,
    where:{and:[editorial,{site:{equals:siteId}},{id:{in:ids}},{category:{equals:'notice'}},
      {visibility:{equals:'private'}},{mimeType:{equals:'application/pdf'}}]},
    select:{site:true,category:true,visibility:true,purpose:true,mimeType:true,filename:true,updatedAt:true,
      expiresAt:true,fileDigest:true}})
  const files = new Map(docs.map(file => [file.id,file]))
  return (row:Original) => {
    const approval = row.originalApproval
    if (!approval?.mediaId || !hasOriginal(approval) || relId(row.file) !== approval.mediaId) return
    const file = files.get(approval.mediaId)
    if (file && String(relId(file.site)) === String(siteId) && file.category === 'notice' &&
        file.purpose === 'editorial' && file.visibility === 'private' && file.mimeType === 'application/pdf' &&
        (file.expiresAt == null || Date.parse(file.expiresAt) > Date.now()) &&
        (file.fileDigest == null || file.fileDigest.toLowerCase() === approval.sha256?.toLowerCase())) return file
  }
}
