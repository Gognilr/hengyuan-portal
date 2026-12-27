import { getPayload } from 'payload'
import config from '@payload-config'
import { readJson, invalid } from '@/access/intake'
import { resolveVisitorSite } from '@/lib/site/domain-request'
import { privateHeaders } from '@/access/receipt'
import { withinBudget, slowDown } from '@/access/traffic'
import { acceptSubmission } from '@/lib/intake/receive'

export async function POST(req: Request) {
  try {
    const body = await readJson(req,32768,true)
    if (!body) return invalid()
    const payload = await getPayload({config})
    // A lost response can be recovered after closing the channel. New submissions
    // must still pass the live site, module and recipient checks in the transaction.
    const site = await resolveVisitorSite(req,payload,{siteSlug:body.siteSlug,siteId:body.siteId})
    if (!site) return Response.json({error:'未找到目标公司站点。'},{status:404,headers:privateHeaders})
    if (!withinBudget(site.id,'intake')) return slowDown()
    return acceptSubmission(payload,req,site.id,body,{kind:'supplier'})
  } catch {
    return Response.json({error:'暂时无法确认，请使用原请求核对结果。'},{status:503,headers:privateHeaders})
  }
}
