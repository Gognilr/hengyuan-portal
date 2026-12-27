import {quoteFields, ensureQuoteApproval} from '../lib/trust/approval'
import { quoteProjection } from '../lib/trust/quotes'
import { protectMarketChange, protectMarketDelete } from '../lib/builder/market-guard'
import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

const editorial = tenantScopedRead({collection:'prices'})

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
    description: '请在工作室按产品、形态与计价条件核准报价。到期即离开当期，仅明确核准的历史仍可查询。',
  },
  access: {
    read: args => {
      const {req} = args
      if (req.user) return editorial(args)
      // Product/version checks must precede any disclosure, including direct
      // REST reads by ID or populated relationships on an unrelated page.
      if (req.context.quoteProjection !== quoteProjection.quoteProjection || !req.context.publicSiteScope ||
          (req.locale !== 'zh' && req.locale !== 'en')) return false
      const now = new Date().toISOString()
      return tenantScopedRead({collection:'prices',publicFilter:{and:[
        {publicationState:{equals:'approved'}},{sourceRef:{exists:true}},{productRevision:{exists:true}},
        {quotedAt:{less_than_equal:now}},
        {or:[{and:[{archived:{equals:false}},{validUntil:{greater_than:now}}]},{historyPublic:{equals:true}}]},
      ]}})(args)
    },
    create: tenantScopedCreate('prices'),
    update: tenantScopedWrite('prices'),
    delete: tenantScopedWrite('prices', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    beforeChange: [protectMarketChange,ensureQuoteApproval],
    beforeDelete: [protectMarketDelete],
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
          label: '原价格条件（历史只读）',
          localized: true,
          admin: { width: '35%', readOnly:true },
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
