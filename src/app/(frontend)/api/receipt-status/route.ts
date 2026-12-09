import {withinBudget,slowDown} from '@/access/traffic'
import {readJson} from '@/access/intake'
import {verifyReceipt,privateHeaders,hiddenReceipt} from '@/access/receipt'
import {resolvePublicSite} from '@/access/publicSite'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

const INQUIRY_STATUS_LABEL: Record<string, { zh: string; en: string; step: number }> = {
  new: { zh: '待受理（已分派专员）', en: 'Received & Assigned', step: 1 },
  processing: { zh: '跟进处理中', en: 'In Progress', step: 2 },
  resolved: { zh: '已办结闭环', en: 'Resolved', step: 3 },
  archived: { zh: '已归档', en: 'Archived', step: 3 },
}

const SUPPLIER_STATUS_LABEL: Record<string, { zh: string; en: string; step: number }> = {
  pending: { zh: '待招采中心初审', en: 'Pending Initial Screening', step: 1 },
  reviewing: { zh: '资质核验与审厂评估中', en: 'Qualification & Audit Review', step: 2 },
  approved: { zh: '已准入为合格供应商', en: 'Approved Qualified Supplier', step: 3 },
  rejected: { zh: '退回补充资料', en: 'Action Required / Returned', step: 2 },
}

function phoneMatches(storedPhone: string | undefined | null, last4: string): boolean {
  if (!storedPhone) return false
  const digits = storedPhone.replace(/\D/g, '')
  const inputDigits = last4.replace(/\D/g, '')
  if (!/^\d{4}$/.test(last4)) return false
  return digits.endsWith(inputDigits)
}

export async function POST(req: Request) {
  try {
    const body=await readJson(req,2048)
    if(!body)return hiddenReceipt()
    const payload=await getPayload({config})
    const site=await resolvePublicSite(payload,{siteSlug:body.siteSlug},'selfService')
    if(!site)return hiddenReceipt()
    if(!withinBudget(site.id,'lookup'))return slowDown()
    const receiptNo=verifyReceipt(payload.secret,site.id,body.receiptNo)
    if(!receiptNo)return hiddenReceipt()
    const phoneLast4=String(body.phoneLast4||'')
    // 1. 查询供应商入库申请 (SRM-)
    if (receiptNo.startsWith('SRM-')) {
      const res = await payload.find({
        collection: 'suppliers',
        where: { and:[{receiptNo:{equals:receiptNo}},{site:{equals:site.id}}] },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      const doc = res.docs[0] as any
      if (!doc) {
        return hiddenReceipt()
      }
      if (!phoneMatches(doc.phone, phoneLast4)) {
        return hiddenReceipt()
      }
      const st = SUPPLIER_STATUS_LABEL[doc.status] || SUPPLIER_STATUS_LABEL.pending
      return NextResponse.json({
        ok: true,
        record: {
          receiptNo: doc.receiptNo.split('-').slice(0,2).join('-'),
          moduleType: 'supplier',
          typeLabelZh: '阳光供应链 · 供方入库申请',
          typeLabelEn: 'Supplier Registration',
          companySite: site.shortName || site.name,
          subject: '供方入库申请',
          statusZh: st.zh,
          statusEn: st.en,
          step: st.step,
          reply: '招采中心正在按标准流程审核您的准入资料。',
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
        },
      },{headers:privateHeaders})
    }

    // 2. 查询零代码自定义表单记录 (FM-)
    if (receiptNo.startsWith('FM-')) {
      const res = await payload.find({
        collection: 'form-submissions',
        where: { and:[{receiptNo:{equals:receiptNo}},{site:{equals:site.id}}] },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      const doc = res.docs[0] as any
      if (!doc) {
        return hiddenReceipt()
      }
      if (doc.contactPhone && !phoneMatches(doc.contactPhone, phoneLast4)) {
        return hiddenReceipt()
      }
      const st = INQUIRY_STATUS_LABEL[doc.status] || INQUIRY_STATUS_LABEL.new
      return NextResponse.json({
        ok: true,
        record: {
          receiptNo: doc.receiptNo.split('-').slice(0,2).join('-'),
          moduleType: 'form',
          typeLabelZh: '专项业务登记表单',
          typeLabelEn: 'Custom Business Form',
          companySite: site.shortName || site.name,
          subject: typeof doc.form === 'object' ? doc.form?.title : '专项登记',
          statusZh: st.zh,
          statusEn: st.en,
          step: st.step,
          reply: doc.publicReply || '您的专项登记信息已成功入库并分派相关部门。',
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
        },
      },{headers:privateHeaders})
    }

    // 3. 查询商务询价 / 廉洁投诉 / 招聘投递 (XJ- / TS- / ZP-)
    const res = await payload.find({
      collection: 'inquiries',
      where: { and:[{receiptNo:{equals:receiptNo}},{site:{equals:site.id}}] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const doc = res.docs[0] as any
    if (!doc) {
      return hiddenReceipt()
    }

    // 匿名廉洁举报允许凭唯一回执号直接查询（无需手机校验），实名线索需核验手机号后 4 位
    if (!doc.isAnonymous && !phoneMatches(doc.phone, phoneLast4)) {
      return hiddenReceipt()
    }

    const st = INQUIRY_STATUS_LABEL[doc.status] || INQUIRY_STATUS_LABEL.new
    const catMap: Record<string, { zh: string; en: string }> = {
      inquiry: { zh: '商务询价 / 申样', en: 'Commercial Inquiry' },
      complaint: { zh: doc.isAnonymous ? '匿名廉洁反舞弊举报' : '质量与合规投诉', en: 'Compliance & Quality' },
      career: { zh: '人才招聘简历投递', en: 'Career Application' },
    }
    const cat = catMap[doc.category] || catMap.inquiry

    return NextResponse.json({
      ok: true,
      record: {
        receiptNo: doc.receiptNo.split('-').slice(0,2).join('-'),
        moduleType: 'inquiry',
        typeLabelZh: cat.zh,
        typeLabelEn: cat.en,
        companySite: site.shortName || site.name,
        subject: cat.zh,
        statusZh: st.zh,
        statusEn: st.en,
        step: st.step,
        reply:
          doc.publicReply ||
          (doc.status === 'processing'
            ? '责任部门专员正在跟进处理您的事项，请保持联系方式畅通。'
            : doc.status === 'resolved'
              ? '该事项已完成处理闭环，感谢您的信任与支持。'
              : '系统已受理并分派至对应公司业务/监察专员，将在 4 个工作小时内响应。'),
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      },
    },{headers:privateHeaders})
  } catch (err) {
    console.error('[API /api/receipt-status] Error:')
    return NextResponse.json({ error: '进度查询异常，请稍后重试。' }, { status: 500 })
  }
}
