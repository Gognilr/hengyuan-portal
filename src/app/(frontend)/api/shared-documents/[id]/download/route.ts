import { getPayload } from 'payload'
import config from '@payload-config'
import { downloadShared } from '@/lib/builder/sharing-public'
import { domainAllows } from '@/lib/site/domain-request'
import { unavailable } from '@/lib/trust/original-response'

export const dynamic = 'force-dynamic'
export async function GET(req:Request, {params}:{params:Promise<{id:string}>}) {
  const payload = await getPayload({config})
  const query = new URL(req.url).searchParams
  if (!await domainAllows(payload,req,{siteSlug:query.get('site')})) return unavailable()
  return downloadShared(payload,query,(await params).id)
}
