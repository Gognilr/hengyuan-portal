import type { SiteAction } from './workbench-view'

export type ContentSection = 'products' | 'productCategories' | 'jobs'
export type ContentLanding = 'content' | ContentSection

export function isContentSection(value: unknown): value is ContentSection {
  return value === 'products' || value === 'productCategories' || value === 'jobs'
}

export function productWorkspaceHref(siteId: string, locale?: 'zh' | 'en', productId?: number) {
  const params = new URLSearchParams({ studioSite: siteId, studioAction: 'products' })
  if (locale) params.set('studioLocale', locale)
  if (productId !== undefined) params.set('studioProduct', String(productId))
  return '/admin?' + params
}

// A section is visible only when at least one of its actions is authorized.
// Its actions use the same site-bound editors as the rest of the workbench.
export const contentGroups = [
  { key: 'pages', title: '网站页面', links: [
    { title: '页面与栏目', detail: '编辑页面区块，新增页面，维护导航。', keys: ['edit', 'pages', 'newPage', 'navigation'] },
    { title: '品牌与公共区域', detail: '维护页眉、页脚、联系方式和站点品牌。', keys: ['appearance', 'contacts', 'links', 'accounts'] },
  ] },
  { key: 'editorial', title: '资讯与企业资料', links: [
    { title: '新闻与公告', detail: '维护新闻稿件、英文译文和资讯区展示。', keys: ['news', 'posts', 'translations', 'newsDisplay'] },
    { title: '企业资料', detail: '维护企业介绍、文化、成员单位和期刊。', keys: ['profiles', 'units', 'journal', 'tour'] },
    { title: '采购与公示', detail: '维护招采公告、结果和对外披露。', keys: ['procurement', 'disclosures', 'irReports'] },
  ] },
  { key: 'catalogue', title: '产品与业务内容', links: [
    { title: '产品与服务', detail: '维护产品、服务、目录分类及展示顺序。', keys: ['products', 'productCategories'] },
    { title: '技术与供应', detail: '维护牌号、技术指标、包装、选型和供应状态。', keys: ['technical', 'delivery', 'application', 'supply', 'prices'] },
    { title: '招聘', detail: '维护在招岗位，查看应聘收件。', keys: ['jobs', 'career'] },
  ] },
  { key: 'assets', title: '素材与文件', links: [
    { title: '图片与影像', detail: '上传图片并维护相册或视频。', keys: ['images', 'footage'] },
    { title: '下载与资质', detail: '维护资料文件、证书和荣誉。', keys: ['documents', 'qualifications', 'sharing'] },
  ] },
  { key: 'operations', title: '发布与运营', links: [
    { title: '重定向规则', detail: '维护旧链接与本站目标地址。', keys: ['redirects'] },
    { title: '发布与版本', detail: '核对待发布内容，查看操作记录和历史版本。', keys: ['first', 'releases', 'history', 'releaseAudit'] },
    { title: '业务收件', detail: '处理咨询、供方申请和网站表单。', keys: ['inquiry', 'supplier', 'form', 'complaint', 'report', 'routes'] },
  ] },
]

export function visibleContentGroups(actions: ReadonlyMap<string, SiteAction>) {
  return contentGroups.flatMap(group => {
    const links = group.links.flatMap(link => {
      const available = link.keys.flatMap(key => actions.get(key) ?? [])
      return available.length ? [{ title: link.title, detail: link.detail, actions: available }] : []
    })
    return links.length ? [{ key: group.key, title: group.title, links }] : []
  })
}
