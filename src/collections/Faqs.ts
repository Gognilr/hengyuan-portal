import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

export const Faqs: CollectionConfig = {
  slug: 'faqs',
  labels: {
    singular: '常见问题',
    plural: '技术与商务 FAQ 知识库',
  },
  admin: {
    group: '自助与扩展',
    useAsTitle: 'question',
    defaultColumns: ['question', 'site', 'category', 'sortOrder'],
    description: '沉淀产品理化指标、送样与 COA 核验、槽车/吨袋物流、阳光招采及合规高频问答，提升 B2B 客户自助服务效率。',
  },
  access: {
    read: tenantScopedRead({ collection:'faqs' }),
    create: tenantScopedCreate('faqs'),
    update: tenantScopedWrite('faqs'),
    delete: tenantScopedWrite('faqs', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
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
          admin: { width: '40%' },
        },
        {
          name: 'category',
          type: 'select',
          label: '问题分类',
          required: true,
          defaultValue: 'product',
          admin: { width: '35%' },
          options: [
            { label: '产品指标与牌号选型', value: 'product' },
            { label: '包装、物流与出口交付', value: 'logistics' },
            { label: '商务报价、送样与 COA', value: 'commercial' },
            { label: '招采准入与合规管理', value: 'procurement' },
          ],
        },
        {
          name: 'sortOrder',
          type: 'number',
          label: '排序权重',
          defaultValue: 10,
          admin: { width: '25%' },
        },
      ],
    },
    {
      name: 'question',
      type: 'text',
      label: '问题标题',
      required: true,
      localized: true,
    },
    {
      name: 'answer',
      type: 'textarea',
      label: '权威解答',
      required: true,
      localized: true,
    },
  ],
}
