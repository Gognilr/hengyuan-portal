import {originalApproval} from '../lib/trust/approval'
import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedWrite,
} from '../access/tenantAccess'
import { bulletinRead, maskBulletin } from '../access/bulletins'
import { protectMarketChange, protectMarketDelete } from '../lib/builder/market-guard'

export const IrReports: CollectionConfig = {
  slug: 'ir-reports',
  labels: {
    singular: '治理与财报公告',
    plural: '投资者关系与公司治理',
  },
  admin: {
    group: '供应链与治理',
    useAsTitle: 'title',
    defaultColumns: ['title', 'reportCode', 'site', 'category', 'publishedAt'],
    description:
      '按站点模块开关启用（默认对恒源石化/马来西亚上市 HRC 开启，非上市子公司可关闭）：管理定期报告、公司治理制度与资本市场重大公告。',
  },
  access: {
    read: bulletinRead('ir-reports'),
    create: tenantScopedCreate('ir-reports'),
    update: tenantScopedWrite('ir-reports'),
    delete: tenantScopedWrite('ir-reports', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    beforeChange: [protectMarketChange],
    beforeDelete: [protectMarketDelete],
    afterRead: [maskBulletin],
    beforeValidate: [({ data, req, originalDoc, operation }) => enforceTenantSiteHook({ data, req, originalDoc, operation })],
  },
  fields: [
    { name:'bulletin',type:'json',label:'核准公开范围与更正关系',admin:{readOnly:true} },
    originalApproval('ir-reports'),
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
          label: '披露类型',
          required: true,
          defaultValue: 'periodic',
          admin: { width: '30%' },
          options: [
            { label: '定期报告（年报 / 半年报）', value: 'periodic' },
            { label: '公司治理与董事会制度', value: 'governance' },
            { label: '海外上市平台 HRC 重大公告', value: 'hrc_filing' },
            { label: 'ESG 与社会责任报告', value: 'esg' },
          ],
        },
        {
          name: 'reportCode',
          type: 'text',
          label: '公告 / 报告编号',
          required: true,
          admin: { width: '20%', placeholder: 'IR-2026-AR01' },
        },
        {
          name: 'publishedAt',
          type: 'date',
          label: '发布日期',
          required: true,
          admin: { width: '15%' },
        },
      ],
    },
    {
      name: 'title',
      type: 'text',
      label: '报告 / 制度标题',
      required: true,
      localized: true,
    },
    {
      name: 'summary',
      type: 'textarea',
      label: '核心摘要',
      localized: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'exchangeTag',
          type: 'text',
          label: '关联资本平台标识',
          admin: { width: '40%', placeholder: 'Bursa Malaysia: HENGYUAN (4324)' },
        },
        {
          name: 'file',
          type: 'upload',
          relationTo: 'media',
          label: '上传正式 PDF（可选）',
          admin: { width: '60%' },
        },
      ],
    },
  ],
}
