import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

export async function POST(req: Request) {
  try {
    const body = await req.json()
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
    } = body || {}

    const anonymousComplaint = category === 'complaint' && Boolean(isAnonymous)

    if (!message || (!anonymousComplaint && (!contactName || !phone))) {
      return NextResponse.json(
        { error: '请完整填写联系人姓名、联系电话与详细说明。' },
        { status: 400 },
      )
    }

    const payload = await getPayload({ config })

    let resolvedSiteId = siteId
    if (!resolvedSiteId && siteSlug) {
      const siteRes = await payload.find({
        collection: 'sites',
        where: { slug: { equals: siteSlug } },
        limit: 1,
        overrideAccess: true,
      })
      resolvedSiteId = siteRes.docs[0]?.id
    }

    if (!resolvedSiteId) {
      return NextResponse.json({ error: '未找到对应的公司站点，请刷新页面后重试。' }, { status: 404 })
    }

    // 招聘投递时强制校验岗位有效期，过期或已关闭岗位禁止投递
    if (category === 'career' && jobId) {
      const job = await payload.findByID({
        collection: 'jobs',
        id: jobId,
        overrideAccess: true,
      })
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

    const created = await payload.create({
      collection: 'inquiries',
      data: {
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
        productInterest: productInterest ? String(productInterest).trim() : '',
        quantityOrBudget: quantityOrBudget ? String(quantityOrBudget).trim() : '',
        sourcePage: sourcePage ? String(sourcePage).trim() : '',
        attachmentNote: attachmentNote ? String(attachmentNote).trim() : '',
        isAnonymous: anonymousComplaint,
        message: String(message).trim(),
      } as any,
      overrideAccess: true,
    })

    return NextResponse.json(
      {
        ok: true,
        id: created.id,
        receiptNo: created.receiptNo,
        category: created.category,
      },
      { status: 201 },
    )
  } catch (err: any) {
    console.error('[API /api/inquiries] Error:', err)
    return NextResponse.json(
      { error: err?.message || '提交失败，请稍后重试。' },
      { status: 500 },
    )
  }
}
