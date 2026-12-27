import { getPayload } from 'payload'
import config from '@payload-config'
import { NextResponse } from 'next/server'
import { withinBudget, slowDown } from '@/access/traffic'
import { readJson, invalid } from '@/access/intake'
import { privateHeaders } from '@/access/receipt'
import { resolveVisitorSite } from '@/lib/site/domain-request'
import { acceptSubmission } from '@/lib/intake/receive'

export async function POST(req: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params
    const body = await readJson(req)
    if (!body || !slug || !body.values || typeof body.values !== 'object' || Array.isArray(body.values)) return invalid()
    const payload = await getPayload({config})
    const site = await resolveVisitorSite(req,payload,{siteSlug:body.siteSlug,siteId:body.siteId})
    if (!site) return NextResponse.json({error:'该入口暂不受理。'},{status:404,headers:privateHeaders})
    if (!withinBudget(site.id,'intake')) return slowDown()
    return acceptSubmission(payload,req,site.id,body,slug)
  } catch {
    return NextResponse.json({error:'暂时无法确认，请使用原请求核对结果。'},{status:503,headers:privateHeaders})
  }
}
