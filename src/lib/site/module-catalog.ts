import type { Module } from '../../access/publicSite'

// The same vocabulary drives provisioning, settings, impact review and the public gates.
// Bilingual is derived from the language selection, never a second independent switch.
export const moduleCatalog = {
  products: ['产品与服务', '目录、产品记录及比较方式', '撤下索引、详情、推荐、搜索和选品入口。独立报价可保留，不再链接产品。'],
  prices: ['公开报价', '核准来源、对象、有效期和计量口径', '撤下当期、历史报价和趋势，保留核查记录。'],
  news: ['资讯', '资讯栏目与稿件', '撤下新闻列表、详情、搜索和推荐，保留独立招采与说明页。'],
  procurement: ['招采与相关公示', '公告、结果、披露类别与附件', '关闭招采与披露的入口、直达、搜索及附件。另核原料物资去向。'],
  careers: ['岗位', '职位与投递通道', '停止职位展示和新投递，旧件仍按原权限处理。'],
  inquiries: ['咨询受理', '各类目的、回执及接收人', '停止平台新收，保留公开联系方式和获准的既有回执。'],
  bilingual: ['双语', '核对站名、菜单、页面与英文译稿', '撤下英文入口、直达、索引与分享，保留译稿。'],
  search: ['站内搜索', '仅索引本站公开内容', '关闭搜索入口、查询和建议，外部收录另管。'],
  downloads: ['资料下载', '资料记录与获准原件', '关闭下载操作及旧链接，正文按各自资格展示。'],
  certificates: ['资质', '主体、期限与展示策略', '撤下资质索引、相关徽标及证明链接。'],
  footprint: ['地点分布', '地点与说明，地图可选', '关闭互动分布入口，保留独立文字地址。'],
  suppliers: ['供方准入', '独立授权、私有附件与回执', '停止新申请，联系说明仍按所属页面展示。'],
  selfService: ['自助服务', '常见问题与允许查询的内容', '关闭自助入口，回执查询按渠道另核。'],
  customForms: ['其他表单', '本站表单定义与受理范围', '停止嵌入及提交，旧记录保留原表单版本。'],
  investorRelations: ['投资者关系', '报告类型、日期与文件资格', '撤下专栏与专属附件，保留普通公示。'],
} as const satisfies Record<Module, readonly [string,string,string]>

export const moduleKeys = Object.keys(moduleCatalog) as Module[]
export const businessKeys = moduleKeys.filter((key): key is Exclude<Module, 'bilingual'> => key !== 'bilingual')
export type Switches = Record<Module, boolean>
export function completeModules(input: unknown): input is Switches {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  return Object.keys(input).length === moduleKeys.length && moduleKeys.every(key =>
    Object.hasOwn(input, key) && typeof (input as Switches)[key] === 'boolean')
}

export function moduleImpacts(before: Switches, next: Switches) {
  return moduleKeys.filter(key => before[key] !== next[key]).map(key => ({
    key, label: moduleCatalog[key][0], enabled: next[key],
    detail: next[key] ? moduleCatalog[key][1] : moduleCatalog[key][2],
  }))
}
