import { validateProductFacts } from '../lib/site/industry-guards'
import { guardProductAddress, indexProductAddress, releaseProductAddress } from '../lib/site/product-claims'
import { gradeFields, supplyField } from '../fields/industry'
import { deliveryFields, guardDelivery } from '../lib/builder/delivery-guard'
import {originalApproval} from '../lib/trust/approval'
import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantVersionRead,
  tenantScopedWrite,
} from '../access/tenantAccess'
import { seoFields } from '../fields/seo'

export const Products: CollectionConfig = {
  slug: 'products',
  labels: {
    singular: '产品',
    plural: '产品与牌号中心',
  },
  admin: {
    group: '产品与商务',
    useAsTitle: 'name',
    defaultColumns: ['name', 'seriesCode', 'site', 'category', 'featured', '_status'],
    description:
      '管理各公司核心工业产品，支持多牌号技术参数对比矩阵表、应用场景、执行标准与 TDS/SDS PDF 技术手册下载。',
  },
  versions: {
    drafts: true,
    maxPerDoc: 20,
  },
  access: {
    readVersions:tenantVersionRead('products'),
    read: tenantScopedRead({ collection:'products', hasDrafts: true }),
    create: tenantScopedCreate('products'),
    update: tenantScopedWrite('products'),
    delete: tenantScopedWrite('products', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    beforeChange: [validateProductFacts, guardDelivery, guardProductAddress],
    afterChange: [indexProductAddress],
    afterDelete: [releaseProductAddress],
    beforeValidate: [({ data, req, originalDoc, operation }) => enforceTenantSiteHook({ data, req, originalDoc, operation })],
  },
  fields: [
    originalApproval('products'),
    supplyField,
    ...deliveryFields,
    {
      type: 'tabs',
      tabs: [
        {
          label: '产品档案与视觉',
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
                  admin: { width: '34%' },
                },
                {
                  name: 'category',
                  type: 'relationship',
                  relationTo: 'product-categories',
                  label: '产品分类',
                  admin: { width: '33%' },
                },
                {
                  name: 'seriesCode',
                  type: 'text',
                  label: '牌号系列编码',
                  required: true,
                  admin: { width: '33%', placeholder: 'HY-PNC / RL-C9' },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'name',
                  type: 'text',
                  label: '产品名称',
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
              name: 'subtitle',
              type: 'text',
              label: '核心定位 / 一句话卖点',
              localized: true,
            },
            {
              name: 'summary',
              type: 'textarea',
              label: '产品技术概述',
              required: true,
              localized: true,
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'image',
                  type: 'upload',
                  relationTo: 'media',
                  label: '产品高清实景图（媒体库）',
                  admin: { width: '50%' },
                },
                {
                  name: 'imageUrl',
                  type: 'text',
                  label: '产品图路径（静态资产）',
                  admin: { width: '50%', placeholder: '/images/hero-carbon-material.jpg' },
                },
              ],
            },
            {
              name: 'applications',
              type: 'array',
              label: '核心应用领域',
              fields: [
                {
                  name: 'label',
                  type: 'text',
                  label: '应用场景名称',
                  required: true,
                  localized: true,
                },
              ],
            },
            {
              name: 'highlights',
              type: 'array',
              label: '核心工艺与性能优势',
              fields: [
                {
                  name: 'title',
                  type: 'text',
                  label: '优势标题',
                  required: true,
                  localized: true,
                },
                {
                  name: 'detail',
                  type: 'textarea',
                  label: '优势详述',
                  localized: true,
                },
              ],
            },
          ],
        },
        {
          label: '多牌号技术参数对比矩阵',
          fields: [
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
                description: '新指标行请选择按牌号编码，保留原始文本。旧行按已保存的顺序兼容，不自行换序。',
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
                  label: '各牌号指标值（按牌号顺序填写）',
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
          label: 'TDS / SDS 技术资料下载',
          fields: [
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
