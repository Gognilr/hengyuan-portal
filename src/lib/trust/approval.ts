import type { Field, FieldAccess, CollectionBeforeChangeHook } from 'payload'

const publisher: FieldAccess = ({ req }) => ['super_admin','site_admin'].includes(String((req.user as any)?.role))
export const originalApproval: Field = {
  name: 'originalApproval', type: 'group', label: '核准原件（发布负责人）',
  access: { create: publisher, update: publisher },
  admin: { description: '核对正式 PDF 后登记版本、签发日期、附件媒体 ID、原件 SHA-256。四项齐全且文件逐字节匹配才允许下载。撤回请清空摘要。' },
  fields: [
    { name: 'revision', type: 'text', label: '核准版本' },
    { name: 'issuedAt', type: 'date', label: '签发日期' },
    { name: 'mediaId', type: 'number', min: 1, label: '核准媒体 ID' },
    { name: 'sha256', type: 'text', label: '核准 PDF SHA-256', validate: (v: unknown) => !v || /^[a-f0-9]{64}$/i.test(String(v)) || '需要64位 SHA-256' },
  ],
}
export const quoteFields: Field[] = [
  { name: 'publicationState', type: 'select', defaultValue: 'pending', label: '报价审批', access: {create: publisher, update: publisher}, options: [{label:'待审批',value:'pending'},{label:'已核准',value:'approved'}] },
  { name: 'sourceRef', type: 'text', label: '公开来源单号（不含内部信息）' },
  { name: 'gradeCode', type: 'text', label: '固定牌号编码' },
  { name: 'unitCode', type: 'text', label: '固定计量单位（如 t）' },
]
export const ensureQuoteApproval: CollectionBeforeChangeHook = ({ data, originalDoc, req }) => {
  const next = {...originalDoc,...data}
  if (next.publicationState !== 'approved') return data
  if (!['super_admin','site_admin'].includes(String((req.user as any)?.role))) {
    return {...data, publicationState: 'pending'}
  }
  if (!next.sourceRef?.trim() || !next.gradeCode?.trim() || !next.unitCode?.trim() ||
      !next.product || !next.currency || !(next.price > 0) ||
      !(Date.parse(next.validUntil) >= Date.parse(next.quotedAt))) throw new Error('核准报价必须具有来源、牌号、产品、币种、单位及有效日期')
  return data
}
