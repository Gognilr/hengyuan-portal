import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params
    const body = await req.json()
    const { siteSlug, values = {} } = body || {}

    const payload = await getPayload({ config })

    const siteRes = await payload.find({
      collection: 'sites',
      where: { slug: { equals: siteSlug } },
      limit: 1,
      overrideAccess: true,
    })
    const site = siteRes.docs[0]
    if (!site) {
      return NextResponse.json({ error: '未找到所属公司站点。' }, { status: 404 })
    }

    const formRes = await payload.find({
      collection: 'custom-forms',
      where: {
        and: [
          { site: { equals: site.id } },
          { slug: { equals: slug } },
          { active: { equals: true } },
        ],
      },
      limit: 1,
      overrideAccess: true,
    })
    const formDef = formRes.docs[0] as any
    if (!formDef) {
      return NextResponse.json({ error: '该自定义表单不存在或已关闭。' }, { status: 404 })
    }

    // 校验必填字段
    for (const f of formDef.fields || []) {
      if (f.required && !String(values[f.name] || '').trim()) {
        return NextResponse.json({ error: `请填写必填项：${f.label}` }, { status: 400 })
      }
    }

    // 提取手机号便于后续凭回执号自助查询
    const phoneKey = (formDef.fields || []).find(
      (f: any) => f.fieldType === 'tel' || /phone|tel|mobile/i.test(f.name),
    )?.name
    const contactPhone = phoneKey ? String(values[phoneKey] || '').trim() : ''

    const created = await payload.create({
      collection: 'form-submissions',
      data: {
        receiptNo: '',
        site: site.id,
        form: formDef.id,
        status: 'new',
        contactPhone,
        submissionData: values,
        publicReply: formDef.successMessage || '您的登记已受理，相关专员将尽快跟进。',
      } as any,
      overrideAccess: true,
    })

    return NextResponse.json(
      {
        ok: true,
        receiptNo: created.receiptNo,
        message: formDef.successMessage || '提交成功！',
      },
      { status: 201 },
    )
  } catch (err: any) {
    console.error('[API /api/custom-forms/submit] Error:', err)
    return NextResponse.json({ error: err?.message || '表单提交失败。' }, { status: 500 })
  }
}
