import { industryPageFields } from '../fields/industry'
import { guardPage, indexPage, guardRemoval, removeIndex } from '../lib/builder/hooks'
import { builderBlocks } from '../fields/builderBlocks'
import { pageSettings } from '../fields/builderSettings'
import { issueNativePreview } from '../access/preview'
import { encodeRouteSlug, pageRouteEnabled, readableSegment } from '../lib/site/routes'
import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantVersionRead,
  tenantScopedWrite,
} from '../access/tenantAccess'
import { pageBlocks } from '../fields/pageBlocks'
import { seoFields } from '../fields/seo'

const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://127.0.0.1:3000'

export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: {
    singular: '页面',
    plural: '页面与区块编排',
  },
  admin: {
    group: '站点编排',
    useAsTitle: 'title',
    defaultColumns: ['title', 'site', 'slug', 'isHome', '_status', 'updatedAt'],
    description:
      '支持为每家公司自由创建首页、关于我们、研发创新、ESG 可持续发展、联系我们及各类专题页，拖拽大厂级区块积木实时预览。',
    livePreview: {
      url: async ({ data, locale, req }) => {
        const siteId= typeof data?.site==='object' ? data.site?.id : data?.site
        if(!siteId || !req.user) return ''
        const site=await req.payload.findByID({req,collection:'sites',id:siteId,user:req.user,overrideAccess:false,depth:0,draft:true})
        const siteSlug=site.slug
        const lang = locale?.code || 'zh'
        const isHome = Boolean(data?.isHome) || data?.slug === 'home'
        const page = isHome ? 'home' : data?.slug
        if (!readableSegment(siteSlug) || !pageRouteEnabled(site,page,isHome)) return ''
        const pagePath = isHome ? '' : '/' + encodeRouteSlug(page)
        const token=await issueNativePreview(req, { site: siteSlug, page, lang }, siteId, data?.id)
        return token ? `${appBaseUrl}/sites/${encodeURIComponent(siteSlug)}${pagePath}?preview=${token}&lang=${lang}` : ''
      },
    },
  },
  versions: {
    drafts: true,
    maxPerDoc: 20,
  },
  access: {
    readVersions:tenantVersionRead('pages'),
    read: tenantScopedRead({ collection:'pages', hasDrafts: true }),
    create: tenantScopedCreate('pages'),
    update: tenantScopedWrite('pages'),
    delete: tenantScopedWrite('pages', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    beforeChange: [guardPage],
    afterChange: [indexPage],
    beforeDelete: [guardRemoval('page')],
    afterDelete: [removeIndex('page')],
    beforeValidate: [({ data, req, originalDoc, operation }) => enforceTenantSiteHook({ data, req, originalDoc, operation })],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: '页面区块编排',
          fields: [
            ...pageSettings,
            ...industryPageFields,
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
                  name: 'title',
                  type: 'text',
                  label: '页面标题',
                  required: true,
                  localized: true,
                  admin: { width: '35%' },
                },
                {
                  name: 'slug',
                  type: 'text',
                  label: '页面路径标识（Slug）',
                  required: true,
                  admin: {
                    width: '20%',
                    description: '首页填 home；子页如 about / rd / esg / contact',
                  },
                },
                {
                  name: 'isHome',
                  type: 'checkbox',
                  label: '设为首页',
                  defaultValue: false,
                  admin: { width: '10%' },
                },
              ],
            },
            {
              name: 'pageHero',
              type: 'group',
              label: '子页首屏通栏横幅（非首页使用）',
              admin: {
                condition: (data) => !data?.isHome && data?.slug !== 'home',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'eyebrow',
                      type: 'text',
                      label: '英文/栏目眉标',
                      localized: true,
                      admin: { width: '40%' },
                    },
                    {
                      name: 'imageUrl',
                      type: 'text',
                      label: '横幅摄影大图路径',
                      admin: { width: '60%', placeholder: '/images/hero-group-hq.jpg' },
                    },
                  ],
                },
                {
                  name: 'summary',
                  type: 'textarea',
                  label: '子页导语',
                  localized: true,
                },
              ],
            },
            {
              name: 'layout',
              type: 'blocks',
              label: '页面可视化区块（可自由增删、拖拽排序）',
              blocks: [...pageBlocks, ...builderBlocks],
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
