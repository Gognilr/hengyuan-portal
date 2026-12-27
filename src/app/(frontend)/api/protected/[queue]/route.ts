import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { readJson } from '@/access/intake'
import { resolveVisitorSite } from '@/lib/site/domain-request'
import { hiddenReceipt, privateHeaders } from '@/access/receipt'
import { slowDown, withinBudget } from '@/access/traffic'
import { CommandError, language, positive } from '@/lib/builder/command-utils'
import { withBuilderTransaction } from '@/lib/builder/store'
import { protectedRequest } from '@/lib/intake/protected-public'

const failure = (status:number, error:string) => Response.json({error},{status,headers:privateHeaders})
const closed = () => failure(404,'该入口暂不受理。')

export async function POST(request:Request, {params}:{params:Promise<{queue:string}>}) {
  let lookup = false
  try {
    const {queue} = await params
    if (queue !== 'complaint' && queue !== 'report') return closed()
    const body = await readJson(request,32768,true)
    if (!body || (body.action !== 'submit' && body.action !== 'query')) return failure(400,'请求字段无效。')
    lookup = body.action === 'query'
    const locale = language(body.locale)
    const siteId = positive(body.siteId)
    const payload = await getPayload({config})
    const site = await resolveVisitorSite(request,payload,{siteSlug:body.siteSlug,siteId},'inquiries')
    if (!site) return lookup ? hiddenReceipt() : closed()
    if (!withinBudget(site.id + '/' + queue,lookup ? 'lookup' : 'intake')) return slowDown()
    const req = await createLocalReq({locale,fallbackLocale:false},payload)
    const result = await withBuilderTransaction(req,tx =>
      protectedRequest(tx,site.id,locale,queue,body,request.headers.get('Idempotency-Key')))
    return Response.json(result.body,{status:result.status,headers:privateHeaders})
  } catch (error) {
    if (error instanceof CommandError) {
      if (lookup) return hiddenReceipt()
      if (error.code === 'FORMAT') return failure(400,'请核对本次填写的内容与告知。')
      if (error.code === 'STALE' || error.code === 'KEY_REUSED') return failure(409,'请刷新页面并重新核对受理规则。')
      if (error.code === 'DENIED' || error.code === 'NOT_FOUND') return closed()
    }
    return failure(503,'暂时无法确认，请稍后使用原请求重试。')
  }
}
