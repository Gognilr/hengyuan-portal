import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

export const ProductCategories: CollectionConfig = {
  slug: 'product-categories',
  labels: {
    singular: '产品分类',
    plural: '产品分类',
  },
  admin: {
    group: '产品与商务',
    useAsTitle: 'name',
    defaultColumns: ['name', 'code', 'site', 'sortOrder', 'updatedAt'],
    description: '按公司维护产品大类，用于前台产品中心分类筛选与导航组织。',
  },
  access: {
    read: tenantScopedRead({ collection:'product-categories' }),
    create: tenantScopedCreate('product-categories'),
    update: tenantScopedWrite('product-categories'),
    delete: tenantScopedWrite('product-categories', true),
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
          name: 'name',
          type: 'text',
          label: '分类名称',
          required: true,
          localized: true,
          admin: { width: '35%' },
        },
        {
          name: 'slug',
          type: 'text',
          label: '分类标识（Slug）',
          required: true,
          admin: { width: '15%' },
        },
        {
          name: 'sortOrder',
          type: 'number',
          label: '排序权重',
          defaultValue: 10,
          admin: { width: '15%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'code',
          type: 'text',
          label: '分类编码（如 CAT-01）',
          admin: { width: '30%' },
        },
        {
          name: 'imageUrl',
          type: 'text',
          label: '分类配图路径',
          admin: { width: '70%', placeholder: '/images/hero-carbon-material.jpg' },
        },
      ],
    },
    {
      name: 'description',
      type: 'textarea',
      label: '分类说明',
      localized: true,
    },
  ],
}
