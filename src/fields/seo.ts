import type { Field } from 'payload'

export const seoFields: Field = {
  name: 'seo',
  type: 'group',
  label: 'SEO 元数据与社交分享',
  fields: [
    {
      name: 'metaTitle',
      type: 'text',
      label: 'SEO 标题（Title）',
      localized: true,
      admin: {
        description: '留空时自动使用当前页面或站点标题',
      },
    },
    {
      name: 'metaDescription',
      type: 'textarea',
      label: 'SEO 描述（Description）',
      localized: true,
      admin: {
        description: '建议控制在 80–160 字以内，便于搜索引擎收录展示',
      },
    },
    {
      name: 'metaKeywords',
      type: 'text',
      label: '关键词（Keywords）',
      localized: true,
      admin: {
        description: '多个关键词以英文逗号分隔',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'ogImage',
          type: 'upload',
          relationTo: 'media',
          label: '社交分享图（媒体库）',
          admin: { width: '50%' },
        },
        {
          name: 'ogImageUrl',
          type: 'text',
          label: '分享图外链或静态路径（备选）',
          admin: {
            width: '50%',
            placeholder: '/images/hero-carbon-night.jpg',
          },
        },
      ],
    },
  ],
}
