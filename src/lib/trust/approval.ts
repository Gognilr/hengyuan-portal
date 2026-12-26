import { APIError, type Field, type FieldAccess, type CollectionBeforeChangeHook } from 'payload'
import { currentAccount } from '../../access/current'
import { can, hasAction } from '../../access/policy'
import { relId } from './records'

type Approved = 'products' | 'posts' | 'documents' | 'ir-reports' | 'prices'
const publisher = (collection: Approved): FieldAccess => async ({ req, id, doc, data }) => {
  const user = await currentAccount(req)
  if (!user) return false
  const site = relId(doc?.site ?? data?.site)
  if (site) return can(user, 'publish', site, collection, id)
  if (id == null) return hasAction(user, 'publish', undefined, collection)
  const row = await req.payload.db.findOne<{ id: number; site: number }>({
    req, collection, where: { id: { equals: id } }, select: { site: true },
  })
  return !!row && can(user, 'publish', row.site, collection, id)
}
export const originalApproval = (collection: Approved): Field => ({
  name: 'originalApproval', type: 'group', label: '核准原件（发布负责人）',
  access: { create: publisher(collection), update: publisher(collection) },
  admin: { description: collection === 'documents'
    ? '核准结果由工作室按本版原件登记。请在“资料与文件版本”核对适用对象或撤回此版。'
    : '核对正式 PDF 后登记版本、签发日期、附件媒体 ID、原件 SHA-256。四项齐全且文件逐字节匹配才允许下载。撤回请清空摘要。' },
  fields: [
    { name: 'revision', type: 'text', label: '核准版本' },
    { name: 'issuedAt', type: 'date', label: '签发日期' },
    { name: 'mediaId', type: 'number', min: 1, label: '核准媒体 ID' },
    { name: 'sha256', type: 'text', label: '核准 PDF SHA-256', validate: (v: unknown) => !v || /^[a-f0-9]{64}$/i.test(String(v)) || '需要64位 SHA-256' },
  ],
})
export const quoteFields: Field[] = [
  { name: 'publicationState', type: 'select', defaultValue: 'pending', label: '报价审批', access: {create: publisher('prices'), update: publisher('prices')}, options: [{label:'待审批',value:'pending'},{label:'已核准',value:'approved'}] },
  { name: 'sourceRef', type: 'text', label: '公开来源单号（不含内部信息）' },
  { name: 'gradeCode', type: 'text', label: '固定牌号编码' },
  { name: 'unitCode', type: 'text', label: '固定计量单位（如 t）' },
]
export const ensureQuoteApproval: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const next = {...originalDoc,...data}
  if (req.user && (originalDoc?.publicationState === 'approved' || next.publicationState === 'approved')) {
    const actor = await currentAccount(req)
    const action = next.publicationState === 'approved' ? 'publish' : 'withdraw'
    if (!can(actor, action, relId(next.site), 'prices', originalDoc?.id)) {
      throw new APIError('请由本站报价发布负责人处理已核准报价。', 403)
    }
  }
  if (next.publicationState !== 'approved') return data
  if (!next.sourceRef?.trim() || !next.gradeCode?.trim() || !next.unitCode?.trim() ||
      !next.product || !next.currency || !(next.price > 0) ||
      !(Date.parse(next.validUntil) >= Date.parse(next.quotedAt))) throw new Error('核准报价必须具有来源、牌号、产品、币种、单位及有效日期')
  return data
}
