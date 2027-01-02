'use client'

import { useBusinessNavigation } from './BusinessNavigation'
import { WorkspaceShell } from '../ui/WorkspaceShell'
import { AdminLogo, SymbolIcon } from '../AdminBrand'
import React, { createContext, useContext, useId, useLayoutEffect, useState } from 'react'
import c from './site-center.module.css'
import overview from './overview.module.css'
import work from './site-workspace.module.css'
import { taskSiteName, type SiteAction, type WorkbenchSite, type WorkbenchView } from './workbench-view'
import s from './studio-header.module.css'

type Go = () => void
type Leave = false | ((go: Go) => void)
type Header = {
  account: string
  roleLabel?: string
  currentTaskLabel?: string
  area: 'overview' | 'design' | 'content' | 'releases' | 'platform'
  overview: Go
  design?: Go
  content?: Go
  releases?: Go
  settings?: Go
  platform?: Go
  profile?: Go
}

const Navigation = createContext<Header | null>(null)
const Guards = createContext<React.Dispatch<React.SetStateAction<Record<string, Leave>>> | null>(null)

// Only the mounted editor knows whether it can safely leave. Never bypass
// a pending upload, save or confirmation from a global navigation control.
export function useStudioLeave(leave: Leave) {
  const register = useContext(Guards)
  const id = useId()
  useLayoutEffect(() => {
    if (!register) return
    register(current => ({ ...current, [id]: leave }))
    return () => register(current => {
      const next = { ...current }
      delete next[id]
      return next
    })
  }, [id, leave, register])
}

// The site shell routes both header/sidebar clicks and tab changes through
// the same editor guard. An empty registry means a read-only page can leave.
export function BusinessGuards({ children }: { children: (leave: (go: Go) => void) => React.ReactNode }) {
  const guards = React.useRef<Record<string, Leave>>({})
  const register = React.useCallback<React.Dispatch<React.SetStateAction<Record<string, Leave>>>>(change => {
    guards.current = typeof change === 'function' ? change(guards.current) : change
  }, [])
  const leave = React.useCallback((go: Go) => {
    const active = Object.values(guards.current)
    if (!active.length) go()
    else if (active.length === 1 && active[0]) active[0](go)
  }, [])
  return <Guards.Provider value={register}>{children(leave)}</Guards.Provider>
}

export function StudioFrame({ navigation, children, inDialog }: {
  navigation: Header
  children: React.ReactNode
  inDialog?: boolean
}) {
  const [guards, register] = useState<Record<string, Leave>>({})
  const active = Object.values(guards)
  const business = useBusinessNavigation()
  if (business && !inDialog) return <Navigation.Provider value={navigation}>{children}</Navigation.Provider>
  // A09 owns a native modal. Its header must be in that same top layer.
  return <Navigation.Provider value={navigation}>
    {inDialog ? children : <Guards.Provider value={register}>
      <div className={s.frame}>
        <StudioHeader leave={active.length === 1 && active[0]} />
        {children}
      </div>
    </Guards.Provider>}
  </Navigation.Provider>
}

export function AccountStudio({ header, children }: { header: React.ReactNode; children: React.ReactNode }) {
  const [guards, register] = useState<Record<string, Leave>>({})
  const locked = Object.values(guards).includes(false)
  return <Guards.Provider value={register}>
    <WorkspaceShell header={<div inert={locked}>{header}</div>}>{children}</WorkspaceShell>
  </Guards.Provider>
}

export function SiteHeader({ site, sites, view, title, actions, select, navigate }: {
  site: WorkbenchSite; sites: WorkbenchSite[]; view: WorkbenchView
  title: string; actions: Map<string, SiteAction>; select: (site: WorkbenchSite) => void
  navigate: (go: Go) => void
}) {
  const publication = actions.get('releases') ?? view.publication(site)
  const preview = actions.get('preview')
  const visit = actions.get('visit')
  return <header className={overview.header + ' ' + work.header}>
    <button type="button" className={overview.brand} onClick={() => navigate(view.home)} aria-label="千屿工作室，返回多站总览"><AdminLogo /></button>
    <label className={work.select}>
      <select aria-label="切换网站" value={site.id} onChange={event => {
        const next = sites.find(row => row.id === event.target.value)
        if (next) navigate(() => select(next))
      }}>
        {sites.map(row => <option key={row.id} value={row.id}>{taskSiteName(row, sites)}</option>)}
      </select>
      <SymbolIcon name="expand_more" />
    </label>
    <nav className={work.crumb} aria-label="工作室路径">
      <button type="button" onClick={() => navigate(view.home)}>多站总览</button>
      <span>/</span><strong>{site.shortName || site.name}</strong><span>/</span><b>{title}</b>
    </nav>
    <div className={overview.profile}>
      {preview && <button type="button" className={overview.button} onClick={() => navigate(preview.run)} aria-label="预览草稿">
        <SymbolIcon name="description" /><span>预览草稿</span>
      </button>}
      {visit && <button type="button" className={overview.button} onClick={() => navigate(visit.run)} aria-label="打开前台">
        <SymbolIcon name="open_in_new" /><span>打开前台</span>
      </button>}
      {publication && <button type="button" className={overview.button + ' ' + (title === '工作台' ? overview.primary : '')}
        onClick={() => navigate(publication.run)}>{publication.key === 'releases' ? publication.label : '发布中心'}</button>}
      <button type="button" className={overview.user} onClick={() => navigate(view.profile)} aria-label={view.account + '，账号菜单'}>
        <span className={overview.avatar}>{Array.from(view.account.trim()).slice(0, 2).join('').toUpperCase()}</span>
        <span>{view.roleLabel || view.account}</span><SymbolIcon name="arrow_drop_down" />
      </button>
    </div>
  </header>
}

function closeMenu(menu: HTMLDetailsElement) {
  menu.open = false
  menu.querySelector('summary')?.focus({ preventScroll: true })
}

export function StudioHeader({ leave }: { leave: Leave }) {
  const navigation = useContext(Navigation)
  if (!navigation) return null
  const { account, roleLabel, area, currentTaskLabel, overview, design, content, releases, settings, platform, profile } = navigation
  const identity = [account, roleLabel].filter(Boolean).join('，')
  const user = <>
    <b className={c.avatar}>{Array.from(account.trim())[0]}</b>
    <span><strong>{account}</strong>{roleLabel && <small>{roleLabel}</small>}</span>
  </>
  function links(inMenu: boolean) {
    function item(label: string, go?: Go, current = false) {
      // Let the current label receive a tap without adding a tab stop. Otherwise
      // blur can close details mid-press or the tap can go to an adjacent button.
      if (!go) return current && <strong aria-current="location" tabIndex={inMenu ? -1 : undefined}>
        {currentTaskLabel ?? label}
      </strong>
      return <button type="button" disabled={!leave} aria-current={current ? 'location' : undefined}
        onClick={event => {
          const menu = event.currentTarget.closest('details')
          if (menu) closeMenu(menu)
          if (leave) leave(go)
        }}>{label}</button>
    }
    return <>
      {item('网站', overview, area === 'overview')}
      {item('页面设计', design, area === 'design')}
      {item('业务与内容', content, area === 'content')}
      {item('审核发布', releases, area === 'releases')}
      {item('网站设置', settings)}
      {item('平台设置', platform, area === 'platform')}
    </>
  }
  return <div className={c.center + ' ' + s.bar}>
    <div className={c.screen + ' ' + s.surface}>
      <header className={c.header}>
        <button type="button" className={c.brand} disabled={!leave} aria-label="千屿工作室，返回工作台"
          onClick={() => { if (leave) leave(overview) }}>
          <AdminLogo /><strong>工作室</strong>
        </button>
        <nav className={c.nav} aria-label="工作室导航">{links(false)}</nav>
        <div className={c.profile}>
          {profile ? <button type="button" className={c.user} disabled={!leave} aria-label={identity + '，账号与授权'}
            onClick={() => { if (leave) leave(profile) }}>
            {user}<SymbolIcon name="expand_more" />
          </button> : <div className={c.user} title={identity}>{user}</div>}
          <details className={c.mobileMenu}
            onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
            }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.key !== 'Escape' || !event.currentTarget.open) return
              event.preventDefault()
              event.stopPropagation()
              closeMenu(event.currentTarget)
            }}>
            <summary aria-label="工作室导航"><SymbolIcon name="menu" /></summary>
            <nav aria-label="工作室导航">{links(true)}</nav>
          </details>
        </div>
      </header>
    </div>
  </div>
}
