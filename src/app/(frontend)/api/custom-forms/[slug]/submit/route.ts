import {withinBudget,slowDown} from '@/access/traffic'
import {saveIntake} from '@/access/saveIntake'
import {readJson,invalid} from '@/access/intake'
import {publicReceipt,privateHeaders} from '@/access/receipt'
import {resolvePublicSite} from '@/access/publicSite'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params
    const body = await readJson(req)
    if(!body || !body.values || typeof body.values!=='object' || Array.isArray(body.values))return invalid()
    const { siteSlug, values = {} } = body as {siteSlug:string;values:Record<string,unknown>}

    const payload = await getPayload({ config })

    const site=await resolvePublicSite(payload,{siteSlug},'customForms')
    if (!site) {
      return NextResponse.json({ error: '未找到所属公司站点。' }, { status: 404 })
    }

    if(!withinBudget(site.id,'intake'))return slowDown()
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
      overrideAccess: false,
    })
    const formDef = formRes.docs[0] as any
    if (!formDef) {
      return NextResponse.json({ error: '该自定义表单不存在或已关闭。' }, { status: 404 })
    }

    const allowed=new Set((formDef.fields||[]).map((f:any)=>f.name))
    if(Object.entries(values).some(([k,v])=>!allowed.has(k)||typeof v!=='string'||v.length>4000))return invalid()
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

    const created = await saveIntake(payload, req, 'form-submissions', {
        receiptNo: '',
        site: site.id,
        form: formDef.id,
        status: 'new',
        contactPhone,
        submissionData: values,
        publicReply: formDef.successMessage || '您的登记已受理，相关专员将尽快跟进。',
      })

    return NextResponse.json(
      {
        ok: true,
        receiptNo: publicReceipt(payload.secret,site.id,created.receiptNo),
        message: formDef.successMessage || '提交成功！',
      },
      { status: 201,headers:privateHeaders },
    )
  } catch (err: any) {
    console.error('[API /api/custom-forms/submit] Error:')
    return NextResponse.json({ error: '表单提交失败。' }, { status: 500 })
  }
}
