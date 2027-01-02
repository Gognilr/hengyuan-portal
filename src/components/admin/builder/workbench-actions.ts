import { readableSegment } from '../../../lib/site/routes'
import { channelTitles } from '../../../lib/builder/channels-contract'
import type { NewsView } from '../../../lib/builder/news-contract'
import { deskQueues, deskTitles, type IntakeView, type WorkPosition } from '../../../lib/builder/workbench-contract'
import { canOpenReleases, canPublish, transferTitles, type Locale, type TransferKey } from './contracts'
import type { SiteAction, WorkbenchSite } from './workbench-view'
import type { DeskItem } from '../../../lib/intake/desk-contract'
import type { ProtectedQueue } from '../../../lib/intake/protected-contract'
import type { ContinuitySection } from './continuity-view'
import { monitorSections, monitorTitles, type MonitorSection } from '../../../lib/builder/monitor-contract'
import type { ContentLanding, ContentSection } from './content-modules'

type StudioLanding = 'edit' | 'newPage' | 'appearance' | 'settings' | 'news'
export type LandingAction = 'domains' | StudioLanding | ProtectedQueue | ContentLanding
export type WorkAction = StudioLanding | TransferKey | 'preview' | 'history' | 'navigation' | 'translation' | 'images' |
  'first' | 'page' | 'publishAppearance' | 'links' | 'accounts' | 'footage' | 'documents' | 'qualifications' |
  'profiles' | 'units' | 'sharing' | 'journal' | 'tour' | 'application' | 'delivery' | 'technical' | 'supply' |
  {kind: 'prices' | 'technical'; productId: string} | 'prices' | 'procurement' | 'disclosures' | 'project' | 'proof' | 'redesign' |
  'releases' | 'releaseRules' | 'releaseAudit' | NewsView | { kind: 'newsTasks'; focusId: string } |
  {kind:'discovery';site:WorkbenchSite} | {kind:'continuity';section:ContinuitySection} | {kind:'monitor';section:MonitorSection}
export type OpenWork = (siteId: string, action: WorkAction, locale?: Locale, position?: WorkPosition,
  thumbnail?:WorkbenchSite['thumbnail']) => void

export type OpenIntake = (site: WorkbenchSite, view: IntakeView | ProtectedQueue,
  target?: Pick<DeskItem, 'id' | 'mine'>) => void
export type OpenNative = (path: string, siteId?: string) => void
export function actionsFor(site: WorkbenchSite, open: OpenWork,
  openContent: (site: WorkbenchSite, mode: ContentSection) => void, openIntake?: OpenIntake,
  openNative: OpenNative = path => window.location.assign(path)) {
  const { id, studio, native, permissions: p, position, published, state } = site
  const actions = new Map<string, SiteAction>()
  function add(key: string, label: string, run: () => void) {
    actions.set(key, { key, label, run })
  }
  function collection(key: string, label: string, slug: string, filter = '') {
    const path = '/admin/collections/' + slug + '?where[site][equals]=' + id + filter
    add(key, label, () => openNative(path, id))
  }
  if (studio && site.readLocale && site.pageCount) {
    add('edit', p.edit ? '编辑页面' : '查看页面', () => open(id, 'edit', site.readLocale, undefined, site.thumbnail))
    if (position && p.edit) add('resume', '继续编辑', () => open(id, 'edit', position.locale, position, site.thumbnail))
    if (p.createPage && p.edit && state !== 'paused' && site.readLocale === 'zh') {
      add('newPage', '新建普通页', () => open(id, 'newPage', 'zh'))
    }
  }
  if (studio && p.preview && site.previewLocale && site.pageCount) {
    add('preview', '预览草稿', () => open(id, 'preview', site.previewLocale, position, site.thumbnail))
  }
  if (published && readableSegment(site.slug)) {
    add('visit', '打开网站', () => window.open('/sites/' + encodeURIComponent(site.slug), '_blank', 'noopener,noreferrer'))
  }
  if (studio && p.project) add('project','项目概览与交付',() => open(id,'project',site.readLocale))
  if (studio && p.proof) add('proof','反馈与协作',() => open(id,'proof'))
  if (studio && p.configure) {
    add('settings', '站点设置', () => open(id, 'settings'))
    add('appearance', '品牌与页眉页脚', () => open(id, 'appearance'))
    add('navigation', '页面与导航', () => open(id, 'navigation'))
    if (site.locales.includes('en')) add('translation', '站点双语', () => open(id, 'translation', 'en'))
  }
  for (const key of ['exchange','offboard'] as const) {
    if (studio && p[key]) add(key,transferTitles[key],() => open(id,key))
  }
  for (const key of ['links','accounts'] as const) {
    if (studio && p[key]) add(key,channelTitles[key],() => open(id,key))
  }
  if (studio && (p.upload || p.edit)) {
    add('images', p.upload ? '上传图片' : '图片与使用位置', () => open(id, 'images', site.readLocale))
  } else if (native.media) collection('images', '素材库', 'media')
  if (studio && p.footage) add('footage','相册与视频',() => open(id,'footage'))
  if (studio && p.documents) add('documents','资料与文件版本',() => open(id,'documents'))
  else if (!studio && native.documents) collection('documents', '查看本站资料', 'documents')
  if (studio && p.qualifications) add('qualifications','资质与荣誉',() => open(id,'qualifications'))
  else if (!studio && native.certificates) collection('qualifications', '查看本站资质', 'certificates')
  if (studio && p.profiles) add('profiles','企业资料与文化',() => open(id,'profiles'))
  if (studio && p.units) add('units','成员与业务单位',() => open(id,'units'))
  if (studio && p.journal) add('journal','期刊',() => open(id,'journal'))
  if (studio && p.tour) add('tour','基地与导览',() => open(id,'tour'))
  if (studio && p.delivery) add('delivery','物质、形态与包装',() => open(id,'delivery'))
  if (studio && p.technical) add('technical','用途、牌号与技术指标',() => open(id,'technical'))
  if (studio && p.prices) add('prices','价格与有效期',() => open(id,'prices'))
  if (studio && p.procurement) add('procurement','招采公告与结果',() => open(id,'procurement'))
  if (studio && p.disclosures) add('disclosures','公示与披露',() => open(id,'disclosures'))
  if (studio && p.application) add('application','应用与选型指南',() => open(id,'application'))
  if (studio && p.supply) add('supply','生产与供应状态',() => open(id,'supply'))
  if (studio && site.news) {
    if (site.news.create) add('posts','写新闻',() => open(id,'writeNews'))
    add('news','新闻与公告',() => open(id,'news'))
    if (site.news.translate) add('translations','翻译与校对',() => open(id,'translations'))
    if (site.news.tasks.length) add('newsTasks','新闻待办',() => open(id,'newsTasks'))
    if (site.news.design) add('newsDisplay','资讯区展示',() => open(id,'newsDisplay'))
  }
  if (openIntake) {
    const access = site.intake
    if (access?.contacts) add('contacts', '联系与常见问题', () => openIntake(site, 'contacts'))
    else if (access?.faqs) collection('contacts', '常见问题', 'faqs')
    if (access?.routes) add('routes', '渠道、表单与隐私', () => openIntake(site, 'routes'))
    else if (access?.definitions) collection('definitions', '自定义表单', 'custom-forms')
    for (const queue of deskQueues) {
      if (access?.[queue]) add(queue, deskTitles[queue], () => openIntake(site, queue))
    }
    if (native.inbox) add('complaint', '投诉建议', () => openIntake(site, 'complaint'))
    if (native.reports) add('report', '违规举报', () => openIntake(site, 'report'))
  }
  if (studio && p.sharing) add('sharing','互链与资料许可',() => open(id,'sharing'))
  if (site.discovery === true) add('discovery','运营分析与收录',() => open(id,{kind:'discovery',site}))
  if (studio) for (const section of monitorSections) {
    if (p[section]) add(section, monitorTitles[section], () => open(id,{kind:'monitor',section}))
  }
  if (studio && canOpenReleases(site)) add('releases',site.management?.superAdmin ? '发布中心' : '送审与待核',
    () => open(id,'releases',site.readLocale))
  if (studio && p.redesign) add('redesign','改版与发布计划',() => open(id,'redesign'))
  if (studio && p.releaseRules) add('releaseRules','审核和发布规则',() => open(id,'releaseRules',site.readLocale))
  if (studio && p.releaseAudit) add('releaseAudit','本站操作记录',() => open(id,'releaseAudit',site.readLocale))
  if (studio && p.history) add('history', '查看版本', () => open(id, 'history', site.readLocale))
  if (studio && state === 'staging' && !published && canPublish(site, 'first') && site.pageCount) {
    add('first', '核对首次发布', () => open(id, 'first',undefined,undefined,site.thumbnail))
  }
  if (studio && published && state === 'active') {
    if (position?.draft && canPublish(site, 'page', position.pageId)) {
      add('page', '去发布中心', () => open(id, 'page', position.locale, position,
        site.thumbnail?.pageId === position.pageId && site.thumbnail.locale === position.locale ? site.thumbnail : undefined))
    }
    if (p.publish) add('publishAppearance', '核对外观发布', () => open(id, 'publishAppearance'))
  }
  if (!studio && native.pages) collection('pages', '原后台页面', 'pages')
  if (!studio && native.site) add('site', '原后台站点', () => openNative('/admin/collections/sites/' + id, id))
  if (!studio && native.posts) collection('posts', native.writePost ? '管理新闻' : '新闻与招采', 'posts')
  if (!studio && native.procurement) collection('procurement','招采与相关公示','posts','&where[category][in][0]=procurement&where[category][in][1]=disclosure')
  if (native.redirects) collection('redirects', '重定向规则', 'redirects')
  if (native.irReports) collection('irReports', '投资者报告', 'ir-reports')
  if (native.jobs) add('jobs', '岗位与招聘信息', () => openContent(site, 'jobs'))
  if (native.products) add('products', '产品与服务档案', () => openContent(site, 'products'))
  if (native.productCategories) add('productCategories', '目录分类', () => openContent(site, 'productCategories'))
  if (native.forms) collection('forms', '表单来件', 'form-submissions')
  const first = (...keys: string[]) => keys.map(key => actions.get(key)).find(Boolean)
  const fallback = first('resume', 'edit', 'settings', 'links', 'accounts', 'newsTasks',
    ...(!site.news?.create ? ['translations'] : []), 'news', 'images', 'footage', 'documents', 'qualifications',
    'profiles','units','sharing','journal','tour','delivery','technical','prices','disclosures','application','supply',
    'contacts', 'routes', 'definitions', 'pages', 'site', 'jobs', ...deskQueues, 'complaint', 'report', 'forms',
    'posts', 'procurement', 'products', 'productCategories', 'history', 'publishAppearance', 'releases', 'releaseAudit',
    'project', 'proof', 'redesign', 'incident', 'quality', 'runAudit', 'exchange', 'offboard', 'discovery', 'redirects', 'irReports', 'visit')
  const primary = fallback?.key === 'edit' ? { ...fallback, label: '进入工作室' } : fallback
  return { actions, primary, preview: first('preview', 'visit'), publication: first('first', 'page', 'releases') }
}
