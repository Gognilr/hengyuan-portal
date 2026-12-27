import type { Field } from 'payload'
import { platformField } from '../access/tenantAccess'
import { can } from '../access/policy'
import { isBuilderTransaction } from '../lib/builder/store'
import { brandProjection } from '../lib/builder/editorial-image'
import { readCatalogueTerms } from '../lib/site/catalogue-contract'

const groupOnly = { create: platformField('site.create'), update: platformField('directory') }
function select(name: string, label: string, ...options: string[]): Field {
  return { type: 'select', name, label, options }
}
export function navigationTarget(): Field[] {
  return [
    select('targetKind', '目标类型', 'page', 'module', 'site', 'external', 'anchor'),
    { type: 'number', name: 'pageId', min: 1, label: '本站页面编号' },
    { type: 'text', name: 'moduleKey', label: '已启用模块' },
    { type: 'number', name: 'targetSiteId', min: 1, label: '获准互链站点' },
    { type: 'text', name: 'linkId', label: '已核对链接' },
    { type: 'text', name: 'anchorKey', label: '首页区段' },
    { type: 'checkbox', name: 'hidden', label: '从菜单隐藏', defaultValue: false },
  ]
}
export const siteSettings: Field[] = [
  { type: 'select', name: 'designVersion', label: '设计版本', options: ['legacy', 'v1'], access: { create: platformField('site.create'), update: () => false } },
  select('starterKey', '起步方案', 'blank', 'brand', 'catalog', 'services'),
  { type: 'number', name: 'starterVersion', label: '起步版本', min: 1 },
  { type: 'number', name: 'themeVersion', label: '主题版本', min: 1 },
  select('colorMode', '品牌色模式', 'inherit', 'custom'),
  select('catalogMode', '产品目录', 'standard', 'compare'),
  { type: 'json', name: 'catalogTerms', label: '产品与服务目录用词', admin: { hidden: true },
    validate: value => readCatalogueTerms(value) !== null || '请核对产品目录的中英文用词。' },
  select('primaryLocale', '主语言', 'zh'),
  { type: 'checkbox', name: 'listed', label: '列入公开目录', access: groupOnly },
  { type: 'text', name: 'directoryGroup', label: '站群组键', access: groupOnly },
  // Store only versioned references. Neither a public REST read nor a signed
  // page preview is a grant to read filing evidence or media revisions.
  ...(['brandIdentity', 'filing'] as const).map((name): Field => ({
    name, type: 'json', label: name === 'filing' ? '备案核对记录' : '页眉页脚标志',
    admin: { hidden: true },
    access: {
      read: ({ req }) => (name === 'brandIdentity' && req.context.brandProjection === brandProjection.brandProjection) ||
        isBuilderTransaction(req),
      create: () => false,
      update: async ({ req, id }) => !!id && await isBuilderTransaction(req) &&
        (can(req.user, 'configure', id, 'sites', id) ||
          (name === 'brandIdentity' && can(req.user, 'restore', id, 'sites', id))),
    },
  })),
  { type: 'group', name: 'shell', label: '公共外观', fields: [
    select('header', '页眉', 'top', 'overlay', 'masthead', 'rail'),
    select('footer', '页脚', 'simple', 'directory'),
    select('density', '密度', 'airy', 'normal', 'compact'),
    select('fontPreset', '字体', 'inherit', 'sans', 'editorial'),
  ] },
]

export const pageSettings: Field[] = [
  select('pageRole', '页面角色', 'home', 'standard', 'contact', 'feature'),
  select('leadMode', '开篇形式', 'auto', 'story', 'finder', 'split', 'gallery', 'none'),
  select('intakePlacement', '受理入口', 'legacy', 'none', 'contact'),
  select('featureKind', '专题类型', 'case', 'research', 'application', 'journalIssue'),
  { type: 'relationship', name: 'relatedProducts', label: '关联产品', relationTo: 'products', hasMany: true },
  { type: 'relationship', name: 'relatedDocuments', label: '关联资料', relationTo: 'documents', hasMany: true },
]
