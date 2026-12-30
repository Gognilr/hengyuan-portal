import { validateProductFacts } from '../lib/site/industry-guards'
import { guardCatalogEntry, selectedImageRevision } from '../lib/site/catalog-guards'
import { validateProductSummary } from '../lib/site/product-display'
import { guardProductAddress, indexProductAddress, releaseProductAddress } from '../lib/site/product-claims'
import { gradeFields, supplyField } from '../fields/industry'
import { deliveryFields, guardDelivery } from '../lib/builder/delivery-guard'
import { guardTechnical, technicalField } from '../lib/builder/technical-guard'
import {originalApproval} from '../lib/trust/approval'
import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedRead,
  tenantVersionRead,
  tenantScopedWrite,
} from '../access/tenantAccess'
import { seoFields } from '../fields/seo'
import { productCreateAccess, productSiteDefault, productSiteOptions, productUpdateAccess } from './product-admin'
import { productList, productListQuery } from './product-list'

const forProducts = (data: { entryKind?: unknown }) => data?.entryKind !== 'service'

export const Products: CollectionConfig = {
  slug: 'products',
  labels: {
    singular: '产品或服务',
    plural: '产品与服务档案',
  },
  admin: {
    group: '产品与商务',
    useAsTitle: 'name',
    formatDocURL: ({ defaultURL, req }) => req.pathname === productList
      ? defaultURL + '?' + productListQuery(req.searchParams, req.locale ?? 'zh')
      : defaultURL,
    components: {
      views: { list: { Component: './components/admin/ProductList#ProductList' } },
      edit: { beforeDocumentControls: ['./components/admin/ProductList#ProductListReturn'] },
    },
    defaultColumns: ['name', 'entryKind', 'site', 'category', 'catalogueOrder', 'featured', 'featuredOrder', '_status'],
    description: '选择所属站点和分类，维护名称、简介、用途与展示图。服务无需填写产品规格。',
  },
  versions: {
    drafts: true,
    maxPerDoc: 20,
  },
  access: {
    readVersions:tenantVersionRead('products'),
    read: tenantScopedRead({ collection:'products', hasDrafts: true }),
    create: productCreateAccess,
    update: productUpdateAccess,
    delete: tenantScopedWrite('products', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    beforeChange: [guardCatalogEntry, validateProductFacts, guardTechnical, guardDelivery, guardProductAddress],
    afterChange: [indexProductAddress],
    afterDelete: [releaseProductAddress],
    beforeValidate: [({ data, req, originalDoc, operation }) => enforceTenantSiteHook({ data, req, originalDoc, operation })],
  },
  fields: [
    {
      name: 'entryKind',
      type: 'select',
      label: '档案类型',
      options: [{ label: '产品', value: 'product' }, { label: '服务', value: 'service' }],
      admin: { description: '未选择时按产品处理。切换类型保留已登记的产品资料。' },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: '基本资料',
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
                  defaultValue: productSiteDefault,
                  filterOptions: productSiteOptions,
                  admin: { width: '34%' },
                },
                {
                  name: 'category',
                  type: 'relationship',
                  relationTo: 'product-categories',
                  label: '目录分类',
                  filterOptions: ({ data }) => {
                    const site = data?.site?.id ?? data?.site
                    return site ? { site: { equals: site } } : false
                  },
                  admin: { width: '33%' },
                },
                {
                  name: 'seriesCode',
                  type: 'text',
                  label: '系列编码',
                  admin: { width: '33%', condition: forProducts },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'name',
                  type: 'text',
                  label: '名称',
                  required: true,
                  localized: true,
                  admin: { width: '45%' },
                },
                {
                  name: 'slug',
                  type: 'text',
                  label: 'URL 标识（Slug）',
                  required: true,
                  admin: {
                    width: '35%',
                    description: '新标识限 1 至 48 位小写字母、数字和单个连接短横线。已有地址请保留原文。',
                  },
                },
                {
                  name: 'featured',
                  type: 'checkbox',
                  label: '首页精选展示',
                  defaultValue: true,
                  admin: { width: '20%' },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'catalogueOrder',
                  label: '目录顺序',
                  type: 'number',
                  min: 0,
                  admin: { width: '33%', step: 1, description: '数字小的排在前面。留空排在已编号的档案之后。' },
                },
                {
                  name: 'featuredOrder',
                  label: '首页精选顺序',
                  type: 'number',
                  min: 0,
                  admin: { width: '33%', step: 1, condition: data => !!data?.featured,
                    description: '数字小的优先展示。同序或留空时沿用目录顺序。' },
                },
                {
                  name: 'cataloguePhotoOnly',
                  type: 'checkbox',
                  label: '原目录仅有名称与图片',
                  admin: { width: '34%', condition: forProducts,
                    description: '仅适用于产品。可不填简介，发布时须选择本站有效的展示图。' },
                },
              ],
            },
            {
              name: 'subtitle',
              type: 'text',
              label: '一句话介绍',
              localized: true,
            },
            {
              name: 'summary',
              type: 'textarea',
              label: '简介',
              validate: (value, { data }) => validateProductSummary(value, data),
              admin: { description: '普通产品和服务发布时必填。' },
              localized: true,
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'image',
                  type: 'upload',
                  relationTo: 'media',
                  label: '展示图',
                  admin: { width: '50%', description: '请选择本站已授权图片。图片失效后只展示文字。' },
                },
                {
                  name: 'imageUrl',
                  type: 'text',
                  label: '原有静态图路径',
                  admin: { width: '50%', readOnly: true, condition: data => !!data?.imageUrl },
                },
              ],
            },
            {
              name: 'imageRevision', type: 'number', label: '图片授权版本', min: 1,
              hooks: { beforeValidate: [selectedImageRevision] },
              admin: { hidden: true, readOnly: true },
            },
            {
              type: 'collapsible',
              label: '图片取景',
              admin: { condition: data => !!data?.image, initCollapsed: true },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'focalX', type: 'number', label: '左右焦点（0 左至 1 右）', min: 0, max: 1, admin: { step: 0.01 } },
                    { name: 'focalY', type: 'number', label: '上下焦点（0 上至 1 下）', min: 0, max: 1, admin: { step: 0.01 } },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'mobileFocalX', type: 'number', label: '手机左右焦点（留空沿用）', min: 0, max: 1, admin: { step: 0.01 } },
                    { name: 'mobileFocalY', type: 'number', label: '手机上下焦点（留空沿用）', min: 0, max: 1, admin: { step: 0.01 } },
                  ],
                },
              ],
            },
            {
              name: 'applications',
              type: 'array',
              label: '用途',
              fields: [
                {
                  name: 'label',
                  type: 'text',
                  label: '用途名称',
                  required: true,
                  localized: true,
                },
              ],
            },
            {
              name: 'highlights',
              type: 'array',
              label: '特点',
              fields: [
                {
                  name: 'title',
                  type: 'text',
                  label: '标题',
                  required: true,
                  localized: true,
                },
                {
                  name: 'detail',
                  type: 'textarea',
                  label: '说明',
                  localized: true,
                },
              ],
            },
          ],
        },
        {
          label: '产品规格与技术指标',
          admin: { condition: forProducts },
          fields: [
            technicalField,
            {
              name: 'standardCode',
              type: 'text',
              label: '执行标准号',
              localized: true,
              admin: { placeholder: 'GB/T 37308-2019 / Q/HYTC 001-2025' },
            },
            {
              name: 'grades',
              type: 'array',
              label: '对比牌号列表（表头列）',
              admin: {
                description: '按顺序列出本产品下可供对比与询价的多个牌号，例如 HY-NC-UHP1、HY-NC-UHP2。',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'gradeCode',
                      type: 'text',
                      label: '牌号代码',
                      required: true,
                      admin: { width: '35%' },
                    },
                    {
                      name: 'gradeTag',
                      type: 'text',
                      label: '定位标签（如 超高功率/快充负极）',
                      localized: true,
                      admin: { width: '65%' },
                    },
                  ],
                },
              ],
            },
            {
              name: 'specMatrix',
              type: 'array',
              label: '技术指标对比行',
              admin: {
                description: '此处保留原有牌号指标。按用途、方法版本维护与导表核差，请在工作室打开“用途、牌号与技术指标”。历史顺序值只读。',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'indicator',
                      type: 'text',
                      label: '检测项目 / 指标',
                      required: true,
                      localized: true,
                      admin: { width: '35%' },
                    },
                    {
                      name: 'unit',
                      type: 'text',
                      label: '单位',
                      admin: { width: '20%', placeholder: '% / g/cm³ / 10⁻⁶/℃' },
                    },
                    {
                      name: 'method',
                      type: 'text',
                      label: '测试方法 / 标准',
                      admin: { width: '45%', placeholder: 'GB/T 24525 / ASTM D4294' },
                    },
                  ],
                },
                ...gradeFields,
                {
                  name: 'gradeValues',
                  type: 'array',
                  label: '原始顺序值（列序未证，只读）',
                  admin: { readOnly: true, condition: (_, row) => !!row?.gradeValues?.length },
                  fields: [
                    {
                      name: 'value',
                      type: 'text',
                      label: '指标数值',
                      required: true,
                    },
                  ],
                },
              ],
            },
            {
              name: 'packaging',
              type: 'textarea',
              label: '包装、交付与储运规范',
              localized: true,
            },
          ],
        },
        {
          label: '物质与交付',
          admin: { condition: forProducts },
          fields: [supplyField, ...deliveryFields],
        },
        {
          label: '技术资料下载',
          admin: { condition: forProducts },
          fields: [
            originalApproval('products'),
            {
              type: 'row',
              fields: [
                {
                  name: 'tdsTitle',
                  type: 'text',
                  label: '技术说明书名称',
                  localized: true,
                  admin: { width: '50%', placeholder: '油系针状焦 TDS 技术数据手册（2026 版）' },
                },
                {
                  name: 'tdsVersion',
                  type: 'text',
                  label: '版本号',

                  admin: { width: '25%' },
                },
                {
                  name: 'sdsAvailable',
                  type: 'checkbox',
                  label: '提供 MSDS 安全说明书',
                  defaultValue: true,
                  admin: { width: '25%' },
                },
              ],
            },
            {
              name: 'tdsFile',
              type: 'upload',
              relationTo: 'media',
              label: '上传正式 PDF 手册（仅允许核准原件）',
            },
          ],
        },
        {
          label: 'SEO 元数据',
          fields: [seoFields],
        },
      ],
    },
  ],
}
