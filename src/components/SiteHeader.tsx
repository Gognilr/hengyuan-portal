'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { LegacyMark } from './site/LegacyMark'
import headerStyles from './SiteHeader.module.css'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  ChevronDown,
  Globe,
  Menu,
  Search,
  X,
  ArrowUpRight,
  Building2,
} from 'lucide-react'
import { getThemeTokens, resolveSiteHref } from '@/lib/themes'
import { hasAsciiControl } from '@/lib/ascii-controls'
import { appendTechnicalSelection } from '@/lib/site/module-path'
import type { LocaleCode } from '@/lib/format'

interface SiteHeaderProps {
  site: any
  allSites: any[]
  lang: LocaleCode
  /** A failed address has no translated counterpart. Use the verified home. */
  alternateHref?: string
  /** Resolved against this product before limiting the query to two codes. */
  selectedGrades?: readonly string[]
  technicalSelection?: Record<string,unknown>
  /** Provided only by the server after resolving a published product form. */
  selectedForm?: string
  /** Only a department verified in both languages may be carried across. */
  department?: { key:string; anchor:string } | null
  /** 是否覆盖在 100vh 首屏大图上方（默认 true） */
  overlayHero?: boolean
}

export function SiteHeader({ site, allSites, lang, selectedGrades, technicalSelection, selectedForm, department, alternateHref, overlayHero = true }: SiteHeaderProps) {
  const tokens = getThemeTokens(site.theme)
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [scrolled, setScrolled] = useState(!overlayHero)
  const [openDropdown, setOpenDropdown] = useState<number | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [interactive,setInteractive]=useState(false)
  useEffect(()=>setInteractive(true),[])
  const [searchOpen, setSearchOpen] = useState(false)
  const [siteMenuOpen, setSiteMenuOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)

  const [searchFailed,setSearchFailed]=useState(false)
  const searchDialog=useRef<HTMLDialogElement>(null)
  const searchTrigger=useRef<HTMLButtonElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!overlayHero) {
      setScrolled(true)
      return
    }
    const onScroll = () => setScrolled(window.scrollY > 48)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [overlayHero])

  useEffect(() => {
    if (!searchOpen) { setQuery(''); setResults([]); setSearchFailed(false); return }
    const dialog=searchDialog.current
    dialog?.showModal()
    searchInputRef.current?.focus()
    return ()=>{dialog?.close();searchTrigger.current?.focus()}
  }, [searchOpen])

  useEffect(() => {
    const trimmed=query.trim()
    setResults([]);setSearchFailed(false);setSearching(!!trimmed)
    if (!trimmed) return
    const controller=new AbortController()
    const handle=setTimeout(async()=>{
      try {
        const params=new URLSearchParams({site:site.slug,lang,q:trimmed})
        const response=await fetch('/api/search?'+params,{signal:controller.signal})
        if (!response.ok) throw new Error('search unavailable')
        const data=await response.json()
        if (!Array.isArray(data.results)) throw new Error('invalid search result')
        if (!controller.signal.aborted) setResults(data.results)
      } catch {if (!controller.signal.aborted) setSearchFailed(true)}
      finally {if (!controller.signal.aborted) setSearching(false)}
    },220)
    return ()=>{controller.abort();clearTimeout(handle)}
  }, [query, site.slug, lang])

  const buildLangSwitchHref = (targetLang: LocaleCode) => {
    // A preview signature grants one language on one path. Never duplicate
    // arbitrary query parameters while switching a public view.
    const params = new URLSearchParams()
    for (const key of ['q','category','use','app','tab','year','page','grade','kind','order']) {
      const values = key === 'grade' && selectedGrades ? selectedGrades : searchParams?.getAll(key) ?? []
      if (key !== 'grade' && values.length > 1) continue
      for (const value of new Set(values)) {
        if (key === 'grade' && params.getAll('grade').length === 2) break
        if (value && value.length <= 128 && !hasAsciiControl(value)) params.append(key,value)
      }
    }
    if (selectedForm) params.set('form',selectedForm)
    else if (technicalSelection) appendTechnicalSelection(params,technicalSelection)
    if (department) params.set('dept', department.key)
    if (targetLang === 'en') {
      params.set('lang', 'en')
    } else {
      params.delete('lang')
    }
    const qs = params.toString()
    const path = qs ? `${pathname}?${qs}` : pathname || `/sites/${site.slug}`
    return department ? path + '#' + department.anchor : path
  }

  const navItems: any[] = Array.isArray(site.navigation) ? site.navigation : []
  const mods = site.enabledModules || {}
  const mobileTrigger = useRef<HTMLButtonElement>(null)
  const siteTrigger = useRef<HTMLButtonElement>(null)
  const dropdownTriggers = useRef<(HTMLButtonElement | null)[]>([])
  useEffect(() => () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current) }, [])

  const solidHeader = scrolled || openDropdown !== null || siteMenuOpen || mobileOpen
  const textColor = solidHeader ? tokens.navScrolledText : '#FFFFFF'

  const handleEnterMenu = (idx: number) => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    setOpenDropdown(idx)
    setSiteMenuOpen(false)
  }

  const handleLeaveMenu = (event: React.MouseEvent<HTMLElement>) => {
    const menu = event.currentTarget
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    closeTimerRef.current = setTimeout(() => {
      if (!menu.contains(document.activeElement)) setOpenDropdown(null)
    }, 160)
  }
  function dismiss() {
    setOpenDropdown(null)
    setMobileOpen(false)
    setSiteMenuOpen(false)
  }

  return (
    <>
      <header
        className={headerStyles.header + ' fixed inset-x-0 top-0 z-50 transition-colors duration-150'}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) dismiss() }}
        onKeyDown={event => {
          if (event.key !== 'Escape') return
          if (openDropdown !== null) dropdownTriggers.current[openDropdown]?.focus()
          else if (siteMenuOpen) siteTrigger.current?.focus()
          else if (mobileOpen) mobileTrigger.current?.focus()
          dismiss()
        }}
        style={{
          backgroundColor: solidHeader ? tokens.navScrolledBg : 'transparent',
          backgroundImage: solidHeader
            ? 'none'
            : 'linear-gradient(180deg, rgba(6, 12, 24, 0.78) 0%, rgba(6, 12, 24, 0.30) 68%, rgba(6, 12, 24, 0) 100%)',
          color: textColor,
          backdropFilter: solidHeader ? 'blur(14px)' : undefined,
          borderBottom: solidHeader
            ? `1px solid ${tokens.navScrolledBorder}`
            : '1px solid rgba(255,255,255,0.12)',
        }}
      >
        <div className={headerStyles.bar+' mx-auto flex h-20 max-w-[1440px] items-center justify-between px-6 lg:px-10'}>
          {/* 左侧品牌标识 */}
          <Link
            href={resolveSiteHref(site.slug, '/', lang)}
            className={headerStyles.brand+' flex items-center gap-3.5 group'}
          >
            <LegacyMark logo={site.logo} />
            <div className="flex flex-col">
              <span className="text-[17px] font-bold tracking-wide leading-tight">
                {site.shortName || site.name}
              </span>
              <span
                className={headerStyles.domain+' text-[10px] font-medium uppercase tracking-[0.18em] mt-0.5'}
                style={{ opacity: solidHeader ? 0.65 : 0.78 }}
              >
                {site.domain}
              </span>
            </div>
          </Link>

          {/* 中部一级导航与二级下拉 */}
          <nav aria-label={lang === 'en' ? 'Navigation' : '站内导航'} className="hidden lg:flex flex-wrap items-center gap-1 xl:gap-2">
            {navItems.map((item, idx) => {
              const hasChildren = Array.isArray(item.children) && item.children.length > 0
              const isOpen = openDropdown === idx
              const resolvedHref = resolveSiteHref(site.slug, item.href, lang)

              return (
                <div
                  key={idx}
                  className="relative flex items-center"
                  onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && isOpen) setOpenDropdown(null) }}
                  onMouseEnter={() => (hasChildren ? handleEnterMenu(idx) : setOpenDropdown(null))}
                  onMouseLeave={handleLeaveMenu}
                >
                  <Link
                    href={resolvedHref}
                    className="inline-flex items-center gap-1.5 px-2 py-2.5 text-[14px] font-medium tracking-wide transition-opacity hover:opacity-80"
                  >
                    <span>{item.label}</span>
                  </Link>
                  {hasChildren && <button type="button" ref={node => { dropdownTriggers.current[idx] = node }}
                    aria-label={item.label + (lang === 'en' ? ' submenu' : '子菜单')} aria-expanded={isOpen}
                    aria-controls={isOpen ? 'hy-menu-' + idx : undefined} className="inline-flex items-center justify-center"
                    onClick={() => isOpen ? setOpenDropdown(null) : handleEnterMenu(idx)}
                    onKeyDown={event => {
                      if (event.key !== 'ArrowDown') return
                      event.preventDefault()
                      handleEnterMenu(idx)
                      requestAnimationFrame(() => document.getElementById('hy-menu-' + idx)?.querySelector('a')?.focus())
                    }}>
                    <ChevronDown aria-hidden="true" className={isOpen ? 'h-3.5 w-3.5 rotate-180' : 'h-3.5 w-3.5'} />
                  </button>}

                  {hasChildren && isOpen && (
                    <div
                      id={'hy-menu-' + idx} className={headerStyles.dropdown + ' absolute top-full pt-2 w-[360px]'}
                      onMouseEnter={() => handleEnterMenu(idx)}
                      onMouseLeave={handleLeaveMenu}
                    >
                      <div
                        className="shadow-2xl border p-3"
                        style={{
                          background: tokens.isDarkBase ? '#0B1324' : '#FFFFFF',
                          borderColor: tokens.isDarkBase
                            ? 'rgba(148,163,184,0.22)'
                            : '#E2E8F0',
                          color: tokens.isDarkBase ? '#F8FAFC' : '#0F172A',
                        }}
                      >
                        <div className="divide-y divide-slate-500/15">
                          {item.children.map((child: any, cIdx: number) => (
                            <Link
                              key={cIdx}
                              href={resolveSiteHref(site.slug, child.href, lang)}
                              onClick={() => setOpenDropdown(null)}
                              className="group/item flex items-start justify-between gap-3 px-3.5 py-3 transition-colors hover:bg-[#0052D9]/8"
                            >
                              <div>
                                <div className="text-[14px] font-semibold group-hover/item:text-[#0052D9] transition-colors">
                                  {child.label}
                                </div>
                                {child.description && (
                                  <div className="mt-1 text-[12px] leading-relaxed opacity-65">
                                    {child.description}
                                  </div>
                                )}
                              </div>
                              <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 opacity-40 group-hover/item:opacity-100 group-hover/item:text-[#0052D9] transition-all" />
                            </Link>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </nav>

          {/* 右侧工具区：搜索、中英切换、集团矩阵、移动端菜单 */}
          <div className={headerStyles.tools+' flex items-center gap-2 sm:gap-3'}>
            {mods.search !== false && (
              <button
                type="button"
                ref={searchTrigger} disabled={!interactive}
                aria-haspopup="dialog"
                onClick={() => { dismiss(); setSearchOpen(true) }}
                aria-label={lang === 'en' ? 'Search' : '全站搜索'}
                className="inline-flex h-9 w-9 items-center justify-center border border-current/20 transition-colors hover:border-current/50"
              >
                <Search className="h-4 w-4" />
              </button>
            )}

            {mods.bilingual !== false && department !== null && !searchParams?.has('preview') && (
              <Link
                href={alternateHref ?? buildLangSwitchHref(lang === 'zh' ? 'en' : 'zh')}
                className="inline-flex h-9 items-center gap-1.5 border border-current/20 px-3 text-[12px] font-semibold tracking-wider transition-colors hover:border-current/50"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>{lang === 'zh' ? 'EN' : '中文'}</span>
              </Link>
            )}

            {/* 集团多站快捷切换 */}
            {allSites.length > 0 && <div className="relative hidden sm:block"
              onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setSiteMenuOpen(false) }}>
              <button
                type="button"
                ref={siteTrigger} aria-expanded={siteMenuOpen} aria-controls={siteMenuOpen ? 'hy-site-switcher' : undefined}
                onClick={() => { setOpenDropdown(null); setMobileOpen(false); setSiteMenuOpen(v => !v) }}
                className="inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-semibold tracking-wide text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: tokens.primary }}
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>{lang === 'en' ? 'Group Sites' : '集团矩阵'}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {siteMenuOpen && (
                <div
                  id="hy-site-switcher" className={headerStyles.dropdown + ' absolute right-0 top-full mt-2 w-72 border shadow-2xl p-2'}
                  style={{
                    background: tokens.isDarkBase ? '#0B1324' : '#FFFFFF',
                    borderColor: tokens.isDarkBase ? 'rgba(148,163,184,0.22)' : '#E2E8F0',
                    color: tokens.isDarkBase ? '#F8FAFC' : '#0F172A',
                  }}
                >
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-widest opacity-55">
                    {lang === 'en' ? 'Member sites' : '成员网站'}
                  </div>
                  {allSites.map((item) => (
                    <Link
                      key={item.slug}
                      href={`/sites/${item.slug}${lang === 'en' && item.bilingual === true ? '?lang=en' : ''}`}
                      hrefLang={lang==='en' && item.bilingual===true ? 'en' : 'zh-CN'}
                      onClick={() => setSiteMenuOpen(false)}
                      className="flex items-center justify-between px-3 py-2.5 text-[13px] transition-colors hover:bg-[#0052D9]/10"
                    >
                      <div>
                        <div className="font-semibold flex items-center gap-2">
                          <span>{item.shortName}{lang==='en' && item.bilingual!==true && <span lang="zh-CN"> · 中文</span>}</span>
                          {item.slug === site.slug && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 text-white"
                              style={{ backgroundColor: tokens.primary }}
                            >
                              {lang === 'en' ? 'Current' : '当前'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] opacity-60">{item.domain}</div>
                      </div>
                      <ArrowUpRight className="h-3.5 w-3.5 opacity-50" />
                    </Link>
                  ))}
                </div>
              )}
            </div>}

            <button
              type="button"
              ref={mobileTrigger} onClick={() => { setSiteMenuOpen(false); setOpenDropdown(null); setMobileOpen(v => !v) }}
              aria-expanded={mobileOpen} aria-controls={mobileOpen ? 'hy-mobile-nav' : undefined}
              aria-label={lang==='en'?'Site menu':'站点菜单'}
              className="inline-flex h-9 w-9 items-center justify-center border border-current/20 lg:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* 移动端抽屉导航 */}
        {mobileOpen && (
          <div
            id="hy-mobile-nav" className={headerStyles.drawer + ' border-t lg:hidden px-6 py-6 space-y-4'}
            style={{
              background: tokens.isDarkBase ? '#080D17' : '#FFFFFF',
              borderColor: tokens.isDarkBase ? 'rgba(148,163,184,0.18)' : '#E2E8F0',
              color: tokens.isDarkBase ? '#F8FAFC' : '#0F172A',
            }}
          >
            {navItems.map((item, idx) => (
              <div key={idx} className="space-y-2 border-b border-slate-500/15 pb-3">
                <Link
                  href={resolveSiteHref(site.slug, item.href, lang)}
                  onClick={() => setMobileOpen(false)}
                  className="block text-[16px] font-semibold"
                >
                  {item.label}
                </Link>
                {Array.isArray(item.children) && item.children.length > 0 && (
                  <div className="pl-3 space-y-1.5">
                    {item.children.map((child: any, cIdx: number) => (
                      <Link
                        key={cIdx}
                        href={resolveSiteHref(site.slug, child.href, lang)}
                        onClick={() => setMobileOpen(false)}
                        className="block text-[13px] opacity-75"
                      >
                        {child.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-3 pt-2 text-xs">
              {allSites.map((s) => (
                <Link
                  key={s.slug}
                  href={`/sites/${s.slug}${lang === 'en' && s.bilingual === true ? '?lang=en' : ''}`}
                  hrefLang={lang==='en' && s.bilingual===true ? 'en' : 'zh-CN'}
                  onClick={() => setMobileOpen(false)}
                  className="border border-current/20 px-3 py-1.5 font-medium"
                >
                  {s.shortName}{lang==='en' && s.bilingual!==true && <span lang="zh-CN"> · 中文</span>}
                </Link>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* 全站实时搜索弹窗 */}
      {searchOpen && (
        <dialog ref={searchDialog} aria-label={lang==='en'?'Site search':'站内搜索'}
          onCancel={()=>setSearchOpen(false)} onClick={e=>{if(e.target===e.currentTarget)setSearchOpen(false)}}
          className="fixed inset-0 m-0 h-dvh w-screen max-h-none max-w-none overflow-y-auto bg-transparent px-4 pt-24 backdrop:bg-black/70">
          <div
            className="mx-auto w-full max-w-2xl border shadow-2xl overflow-hidden"
            style={{
              background: tokens.isDarkBase ? '#0B1324' : '#FFFFFF',
              borderColor: tokens.isDarkBase ? 'rgba(148,163,184,0.25)' : '#CBD5E1',
              color: tokens.isDarkBase ? '#F8FAFC' : '#0F172A',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-slate-500/20 px-5 py-4">
              <Search className="h-5 w-5 opacity-60 shrink-0" />
              <input
                aria-label={lang==='en'?'Search terms':'搜索关键词'} ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  lang === 'en'
                    ? `Search ${site.shortName} products, grades, tenders, news...`
                    : `搜索 ${site.shortName} 的产品牌号、招采编号、新闻动态...`
                }
                className="w-full bg-transparent text-[15px] outline-none placeholder:opacity-50"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label={lang==='en'?'Close search':'关闭搜索'} className="p-1 opacity-60 hover:opacity-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto p-4">
              {!query.trim() ? (
                <div className="py-8 text-center text-sm opacity-60">
                  {lang === 'en'
                    ? 'Enter keywords such as Needle Coke, X-Coker, Maleic Anhydride, Isobutane, or Tender No.'
                    : '输入关键词快速检索，例如：针状焦、接头焦、顺酐、异丁烷、碳五、招标编号'}
                </div>
              ) : searching ? (
                <div className="py-8 text-center text-sm opacity-60">
                  {lang === 'en' ? 'Searching...' : '正在检索全站索引...'}
                </div>
              ) : searchFailed ? (<p role="alert" className="p-4">{lang==='en'?'Search temporarily unavailable. Try again.':'搜索暂不可用，请稍后重试。'}</p>) : results.length === 0 ? (
                <div className="py-8 text-center text-sm opacity-60">
                  {lang === 'en' ? 'No matching records found.' : '未检索到匹配结果，请尝试更换关键词。'}
                </div>
              ) : (
                <div className="divide-y divide-slate-500/15">
                  {results.map((r, i) => (
                    <Link
                      key={i}
                      href={r.href}
                      onClick={() => setSearchOpen(false)}
                      className="flex items-start justify-between gap-4 px-3 py-3.5 transition-colors hover:bg-[#0052D9]/10"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="px-2 py-0.5 text-[11px] font-semibold text-white"
                            style={{ backgroundColor: tokens.primary }}
                          >
                            {r.badge}
                          </span>
                          <span className="text-[14px] font-semibold">{r.title}</span>
                        </div>
                        {r.subtitle && (
                          <p className="mt-1 text-[12px] opacity-65 line-clamp-1">{r.subtitle}</p>
                        )}
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 opacity-50 mt-1" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </dialog>
      )}
    </>
  )
}
