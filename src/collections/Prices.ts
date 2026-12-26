import {quoteFields, ensureQuoteApproval} from '../lib/trust/approval'
import type { CollectionConfig, Where } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

export const Prices: CollectionConfig = {
  slug: 'prices',
  labels: {
    singular: '参考报价',
    plural: '参考报价管理',
  },
  admin: {
    group: '产品与商务',
    useAsTitle: 'gradeName',
    defaultColumns: ['gradeName', 'site', 'price', 'currency', 'validUntil', 'archived'],
    description: '发布人工挂牌与指导参考报价；超过有效期（validUntil）的报价将在前台自动归档，不再作为当期有效报价展示。',
  },
  access: {
    read: tenantScopedRead({collection: 'prices', publicFilter: (): Where => ({and: [{publicationState: {equals:'approved'}},{sourceRef: {exists:true}},{quotedAt: {less_than_equal: new Date().toISOString()}}]})}),
    create: tenantScopedCreate('prices'),
    update: tenantScopedWrite('prices'),
    delete: tenantScopedWrite('prices', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    beforeChange: [ensureQuoteApproval],
    beforeValidate: [({ data, req, originalDoc, operation }) => enforceTenantSiteHook({ data, req, originalDoc, operation })],
  },
  fields: [
    ...quoteFields,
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
          name: 'product',
          type: 'relationship',
          relationTo: 'products',
          label: '关联产品',
          admin: { width: '35%' },
        },
        {
          name: 'gradeName',
          type: 'text',
          label: '产品牌号与规格',
          required: true,
          localized: true,
          admin: { width: '30%', placeholder: 'HY-NC-UHP1 熟焦' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'price',
          type: 'number',
          label: '参考单价',
          required: true,
          admin: { width: '25%' },
        },
        {
          name: 'currency',
          type: 'select',
          label: '币种',
          required: true,
          defaultValue: 'CNY',
          admin: { width: '20%' },
          options: [
            { label: '人民币 (CNY)', value: 'CNY' },
            { label: '美元 (USD)', value: 'USD' },
          ],
        },
        {
          name: 'unit',
          type: 'text',
          label: '计价单位',
          defaultValue: '吨',
          localized: true,
          admin: { width: '20%' },
        },
        {
          name: 'tradeTerm',
          type: 'text',
          label: '价格条件（含税/交货地）',
          localized: true,
          admin: { width: '35%', placeholder: '含13%增值税 · 临邑工厂出厂价' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'quotedAt',
          type: 'date',
          label: '报价生效日期',
          required: true,
          admin: { width: '35%' },
        },
        {
          name: 'validUntil',
          type: 'date',
          label: '有效期截止日期（过期前台自动归档）',
          required: true,
          admin: { width: '35%' },
        },
        {
          name: 'archived',
          type: 'checkbox',
          label: '手动归档',
          defaultValue: false,
          admin: { width: '30%' },
        },
      ],
    },
    {
      name: 'note',
      type: 'text',
      label: '报价说明 / 备注',
      localized: true,
    },
  ],
}
