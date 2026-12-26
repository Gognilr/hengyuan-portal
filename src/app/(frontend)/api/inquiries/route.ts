import {acceptSubmission} from '@/lib/intake/receive'
import {withinBudget,slowDown} from '@/access/traffic'
import {saveIntake} from '@/access/saveIntake'
import {readJson,validTextFields,invalid} from '@/access/intake'
import {publicReceipt,privateHeaders} from '@/access/receipt'
import {resolvePublicSite} from '@/access/publicSite'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

export async function POST(req: Request) {
  try {
    const body = await readJson(req,32768,true)
    if(!body || !validTextFields(body,{siteSlug:128,contactName:120,companyName:200,phone:40,email:160,productInterest:240,quantityOrBudget:160,sourcePage:500,attachmentNote:200,message:8000,creditCode:64,qualifications:8000,supplyCategory:64,category:32})) return invalid()
    const {
      siteSlug,
      siteId,
      category = 'inquiry',
      contactName,
      companyName,
      phone,
      email,
      productInterest,
      quantityOrBudget,
      sourcePage,
      attachmentNote,
      isAnonymous = false,
      message,
    } = body as Record<string,any>

    const anonymousComplaint = category === 'complaint' && Boolean(isAnonymous)

    if (!message || (!anonymousComplaint && (!contactName || !phone))) {
      return NextResponse.json(
        { error: '请完整填写联系人姓名、联系电话与详细说明。' },
        { status: 400 },
      )
    }

    const payload = await getPayload({ config })

    const site=await resolvePublicSite(payload,{siteSlug,siteId},
      category==='complaint'?'inquiries':undefined)
    const resolvedSiteId=site?.id
    if (!resolvedSiteId) {
      return NextResponse.json({ error: '未找到对应的公司站点，请刷新页面后重试。' }, { status: 404 })
    }

    if(!withinBudget(resolvedSiteId,'intake'))return slowDown()
    if(!['inquiry','career','complaint'].includes(category) || typeof isAnonymous!=='boolean')return invalid()
    if (category === 'career') return acceptSubmission(payload,req,resolvedSiteId,body,{kind:'career'})
    if (body.attachment !== undefined) return invalid()
    if (category === 'inquiry') return acceptSubmission(payload,req,resolvedSiteId,body)
    if (body.intake !== undefined || body.selection !== undefined) return invalid()

    const created = await saveIntake(payload, req, 'inquiries', {
        receiptNo: '',
        site: resolvedSiteId,
        category,
        status: 'new',
        contactName: anonymousComplaint
          ? '匿名廉洁举报人'
          : String(contactName).trim(),
        companyName: companyName ? String(companyName).trim() : '',
        phone: anonymousComplaint ? 'ANONYMOUS' : String(phone).trim(),
        email: email ? String(email).trim() : '',
        productInterest: productInterest ? String(productInterest).trim() : '',
        quantityOrBudget: quantityOrBudget ? String(quantityOrBudget).trim() : '',
        sourcePage: sourcePage ? String(sourcePage).trim() : '',
        attachmentNote: attachmentNote ? String(attachmentNote).trim() : '',
        isAnonymous: anonymousComplaint,
        message: String(message).trim(),
      })

    return NextResponse.json(
      {
        ok: true,

        receiptNo: publicReceipt(payload.secret,resolvedSiteId,created.receiptNo),
        category,
      },
      { status: 201,headers:privateHeaders },
    )
  } catch {
    console.error('[API /api/inquiries] Error:')
    return NextResponse.json(
      { error: '提交失败，请稍后重试。' },
      { status: 500 },
    )
  }
}
