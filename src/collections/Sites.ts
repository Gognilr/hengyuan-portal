import { guardSite, indexSite, guardRemoval, removeIndex } from '../lib/builder/hooks'
import { siteSettings, navigationTarget } from '../fields/builderSettings'
import { issueNativePreview } from '../access/preview'
import { readableSegment } from '../lib/site/routes'
import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, platformAccess, tenantOperation,
  tenantScopedRead,
  tenantVersionRead,
  tenantScopedWrite,
} from '../access/tenantAccess'
import { seoFields } from '../fields/seo'

const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://127.0.0.1:3000'

export const Sites: CollectionConfig = {
  slug: 'sites',
  labels: {
    singular: '公司网站',
    plural: '公司网站管理',
  },
  admin: {
    group: '站点编排',
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'domain', 'theme', '_status', 'updatedAt'],
    description:
      '零代码创建与管理集团及各子公司独立官网：配置主题皮肤、一级/二级下拉导航、启用模块、页脚备案与 SEO 元数据。',
    livePreview: {
      url: async ({ data, locale, req }) => {
        const slug = data?.slug || ''
        const lang = locale?.code || 'zh'
        const token=await issueNativePreview(req, { site: slug, page: 'home', lang }, data?.id)
        return token && readableSegment(slug) ? `${appBaseUrl}/sites/${encodeURIComponent(slug)}?preview=${token}&lang=${lang}` : ''
      },
    },
  },
  versions: {
    drafts: true,
    maxPerDoc: 20,
  },
  access: {
    readVersions:tenantVersionRead('sites'),
    read: tenantScopedRead({ collection:'sites', hasDrafts: true, isSiteCollection: true }),
    create: platformAccess('site.create'),
    update: tenantScopedWrite('sites'),
    delete: platformAccess('site.lifecycle'),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    beforeValidate: [enforceTenantSiteHook],
    beforeChange: [guardSite],
    afterChange: [indexSite],
    beforeDelete: [guardRemoval('site')],
    afterDelete: [removeIndex('site')],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: '基础与主题皮肤',
          fields: [
            ...siteSettings,
            {
              type: 'row',
              fields: [
                {
                  name: 'name',
                  type: 'text',
                  label: '公司全称',
                  required: true,
                  localized: true,
                  admin: { width: '50%' },
                },
                {
                  name: 'shortName',
                  type: 'text',
                  label: '品牌简称（顶栏与角标展示）',
                  required: true,
                  localized: true,
                  admin: { width: '25%' },
                },
                {
                  name: 'slug',
                  type: 'text',
                  label: '站点标识（URL Slug）',
                  required: true,
                  unique: true,
                  admin: {
                    width: '25%',
                    description: '如 hytcl / hyshjt / sdrlxc，访问路径 /sites/[slug]',
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'domain',
                  type: 'text',
                  label: '独立绑定域名',
                  admin: { width: '40%', readOnly: true, description: '在千屿工作室的“本站域名与证书”中申请变更。' },
                },
                {
                  name: 'industrySector',
                  type: 'text',
                  label: '所属核心产业标签',
                  localized: true,
                  admin: { width: '35%', placeholder: '针状焦 · 特种石墨 · 锂电负极' },
                },
                {
                  name: 'siteStatus',
                  type: 'select',
                  label: '运营状态',
                  defaultValue: 'active',
                  admin: { width: '25%' },
                  options: [
                    { label: '正式上线', value: 'active' },
                    { label: '筹建调试中', value: 'staging' },
                    { label: '暂停访问', value: 'paused' },
                  ],
                },
              ],
            },
            {
              name: 'tagline',
              type: 'text',
              label: '品牌定位语',
              localized: true,
            },
            {
              name: 'overview',
              type: 'textarea',
              label: '平台总览页简介',
              localized: true,
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'theme',
                  type: 'select',
                  label: '大厂视觉主题皮肤',
                  required: true,
                  defaultValue: 'industrial-blue-dark',
                  admin: {
                    width: '50%',
                    description: '一键切换整站视觉体系，新建子公司可直接复用任意大厂主题皮肤',
                  },
                  options: [
                    {
                      label: '极夜工业蓝黑 · industrial-blue-dark（针状焦 / 碳材料高端重工）',
                      value: 'industrial-blue-dark',
                    },
                    {
                      label: '深海集团蓝金 · enterprise-navy（大型能源产业集团主站）',
                      value: 'enterprise-navy',
                    },
                    {
                      label: '洁净银白钴蓝 · modern-chemical（精密精细化工与特种新材）',
                      value: 'modern-chemical',
                    },
                    { label: '画册排版', value: 'editorial-gallery' },
                    { label: '精密工业暖纸', value: 'precision-carbon' },
                  ],
                },
                {
                  name: 'brandPrimary',
                  type: 'text',
                  label: '品牌主色（Hex）',
                  defaultValue: '#0052D9',
                  admin: { width: '25%' },
                },
                {
                  name: 'brandAccent',
                  type: 'text',
                  label: '品牌点缀色（Hex）',
                  defaultValue: '#B8893A',
                  admin: { width: '25%' },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'logo',
                  type: 'upload',
                  relationTo: 'media',
                  label: '企业 Logo（可选图片上传）',
                  admin: { width: '34%' },
                },
                {
                  name: 'logoMonogram',
                  defaultValue: 'HY',
                  type: 'text',
                  label: '几何徽标字母（无图时显示）',

                  admin: { width: '33%', placeholder: 'HY / RL' },
                },
                {
                  name: 'coverImageUrl',
                  type: 'text',
                  label: '门户总览封面大图路径',
                  admin: { width: '33%', placeholder: '/images/hero-carbon-night.jpg' },
                },
              ],
            },
          ],
        },
        {
          label: '导航菜单（支持二级下拉）',
          fields: [
            {
              name: 'navigation',
              type: 'array',
              label: '顶部主导航菜单',
              admin: {
                description:
                  '支持为每个一级菜单添加二级下拉子菜单。站内相对路径（如 /products、/about、/news、/careers、#inquiry）会自动拼接当前公司前缀。',
              },
              fields: [
                  ...navigationTarget(),
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'label',
                      type: 'text',
                      label: '一级菜单名称',
                      required: true,
                      localized: true,
                      admin: { width: '40%' },
                    },
                    {
                      name: 'href',
                      type: 'text',
                      label: '跳转路径',
                      required: true,
                      admin: { width: '40%', placeholder: '/products 或 /about' },
                    },
                    {
                      name: 'badge',
                      type: 'text',
                      label: '微型角标（可选）',
                      localized: true,
                      admin: { width: '20%' },
                    },
                  ],
                },
                {
                  name: 'children',
                  type: 'array',
                  label: '二级下拉菜单项',
                  fields: [
                  ...navigationTarget(),
                    {
                      type: 'row',
                      fields: [
                        {
                          name: 'label',
                          type: 'text',
                          label: '子菜单名称',
                          required: true,
                          localized: true,
                          admin: { width: '35%' },
                        },
                        {
                          name: 'href',
                          type: 'text',
                          label: '子菜单链接',
                          required: true,
                          admin: { width: '35%' },
                        },
                        {
                          name: 'description',
                          type: 'text',
                          label: '下拉简短说明',
                          localized: true,
                          admin: { width: '30%' },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: '启用模块开关',
          fields: [
            {
              name: 'enabledModules',
              type: 'group',
              label: '前台功能模块按需启停',
              admin: {
                description: '关闭对应开关后，前台导航、首页联动板块及对应模块将自动隐藏。',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'products',
                      type: 'checkbox',
                      label: '产品中心与多牌号矩阵',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'prices',
                      type: 'checkbox',
                      label: '参考报价与历史归档',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'news',
                      type: 'checkbox',
                      label: '新闻动态与信息披露',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'procurement',
                      type: 'checkbox',
                      label: '招采公告与中标公示',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'careers',
                      type: 'checkbox',
                      label: '人才招聘与在线投递',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'inquiries',
                      type: 'checkbox',
                      label: '在线询价 / 投诉线索',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'bilingual',
                      type: 'checkbox',
                      label: '中英文双语切换',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'search',
                      type: 'checkbox',
                      label: '全站实时搜索',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'downloads',
                      type: 'checkbox',
                      label: '资料下载中心（TDS/MSDS/报告）',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'certificates',
                      type: 'checkbox',
                      label: '数字化资质证书与专利库',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'footprint',
                      type: 'checkbox',
                      label: '全球/全国基地交互地图',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                    {
                      name: 'suppliers',
                      type: 'checkbox',
                      label: '阳光供应链（供方入库+廉洁举报）',
                      defaultValue: true,
                      admin: { width: '25%' },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'selfService',
                      type: 'checkbox',
                      label: '客户自助（回执进度查询+FAQ）',
                      defaultValue: true,
                      admin: { width: '33%' },
                    },
                    {
                      name: 'customForms',
                      type: 'checkbox',
                      label: '零代码自定义表单引擎',
                      defaultValue: true,
                      admin: { width: '33%' },
                    },
                    {
                      name: 'investorRelations',
                      type: 'checkbox',
                      label: '投资者关系与公司治理（按需开启）',
                      defaultValue: false,
                      admin: {
                        width: '34%',
                        description: '适合集团母公司或上市平台按需开启，关闭后前台自动隐藏',
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: '页脚与联系方式',
          fields: [
            {
              name: 'contact',
              type: 'group',
              label: '商务与总部联系信息',
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'phone',
                      type: 'text',
                      label: '商务热线',
                      admin: { width: '34%' },
                    },
                    {
                      name: 'email',
                      type: 'text',
                      label: '商务与询价邮箱',
                      admin: { width: '33%' },
                    },
                    {
                      name: 'stockOrCode',
                      type: 'text',
                      label: '企业统一信用/简称编号（可选）',
                      admin: { width: '33%' },
                    },
                  ],
                },
                {
                  name: 'address',
                  type: 'text',
                  label: '总部 / 基地地址',
                  localized: true,
                },
                {
                  name: 'workHours',
                  type: 'text',
                  label: '服务时间',
                  localized: true,
                },
              ],
            },
            {
              name: 'footer',
              type: 'group',
              label: '页脚备案与版权',
              fields: [
                {
                  name: 'copyright',
                  type: 'text',
                  label: '版权声明',
                  localized: true,
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'icp',
                      type: 'text',
                      label: '历史 ICP 记录（不公开）',
                      admin: { hidden: true },
                      access: { read: ({ req }) => !!req.user, create: () => false, update: () => false },
                    },
                    {
                      name: 'policeRecord',
                      type: 'text',
                      label: '历史公安网备记录（不公开）',
                      admin: { hidden: true },
                      access: { read: ({ req }) => !!req.user, create: () => false, update: () => false },
                    },
                  ],
                },
              ],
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
