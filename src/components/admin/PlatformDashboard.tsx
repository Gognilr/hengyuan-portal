import React from 'react'
import type { Payload } from 'payload'
import {ClaimInquiry} from './ClaimInquiry'
import {pendingLink,pendingWork} from './pendingInquiries'
import { BuilderEntry } from './BuilderEntry'
import { BuilderWorkspace } from './builder/BuilderWorkspace'
import { getBuilderAccess } from './builderAccess'
import { getUserSiteIds, isSuperAdmin, type TenantUser } from '../../access/tenantAccess'

interface DashboardProps {
  payload?: Payload
  user?: TenantUser | null
}

const THEME_META: Record<
  string,
  { label: string; accent: string; bg: string; text: string }
> = {
  'industrial-blue-dark': {
    label: '极夜工业蓝黑',
    accent: '#0052D9',
    bg: '#080D17',
    text: '#E2E8F0',
  },
  'enterprise-navy': {
    label: '深海集团蓝金',
    accent: '#B8893A',
    bg: '#0B2D5B',
    text: '#F8FAFC',
  },
  'modern-chemical': {
    label: '洁净银白钴蓝',
    accent: '#1D4ED8',
    bg: '#1E3A8A',
    text: '#F8FAFC',
  },
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: '平台超级管理员',
  site_admin: '子公司管理员',
  site_editor: '子公司内容编辑',
   business:'商务专员', hr:'招聘专员', compliance:'合规专员', procurement:'招采专员',
}

const CATEGORY_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  inquiry: { label: '商务询价', color: '#0052D9', bg: 'rgba(0, 82, 217, 0.1)' },
  complaint: { label: '合规投诉', color: '#B45309', bg: 'rgba(217, 119, 6, 0.12)' },
  career: { label: '招聘投递', color: '#0B2D5B', bg: 'rgba(11, 45, 91, 0.1)' },
}

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  new: { label: '待受理', color: '#D97706' },
  processing: { label: '跟进中', color: '#0052D9' },
  resolved: { label: '已办结', color: '#334155' },
  archived: { label: '已归档', color: '#64748B' },
}

function NoStudioSite() {
  return <section className="hy-section-block" aria-label="网站工作室">
    <p>目前没有可编辑的网站。请联系平台管理员分配权限。</p>
  </section>
}

export async function PlatformDashboard(props: DashboardProps) {
  const payload = props.payload
  const user = props.user

  if (!payload || !user) {
    return null
  }

  const superAdmin = isSuperAdmin(user)
  const allowedSiteIds = getUserSiteIds(user)

  const studioAccess = getBuilderAccess(payload, user)
  if (!superAdmin && allowedSiteIds.length === 0) {
    return (await studioAccess)?.kind === 'unassigned' ? <NoStudioSite /> : null
  }
  const siteWhere: any = superAdmin
    ? {}
    : { id: { in: allowedSiteIds.length > 0 ? allowedSiteIds : [-1] } }

  const tenantWhere: any = superAdmin
    ? {}
    : { site: { in: allowedSiteIds.length > 0 ? allowedSiteIds : [-1] } }

  const [
    sitesRes,
    pagesRes,
    productsRes,
    postsRes,
    pricesRes,
    suppliersRes,
    certsRes,
    builderAccess,
  ] = await Promise.all([
    payload.find({
      collection: 'sites',
      where: siteWhere,
      limit: 50,
      locale: 'zh',
      sort: 'createdAt',
      overrideAccess: false, user:user as any,
    }),
    payload.find({
      collection: 'pages',
      where: tenantWhere,
      limit: 200,
      depth: 0,
      overrideAccess: false, user:user as any,
    }),
    payload.find({
      collection: 'products',
      where: tenantWhere,
      limit: 200,
      depth: 0,
      overrideAccess: false, user:user as any,
    }),
    payload.find({
      collection: 'posts',
      where: tenantWhere,
      limit: 200,
      depth: 0,
      overrideAccess: false, user:user as any,
    }),
    payload.find({
      collection: 'prices',
      where: tenantWhere,
      limit: 200,
      depth: 0,
      overrideAccess: false, user:user as any,
    }),
    (superAdmin || ['site_admin','procurement'].includes(user.role || '')) ? payload.find({
      collection: 'suppliers',
      where: tenantWhere,
      limit: 100,
      depth: 0,
      overrideAccess: false, user:user as any,
    }) : {docs:[],totalDocs:0},
    payload.find({
      collection: 'certificates',
      where: tenantWhere,
      limit: 100,
      depth: 0,
      overrideAccess: false, user:user as any,
    }),
    studioAccess,
  ])

  const sites = sitesRes.docs as any[]
  const pages = pagesRes.docs as any[]
  const products = productsRes.docs as any[]
  const posts = postsRes.docs as any[]
  const prices = pricesRes.docs as any[]
  const canReadLeads=superAdmin || ['site_admin','business','compliance','hr'].includes(user.role || '')
  const pending=await pendingWork(payload,user,sites,canReadLeads)
  const inquiries=pending.latest as any[]
  const suppliers = suppliersRes.docs as any[]
  const certificates = certsRes.docs as any[]

  const now = Date.now()
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000
  const expiringOrExpiredCerts = certificates.filter(
    (c) => c.validUntil && new Date(c.validUntil).getTime() <= now + thirtyDaysMs,
  )
  const pendingSuppliers = suppliers.filter(
    (s) => s.status === 'pending' || s.status === 'reviewing',
  )
  const activePricesCount = prices.filter(
    (p) => !p.archived && p.validUntil && new Date(p.validUntil).getTime() >= now,
  ).length

  const draftCount =
    pages.filter((d) => d._status === 'draft').length +
    products.filter((d) => d._status === 'draft').length +
    posts.filter((d) => d._status === 'draft').length

  const [inquiryCount,complaintCount,careerCount]=pending.byCategory

  const resolveSiteId = (rel: any) =>
    typeof rel === 'object' && rel !== null ? String(rel.id) : String(rel ?? '')

  return (
    <div className="hy-dashboard">
      {/* 顶部总控横幅 */}
      <div className="hy-dash-header">
        <div>
          <div className="hy-dash-eyebrow">HENGYUAN MULTI-SITE CONTROL CENTER</div>
          <h1 className="hy-dash-title">恒源多站门户总控仪表盘</h1>
          <p className="hy-dash-subtitle">
            当前账号：<strong>{(user as any).displayName || (user as any).email}</strong>
            <span className="hy-role-pill">{ROLE_LABELS[user.role || 'site_editor'] || '运营人员'}</span>
            {!superAdmin && (
              <span style={{ marginLeft: '8px', opacity: 0.85 }}>
                · 多租户隔离模式（仅展示与维护已授权公司数据）
              </span>
            )}
          </p>
        </div>

        <div className="hy-dash-actions">
          {superAdmin && (
            <a href="/admin/collections/sites/create" className="hy-btn hy-btn-primary">
              + 新建公司官网
            </a>
          )}
          <a href="/admin/collections/pages/create" className="hy-btn hy-btn-outline">
            + 新建页面
          </a>
          <a href="/admin/collections/posts/create" className="hy-btn hy-btn-outline">
            + 发布新闻/招采
          </a>
          <a href="/" target="_blank" rel="noreferrer" className="hy-btn hy-btn-ghost">
            集团门户总览 ↗
          </a>
        </div>
      </div>

      {builderAccess?.kind === 'unassigned' && <NoStudioSite />}
      {builderAccess?.kind === 'ready' && <BuilderEntry key={builderAccess.actorId + ':' + builderAccess.role}>
        <BuilderWorkspace actorId={builderAccess.actorId} role={builderAccess.role}
          assistEnabled={process.env.PORTAL_OFFLINE_ASSIST === '1'} />
      </BuilderEntry>}

      {/* 四大核心运营指标 */}
      <div className="hy-kpi-grid">
        <div className="hy-kpi-card">
          <div className="hy-kpi-label">已托管公司官网</div>
          <div className="hy-kpi-value">{sites.length}</div>
          <div className="hy-kpi-meta">在授权范围内管理公司、双语内容与发布状态</div>
        </div>
        <div className="hy-kpi-card">
          <div className="hy-kpi-label">待审核 / 草稿内容</div>
          <div className="hy-kpi-value" style={{ color: draftCount > 0 ? '#D97706' : undefined }}>
            {draftCount}
          </div>
          <div className="hy-kpi-meta">
            总页面 {pages.length} · 产品 {products.length} · 资讯公告 {posts.length}
          </div>
        </div>
        <div className="hy-kpi-card">
          <div className="hy-kpi-label">未闭环线索总数</div>
          <div className="hy-kpi-value" style={{ color: pending.total > 0 ? '#0052D9' : undefined }}>
            {canReadLeads ? pending.total : '—'}
          </div>
          <div className="hy-kpi-meta">
            {canReadLeads ? <><a href={pendingLink()}>查看未闭环明细 →</a><br/>商务询价 {inquiryCount} · 合规投诉 {complaintCount} · 招聘投递 {careerCount}</> : '当前职责无权查看'}
          </div>
        </div>
        <div className="hy-kpi-card">
          <div className="hy-kpi-label">在售产品 / 当期有效报价</div>
          <div className="hy-kpi-value">
            {products.length}
            <span className="hy-kpi-sep">/</span>
            {activePricesCount}
          </div>
          <div className="hy-kpi-meta">过期报价自动归档 · 支持多牌号矩阵与 TDS 下载</div>
        </div>
        <div className="hy-kpi-card">
          <div className="hy-kpi-label">待审供方 / 资质到期预警</div>
          <div className="hy-kpi-value">
            <span style={{ color: pendingSuppliers.length > 0 ? '#0052D9' : undefined }}>
              {pendingSuppliers.length}
            </span>
            <span className="hy-kpi-sep">/</span>
            <span style={{ color: expiringOrExpiredCerts.length > 0 ? '#D97706' : undefined }}>
              {expiringOrExpiredCerts.length}
            </span>
          </div>
          <div className="hy-kpi-meta">
            供方入库总数 {suppliers.length} · 30天内到期或已过期资质 {expiringOrExpiredCerts.length} 项
          </div>
        </div>
      </div>

      {/* 公司站点矩阵 */}
      <div className="hy-section-block">
        <div className="hy-section-head">
          <div>
            <h2 className="hy-section-title">下属公司官网矩阵</h2>
            <p className="hy-section-desc">
              打开公司官网，查看当前站点的页面、产品及授权待办。
            </p>
          </div>
          <a href="/admin/collections/sites" className="hy-link-more">
            管理全部站点 →
          </a>
        </div>

        <div className="hy-sites-grid">
          {sites.map((site) => {
            const themeInfo = THEME_META[site.theme] || THEME_META['industrial-blue-dark']
            const siteIdStr = String(site.id)
            const sitePages = pages.filter((p) => resolveSiteId(p.site) === siteIdStr).length
            const siteProducts = products.filter((p) => resolveSiteId(p.site) === siteIdStr).length
            const sitePendingLeads=pending.bySite.get(siteIdStr)??0

            const mods = site.enabledModules || {}
            const activeMods = [
              mods.products !== false && '产品矩阵',
              mods.prices !== false && '参考报价',
              mods.downloads !== false && '下载中心',
              mods.certificates !== false && '资质专利库',
              mods.suppliers !== false && '阳光供应链',
              mods.selfService !== false && '自助查询/FAQ',
              mods.customForms !== false && '零代码表单',
              mods.investorRelations === true && '投资者关系',
            ].filter(Boolean) as string[]

            return (
              <div key={site.id} className="hy-site-card">
                <div
                  className="hy-site-banner"
                  style={{
                    background: `linear-gradient(120deg, ${themeInfo.bg} 0%, ${site.brandPrimary || themeInfo.accent} 100%)`,
                  }}
                >
                  <div className="hy-site-banner-top">
                    <span className="hy-site-monogram">{site.logoMonogram || 'HY'}</span>
                    <span className="hy-theme-badge">{themeInfo.label}</span>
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
                      <strong>{sitePages}</strong>
                    </div>
                    <div>
                      <span>产品数</span>
                      <strong>{siteProducts}</strong>
                    </div>
                    <div>
                      <span>待办线索</span>
                      <strong style={{ color: sitePendingLeads > 0 ? '#0052D9' : undefined }}>
                        {canReadLeads ? <a href={pendingLink(site.id)}>{sitePendingLeads}</a> : '—'}
                      </strong>
                    </div>
                  </div>

                  <div className="hy-mod-tags">
                    {activeMods.map((m) => (
                      <span key={m} className="hy-mod-tag">
                        {m}
                      </span>
                    ))}
                  </div>

                  <div className="hy-site-actions">
                    <a
                      href={`/sites/${site.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hy-site-btn hy-site-btn-primary"
                    >
                      打开前台 ↗
                    </a>
                    <a
                      href={`/admin/collections/sites/${site.id}`}
                      className="hy-site-btn"
                    >
                      换肤与配置
                    </a>
                    <a
                      href={`/admin/collections/pages?where[site][equals]=${site.id}`}
                      className="hy-site-btn"
                    >
                      页面编排
                    </a>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 最新待处理线索快览 */}
      <div className="hy-section-block">
        <div className="hy-section-head">
          <div>
            <h2 className="hy-section-title">未闭环线索 · 最早待办优先</h2>
            <p className="hy-section-desc">
              仅显示当前职责可查看的未闭环线索，按创建时间从早到晚排列。
            </p>
          </div>
          <a href={pendingLink()} className="hy-link-more">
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
                const siteName =
                  typeof item.site === 'object' && item.site !== null
                    ? item.site.shortName || item.site.name
                    : '—'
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
                      {canReadLeads && <ClaimInquiry id={item.id} currentlyNew={item.status==='new'} byName={item.claimedByName} claimedAt={item.claimedAt}/>}
                    </td>
                  </tr>
                )
              })}
              {inquiries.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '24px', opacity: 0.65 }}>
                    {canReadLeads ? '当前没有未闭环线索' : '当前职责无权查看线索'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
