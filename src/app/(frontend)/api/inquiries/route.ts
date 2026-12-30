import {acceptSubmission} from '@/lib/intake/receive'
import {withinBudget,slowDown} from '@/access/traffic'
import {readJson,validTextFields,invalid} from '@/access/intake'
import {resolveVisitorSite} from '@/lib/site/domain-request'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

export async function POST(req: Request) {
  try {
    const body = await readJson(req,32768,true)
    if(!body || !validTextFields(body,{siteSlug:128,contactName:120,companyName:200,phone:40,email:160,companyAddress:240,productInterest:240,quantityOrBudget:160,sourcePage:500,attachmentNote:200,message:8000,creditCode:64,qualifications:8000,supplyCategory:64,category:32})) return invalid()
    const { siteSlug, siteId, category = 'inquiry', contactName, phone, message } = body
    // Protected submissions must use their own approved channel and consent.
    if (category !== 'inquiry' && category !== 'career') return invalid()
    if (!message || !contactName || !phone) {
      return NextResponse.json(
        { error: '请完整填写联系人姓名、联系电话与详细说明。' },
        { status: 400 },
      )
    }

    const payload = await getPayload({ config })

    const site=await resolveVisitorSite(req,payload,{siteSlug,siteId})
    const resolvedSiteId=site?.id
    if (!resolvedSiteId) {
      return NextResponse.json({ error: '未找到对应的公司站点，请刷新页面后重试。' }, { status: 404 })
    }

    if(!withinBudget(resolvedSiteId,'intake'))return slowDown()
    if (category === 'career') return acceptSubmission(payload,req,resolvedSiteId,body,{kind:'career'})
    if (body.attachment !== undefined) return invalid()
    return acceptSubmission(payload,req,resolvedSiteId,body)
  } catch {
    console.error('[API /api/inquiries] Error:')
    return NextResponse.json(
      { error: '提交失败，请稍后重试。' },
      { status: 500 },
    )
  }
}
