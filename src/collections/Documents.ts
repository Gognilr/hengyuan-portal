import {originalApproval} from '../lib/trust/approval'
import type { CollectionConfig } from 'payload'
import { tenantOperation, tenantScopedRead } from '../access/tenantAccess'
import { documentProjection, publicDocumentFilter } from '../lib/trust/document-policy'

const editorial = tenantScopedRead({ collection:'documents' })

export const Documents: CollectionConfig = {
  slug: 'documents',
  labels: {
    singular: '资料文档',
    plural: '资料下载中心',
  },
  admin: {
    group: '资料与资质',
    useAsTitle: 'title',
    defaultColumns: ['title', 'docCode', 'version', 'languageTag', 'site', 'publicationState'],
    description: '在千屿工作室的“资料与文件版本”登记、核准或撤回。已发布版次的原件与适用对象不能覆盖。',
  },
  access: {
    read: args => {
      const { req } = args
      if (req.user) return editorial(args)
      // A populated relationship or an arbitrary REST query must never
      // reveal file IDs, editorial evidence or the unfiltered approval.
      if (req.context.documentProjection !== documentProjection.documentProjection ||
          !req.context.publicSiteScope || (req.locale !== 'zh' && req.locale !== 'en')) return false
      return tenantScopedRead({ collection:'documents', publicFilter:publicDocumentFilter(req.locale) })(args)
    },
    create: () => false, update: () => false, delete: () => false,
  },
  hooks: {
    beforeOperation: [tenantOperation],
  },
  fields: [
    originalApproval('documents'),
    { name:'publicationState', type:'select', label:'登记状态', options:['pending','approved','withdrawn'] },
    { name:'accessMode', type:'select', label:'原件用途', options:['internal','description','download'] },
    { name:'revision', type:'number', min:1, label:'登记修订号' },
    { name:'previousId', type:'number', min:1, label:'来源记录' },
    { name:'sourceRef', type:'text', label:'签发依据' },
    { name:'license', type:'text', label:'许可及适用依据' },
    { name:'issuedAt', type:'date', label:'签发日期' },
    { name:'expiresAt', type:'date', label:'许可失效时间' },
    { name:'withdrawnAt', type:'date', label:'撤回时间' },
    { name:'fileDigest', type:'text', label:'登记文件 SHA-256' },
    { name:'applicability', type:'json', label:'适用产品和形态' },
    {
      type: 'row',
      fields: [
        {
          name: 'site',
          type: 'relationship',
          relationTo: 'sites',
          label: '所属公司站点',
          required: true,
          admin: { width: '35%' },
        },
        {
          name: 'category',
          type: 'select',
          label: '资料分类',
          required: true,
          defaultValue: 'tds',
          admin: { width: '30%' },
          options: [
            { label: '产品技术手册（TDS）', value: 'tds' },
            { label: '化学品安全说明书（MSDS/SDS）', value: 'msds' },
            { label: '批次证明', value: 'batch' },
            { label: 'ESG 与可持续发展报告', value: 'esg' },
            { label: '企业画册与产品目录', value: 'brochure' },
            { label: '已核准期刊', value: 'journal' },
            { label: '合规政策与招采制度', value: 'compliance' },
          ],
        },
        {
          name: 'docCode',
          type: 'text',
          label: '文档编号',
          required: true,
          admin: { width: '20%', placeholder: 'DOC-HYTC-001' },
        },
        {
          name: 'version',
          type: 'text',
          label: '版本',

          admin: { width: '15%' },
        },
      ],
    },
    {
      name: 'title',
      type: 'text',
      label: '资料名称',
      required: true,
      localized: true,
    },
    {
      name: 'summary',
      type: 'textarea',
      label: '内容摘要说明',
      localized: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'file',
          type: 'upload',
          relationTo: 'media',
          label: '上传 PDF 文件（可选）',
          admin: { width: '40%' },
        },
        {
          name: 'languageTag',
          type: 'select',
          label: '文档语言版本',
          defaultValue: 'zh-en',
          admin: { width: '20%' },
          options: [
            { label: '中英双语版', value: 'zh-en' },
            { label: '简体中文版', value: 'zh' },
            { label: 'English', value: 'en' },
          ],
        },
        {
          name: 'fileSizeLabel',
          type: 'text',
          label: '文件大小标注',

          admin: { width: '20%' },
        },
        {
          name: 'downloadCount',
          type: 'number',
          label: '旧版历史计数（非实时下载统计）',
          admin: { readOnly: true },
          defaultValue: 0,
        },
      ],
    },
    {
      name: 'publishedAt',
      type: 'date',
      label: '发布日期',
    },
  ],
}
