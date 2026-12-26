import { APIError, isolateObjectProperty, type Access, type CollectionConfig, type PayloadRequest, type Where } from 'payload'
import { currentAccount } from '../access/current'
import { attachmentIds, editorialMediaFilter } from '../access/inbox'
import { privateMediaDir } from '../access/mediaStorage'
import { can, positiveId, scopes } from '../access/policy'
import { liveSite } from '../access/publicSite'

const images: Where = {
  visibility: { equals: 'public' },
  mimeType: { in: ['image/png', 'image/jpeg', 'image/webp'] },
}
const publicGlobal: Where = { and: [{ site: { exists: false } }, images] }

// Payload loads upload relations in a batch of IDs. Keep that batch local to
// this operation; a later library search on the same request must not inherit it.
const mediaQueries = new WeakMap<PayloadRequest, number[]>()

function mediaGrants(user: unknown, action: 'read' | 'upload'): Where[] {
  return scopes(user, action, 'media').map(({ site, objectId }): Where => ({
    site: { equals: site }, ...(objectId == null ? {} : { id: { equals: objectId } }),
  }))
}

const mediaRead: Access = async ({ req, id, isReadingStaticFile, data }) => {
  const user = await currentAccount(req)
  if (req.user && !user) return false
  const editorial: Where[] = [publicGlobal]
  if (user) {
    const read = mediaGrants(user, 'read')
    if (read.length) editorial.push({ and: [images, { or: read }] })
    editorial.push(...mediaGrants(user, 'upload'))
  } else {
    const { docs } = await req.payload.find({
      collection: 'sites', where: liveSite, req, depth: 0, pagination: false, limit: 0,
      select: { slug: true }, overrideAccess: true,
    })
    const allowed = docs.filter(s => req.context.publicSiteScope == null ||
      String(req.context.publicSiteScope) === String(s.id)).map(s => s.id)
    if (allowed.length) editorial.push({ and: [images, { site: { in: allowed } }] })
  }
  const filter = isReadingStaticFile || id != null || mediaQueries.has(req)
    ? await editorialMediaFilter(req, id) : { purpose: { equals: 'editorial' } }
  const or: Where[] = [{ and: [filter, { or: editorial }] }]
  const target = isReadingStaticFile && typeof data?.filename === 'string' ? data.filename
    : id != null ? [Number(id)].filter(positiveId) : mediaQueries.get(req) ?? []
  const ids = await attachmentIds(req, user, target)
  if (ids.length) or.push({ id: { in: ids }, visibility: { equals: 'private' } })
  return { or }
}

const mediaWrite: Access = async ({ req, id }) => {
  const user = await currentAccount(req)
  const or = mediaGrants(user, 'upload')
  if (!or.length) return false
  const filter = id != null || mediaQueries.has(req)
    ? await editorialMediaFilter(req, id) : { purpose: { equals: 'editorial' } }
  return { and: [filter, { or }] }
}

function siteId(relation: unknown) {
  return relation && typeof relation === 'object' && 'id' in relation ? relation.id : relation
}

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
    read: mediaRead,
    create: async ({ req, data }) => {
      const user = await currentAccount(req)
      if (!data) return scopes(user, 'upload', 'media').some(scope => scope.objectId == null)
      const site = siteId(data.site)
      return (typeof site === 'string' || typeof site === 'number') &&
        (data.purpose === undefined || data.purpose === 'editorial') && can(user, 'upload', site, 'media')
    },
    update: mediaWrite,
    delete: mediaWrite,
  },
  hooks: {
    beforeOperation: [async ({ args, operation, overrideAccess, req }) => {
      if (!overrideAccess && operation === 'create' && args.duplicateFromID != null) {
        const site = siteId('site' in args.data ? args.data.site : undefined)
        if ((typeof site !== 'number' && typeof site !== 'string') ||
            !can(await currentAccount(req), 'upload', site, 'media') ||
            !await req.payload.db.findOne({
              collection: 'media', req, select: { id: true },
              where: { and: [{ id: { equals: args.duplicateFromID } }, { site: { equals: site } },
                await editorialMediaFilter(req, args.duplicateFromID)] },
            })) throw new APIError('无权复制此素材。', 403)
      }
      if (overrideAccess || !['read', 'readDistinct', 'count', 'update', 'delete'].includes(operation)) return
      const column = operation === 'read' && 'where' in args ? args.where?.id : undefined
      const relation = 'currentDepth' in args && Number(args.currentDepth) > 0
      const target = column && typeof column === 'object' && 'equals' in column ? [column.equals]
        : relation && column && typeof column === 'object' && 'in' in column && Array.isArray(column.in) ? column.in : []
      args.req = isolateObjectProperty(req, 'context')
      mediaQueries.set(args.req, target.map(Number).filter(positiveId))
    }],
    beforeValidate: [
      async ({ data, req, originalDoc, operation }) => {
        if (!data || !req.user) return data
        const user = await currentAccount(req)
        const owner = siteId(operation === 'update' ? originalDoc?.site : data.site)
        if ((typeof owner !== 'number' && typeof owner !== 'string') ||
            (data.site !== undefined && String(siteId(data.site)) !== String(owner)) ||
            (data.purpose !== undefined && data.purpose !== 'editorial') ||
            (operation === 'update' && originalDoc?.purpose !== 'editorial') ||
            !can(user, 'upload', owner, 'media', originalDoc?.id)) {
          throw new APIError('无权在该站点维护此素材。', 403)
        }
        return data
      },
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
    { name: 'site', type: 'relationship', relationTo: 'sites', label: '所属站点' },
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
      admin: { readOnly: true },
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
