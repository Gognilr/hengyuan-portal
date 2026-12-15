import { privateMediaDir } from '../access/mediaStorage'
import { liveSite } from '../access/publicSite'
import {
  enforceTenantSiteHook,
  getUserSiteIds,
  isSuperAdmin,
  tenantScopedCreate,
  tenantScopedWrite,
} from '../access/tenantAccess'
import type { CollectionConfig, Where } from 'payload'

export const Media: CollectionConfig = {
  slug: 'media',
  labels: {
    singular: '媒体与文档',
    plural: '媒体与附件库',
  },
  admin: {
    group: '系统管理',
    useAsTitle: 'alt',
    defaultColumns: ['filename', 'alt', 'category', 'mimeType', 'updatedAt'],
    description: '统一存放各公司高清摄影大图、产品手册（TDS/SDS PDF）、公告附件与招采文件。',
  },
  access: {
    read: async ({ req }) => {
      if (isSuperAdmin(req.user)) return true
      if (req.user) {
        const ids = getUserSiteIds(req.user)
        const role = String(req.user.role)
        const duty: Record<string, string> = {
          site_editor: 'editorial',
          hr: 'career',
          procurement: 'supplier',
          compliance: 'complaint',
          business: 'inquiry',
        }
        const publicGlobal: Where = {
          and: [
            { site: { exists: false } },
            { visibility: { equals: 'public' } },
            { purpose: { equals: 'editorial' } },
            { mimeType: { in: ['image/png', 'image/jpeg', 'image/webp'] } },
          ],
        }
        if (!ids.length) return publicGlobal
        const scope: Where = { site: { in: ids } }
        return {
          or: [
            publicGlobal,
            role === 'site_admin'
              ? scope
              : { and: [scope, { purpose: { equals: duty[role] || 'none' } }] },
          ],
        }
      }
      const { docs } = await req.payload.find({
        collection: 'sites',
        where: liveSite,
        req,
        depth: 0,
        pagination: false,
        limit: 0,
        select: { slug: true },
        overrideAccess: true,
      })
      const sites: Where[] = [{ site: { exists: false } }]
      const allowed = docs.filter(s => req.context.publicSiteScope == null ||
        String(req.context.publicSiteScope) === String(s.id)).map(s => s.id)
      if (allowed.length) sites.push({ site: { in: allowed } })
      return {
        and: [
          { or: sites },
          { purpose: { equals: 'editorial' } },
          { visibility: { equals: 'public' } },
          { mimeType: { in: ['image/png', 'image/jpeg', 'image/webp'] } },
        ],
      } as Where
    },
    create: tenantScopedCreate({ allowEditor: false }),
    update: tenantScopedWrite({ allowEditor: false }),
    delete: tenantScopedWrite({ allowEditor: false }),
  },
  hooks: {
    beforeValidate: [
      ({ data, req, originalDoc, operation }) =>
        enforceTenantSiteHook({ data, req, originalDoc, operation }),
    ],
  },
  upload: {
    staticDir: privateMediaDir(),
    mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'],
    modifyResponseHeaders: ({ headers }) => {
      headers.set('Cache-Control', 'private, no-store')
      headers.set('X-Content-Type-Options', 'nosniff')
      return headers
    },
  },
  fields: [
    { name: 'site', type: 'relationship', relationTo: 'sites', label: '所属站点（留空仅超管管理）' },
    {
      name: 'visibility',
      type: 'select',
      defaultValue: 'private',
      options: ['private', 'public'],
      label: '公开范围（仅编辑图片可公开）',
    },
    {
      name: 'purpose',
      type: 'select',
      defaultValue: 'editorial',
      options: ['editorial', 'career', 'supplier', 'complaint', 'inquiry'],
      label: '资产职责',
    },
    {
      name: 'alt',
      type: 'text',
      label: '替代文本 / 文件说明',
      required: true,
      localized: true,
    },
    {
      name: 'category',
      type: 'select',
      label: '资产分类',
      defaultValue: 'photo',
      options: [
        { label: '工业实景大图', value: 'photo' },
        { label: '产品技术资料（TDS/SDS）', value: 'tds' },
        { label: '公告与招采附件', value: 'notice' },
        { label: '企业品牌标识（Logo）', value: 'brand' },
      ],
    },
  ],
}
