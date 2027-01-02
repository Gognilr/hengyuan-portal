'use client'

import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Building2, ChevronRight, Ellipsis, Settings2 } from 'lucide-react'
import { language } from './contracts'
import { visibleContentGroups } from './content-modules'
import { taskSiteName, type SiteAction, type WorkbenchSite } from './workbench-view'
import s from './content-desk.module.css'

const siteArt = new Map([
  ['hyshjt', { image: '/qianyu/group-d/G-M10-r14-desk.webp', color: 'var(--qy-accent)' }],
  ['hytcl', { image: '/qianyu/carbon-d/C-M04-r14-desk.webp', color: 'var(--qy-ink)' }],
  ['sdrlxc', { image: '/qianyu/ruilai-d/R-M17-r14.jpg', color: 'var(--qy-accent)' }],
])

function siteStatus(site: WorkbenchSite) {
  if (site.state === 'paused') return '已暂停'
  return site.published && site.state === 'active' ? '已上线' : '筹备中'
}

function SiteCover({ site }: { site: WorkbenchSite }) {
  const art = siteArt.get(site.slug)
  const src = site.cover || art?.image
  const [failed, setFailed] = useState<string>()
  return <div className={s.cover} style={{ backgroundColor: art?.color }}>
    {src && src !== failed
      ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
      : <Building2 className={s.fallbackArt} size={57} aria-hidden />}
    <span className={s.coverPath}>{site.slug ? '/sites/' + site.slug : '网站 ' + site.id}</span>
  </div>
}

export function ContentCard({ site, dashboard, quick, open, more }: {
  site: WorkbenchSite
  dashboard: boolean
  quick?: SiteAction
  open?: () => void
  more: () => void
}) {
  const name = site.shortName?.trim() || site.name
  return <article className={s.card} aria-label={name}>
    <SiteCover site={site} />
    <div className={s.cardBody}>
      <div className={s.cardTitle}>
        <h3>{name}</h3>
        <button type="button" className={s.more} data-workbench-site={site.id} onClick={more}
          aria-label={name + '，更多操作'} aria-haspopup="dialog"><Ellipsis size={19} aria-hidden /></button>
      </div>
      <div className={s.cardMeta}>
        <span className={s.status} data-state={site.state}>{siteStatus(site)}</span>
        {site.locales.length > 0 && <span>{site.locales.map(language).join(' / ')}</span>}
        {site.hasDrafts && <span className={s.draft}>有草稿</span>}
      </div>
      {(site.pageCount !== undefined || site.productCount !== undefined) && <div className={s.counts}>
        {site.pageCount !== undefined && <span>{site.pageCount} 个页面</span>}
        {site.productCount !== undefined && <span>{site.productCount} 个产品与服务</span>}
      </div>}
      <div className={s.cardActions}>
        {open && <button className={s.mainButton} type="button" onClick={open}
          aria-label={(dashboard ? '管理内容' : '管理网站') + '，' + name}>
          {dashboard ? '管理内容' : '管理网站'}<ChevronRight size={16} aria-hidden />
        </button>}
        {quick && <button className={s.altButton} type="button" onClick={quick.run}>{quick.label}<ArrowUpRight size={15} aria-hidden /></button>}
      </div>
    </div>
  </article>
}

export function ContentDesk({ site, sites, actions, select, back, manage, section, closeSection, children }: {
  site: WorkbenchSite
  sites: WorkbenchSite[]
  actions: ReadonlyMap<string, SiteAction>
  select: (site: WorkbenchSite) => void
  back: () => void
  manage?: () => void
  section?: string
  closeSection: () => void
  children?: React.ReactNode
}) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
  }, [site.id, section])
  const name = site.shortName?.trim() || site.name
  const groups = visibleContentGroups(actions)
  const visit = actions.get('visit')
  return <div className={s.desk}>
    <nav className={s.crumbs} aria-label="当前位置">
      <button type="button" onClick={back}><ArrowLeft size={16} aria-hidden />全部网站</button>
      <ChevronRight size={14} aria-hidden />
      {section ? <button type="button" onClick={closeSection}>{name}</button> : <span aria-current="page">{name}</span>}
      {section && <><ChevronRight size={14} aria-hidden /><span aria-current="page">{section}</span></>}
    </nav>
    <header className={s.deskHeading}>
      <div>
        <h1 ref={title} tabIndex={-1}>{section || name}</h1>
        <div className={s.deskMeta}>
          <span className={s.status} data-state={site.state}>{siteStatus(site)}</span>
          {section && <span>{site.name}</span>}
          {site.locales.length > 0 && <span>{site.locales.map(language).join(' / ')}</span>}
          {site.slug && <span>/sites/{site.slug}</span>}
        </div>
      </div>
      <div className={s.deskTools}>
        {visit && <button className={s.altButton} type="button" onClick={visit.run}>打开网站<ArrowUpRight size={16} aria-hidden /></button>}
        {manage && <button className={s.altButton} type="button" onClick={manage}><Settings2 size={16} aria-hidden />站点设置</button>}
      </div>
    </header>
    <div className={s.deskGrid}>
      <aside className={s.siteRail}>
        <h2>切换网站</h2>
        <nav aria-label="切换网站">
          {sites.map(row => <button type="button" key={row.id} onClick={() => select(row)}
            aria-current={row.id === site.id ? 'page' : undefined}>
            <Building2 size={16} aria-hidden />
            <span>{taskSiteName(row, sites)}</span>
            <ChevronRight size={15} aria-hidden />
          </button>)}
        </nav>
      </aside>
      <div className={s.modules}>
        {section ? children : groups.length ? groups.map(group =>
          <section className={s.moduleGroup} key={group.key} aria-labelledby={'content-' + group.key}>
            <h2 id={'content-' + group.key}>{group.title}</h2>
            {group.links.map(link => <div className={s.module} key={link.title}>
              <div><h3>{link.title}</h3><p>{link.detail}</p></div>
              <div className={s.moduleActions}>
                {link.actions.map((action, index) => <button key={action.key} type="button"
                  className={index === 0 ? s.moduleMain : undefined} onClick={action.run}>{action.label}
                  {index === 0 && <ChevronRight size={15} aria-hidden />}</button>)}
              </div>
            </div>)}
          </section>) : <p role="status" className={s.empty}>当前账号暂无可管理的内容模块。</p>}
      </div>
    </div>
  </div>
}
