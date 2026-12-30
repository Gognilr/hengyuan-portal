import {originalApproval} from '../lib/trust/approval'
import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantVersionRead,
  tenantScopedWrite,
} from '../access/tenantAccess'
import { seoFields } from '../fields/seo'
import { protectNewsChange, protectNewsDelete } from '../access/news'
import { validateNewsText } from '../lib/builder/news-poster'
import { bulletinRead, maskBulletin } from '../access/bulletins'
import { bulletinProjection } from '../lib/site/bulletins'
import { protectMarketChange, protectMarketDelete } from '../lib/builder/market-guard'

export const Posts: CollectionConfig = {
  slug: 'posts',
  labels: {
    singular: '资讯与公告',
    plural: '新闻与信息披露',
  },
  admin: {
    group: '资讯与招聘',
    useAsTitle: 'title',
    defaultColumns: ['title', 'site', 'category', 'noticeCode', 'publishedAt', '_status'],
    description: '发布公司新闻、国际与行业动态、招采公告及合规公示披露；支持公告编号、截止日期、中标结果互链与附件下载。',
  },
  versions: {
    drafts: true,
    maxPerDoc: 20,
  },
  access: {
    readVersions:tenantVersionRead('posts'),
    read: bulletinRead('posts'),
    create: tenantScopedCreate('posts'),
    update: tenantScopedWrite('posts'),
    delete: tenantScopedWrite('posts', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    beforeChange: [protectNewsChange, protectMarketChange],
    beforeDelete: [protectNewsDelete, protectMarketDelete],
    afterRead: [maskBulletin],
    beforeValidate: [({ data, req, originalDoc, operation }) => enforceTenantSiteHook({ data, req, originalDoc, operation })],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: '内容与发布',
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
                  label: '内容分类',
                  required: true,
                  defaultValue: 'company_news',
                  admin: { width: '35%' },
                  options: [
                    { label: '公司新闻', value: 'company_news' },
                    { label: '国际与行业动态', value: 'industry_news' },
                    { label: '招采公告', value: 'procurement' },
                    { label: '公示披露', value: 'disclosure' },
                  ],
                },
                {
                  name: 'publishedAt',
                  type: 'date',
                  label: '发布日期',
                  required: true,
                  admin: { width: '30%' },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'title',
                  type: 'text',
                  label: '标题',
                  required: true,
                  localized: true,
                  admin: { width: '65%' },
                },
                {
                  name: 'slug',
                  type: 'text',
                  label: 'URL 标识（Slug）',
                  required: true,
                  admin: { width: '35%' },
                },
              ],
            },
            { name:'newsSource',type:'text',label:'稿件来源',localized:true },
            { name:'eventDate',type:'date',label:'发生日' },
            { name:'recommended',type:'checkbox',label:'推荐' },
            { name:'englishReady',type:'checkbox',label:'英文已公开',admin:{readOnly:true} },
            { name:'publicUntil',type:'date',label:'新闻公开截止时间',admin:{readOnly:true} },
            { name:'coverRevision',type:'number',label:'封面版本',min:1,admin:{readOnly:true} },
            {
              name: 'summary',
              type: 'textarea',
              validate: validateNewsText,
              label: '导语 / 摘要',
              required: true,
              localized: true,
            },
            {
              name: 'content',
              type: 'textarea',
              validate: validateNewsText,
              label: '正文内容（支持空行分段）',
              required: true,
              localized: true,
              admin: {
                rows: 10,
              },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'coverImage',
                  type: 'upload',
                  relationTo: 'media',
                  label: '封面大图（媒体库）',
                  admin: { width: '50%' },
                },
                {
                  name: 'coverImageUrl',
                  type: 'text',
                  label: '封面大图路径（静态资产）',
                  admin: { width: '50%', placeholder: '/images/hero-group-energy.jpg' },
                },
              ],
            },
          ],
        },
        {
          label: '招采与公示属性',
          fields: [
            { name:'bulletin',type:'json',label:'核准公开范围与更正关系',admin:{readOnly:true} },
            {
              type: 'row',
              fields: [
                {
                  name: 'noticeCode',
                  type: 'text',
                  label: '公告 / 招标编号',
                  admin: { width: '35%', placeholder: 'HY-ZB-2026-018' },
                },
                {
                  name: 'deadline',
                  type: 'date',
                  label: '截标 / 公示截止日期',
                  admin: { width: '35%' },
                },
                {
                  name: 'procurementStage',
                  type: 'select',
                  label: '招采/公示阶段',
                  admin: { width: '30%' },
                  options: [
                    { label: '招标 / 询比进行中', value: 'bidding' },
                    { label: '中标 / 成交结果公示', value: 'awarded' },
                    { label: '环评 / 合规信息披露', value: 'compliance' },
                    { label: '已截止归档', value: 'closed' },
                  ],
                },
              ],
            },
            {
              name: 'relatedPost',
              type: 'relationship',
              relationTo: 'posts',
              label: '关联原招标公告',
              access: {read:({req}) => !!req.user || req.context.bulletinProjection === bulletinProjection.bulletinProjection},
              admin: {
                description: '在结果公示中核对原公告和编号。原公告自动列出当前可查的关联结果。',
              },
            },
            {
              name: 'attachments',
              type: 'array',
              label: '正式文件附件下载',
              fields: [
                originalApproval('posts'),
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'title',
                      type: 'text',
                      label: '附件名称',
                      required: true,
                      localized: true,
                      admin: { width: '45%' },
                    },
                    {
                      name: 'file',
                      type: 'upload',
                      relationTo: 'media',
                      label: '上传文件',
                      admin: { width: '35%' },
                    },
                    {
                      name: 'externalUrl',
                      type: 'text',
                      label: '或站内文档路径',
                      admin: { width: '20%', placeholder: '/api/notice-pdf/...' },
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
