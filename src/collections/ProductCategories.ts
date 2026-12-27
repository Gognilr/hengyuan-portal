import type { CollectionConfig } from 'payload'
import { categoryImpact, guardCatalogCategory, guardCategoryRemoval } from '../lib/site/catalog-guards'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

export const ProductCategories: CollectionConfig = {
  slug: 'product-categories',
  labels: {
    singular: '目录分类',
    plural: '分类与筛选',
  },
  admin: {
    group: '产品与商务',
    useAsTitle: 'name',
    defaultColumns: ['name', 'parentId', 'site', 'sortOrder', 'slug'],
    description: '按站点整理产品与服务。移动分类时，原有档案和下级分类保持关联。',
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
    beforeChange: [guardCatalogCategory],
    beforeDelete: [guardCategoryRemoval],
  },
  fields: [
    {
      name: 'impact',
      type: 'textarea',
      virtual: true,
      label: '调整前的直接影响',
      access: { create: () => false, update: () => false, read: ({ req }) => !!req.user },
      hooks: { afterRead: [categoryImpact] },
      admin: {
        readOnly: true, disableBulkEdit: true, disableListColumn: true, disableListFilter: true,
        condition: data => !!data?.impact,
        description: '合并前请先调整关联和下级分类。仍有引用时不能删除。',
      },
    },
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
          label: '分类标识',
          required: true,
          admin: { width: '15%', description: '新建时请避开保留值 all。移动分类时保留原标识。' },
        },
        {
          name: 'sortOrder',
          type: 'number',
          label: '排序',
          defaultValue: 10,
          admin: { width: '15%' },
        },
      ],
    },
    {
      name: 'parentId',
      type: 'relationship',
      relationTo: 'product-categories',
      maxDepth: 0,
      label: '上级分类',
      filterOptions: ({ data, id }) => {
        const site = data?.site?.id ?? data?.site
        if (!site) return false
        return { site: { equals: site }, ...(id != null && { id: { not_equals: id } }) }
      },
      admin: { description: '选择本站的上级分类。留空即为一级分类。' },
    },
    {
      name: 'aliases',
      type: 'textarea',
      label: '检索别名',
      localized: true,
      admin: { description: '多个别名用逗号或换行分隔。' },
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
