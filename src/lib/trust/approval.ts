import { APIError, type Field, type FieldAccess, type CollectionBeforeChangeHook } from 'payload'
import { currentAccount } from '../../access/current'
import { can, hasAction } from '../../access/policy'
import { relId } from './records'
import { quoteConflict, quoteIssue, quoteTargetIssue } from './quotes'
import { quoteProducts } from './quote-products'

type Approved = 'products' | 'posts' | 'documents' | 'ir-reports' | 'prices'
const publisher = (collection: Approved): FieldAccess => async ({ req, id, doc, data }) => {
  const user = await currentAccount(req)
  if (!user) return false
  const action = collection === 'prices' && id != null && data?.publicationState === 'pending' ? 'withdraw' : 'publish'
  const site = relId(doc?.site ?? data?.site)
  if (site) return can(user, action, site, collection, id)
  if (id == null) return hasAction(user, 'publish', undefined, collection)
  const row = await req.payload.db.findOne<{ id: number; site: number }>({
    req, collection, where: { id: { equals: id } }, select: { site: true },
  })
  return !!row && can(user, action, row.site, collection, id)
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
  { name: 'publicationState', type: 'select', defaultValue: 'pending', label: '报价审批', admin:{readOnly:true},
    access:{create:publisher('prices'),update:publisher('prices')},options: [{label:'待审批',value:'pending'},{label:'已核准',value:'approved'}] },
  { name: 'sourceRef', type: 'text', label: '公开来源单号（不含内部信息）' },
  { name: 'productRevision', type:'text', label:'核准产品版本',admin:{readOnly:true} },
  { name: 'formKey', type:'text', label:'交付形态标识' },
  { name: 'gradeCode', type: 'text', label: '商业牌号或规格编码' },
  { name: 'unitCode', type: 'text', label: '固定计量单位（如 t）' },
  { name: 'quoteKind', type:'text', label:'报价种类' },
  { name: 'taxBasis', type:'text', label:'税费口径' },
  { name: 'deliveryPlace', type:'text', label:'交付地' },
  { name: 'deliveryTerm', type:'text', label:'交付条件' },
  { name: 'historyPublic', type:'checkbox', label:'核准到期后公开历史',defaultValue:false },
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
  const issue = quoteIssue(next)
  if (issue) throw new APIError(issue,422)
  if (next.archived || Date.parse(next.validUntil) <= Date.now() || Date.parse(next.quotedAt) > Date.now()) {
    throw new APIError('尚未生效、已归档或已到期的报价无法直接公开。',409)
  }
  const site = Number(relId(next.site)), product = Number(relId(next.product))
  const target = (await quoteProducts(req.payload,site,[product],'zh',req)).get(product)
  const targetIssue = quoteTargetIssue(next,target)
  if (targetIssue) throw new APIError(targetIssue,409)
  // Use the write transaction and all approvals on this product, even when
  // the actor can see only this record or history is not publicly accessible.
  const {docs} = await req.payload.db.find<Record<string,unknown>>({req,collection:'prices',pagination:false,limit:0,
    where:{and:[{site:{equals:site}},{product:{equals:product}},{publicationState:{equals:'approved'}}]},
    select:{site:true,product:true,productRevision:true,formKey:true,gradeCode:true,currency:true,unitCode:true,taxBasis:true,
      deliveryPlace:true,deliveryTerm:true,quoteKind:true,quotedAt:true,validUntil:true,sourceRef:true,archived:true}})
  if (docs.some(row=>String(row.id)!==String(originalDoc?.id) && quoteConflict(row,next))) {
    throw new APIError('报价来源重复、时段重叠或旧记录口径待核，请先处理冲突。',409)
  }
  return data
}
