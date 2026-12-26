import {inquirySelection} from '@/access/inquirySelection'
import {withinBudget,slowDown} from '@/access/traffic'
import {saveIntake} from '@/access/saveIntake'
import {readJson,validTextFields,invalid} from '@/access/intake'
import {publicReceipt,privateHeaders} from '@/access/receipt'
import {moduleEnabled,resolvePublicSite} from '@/access/publicSite'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

export async function POST(req: Request) {
  try {
    const body = await readJson(req)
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
      jobId,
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

    const site=await resolvePublicSite(payload,{siteSlug,siteId},(category==='career'?'careers':'inquiries'))
    const resolvedSiteId=site?.id
    if (!resolvedSiteId) {
      return NextResponse.json({ error: '未找到对应的公司站点，请刷新页面后重试。' }, { status: 404 })
    }

    if(!withinBudget(resolvedSiteId,'intake'))return slowDown()
    // 招聘投递时强制校验岗位有效期，过期或已关闭岗位禁止投递
    if(!['inquiry','career','complaint'].includes(category) || typeof isAnonymous!=='boolean' || (category==='career'&&!jobId))return invalid()
    if (category === 'career' && jobId) {
      const jobs=await payload.find({collection:'jobs',where:{and:[{id:{equals:jobId}},{site:{equals:resolvedSiteId}}]},depth:0,limit:1,overrideAccess:false})
      const job=jobs.docs[0]
      if (!job) {
        return NextResponse.json({ error: '对应招聘岗位不存在。' }, { status: 404 })
      }
      const expired = job.deadline ? new Date(job.deadline).getTime() < Date.now() : false
      if (job.status !== 'open' || expired) {
        return NextResponse.json(
          { error: '该招聘岗位已过投递截止日期或已停止招聘，暂不支持继续投递。' },
          { status: 400 },
        )
      }
    }

    if (body.selection !== undefined && (!moduleEnabled(site, 'products') ||
        ((body.selection as {locale?:unknown} | null)?.locale === 'en' && !moduleEnabled(site, 'bilingual')))) return invalid()
    const selection=body.selection===undefined ? null : await inquirySelection(payload,resolvedSiteId,body.selection)
    if(body.selection!==undefined && (category!=='inquiry'||!selection)) return invalid()
    const created = await saveIntake(payload, req, 'inquiries', {
        receiptNo: '',
        site: resolvedSiteId,
        category: ['inquiry', 'complaint', 'career'].includes(category) ? category : 'inquiry',
        status: 'new',
        contactName: anonymousComplaint
          ? '匿名廉洁举报人'
          : String(contactName).trim(),
        companyName: companyName ? String(companyName).trim() : '',
        phone: anonymousComplaint ? 'ANONYMOUS' : String(phone).trim(),
        email: email ? String(email).trim() : '',
        productInterest: selection ? selection.productName+' · '+selection.gradeCodes.join(' / ') : (productInterest ? String(productInterest).trim() : ''),
        ...(selection ? {selection} : {}),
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
  } catch (err: any) {
    console.error('[API /api/inquiries] Error:')
    return NextResponse.json(
      { error: '提交失败，请稍后重试。' },
      { status: 500 },
    )
  }
}
