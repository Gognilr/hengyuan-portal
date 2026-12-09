import type { CollectionConfig } from 'payload'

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
    read: () => true,
    create: ({ req: { user } }) => Boolean(user),
    update: ({ req: { user } }) => Boolean(user),
    delete: ({ req: { user } }) => Boolean(user),
  },
  upload: {
    staticDir: 'public/media',
    mimeTypes: ['image/*', 'application/pdf'],
  },
  fields: [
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
