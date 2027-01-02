import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest, Where } from 'payload'
import { dutyLabels } from '../../access/account-contract'
import { siteManagement } from '../../access/site-management'
import { accountPolicy, active, can, hasAction, hasPlatform, intakeRights, scopes, siteHistoryAccess, siteIds } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { resolveDesign } from '../design/resolve'
import { words } from '../design/text'
import { validSlug } from '../site/routes'
import { libraryPermissions, monitorPermissions, studioPostSites, transferPermissions } from '../site/context'
import { fail, scoped, type Language } from './command-utils'
import { directoryVisible, isLegacySite } from './legacy'
import { studioContext } from './reader'
import type { NewsSummary } from './news-contract'
import { newsSummary } from './news-reader'
import { marketFlags } from './market-records'
import { lifecycleInventory } from './site-lifecycle'
import { database } from './store'
import { themeLabel, type IntakeAccess, type WorkbenchPage, type WorkbenchQuery, type WorkbenchSite } from './workbench-contract'
import { publicDestinations, publicOverviewSites, workbenchCovers, workbenchThumbnail } from './workbench-cover'
import { readMarks } from './workbench-marks'
import { channelFlags } from './channel-access'
import { discoveryVisible } from '../discovery/access'

const siteFields = {
  name: true, shortName: true, slug: true, domain: true, designVersion: true, theme: true,
  themeVersion: true, siteStatus: true, _status: true, updatedAt: true, directoryGroup: true,
  listed: true, enabledModules: true,
} as const
const newsKeywords = {
  list:'新闻与公告 新闻稿件 推荐', create:'写新闻', translate:'翻译与校对 译校 补英文',
  design:'资讯区展示 调整新闻区', tasks:'我的待办 新闻待办 待核',
}

async function visibleSites(req: PayloadRequest) {
  const ids = new Set(siteIds(req.user))
  if (!ids.size) return []
  const base = { ...scoped(req), collection: 'sites', limit: 0, pagination: false, disableErrors: true } as const
  // Queue-only grants may see an active public row but not its pending edits.
  // The collection ACL also excludes paused sites from those grants.
  const current = await req.payload.find({ ...base, draft: false, where: { id: { in: [...ids] } },
    select: { ...siteFields, coverImageUrl: true } })
  const live = current.docs.filter(row => ids.has(row.id))
  if (!live.length) return []
  const latest = await req.payload.find({ ...base, draft: true, select: siteFields,
    where: { id: { in: live.map(row => row.id) } } })
  const drafts = new Map(latest.docs.filter(row => row._status === 'draft').map(row => [row.id, row]))
  return live.map(row => {
    const draft = drafts.get(row.id)
    const site = draft ?? row
    const bilingual = moduleEnabled(site, 'bilingual')
    const name = words(site.name) || words(site.shortName) || words(row.name) || words(row.slug) || '网站 ' + row.id
    const locales: Language[] = bilingual ? ['zh', 'en'] : ['zh']
    return { id: row.id, live: row, site, name, locales, draft: site._status === 'draft' }
  })
}

type Entry = Awaited<ReturnType<typeof visibleSites>>[number]
type Enterprise = WorkbenchPage['enterprises'][number]

async function owners(req: PayloadRequest, sites: { id: number }[]) {
  const db = await database(req)
  const rows = await db.all<{ site: string; company: number; name: string }>(sql`
    SELECT o.site_key AS site, e.id AS company, e.name AS name
    FROM site_ownerships o JOIN site_enterprises e ON o.enterprise_key = CAST(e.id AS TEXT)
    WHERE o.site_key IN (${sql.join(sites.map(site => sql`${String(site.id)}`), sql`,`)})
    ORDER BY e.id`)
  const bySite = new Map<number, Enterprise>()
  const companies = new Map<number, Enterprise>()
  for (const row of rows) {
    const company = { id: String(row.company), name: row.name }
    bySite.set(Number(row.site), company)
    companies.set(row.company, company)
  }
  return { bySite, enterprises: [...companies.values()] }
}

type Resource = 'pages' | 'products' | 'posts'
type ReadGroup = { whole?: Language; objects: Map<number, Language> }
type Coverage = Map<number, ReadGroup>

// The builder transaction lets configurators read navigation titles. These
// are not page grants. Intersect the collection ACL with actual content scopes
// and assign each object to just one permitted locale for counting.
function coverage(req: PayloadRequest, entries: Map<number, Entry>, resource: Resource) {
  const allowed: Coverage = new Map()
  for (const grant of scopes(req.user, 'read', resource)) {
    // v1 news has its own object-scoped projection. A translator gains no
    // native posts or procurement access through that projection.
    if (resource === 'posts' && grant.newsOnly) continue
    const entry = entries.get(grant.site)
    const locale = grant.locale ?? 'zh'
    if (!entry?.locales.includes(locale) || (resource === 'products' && !moduleEnabled(entry.site, 'products'))) continue
    const group: ReadGroup = allowed.get(grant.site) ?? { objects: new Map() }
    if (grant.objectId == null) group.whole = locale
    else group.objects.set(grant.objectId, locale)
    allowed.set(grant.site, group)
  }
  return allowed
}

function slices(allowed: Coverage, subset?: Set<number>) {
  const result: { locale: Language; where: Where }[] = []
  for (const locale of ['zh', 'en'] as const) {
    const whole: number[] = []
    const or: Where[] = []
    for (const [site, group] of allowed) {
      if (subset && !subset.has(site)) continue
      if (group.whole) {
        if (group.whole === locale) whole.push(site)
      } else {
        const ids = [...group.objects].filter(([, lang]) => lang === locale).map(([id]) => id)
        if (ids.length) or.push({ and: [{ site: { equals: site } }, { id: { in: ids } }] })
      }
    }
    if (whole.length) or.push({ site: { in: whole } })
    if (or.length) result.push({ locale, where: or.length === 1 ? or[0] : { or } })
  }
  return result
}

async function countContent(req: PayloadRequest, collection: 'pages' | 'products', allowed: Coverage, site?: number) {
  const parts = slices(allowed, site === undefined ? undefined : new Set([site]))
  if (!parts.length) return
  let total = 0
  for (const { locale, where } of parts) {
    const result = await req.payload.count({ ...scoped(req, locale), locale, collection, where })
    total += result.totalDocs
  }
  // A removed object grant does not amount to a zero-document site grant.
  if (total || (site === undefined ? [...allowed.values()].some(group => group.whole) : allowed.get(site)?.whole)) {
    return total
  }
}

const procurementCategories = ['procurement', 'disclosure']
async function procurementAccess(req: PayloadRequest, site: number, allowed: Coverage) {
  const grant = allowed.get(site)
  if (!grant) return false
  if (grant.whole) return true
  for (const { locale, where } of slices(allowed,new Set([site]))) {
    const result = await req.payload.find({ ...scoped(req,locale), collection:'posts', draft:true,
      select:{ site:true,category:true }, limit:1,
      where:{ and:[where,{category:{in:procurementCategories}}] } })
    if (result.docs.some(doc => doc.site === site && grant.objects.get(doc.id) === locale &&
        procurementCategories.includes(doc.category))) return true
  }
  return false
}

async function addDrafts(req: PayloadRequest, collection: Resource, allowed: Coverage,
  targets: Set<number>, flags: Set<number>, procurement = false) {
  const remaining = new Set([...targets].filter(id => !flags.has(id)))
  for (const { locale, where } of slices(allowed, remaining)) {
    const result = await req.payload.find({ ...scoped(req, locale), collection,
      draft: true, select: { site: true, _status: true }, limit: 0, pagination: false,
      where: { and: [where, { _status: { equals: 'draft' } },
        ...(procurement ? [{ category: { in: procurementCategories } },{bulletin:{exists:false}}] : [])] } })
    for (const doc of result.docs) {
      if (typeof doc.site !== 'number' || !remaining.has(doc.site) || doc._status !== 'draft') continue
      const group = allowed.get(doc.site)
      if (group?.whole === locale || group?.objects.get(doc.id) === locale) flags.add(doc.site)
    }
  }
}

// 停收仅影响新提交。经办人保留原授权，进入分箱无需页面草稿权限。
function intakeAccess(req: PayloadRequest, id: number): IntakeAccess {
  return {
    ...intakeRights(req.user,id),
    inquiry: hasAction(req.user, 'receive', id, 'inquiry'),
    supplier: hasAction(req.user, 'receive', id, 'supplier'),
    career: hasAction(req.user, 'receive', id, 'career'),
    form: hasAction(req.user, 'receive', id, 'form'),
    faqs: scopes(req.user, 'read', 'faqs').some(grant => grant.site === id),
    definitions: scopes(req.user, 'read', 'custom-forms').some(grant => grant.site === id),
  }
}

function nativeActions(req: PayloadRequest, entry: Entry & { jobs: boolean }, hasPages: boolean, hasProducts: boolean,
  posts: Coverage, procurement: boolean) {
  const { live, site, id } = entry
  const legacy = isLegacySite(live)
  const receives = (resource: string) => hasAction(req.user, 'receive', id, resource)
  const native: WorkbenchSite['native'] = {}
  if (legacy && (hasAction(req.user, 'read', id, 'sites') || can(req.user, 'configure', id, 'sites') ||
      can(req.user, 'publish', id, 'sites'))) native.site = true
  if (legacy && hasPages) native.pages = true
  if (procurement) native.procurement = true
  if (legacy && posts.has(id) &&
      (moduleEnabled(site, 'news') || moduleEnabled(site, 'procurement'))) native.posts = true
  if (legacy && moduleEnabled(site,'downloads') && hasAction(req.user,'read',id,'documents')) native.documents = true
  if (legacy && moduleEnabled(site,'certificates') && hasAction(req.user,'read',id,'certificates')) native.certificates = true
  if (native.posts && moduleEnabled(site, 'news') && can(req.user, 'edit', id, 'posts')) native.writePost = true
  if (entry.jobs) native.jobs = true
  if (scopes(req.user,'read','redirects').some(grant => grant.site === id)) native.redirects = true
  if (moduleEnabled(site,'investorRelations') &&
      scopes(req.user,'read','ir-reports').some(grant => grant.site === id)) native.irReports = true
  if (hasProducts && moduleEnabled(site, 'products')) native.products = true
  if (moduleEnabled(site,'products') && hasAction(req.user,'read',id,'product-categories')) native.productCategories = true
  if (native.products && can(req.user, 'edit', id, 'products')) native.editProduct = true
  if (hasAction(req.user, 'read', id, 'media') || legacy && hasAction(req.user, 'upload', id, 'media')) native.media = true
  // Stopping new submissions does not revoke a handler's duty to existing cases.
  if (receives('complaint') || can(req.user,'manageChannel',id,'complaint')) native.inbox = true
  if (receives('report') || can(req.user,'manageChannel',id,'report')) native.reports = true
  return native
}

function locale(value?: string): Language | undefined {
  return value === 'zh' || value === 'en' ? value : undefined
}

const readOnly: WorkbenchSite['permissions'] = {
  edit: false, preview: false, configure: false, publish: false, singlePage: false, history: false,
  upload: false, copy: false,
}

/** The command handler binds the actor, authorization generation and transaction. */
export async function readWorkbench(req: PayloadRequest, query: WorkbenchQuery, anchor?: string): Promise<WorkbenchPage> {
  if (!req.user || req.user.collection !== 'users') fail('LOGIN')
  const rows = await visibleSites(req)
  const entries = new Map(rows.map(row => [row.id, row]))
  // Keep lifecycle-only sites outside every editorial query, including draft
  // counts and preview issuance. An actual site grant takes precedence.
  const lifecycle = hasPlatform(req.user, 'site.lifecycle')
  const inventory = (await lifecycleInventory(req, lifecycle ? 'all' : 'delegated')).filter(row => !entries.has(row.id))
  const total = rows.length + inventory.length
  if (!total) return { sites: [], enterprises: [], total, matched: 0, page: 1 }
  const { bySite, enterprises } = await owners(req, [...rows, ...inventory])
  const marks = await readMarks(req)
  const pages = coverage(req, entries, 'pages')
  const products = coverage(req, entries, 'products')
  const posts = coverage(req, entries, 'posts')
  const legacyPosts: Coverage = new Map()
  const procurement: Coverage = new Map()
  for (const [id,grant] of posts) {
    const site = entries.get(id)?.site
    if (site?.designVersion !== 'v1') legacyPosts.set(id,grant)
    else if (moduleEnabled(site,'procurement')) procurement.set(id,grant)
  }
  const jobSites = new Set(scopes(req.user, 'read', 'jobs').map(grant => grant.site))
  const drafts = new Set(rows.filter(row => row.draft).map(row => row.id))
  const channels = await channelFlags(req,rows.filter(row => row.site.designVersion === 'v1').map(row => row.id))
  for (const [id,flags] of channels) if (flags.pending) drafts.add(id)
  const keyword = query.search.trim().normalize('NFKC').toLowerCase()
  const news = new Map<number,NewsSummary>()
  const readers = studioPostSites(req.user)
  async function includeNews(sites: Entry[]) {
    for (const { id,site } of sites) {
      if (!readers.has(id) || site.designVersion !== 'v1' || !moduleEnabled(site,'news') ||
          !validSlug(site.slug) || resolveDesign(site).kind !== 'v1') continue
      const summary = await newsSummary(req,String(id))
      if (!summary) continue
      news.set(id,summary)
      if (summary.drafts) drafts.add(id)
    }
  }
  // Load summaries before filtering only when the filter itself needs them.
  // Ordinary overview requests stay bounded to the visible sites.
  const filterNews = query.draft || !!keyword && Object.values(newsKeywords).some(value => value.includes(keyword))
  if (filterNews) await includeNews(rows)
  const candidates = rows.flatMap(entry => {
    const { id, live, site, name, locales } = entry
    const owner = bySite.get(id)
    const mark = marks.get(String(id))
    if ((query.enterprise && owner?.id !== query.enterprise) || (query.locale && !locales.includes(query.locale)) ||
        (query.favorite && !mark?.favorite)) return []
    const flags = channels.get(id)
    const intake = intakeAccess(req, id)
    const jobs = jobSites.has(id) && moduleEnabled(site, 'careers')
    const libraries = site.designVersion === 'v1' && libraryPermissions(req.user,id)
    const monitoring = site.designVersion === 'v1' && monitorPermissions(req.user,id)
    const transfer = site.designVersion === 'v1' && transferPermissions(req.user,id)
    const articles = news.get(id)
    if (keyword && ![name, site.shortName, owner?.name, live.name, live.shortName, live.domain, '/sites/' + live.slug,
      products.has(id) && moduleEnabled(site,'products') ? '产品与服务档案 更新产品 增加服务 产品目录' : '',
      moduleEnabled(site,'products') && hasAction(req.user,'read',id,'product-categories') ? '分类与筛选 整理目录 产品分类' : '',
      posts.has(id) && moduleEnabled(site,'procurement') ? '招采与相关公示 采购 招投标 招标' : '',
      isLegacySite(site) && posts.has(id) && moduleEnabled(site,'news') ? '新闻与公告 管理新闻' : '',
      isLegacySite(site) && moduleEnabled(site,'downloads') && hasAction(req.user,'read',id,'documents') ? '资料与文件版本 下载 PDF' : '',
      isLegacySite(site) && moduleEnabled(site,'certificates') && hasAction(req.user,'read',id,'certificates') ? '资质与证书' : '',
      articles ? newsKeywords.list : '', articles?.create ? newsKeywords.create : '',
      articles?.translate ? newsKeywords.translate : '', articles?.design ? newsKeywords.design : '',
      articles?.tasks.length ? newsKeywords.tasks : '',
      libraries && (hasAction(req.user,'edit',id,'pages') || can(req.user,'upload',id,'media')) ?
        '图片与使用位置 换图 图库 素材库' : hasAction(req.user,'read',id,'media') ? '素材库 图片' : '',
      (libraries ? can(req.user,'upload',id,'media') : isLegacySite(live) && hasAction(req.user,'upload',id,'media')) ?
        '上传图片 上传素材' : '',
      libraries && libraries.footage ? '相册与视频 影像 海报 字幕 文字稿' : '',
      libraries && libraries.documents ? '资料与文件版本 资料与 PDF 原件 下载 撤回' : '',
      libraries && libraries.qualifications ? '资质与荣誉 企业证书 续证 到期' : '',
      libraries && libraries.profiles ? '企业资料与文化 方针 沿革 里程碑' : '',
      libraries && libraries.units ? '成员与业务单位 单位卡 业务分工' : '',
      libraries && libraries.sharing ? '互链与资料许可 跨站 授权 共享 撤销' : '',
      libraries && libraries.journal ? '期刊 总号 年度号 编辑期次' : '',
      libraries && libraries.tour ? '基地与导览 点位 文字路线' : '',
      libraries && libraries.delivery ? '物质、形态与包装 CAS 交付形态' : '',
      libraries && libraries.technical && moduleEnabled(site,'products') ? '用途、牌号与技术指标 样品 加工 粒度 批次 检测方法与条件 导表核差' : '',
      libraries && libraries.prices && moduleEnabled(site,'prices') ? '价格与有效期 报价 续报 停报' : '',
      libraries && libraries.procurement && moduleEnabled(site,'procurement') ? '招采公告与结果 公示与披露' : '',
      moduleEnabled(site,'investorRelations') && can(req.user,'read',id,'ir-reports') ? '公示与披露 投资者报告' : '',
      libraries && libraries.application ? '应用与选型指南 应用专题' : '',
      libraries && libraries.supply ? '生产与供应状态 生产记录 供应核实 可供 供货' : '',
      discoveryVisible(req.user,live) ? '问题与修复 运营分析 内容健康与搜索收录' : '',
      monitoring && monitoring.quality ? '运营分析 体验与关键路径 性能 可访问性 无障碍' : '',
      monitoring && monitoring.incident ? '故障与应急 告警 值守' : '',
      monitoring && monitoring.runAudit ? '运行与审计 变更轨迹' : '',
      transfer && transfer.exchange ? '连接与数据交换 接业务系统 同步异常 字段映射' : '',
      transfer && transfer.offboard ? '站点移交与退出 迁站 交付 导出 退役 关站' : '',
      can(req.user,'statistics',id,'traffic') ? '内容与访问表现' : '',
      can(req.user,'statistics',id,'searchGaps') && moduleEnabled(live,'search') ? '搜索与需求 零结果' : '',
      hasAction(req.user,'statistics',id,'inquiry') || hasAction(req.user,'statistics',id,'career') ||
        hasAction(req.user,'statistics',id,'supplier') || hasAction(req.user,'statistics',id,'form') ? '受理与时效' : '',
      can(req.user,'configure',id,'redirects') ? '搜索与收录 旧链接 站点地图' : '',
      intake.routes ? '渠道、表单与隐私 收件去向 停收 保留规则 到期清理' : '',
      intake.contacts ? '联系与常见问题 联系方式 部门 电话 工作时间' : '',
      intake.faqs ? '常见问题 答复 问答 FAQ' : '',
      intake.definitions ? '自定义表单 表单定义' : '',
      intake.inquiry ? '商务咨询 商务询盘 询价 来件 收件' : '',
      hasAction(req.user,'receive',id,'complaint') || can(req.user,'manageChannel',id,'complaint') ? '投诉建议 处理投诉' : '',
      intake.supplier ? '供方准入 处理供方资料 供应商准入 供方审核 来件 收件' : '',
      intake.career ? '应聘收件 看投递 招聘投递 简历 来件' : '',
      intake.form ? '其他表单收件 报名 来件' : '',
      jobs ? '岗位与招聘信息 招聘岗位 发职位 关岗位' : '',
      flags?.links ? '友情链接 友链 页脚链接' : '', flags?.accounts ? '官方账号 社交账号 二维码 微信公众号 抖音号 视频号 企业微信' : '']
      .some(text => words(text).normalize('NFKC').toLowerCase().includes(keyword))) return []
    const position = site.designVersion === 'v1' && mark?.position && locales.includes(mark.position.locale)
      ? mark.position : undefined
    const updatedAt = site.updatedAt || live.updatedAt
    return [{ ...entry, owner, mark, position, updatedAt, intake, jobs }]
  })
  const overview = inventory.flatMap(row => {
    const owner = bySite.get(row.id)
    const locales: Language[] = row.bilingual ? ['zh', 'en'] : ['zh']
    if (query.draft || query.favorite || (query.enterprise && owner?.id !== query.enterprise) ||
        (query.locale && !locales.includes(query.locale))) return []
    if (keyword && ![row.name, row.shortName, owner?.name, '/sites/' + row.slug].some(value =>
      words(value).normalize('NFKC').toLowerCase().includes(keyword))) return []
    return [{ id: row.id, name: row.name, updatedAt: row.updatedAt, position: undefined, owner, locales, inventory: row }]
  })
  type Candidate = typeof candidates[number] | typeof overview[number]
  // A public-state filter needs eligibility before paging. Otherwise resolve
  // landing pages and originals only for the rows that will leave the server.
  async function publicState(items: Candidate[]) {
    const ids = items.flatMap(item => 'inventory' in item && item.inventory.state === 'active' ? [item.id] : [])
    const live = await publicOverviewSites(req, ids)
    const published = await publicDestinations(req, [...live, ...items.flatMap(item => 'live' in item ? [item.live] : [])])
    return { published, publicRows: new Map(live.map(row => [row.id, row])) }
  }
  const combined = [...candidates, ...overview]
  const filtered = query.state ? await publicState(combined) : undefined
  const markets = new Map<number,Awaited<ReturnType<typeof marketFlags>>>()
  async function includeContentDrafts(ids: Set<number>) {
    for (const id of ids) {
      const entry = entries.get(id)
      if (!entry || entry.site.designVersion!=='v1') continue
      const market = await marketFlags(req,String(id),entry.site,entry.live)
      markets.set(id,market)
      if (market.pending) drafts.add(id)
    }
    await addDrafts(req, 'pages', pages, ids, drafts)
    await addDrafts(req, 'products', products, ids, drafts)
    await addDrafts(req, 'posts', legacyPosts, ids, drafts)
    await addDrafts(req, 'posts', procurement, ids, drafts, true)
  }
  const state = (entry: Candidate, published: Set<number>): WorkbenchSite['state'] =>
    ('inventory' in entry ? entry.inventory.state : entry.live.siteStatus) === 'paused'
      ? 'paused' : published.has(entry.id) ? 'active' : 'staging'
  const eligible = combined.filter(row => !filtered || state(row, filtered.published) === query.state)
  if (query.draft) await includeContentDrafts(new Set(eligible.map(row => row.id)))
  const matches = eligible.filter(row => !query.draft || drafts.has(row.id))
  matches.sort((a, b) => {
    if (query.sort === 'name') return a.name.localeCompare(b.name, 'zh-CN') || a.id - b.id
    if (query.sort === 'recent') {
      const recent = (b.position?.time ?? '').localeCompare(a.position?.time ?? '')
      if (recent) return recent
    }
    return b.updatedAt.localeCompare(a.updatedAt) || a.id - b.id
  })
  // After an edit the selected site may have moved to another page. Resolve
  // the return point only inside the freshly authorized and filtered result.
  const index = anchor ? matches.findIndex(row => String(row.id) === anchor) : -1
  const page = index >= 0 ? Math.floor(index / query.size) + 1 :
    Math.min(query.page, Math.max(1, Math.ceil(matches.length / query.size)))
  const visible = matches.slice((page - 1) * query.size, page * query.size)
  const assigned = visible.filter(row => 'live' in row)
  if (!filterNews) await includeNews(assigned)
  const { published: destinations, publicRows } = filtered ?? await publicState(visible)
  if (!query.draft) await includeContentDrafts(new Set(assigned.map(row => row.id)))
  const covers = await workbenchCovers(req, assigned.filter(row => destinations.has(row.id) &&
    row.live.designVersion !== 'v1').map(row => row.live))
  const sites: WorkbenchSite[] = []
  const grants = accountPolicy(req.user).grants.filter(g => active(g))
  for (const entry of visible) {
    const management = siteManagement(req.user, entry.id)
    if ('inventory' in entry) {
      const { id, name, owner, inventory, locales, updatedAt } = entry
      const live = destinations.has(id) ? publicRows.get(id) : undefined
      sites.push({
        id: String(id), name, slug: inventory.slug, shortName: words(live?.shortName) || undefined,
        enterpriseId: owner?.id, enterpriseName: owner?.name, locales, updatedAt,
        state: state(entry, destinations), published: !!live, listed: !!live && directoryVisible(live),
        themeLabel: live ? themeLabel(live.theme) : inventory.state === 'paused' ? '已暂停' : '筹备中',
        overviewOnly: true, management, permissionLabel: management.superAdmin ? '超级管理员' : lifecycle ? '站点运维' : dutyLabels.site_access,
        studio: false, hasDrafts: false,
        favorite: false, favoriteVersion: 0, permissions: { ...readOnly }, native: {},
      })
      continue
    }
    const { id, live, site, name, locales, owner, position, mark, updatedAt } = entry
    const pageCount = await countContent(req, 'pages', pages, id)
    const productCount = await countContent(req, 'products', products, id)
    const studio = resolveDesign(site).kind === 'v1' && validSlug(site.slug) &&
      (news.has(id) || channels.get(id)?.links || channels.get(id)?.accounts || Object.values(libraryPermissions(req.user,id)).some(Boolean) ||
        pageCount !== undefined || can(req.user, 'upload', id, 'media') || can(req.user, 'configure', id, 'sites') ||
        can(req.user, 'publish', id, 'sites') || siteHistoryAccess(req.user,id).history ||
        can(req.user,'releaseAudit',id,'sites') || Object.values(monitorPermissions(req.user,id)).some(Boolean) ||
        Object.values(transferPermissions(req.user,id)).some(Boolean))
    const context = studio ? await studioContext(req, { ...site }, { ...live }, channels.get(id),
      { news:news.get(id),market:markets.get(id) }) : undefined
    const published = destinations.has(id)
    const preferred = query.locale || position?.locale
    const previewLocale = preferred && scopes(req.user,'preview','pages').some(grant =>
      grant.site === id && (!grant.locale || grant.locale === preferred)) ? preferred : locale(context?.previewLocale)
    const thumbnail = context?.permissions.preview && previewLocale && pageCount && site.slug === live.slug
      ? await workbenchThumbnail(req,site,previewLocale,position) : undefined
    const duties = new Set(grants.filter(g => g.site === id).map(g => dutyLabels[g.duty]))
    sites.push({
      id: String(id), name, shortName: words(site.shortName) || undefined, slug: words(live.slug),
      enterpriseId: owner?.id, enterpriseName: owner?.name, themeLabel: themeLabel(site.theme),
      state: state(entry, destinations), published, listed: published && directoryVisible(live), locales, updatedAt,
      favorite: mark?.favorite ?? false, favoriteVersion: mark?.favoriteVersion ?? 0,
      position: studio ? position : undefined, cover: covers.get(id), thumbnail, hasDrafts: drafts.has(id),
      pageCount, productCount,
      ...(context?.news && { news:context.news }),
      studio, revision: context?.revision, draftListed: context?.draftListed,
      directoryGroupChange: context?.directoryGroupChange, readLocale: locale(context?.readLocale),
      previewLocale, management, permissionLabel: management.superAdmin ? '超级管理员' : [...duties].join(' · ') || '只读',
      permissions: context ? {
        ...context.permissions,
        first: context.permissions.first && live.siteStatus === 'staging' &&
          site.siteStatus === 'staging' && live._status !== 'published',
      } : { ...readOnly },
      intake: entry.intake,
      discovery: discoveryVisible(req.user,live),
      native: nativeActions(req, entry, pageCount !== undefined, productCount !== undefined, posts,
        await procurementAccess(req,id,procurement)),
    })
  }
  return { sites, enterprises, total, matched: matches.length, page,
    pageCount: await countContent(req, 'pages', pages), productCount: await countContent(req, 'products', products) }
}
