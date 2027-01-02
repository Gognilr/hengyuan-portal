import React from 'react'
import { headers } from 'next/headers'
import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { AccountAccess } from './AccountAccess'
import {ClaimInquiry} from './ClaimInquiry'
import {pendingLink,pendingWork} from './pendingInquiries'
import { themeLabel } from '../../lib/builder/workbench-contract'
import { THEMES, type ThemeKey } from '../../lib/themes'
import { moduleEnabled } from '../../access/publicSite'
import { isLegacySite } from '../../lib/builder/legacy'
import { BuilderWorkspace } from './builder/BuilderWorkspace'
import { AccountStudio } from './builder/StudioHeader'
import type { LandingAction } from './builder/workbench-actions'
import { isContentSection } from './builder/content-modules'
import { numericId } from './builder/transport'
import { getBuilderAccess, studioAccount } from './builderAccess'
import { currentAccount, type Actor } from '../../access/current'
import { inquiryQueue, needsHandler, ordinaryQueues } from '../../access/inbox'
import { active, can, effectiveGrants, hasAction, hasPlatform, policyVersion, scopes, siteIds, type TenantUser } from '../../access/policy'
import { dutyLabels } from '../../access/account-contract'
import type { Inquiry } from '../../payload-types'

interface DashboardProps {
  payload?: Payload
  user?: TenantUser | null
  searchParams?: Record<string, string | string[] | undefined>
}

const CATEGORY_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  inquiry: { label: '商务询价', color: 'var(--qy-accent)', bg: 'var(--qy-verified-bg)' },
  career: { label: '招聘投递', color: 'var(--qy-accent)', bg: 'var(--qy-fill)' },
}

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  new: { label: '待受理', color: 'var(--qy-warn)' },
  processing: { label: '跟进中', color: 'var(--qy-accent)' },
  resolved: { label: '已办结', color: 'var(--qy-body)' },
  archived: { label: '已归档', color: 'var(--qy-muted)' },
}

async function dashboardRequest(payload: Payload, expected: TenantUser) {
  const { user } = await payload.auth({ headers: await headers() })
  if (!user || user.collection !== 'users' || user.id !== expected.id ||
      !('_sid' in user) || typeof user._sid !== 'string' || !user._sid) return null
  return createLocalReq({ user, fallbackLocale: false }, payload)
}

type ClaimRow = Pick<Inquiry, 'id' | 'site' | 'category' | 'status' | 'isAnonymous' | 'sourcePage' |
  'claimedBy' | 'claimedAt' | 'claimedByName' | 'assignedTo'>
async function claimControl(req: PayloadRequest, user: Actor, row: ClaimRow) {
  const site = typeof row.site === 'object' ? row.site.id : row.site
  const queue = inquiryQueue(row)
  if (!queue || !can(user, 'receive', site, queue, row.id)) return null
  const available = (row.status === 'new' && row.assignedTo == null && row.claimedBy == null && !row.claimedAt) ||
    (row.status === 'processing' && await needsHandler(req, row.assignedTo ?? row.claimedBy, site, queue, row.id))
  const binding = user.id + '/' + policyVersion(user)
  return <ClaimInquiry key={binding + '/' + row.id} id={row.id} binding={binding}
    claimable={available && can(user, 'claim', site, queue, row.id)}
    byName={row.claimedByName} claimedAt={row.claimedAt} />
}

export async function ClaimInquiryControl(props: DashboardProps & { id?: string | number }) {
  const { payload, user: expected, id } = props
  if (!payload || !expected || !id) return null
  const req = await dashboardRequest(payload, expected)
  const user = req && await currentAccount(req)
  if (!user) return null
  const row = await payload.findByID({
    collection: 'inquiries', id, user, overrideAccess: false, disableErrors: true, depth: 0,
    select: { site: true, category: true, status: true, isAnonymous: true, sourcePage: true,
      claimedBy: true, claimedAt: true, claimedByName: true, assignedTo: true },
  })
  return row && req ? claimControl(req, user, row) : null
}

// Standalone dashboard for the root route. Every other view uses Payload's template.
export async function StudioDashboard({ payload, user: expected, searchParams }: Required<DashboardProps>) {
  if (!expected || searchParams.native === '1' || searchParams.inboxSite !== undefined) return null
  const user = await studioAccount(payload, expected)
  if (!user) return null
  const canCreateSite = hasPlatform(user, 'site.create')
  const siteId = searchParams.studioSite
  const action = searchParams.studioAction
  const locale = searchParams.studioLocale
  const product = searchParams.studioProduct
  const landing = typeof siteId === 'string' && siteIds(user).some(id => String(id) === siteId) &&
    (action === 'content' || isContentSection(action) ||
      action === 'edit' || action === 'newPage' || action === 'appearance' || action === 'settings' || action === 'news' ||
      ((action === 'complaint' || action === 'report') &&
        (hasAction(user,'receive',siteId,action) || can(user,'manageChannel',siteId,action))))
    ? { siteId, action } as const : undefined
  return <div className="qy-workspace" id="website-studio">
    <BuilderWorkspace actorId={String(user.id)} role={user.role}
      landing={landing && {
        ...landing,
        productId: landing.action === 'products' && numericId(product) ? product : undefined,
        locale: locale === 'zh' || locale === 'en' ? locale : undefined,
      }} startOverview={searchParams.overview === '1' || siteId !== undefined}
      startCreate={!siteId && canCreateSite && searchParams.newSite === '1'}
      assistEnabled={process.env.PORTAL_OFFLINE_ASSIST === '1'} />
  </div>
}

export async function PlatformDashboard(props: DashboardProps) {
  const { payload, user: expected } = props
  if (!payload || !expected) return null
  const req = await dashboardRequest(payload, expected)
  if (!req) return null
  const user = await currentAccount(req)
  if (!user) return null
  const grants = effectiveGrants(user)
  const canCreateSite = hasPlatform(user, 'site.create')
  const builderAccess = await getBuilderAccess(payload, user)
  const selected = props.searchParams?.inboxSite
  const workspace = builderAccess?.kind === 'ready'
  const allowedSiteIds = siteIds(user).filter(id => selected === undefined || String(id) === selected)
  const scoped = { overrideAccess: false, user, depth: 0, disableErrors: true } as const
  const siteIndex = allowedSiteIds.length ? await payload.find({
    ...scoped, collection: 'sites', where: { id: { in: allowedSiteIds } }, locale: 'zh',
    sort: 'id', limit: 0, pagination: false,
    select: { name: true, shortName: true, theme: true, brandPrimary: true, logoMonogram: true,
      domain: true, slug: true, enabledModules: true, designVersion: true, _status: true, siteStatus: true },
  }) : null
  const sites = siteIndex?.docs ?? []
  const siteTotal = siteIndex?.totalDocs ?? 0
  const requested = Number(props.searchParams?.sitePage)
  const last = Math.max(1, Math.ceil(siteTotal / 12))
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, last) : 1
  const visibleSites = sites.slice((page - 1) * 12, page * 12)
  const inboxSite = selected === undefined && sites.length === 1 ? sites[0]
    : sites.find(site => String(site.id) === selected)
  const siteId = inboxSite?.id
  const hasSupplier = siteId != null && moduleEnabled(inboxSite, 'suppliers') && hasAction(user, 'receive', siteId, 'supplier')
  const visibleIds = new Set(sites.map(s => s.id))
  const readable = (resource: string) => scopes(user, 'read', resource)
    .some(s => visibleIds.has(s.site) && (!s.locale || s.locale === 'zh'))
  const content = { ...scoped, where: { site: { in: sites.map(s => s.id) } }, limit: 0, pagination: false } as const
  const summary = { site: true, _status: true } as const
  const [pagesRes, productsRes, postsRes, pricesRes, certsRes, suppliers, pending] = await Promise.all([
    readable('pages') ? payload.find({ ...content, collection: 'pages', select: summary }) : null,
    readable('products') ? payload.find({ ...content, collection: 'products', select: summary }) : null,
    readable('posts') ? payload.find({ ...content, collection: 'posts', select: summary }) : null,
    readable('prices') ? payload.find({ ...content, collection: 'prices', select: { archived: true, validUntil: true } }) : null,
    readable('certificates') ? payload.find({ ...content, collection: 'certificates', select: { validUntil: true } }) : null,
    hasSupplier ? Promise.all([
      payload.count({ ...scoped, collection: 'suppliers', where: { site: { equals: siteId } } }),
      payload.count({ ...scoped, collection: 'suppliers', where: {
        site: { equals: siteId }, status: { in: ['pending', 'reviewing'] },
      } }),
    ]) : null,
    pendingWork(payload, user, siteId),
  ])
  const fresh = await currentAccount(req)
  if (!fresh || policyVersion(fresh) !== policyVersion(user) || grants.some(grant => !active(grant))) return null
  const pages = pagesRes?.docs ?? []
  const products = productsRes?.docs ?? []
  const posts = postsRes?.docs ?? []
  const prices = pricesRes?.docs ?? []
  const certificates = certsRes?.docs ?? []
  const inquiries = pending.latest
  const canReadLeads = pending.total != null
  const now = Date.now()
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000
  const expiringOrExpiredCerts = certificates.filter(
    (c) => c.validUntil && new Date(c.validUntil).getTime() <= now + thirtyDaysMs,
  )
  const pendingSuppliers = suppliers?.[1].totalDocs
  const activePricesCount = prices.filter(
    (p) => !p.archived && p.validUntil && new Date(p.validUntil).getTime() >= now,
  ).length

  const draftCount =
    pages.filter((d) => d._status === 'draft').length +
    products.filter((d) => d._status === 'draft').length +
    posts.filter((d) => d._status === 'draft').length

  function countsBySite(rows: { site?: number | { id: number } | null }[]) {
    const counts = new Map<number, number>()
    for (const row of rows) {
      const id = typeof row.site === 'number' ? row.site : row.site?.id
      if (id && visibleIds.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return counts
  }
  const pagesBySite = countsBySite(pages)
  const productsBySite = countsBySite(products)
  const legacyOnly = selected === undefined && sites.every(isLegacySite)

  return (
    <div className="hy-dashboard">
      {/* 顶部总控栏 */}
      <div className="hy-dash-header">
        <div>
          <div className="hy-dash-title-row">
            <h1 className="hy-dash-title">千屿工作室</h1>
            <span className="hy-role-pill">{[...new Set(grants.map(g => dutyLabels[g.duty]))].join('、') || '未分配职责'}</span>
          </div>
          <p className="hy-dash-subtitle">
            <span>当前账号 <strong>{user.displayName || user.email}</strong></span>
            {sites.length > 0 && (
              <span className="hy-scope-note">
                仅展示与维护已授权企业站点
              </span>
            )}
          </p>
        </div>

        <div className="hy-dash-actions">
          {workspace && <a className="hy-btn hy-btn-outline" href="/admin?overview=1">返回千屿工作室</a>}
          {canCreateSite && workspace && (
            <a href="/admin?newSite=1#website-studio" className="hy-btn hy-btn-primary">
              {!sites.length ? '创建第一个网站' : '新建网站'}
            </a>
          )}
          {legacyOnly && sites.some(site => can(user, 'edit', site.id, 'pages')) && <a href="/admin/collections/pages/create" className="hy-btn hy-btn-outline">
            新建页面
          </a>}
          {legacyOnly && sites.some(site => (moduleEnabled(site, 'news') || moduleEnabled(site, 'procurement')) && can(user, 'edit', site.id, 'posts')) && <a href="/admin/collections/posts/create" className="hy-btn hy-btn-outline">
            新建新闻/招采
          </a>}
          <a href="/" target="_blank" rel="noreferrer" className="hy-btn hy-btn-ghost">
            集团门户总览
          </a>
        </div>
      </div>

      {!workspace && <p role="status" className="hy-section-desc">
        {process.env.PORTAL_BUILDER_V1 === '1' ? '千屿工作室暂时无法使用，请重新登录或联系平台管理员。' :
          '千屿工作室尚未启用，请联系平台管理员。'}
        新建网站和新版网站的页面、外观维护需使用工作室。旧版网站及已授权的原后台业务可继续维护。
      </p>}
      {workspace && selected === undefined && props.searchParams?.native === '1'
        ? <AccountStudio account={user.displayName || user.email}
          roleLabel={[...new Set(grants.map(g => dutyLabels[g.duty]))].join('、') || '未分配职责'}>
          <AccountAccess />
        </AccountStudio>
        : <div id="account-access"><AccountAccess /></div>}

      {sites.length > 0 && <div className="hy-kpi-grid">
        <div className="hy-kpi-card" data-tone="accent">
          <div className="hy-kpi-label">已托管公司官网</div>
          <div className="hy-kpi-value">{siteTotal}</div>
          <div className="hy-kpi-meta">授权范围内的站点、双语内容与发布状态</div>
        </div>
        {(pagesRes || productsRes || postsRes) && <div className="hy-kpi-card" data-tone={draftCount > 0 ? 'warn' : undefined}>
          <div className="hy-kpi-label">待审核 / 草稿内容</div>
          <div className={draftCount > 0 ? 'hy-kpi-value hy-kpi-value-warn' : 'hy-kpi-value'}>
            {draftCount}
          </div>
          <div className="hy-kpi-meta">
            {[pagesRes && '页面 ' + pagesRes.totalDocs, productsRes && '产品 ' + productsRes.totalDocs,
              postsRes && '资讯公告 ' + postsRes.totalDocs].filter(Boolean).join(' / ')}
          </div>
        </div>}
        {canReadLeads && <div className="hy-kpi-card" data-tone={pending.total ? 'accent' : undefined}>
          <div className="hy-kpi-label">{inboxSite?.shortName} 未闭环线索</div>
          <div className={pending.total ? 'hy-kpi-value hy-kpi-value-accent' : 'hy-kpi-value'}>
            {pending.total}
          </div>
          <div className="hy-kpi-meta">
            <a href={pendingLink(siteId)}>查看未闭环明细</a><br/>
            {pending.byCategory.map(({category,count}) => CATEGORY_LABELS[category].label + ' ' + count).join(' / ')}
          </div>
        </div>}
        {(productsRes || pricesRes) && <div className="hy-kpi-card">
          <div className="hy-kpi-label">产品总数 / 当期有效报价</div>
          <div className="hy-kpi-value">
            {productsRes ? productsRes.totalDocs : '—'}
            <span className="hy-kpi-sep">/</span>
            {pricesRes ? activePricesCount : '—'}
          </div>
          <div className="hy-kpi-meta">过期报价自动归档，支持多牌号与 TDS 下载</div>
        </div>}
        {(suppliers || certsRes) && <div className="hy-kpi-card" data-tone={expiringOrExpiredCerts.length > 0 ? 'warn' : undefined}>
          <div className="hy-kpi-label">{suppliers && inboxSite?.shortName + ' '}历史待审供方 / 资质预警</div>
          <div className="hy-kpi-value">
            <span className={pendingSuppliers ? 'hy-kpi-value-accent' : undefined}>
              {pendingSuppliers ?? '—'}
            </span>
            <span className="hy-kpi-sep">/</span>
            <span className={expiringOrExpiredCerts.length > 0 ? 'hy-kpi-value-warn' : undefined}>
              {certsRes ? expiringOrExpiredCerts.length : '—'}
            </span>
          </div>
          <div className="hy-kpi-meta">
            {suppliers && <>原后台供方申请 {suppliers[0].totalDocs}，新申请在工作台“供方准入”办理</>}
            {suppliers && certsRes && '；'}
            {certsRes && <>30天内到期或已过期资质 {expiringOrExpiredCerts.length} 项</>}
          </div>
        </div>}
      </div>}

      {/* 公司站点矩阵 */}
      {sites.length > 0 && <div className="hy-section-block">
        <div className="hy-section-head">
          <div>
            <h2 className="hy-section-title">下属公司官网矩阵</h2>
            <p className="hy-section-desc">
              共 {siteTotal} 个网站 · 第 {page} / {last} 页
              {page > 1 && <a href={'/admin?native=1&sitePage=' + (page - 1)}>　上一页</a>}
              {page < last && <a href={'/admin?native=1&sitePage=' + (page + 1)}>　下一页</a>}
            </p>
          </div>
          {legacyOnly && sites.some(site => can(user, 'configure', site.id, 'sites', site.id)) &&
          <a href="/admin/collections/sites" className="hy-link-more">
            管理旧版站点
          </a>}
        </div>

        <div className="hy-sites-grid">
          {visibleSites.map((site) => {
            const themeInfo = Object.hasOwn(THEMES, site.theme) ? THEMES[site.theme as ThemeKey] : undefined
            const sitePages = pagesBySite.get(site.id) ?? 0
            const siteProducts = productsBySite.get(site.id) ?? 0
            const visible = (resource: string) => scopes(user, 'read', resource).some(s => s.site === site.id && (!s.locale || s.locale === 'zh'))
            const receives = (queue: string) => hasAction(user, 'receive', site.id, queue)
            const summaryAvailable = ordinaryQueues.some(receives) || receives('supplier')
            const legacy = isLegacySite(site)
            const studio = workspace && site.designVersion === 'v1'
            const open = (action: LandingAction) => '/admin?studioSite=' + site.id + '&studioAction=' + action
            const configure = can(user, 'configure', site.id, 'sites', site.id)
            const content = (slug: string) => '/admin/collections/' + slug + '?where[site][equals]=' + site.id

            const activeMods = [
              moduleEnabled(site, 'products') && '产品矩阵',
              moduleEnabled(site, 'prices') && '参考报价',
              moduleEnabled(site, 'downloads') && '下载中心',
              moduleEnabled(site, 'certificates') && '资质专利库',
              moduleEnabled(site, 'suppliers') && '阳光供应链',
              moduleEnabled(site, 'selfService') && '自助查询/FAQ',
              moduleEnabled(site, 'customForms') && '零代码表单',
              moduleEnabled(site, 'investorRelations') && '投资者关系',
            ].filter(Boolean) as string[]

            return (
              <div key={site.id} className="hy-site-card">
                <div
                  className="hy-site-banner"
                  style={{ '--site-accent': site.brandPrimary || themeInfo?.primary || 'var(--qy-accent)' } as React.CSSProperties}
                >
                  <div className="hy-site-banner-top">
                    <span className="hy-site-monogram">{site.logoMonogram || site.shortName?.slice(0, 1)}</span>
                    <span className="hy-theme-badge">{themeLabel(site.theme)}</span>
                  </div>
                  <div className="hy-site-name">{site.name}</div>
                  <div className="hy-site-domain">
                    {site.domain} · /sites/{site.slug}
                  </div>
                </div>

                <div className="hy-site-body">
                  <div className="hy-site-metrics">
                    <div>
                      <span>页面数</span>
                      <strong>{visible('pages') ? sitePages : '—'}</strong>
                    </div>
                    <div>
                      <span>产品数</span>
                      <strong>{visible('products') ? siteProducts : '—'}</strong>
                    </div>
                    {summaryAvailable && <div>
                      <span>待办线索</span>
                      <strong>
                        <a href={siteId === site.id && canReadLeads ? pendingLink(site.id) :
                          `/admin?inboxSite=${site.id}`}>查看待办</a>
                      </strong>
                    </div>}
                  </div>

                  <div className="hy-mod-tags">
                    {activeMods.map((m) => (
                      <span key={m} className="hy-mod-tag">
                        {m}
                      </span>
                    ))}
                  </div>

                  <div className="hy-site-actions">
                    {site.siteStatus === 'active' && site._status === 'published' && <a
                      href={`/sites/${encodeURIComponent(site.slug)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hy-site-btn hy-site-btn-primary"
                    >
                      打开前台 ↗
                    </a>}
                    {legacy && configure && <a
                      href={`/admin/collections/sites/${site.id}`}
                      className="hy-site-btn"
                    >
                      换肤与配置
                    </a>}
                    {legacy && hasAction(user, 'edit', site.id, 'pages') && <a
                      href={`/admin/collections/pages?where[site][equals]=${site.id}`}
                      className="hy-site-btn"
                    >
                      页面编排
                    </a>}
                    {studio && configure && <>
                      <a className="hy-site-btn" href={open('appearance')}>品牌与页眉页脚</a>
                      <a className="hy-site-btn" href={open('settings')}>站点设置</a>
                    </>}
                    {studio && hasAction(user, 'edit', site.id, 'pages') &&
                      <a className="hy-site-btn" href={open('edit')}>编辑页面</a>}
                    {studio && site.siteStatus !== 'paused' && can(user, 'edit', site.id, 'pages') &&
                      <a className="hy-site-btn" href={open('newPage')}>新建普通页</a>}
                    {studio && moduleEnabled(site, 'news') && scopes(user,'read','posts').some(g => g.site === site.id && !g.locale) &&
                      <a className="hy-site-btn" href={open('news')}>新闻与公告</a>}
                    {legacy && scopes(user,'read','posts').some(g => g.site === site.id && !g.newsOnly && (!g.locale || g.locale === 'zh')) &&
                      (moduleEnabled(site, 'news') || moduleEnabled(site, 'procurement')) &&
                      <a className="hy-site-btn" href={content('posts')}>新闻与招采</a>}
                    {!legacy && moduleEnabled(site, 'procurement') && scopes(user,'read','posts')
                      .some(g => g.site === site.id && !g.newsOnly && !g.objectId && (!g.locale || g.locale === 'zh')) &&
                      <a className="hy-site-btn" href={content('posts') + '&where[category][in][0]=procurement&where[category][in][1]=disclosure'}>招采与相关公示</a>}
                    {visible('products') && moduleEnabled(site,'products') &&
                      <a className="hy-site-btn" href={content('products')}>产品</a>}
                    {visible('jobs') && moduleEnabled(site,'careers') &&
                      <a className="hy-site-btn" href={content('jobs')}>岗位与招聘信息</a>}
                    {receives('supplier') && <a className="hy-site-btn" href={`/admin/collections/suppliers?where[site][equals]=${site.id}`}>历史供方申请</a>}
                    {receives('form') && <a className="hy-site-btn" href={`/admin/collections/form-submissions?where[site][equals]=${site.id}`}>表单来件</a>}
                    {workspace && (['complaint','report'] as const).map(queue =>
                      (receives(queue) || can(user,'manageChannel',site.id,queue)) &&
                      <a key={queue} className="hy-site-btn" href={`/admin?studioSite=${site.id}&studioAction=${queue}`}>
                        {queue === 'complaint' ? '投诉建议' : '违规举报'}</a>)}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>}

      {/* 最新待处理线索快览 */}
      {canReadLeads && <div className="hy-section-block" id="inbox">
        <div className="hy-section-head">
          <div>
            <h2 className="hy-section-title">{inboxSite?.shortName} · 未闭环线索 · 最早待办优先</h2>
            <p className="hy-section-desc">
              仅显示当前职责可查看的原后台线索，按创建时间从早到晚排列。
              {siteId != null && hasAction(user,'receive',siteId,'career') && '渠道投递请到工作台“应聘收件”办理。'}
            </p>
          </div>
          <a href={pendingLink(siteId)} className="hy-link-more">
            查看全部未闭环线索 →
          </a>
        </div>

        <div className="hy-table-wrap">
          <table className="hy-table">
            <thead>
              <tr>
                <th>工单编号</th>
                <th>类别</th>
                <th>所属公司</th>
                <th>联系人 / 单位</th>
                <th>意向产品 / 岗位</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {inquiries.slice(0, 6).map((item) => {
                const cat = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.inquiry
                const st = STATUS_LABELS[item.status] || STATUS_LABELS.new
                const siteName = inboxSite?.shortName || inboxSite?.name
                return (
                  <tr key={item.id}>
                    <td className="hy-mono">#{item.id}</td>
                    <td>
                      <span
                        className="hy-cat-pill"
                        style={{ color: cat.color, background: cat.bg }}
                      >
                        {cat.label}
                      </span>
                    </td>
                    <td>{siteName}</td>
                    <td>
                      <strong>{item.contactName}</strong>
                      {item.companyName ? ` · ${item.companyName}` : ''}
                    </td>
                    <td>{item.productInterest || '—'}</td>
                    <td>
                      <span style={{ color: st.color, fontWeight: 600 }}>{st.label}</span>
                    </td>
                    <td>
                      <a href={`/admin/collections/inquiries/${item.id}`} className="hy-row-link">
                        查看工单
                      </a>
                      {claimControl(req, user, item)}
                    </td>
                  </tr>
                )
              })}
              {inquiries.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '24px', opacity: 0.65 }}>
                    当前没有未闭环线索
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>}
    </div>
  )
}
