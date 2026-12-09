import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

export const Documents: CollectionConfig = {
  slug: 'documents',
  labels: {
    singular: '资料文档',
    plural: '资料下载中心',
  },
  admin: {
    group: '资料与资质',
    useAsTitle: 'title',
    defaultColumns: ['title', 'docCode', 'site', 'category', 'version', 'downloadCount'],
    description:
      '统一托管各公司 TDS 技术数据手册、MSDS 安全说明书、ESG 可持续发展报告、企业画册与合规制度文件，自动统计前台下载次数。',
  },
  access: {
    read: tenantScopedRead({ collection:'documents' }),
    create: tenantScopedCreate({ allowEditor: true }),
    update: tenantScopedWrite({ allowEditor: true }),
    delete: tenantScopedWrite({ allowEditor: false }),
  },
  hooks: {
    beforeValidate: [({ data, req, originalDoc, operation }) => enforceTenantSiteHook({ data, req, originalDoc, operation })],
  },
  fields: [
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
            { label: 'ESG 与可持续发展报告', value: 'esg' },
            { label: '企业画册与产品目录', value: 'brochure' },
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
          defaultValue: 'Rev 2026.1',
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
          defaultValue: 'PDF · 1.2 MB',
          admin: { width: '20%' },
        },
        {
          name: 'downloadCount',
          type: 'number',
          label: '累计下载次数',
          defaultValue: 0,
          admin: { width: '20%' },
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
