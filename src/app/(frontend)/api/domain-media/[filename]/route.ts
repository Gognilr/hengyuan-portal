import { REST_GET } from '@payloadcms/next/routes'
import { getPayload } from 'payload'
import config from '@payload-config'
import { requestDomain } from '@/lib/site/domain-request'
import { localDomainMode } from '@/lib/site/domain-mode'
import { readableSegment } from '@/lib/site/routes'

export const dynamic = 'force-dynamic'
const read = REST_GET(config)
const missing = () => new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}})

// Media IDs are global. Restrict the filename to this tenant's anonymous
// projection, then retain Payload's static-file access and licence checks.
export async function GET(req:Request,{params}:{params:Promise<{filename:string}>}) {
  if (!localDomainMode() || new URL(req.url).search) return missing()
  const {filename} = await params
  if (!readableSegment(filename)) return missing()
  const payload = await getPayload({config})
  const entry = await requestDomain(payload,req)
  if (!entry || entry === 'platform' || entry.alias) return missing()
  const {docs} = await payload.find({
    collection:'media', depth:0, overrideAccess:false, limit:2,
    context:{publicSiteScope:entry.siteId}, select:{site:true,filename:true,visibility:true},
    where:{filename:{equals:filename}},
  })
  const row = docs[0]
  if (docs.length !== 1 || row.filename !== filename || row.visibility !== 'public' ||
      (row.site != null && row.site !== entry.siteId)) return missing()
  return read(new Request(req.url),{params:Promise.resolve({slug:['media','file',filename]})})
}
