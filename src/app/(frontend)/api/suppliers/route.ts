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
    const body = await readJson(req)
    if(!body || !validTextFields(body,{siteSlug:128,contactName:120,companyName:200,phone:40,email:160,productInterest:240,quantityOrBudget:160,sourcePage:500,attachmentNote:200,message:8000,creditCode:64,qualifications:8000,supplyCategory:64,category:32})) return invalid()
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
    } = body as Record<string,any>

    if (!companyName || !creditCode || !contactName || !phone || !qualifications) {
      return NextResponse.json(
        { error: '请完整填写企业全称、统一社会信用代码、联系人、电话与核心资质概述。' },
        { status: 400 },
      )
    }

    const payload = await getPayload({ config })
    const site=await resolvePublicSite(payload,{siteSlug,siteId},'suppliers')
    const resolvedSiteId=site?.id
    if (!resolvedSiteId) {
      return NextResponse.json({ error: '未找到目标公司站点。' }, { status: 404 })
    }

    if(!withinBudget(resolvedSiteId,'intake'))return slowDown()
    const created = await saveIntake(payload, req, 'suppliers', {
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

      })

    return NextResponse.json(
      {
        ok: true,

        receiptNo: publicReceipt(payload.secret,resolvedSiteId,created.receiptNo),
        status: created.status,
      },
      { status: 201,headers:privateHeaders },
    )
  } catch (err: any) {
    console.error('[API /api/suppliers] Error:')
    return NextResponse.json(
      { error: err?.message || '供方入库申请提交失败，请稍后重试。' },
      { status: 500 },
    )
  }
}
