import type { Block, Field } from 'payload'

/** P04/P05: v1 blocks are additional native blocks; never rename a legacy slug. */
const pick = (name: string, label: string, values: string[], initial?: string): Field => ({
  name, label, type: 'select', options: values.map(value => ({ label: value, value })),
  ...(initial ? { defaultValue: initial } : {}),
})
const plain = (name: string, label: string, maxLength: number, required = false): Field => {
  const common = { name, label, localized: true, maxLength, required }
  return maxLength > 160 ? { ...common, type: 'textarea' } : { ...common, type: 'text' }
}
const image = (): Field[] => [
  { name: 'imageSlots', type: 'json', label: '图位与取景', admin: { hidden: true },
    access: { read: ({ req }) => req.payloadAPI === 'local' } },
  { name: 'media', label: '图片', type: 'upload', relationTo: 'media' },
  { name: 'mobileMedia', label: '窄屏图片', type: 'upload', relationTo: 'media' },
  ...['focalX', 'focalY', 'mobileFocalX', 'mobileFocalY'].map((name): Field => ({
    name, type: 'number', min: 0, max: 1, ...(!name.startsWith('mobile') ? { defaultValue: 0.5 } : {}),
  })),
]
function block(slug: string, label: string, variants: string[], content: Field[]): Block {
  return {
    slug, labels: { singular: label, plural: label },
    fields: [
      { name: 'blockKey', label: '区块标识', type: 'text', maxLength: 48, required: true },
      { name: 'version', label: '区块版本', type: 'number', defaultValue: 1, min: 1, max: 1, required: true },
      pick('variant', '版式', variants, variants[0]),
      { name: 'hidden', label: '隐藏区块', type: 'checkbox', defaultValue: false },
      ...content,
      pick('tone', '色调', ['inherit', 'light', 'dark'], 'inherit'),
      pick('density', '密度', ['inherit', 'airy', 'normal', 'compact'], 'inherit'),
      {
        name: 'motion', label: '动效', type: 'group', fields: [
          pick('key', '效果', ['off', 'reveal', 'strata', 'ribbon'], 'off'),
          { name: 'version', type: 'number', defaultValue: 1, min: 1, max: 1 },
          { name: 'intensity', label: '强度', type: 'number', min: 0, max: 1 },
          { name: 'periodMs', label: '周期（毫秒）', type: 'number', min: 500, max: 30000 },
          pick('mobile', '手机', ['inherit', 'reduce', 'off'], 'reduce'),
        ],
      },
    ],
  }
}

export const builderBlocks: Block[] = [
  block('intro', '导语', ['text', 'split', 'locations'], [
    plain('title', '标题', 120, true), plain('body', '正文', 600), ...image(),
    { name:'showcase', label:'展示与资料引用', type:'json', localized:true, admin:{hidden:true},
      access:{read:({req})=>req.payloadAPI==='local'} },
    { name: 'locations', label: '两地位置', type: 'json', admin: { hidden: true },
      access: { read: ({ req }) => req.payloadAPI === 'local' } },
    { name: 'targetPageId', label: '目标页面', type: 'relationship', relationTo: 'pages' },
  ]),
  block('richText', '正文', ['reading'], [
    plain('title', '标题', 120),
    { name: 'body', label: '正文', type: 'richText', localized: true, required: true },
  ]),
  block('mediaFigure', '图与题注', ['wide', 'portrait'], [
    ...image(), plain('alt', '替代文字', 160, true), plain('body', '题注', 240),
  ]),
  block('contentList', '内容列表', ['rows', 'gallery', 'featuredAndList', 'threeColEditorial', 'minimalDateRows', 'procurementSplit', 'precisionTwoCol', 'categoryFourCol'], [
    plain('title', '标题', 80, true),
    pick('source', '来源', ['manual', 'pages', 'products', 'news', 'procurement']),
    { name: 'limit', label: '最大条数', type: 'number', required: true, min: 1, max: 12 },
    { name: 'catalogView', label: '产品与服务展示规则', type: 'json', admin: { hidden: true },
      access: { read: ({ req }) => req.payloadAPI === 'local' } },
    { name: 'items', label: '手工条目', type: 'array', maxRows: 12, fields: [
      plain('label', '标题', 24, true),
      { name: 'pageId', label: '目标页面', type: 'relationship', relationTo: 'pages', required: true },
    ] },
  ]),
  block('contactInfo', '联系信息', ['inline', 'columns'], [
    plain('title', '标题', 80, true), plain('body', '联系方式', 600, true),
  ]),
]
