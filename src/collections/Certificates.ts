import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

export const Certificates: CollectionConfig = {
  slug: 'certificates',
  labels: {
    singular: '资质与专利',
    plural: '资质证书与专利库',
  },
  admin: {
    group: '资料与资质',
    useAsTitle: 'title',
    defaultColumns: ['title', 'certCode', 'site', 'category', 'validUntil', 'hideWhenExpired'],
    description:
      '集中管理 ISO/IATF/CNAS 体系认证、危化生产许可、发明专利与 500 强荣誉；支持证书编号检索与有效期到期自动预警/隐藏。',
  },
  access: {
    read: tenantScopedRead({ collection:'certificates' }),
    create: tenantScopedCreate('certificates'),
    update: tenantScopedWrite('certificates'),
    delete: tenantScopedWrite('certificates', true),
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
          admin: { width: '35%' },
        },
        {
          name: 'category',
          type: 'select',
          label: '资质类别',
          required: true,
          defaultValue: 'system',
          admin: { width: '30%' },
          options: [
            { label: '国际/国家体系认证（ISO/IATF/CNAS）', value: 'system' },
            { label: '安全生产与行政许可', value: 'license' },
            { label: '核心发明与工艺专利', value: 'patent' },
            { label: '国家级/省级权威荣誉', value: 'honor' },
          ],
        },
        {
          name: 'certCode',
          type: 'text',
          label: '证书 / 专利编号',
          required: true,
          admin: { width: '35%', placeholder: 'ISO 9001:2015 / ZL202310...' },
        },
      ],
    },
    {
      name: 'title',
      type: 'text',
      label: '资质 / 证书 / 专利名称',
      required: true,
      localized: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'issuer',
          type: 'text',
          label: '颁发 / 认证机构',
          required: true,
          localized: true,
          admin: { width: '50%' },
        },
        {
          name: 'issuedAt',
          type: 'date',
          label: '发证日期',
          admin: { width: '25%' },
        },
        {
          name: 'validUntil',
          type: 'date',
          label: '有效期至（留空表示长期有效）',
          admin: { width: '25%' },
        },
      ],
    },
    {
      name: 'scope',
      type: 'textarea',
      label: '认证范围 / 专利核心说明',
      localized: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'hideWhenExpired',
          type: 'checkbox',
          label: '过期后自动在前台隐藏（防止合规风险）',
          defaultValue: true,
          admin: { width: '50%' },
        },
        {
          name: 'sortOrder',
          type: 'number',
          label: '排序权重',
          defaultValue: 10,
          admin: { width: '50%' },
        },
      ],
    },
  ],
}
