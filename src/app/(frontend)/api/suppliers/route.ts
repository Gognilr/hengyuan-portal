import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const {
      siteSlug,
      siteId,
      companyName,
      creditCode,
      supplyCategory,
      contactName,
      phone,
      email,
      qualifications,
    } = body || {}

    if (!companyName || !creditCode || !contactName || !phone || !qualifications) {
      return NextResponse.json(
        { error: '请完整填写企业全称、统一社会信用代码、联系人、电话与核心资质概述。' },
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
      return NextResponse.json({ error: '未找到目标公司站点。' }, { status: 404 })
    }

    const created = await payload.create({
      collection: 'suppliers',
      data: {
        receiptNo: '',
        site: resolvedSiteId,
        status: 'pending',
        companyName: String(companyName).trim(),
        creditCode: String(creditCode).trim().toUpperCase(),
        supplyCategory: supplyCategory || 'raw_material',
        contactName: String(contactName).trim(),
        phone: String(phone).trim(),
        email: email ? String(email).trim() : '',
        qualifications: String(qualifications).trim(),
        reviewNote: '已受理您的供方入库资料，招采中心将在 3 个工作日内完成初步资质核验。',
      } as any,
      overrideAccess: true,
    })

    return NextResponse.json(
      {
        ok: true,
        id: created.id,
        receiptNo: created.receiptNo,
        status: created.status,
      },
      { status: 201 },
    )
  } catch (err: any) {
    console.error('[API /api/suppliers] Error:', err)
    return NextResponse.json(
      { error: err?.message || '供方入库申请提交失败，请稍后重试。' },
      { status: 500 },
    )
  }
}
