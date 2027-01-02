'use client'

import { AdminLogo, SymbolIcon } from '../AdminBrand'
import React, { createContext, useContext, useId, useLayoutEffect, useState } from 'react'
import c from './site-center.module.css'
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

export function StudioFrame({ navigation, children, inDialog, people }: {
  navigation: Header
  children: React.ReactNode
  inDialog?: boolean
  people?: boolean
}) {
  const [guards, register] = useState<Record<string, Leave>>({})
  const active = Object.values(guards)
  // A09 owns a native modal. Its header must be in that same top layer.
  return <Navigation.Provider value={navigation}>
    {inDialog ? children : <Guards.Provider value={register}>
      <div className={people ? s.people : s.frame} id={people ? 'account-access' : undefined}>
        <StudioHeader leave={active.length === 1 && active[0]} />
        {children}
      </div>
    </Guards.Provider>}
  </Navigation.Provider>
}

export function AccountStudio({ account, roleLabel, children }: Pick<Header, 'account' | 'roleLabel'> & {
  children: React.ReactNode
}) {
  return <StudioFrame people navigation={{
    account, roleLabel, area: 'platform', overview: () => window.location.assign('/admin?overview=1'),
  }}>{children}</StudioFrame>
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
