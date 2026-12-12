'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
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
import { getThemeTokens, resolveMediaUrl, resolveSiteHref } from '@/lib/themes'
import type { LocaleCode } from '@/lib/format'

interface SiteHeaderProps {
  site: any
  allSites: any[]
  lang: LocaleCode
  /** Retained for callers rendering older CMS blocks; the masthead now stays in flow. */
  overlayHero?: boolean
}

export function SiteHeader({ site, allSites, lang }: SiteHeaderProps) {
  const tokens = getThemeTokens(site.theme)
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const header = useRef<HTMLElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLElement>(null)
  const [compact, setCompact] = useState(false)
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
    // CMS labels and the number of items vary by language and company. Measure
    // intrinsic widths instead of assuming every navigation fits at 1024px.
    const row = bar.current
    const links = nav.current
    if (!row || !links) return
    const measure = () => {
      const style = getComputedStyle(row)
      const available = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const required = links.scrollWidth + (row.firstElementChild?.scrollWidth || 0) +
        (row.lastElementChild?.scrollWidth || 0) + 48
      const small = row.clientWidth < 1024 || required > available
      setCompact(small)
      if (!small) setMobileOpen(false)
      else setOpenDropdown(null)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    observer.observe(links)
    measure()
    return () => observer.disconnect()
  }, [site.slug, lang])

  useEffect(() => {
    const dismiss = (event: Event) => {
      if (header.current?.contains(event.target as Node)) return
      setOpenDropdown(null)
      setSiteMenuOpen(false)
      setMobileOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [])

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
    const params = new URLSearchParams(searchParams?.toString() || '')
    if (targetLang === 'en') {
      params.set('lang', 'en')
    } else {
      params.delete('lang')
    }
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname || `/sites/${site.slug}`
  }

  const navItems: any[] = Array.isArray(site.navigation) ? site.navigation : []
  const mods = site.enabledModules || {}
  const logoUrl = site.logo ? resolveMediaUrl(site.logo, '') : ''


  const handleEnterMenu = (idx: number) => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    setOpenDropdown(idx)
    setSiteMenuOpen(false)
  }

  const handleLeaveMenu = () => {
    closeTimerRef.current = setTimeout(() => setOpenDropdown(null), 160)
  }

  return (
    <>
      <header
        ref={header}
        className={headerStyles.header}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          const id = mobileOpen ? 'hy-mobile-nav' : siteMenuOpen ? 'hy-sites' :
            openDropdown !== null ? 'hy-sub-' + openDropdown : null
          if (id) {
            header.current?.querySelector<HTMLButtonElement>('[aria-controls="' + id + '"]')?.focus()
            setOpenDropdown(null)
            setSiteMenuOpen(false)
            setMobileOpen(false)
          }
        }}
        style={{
          backgroundColor: tokens.isDarkBase ? tokens.surfaceDark : tokens.surfaceLight,
          color: tokens.navScrolledText,
          borderBottom: '1px solid ' + tokens.navScrolledBorder,
          '--hy-accent': tokens.accent,
        } as React.CSSProperties}
      >
        <div ref={bar} data-compact={compact} className={headerStyles.bar}>
          {/* 左侧品牌标识 */}
          <Link
            href={resolveSiteHref(site.slug, '/', lang)}
            className={headerStyles.brand+' flex items-center gap-3.5 group'}
          >
            {logoUrl ? (
              <img src={logoUrl} alt={site.shortName} className="h-9 w-auto object-contain" />
            ) : (
              <div
                aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center text-sm font-bold tracking-widest text-white transition-transform duration-300 group-hover:scale-[1.03]"
                style={{
                  background: tokens.primary, borderBottom: '3px solid ' + tokens.accent,
                }}
              >
                {site.logoMonogram || 'HY'}
              </div>
            )}
            <div className="flex flex-col">
              <span className="text-[17px] font-bold tracking-wide leading-tight">
                {site.shortName}
              </span>
              <span
                className={headerStyles.domain+' text-[10px] font-medium uppercase tracking-[0.18em] mt-0.5'}
                style={{ opacity: 0.72 }}
              >
                {site.domain}
              </span>
            </div>
          </Link>

          {/* 中部一级导航与二级下拉 */}
          <nav ref={nav} className={headerStyles.nav} aria-label={lang === 'en' ? 'Main' : '主导航'}>
            {navItems.map((item, idx) => {
              const hasChildren = Array.isArray(item.children) && item.children.length > 0
              const isOpen = openDropdown === idx
              const resolvedHref = resolveSiteHref(site.slug, item.href, lang)

              return (
                <div
                  key={idx}
                  className={headerStyles.item}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setOpenDropdown(null)
                  }}
                  onMouseEnter={() => (hasChildren ? handleEnterMenu(idx) : setOpenDropdown(null))}
                  onMouseLeave={(event) => {
                    if (!event.currentTarget.contains(document.activeElement)) handleLeaveMenu()
                  }}
                >
                  <Link
                    href={resolvedHref}
                    aria-current={pathname === resolvedHref.split(/[?#]/)[0] && !resolvedHref.includes('#')
                      ? 'page' : undefined}
                  >
                    {item.label}
                  </Link>
                  {hasChildren && (
                    <button type="button" aria-expanded={isOpen} aria-controls={'hy-sub-' + idx}
                      aria-label={item.label + (lang === 'en' ? ' submenu' : '子菜单')}
                      onClick={() => isOpen ? setOpenDropdown(null) : handleEnterMenu(idx)}>
                      <ChevronDown size={14} />
                    </button>
                  )}

                  {hasChildren && isOpen && (
                    <div
                      id={'hy-sub-' + idx} className={headerStyles.dropdown}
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
                onClick={() => { setMobileOpen(false); setSiteMenuOpen(false); setOpenDropdown(null); setSearchOpen(true) }}
                aria-label={lang === 'en' ? 'Search' : '全站搜索'}
                className="inline-flex h-9 w-9 items-center justify-center border border-current/20 transition-colors hover:border-current/50"
              >
                <Search className="h-4 w-4" />
              </button>
            )}

            {mods.bilingual !== false && (
              <Link
                href={buildLangSwitchHref(lang === 'zh' ? 'en' : 'zh')}
                className="inline-flex h-9 items-center gap-1.5 border border-current/20 px-3 text-[12px] font-semibold tracking-wider transition-colors hover:border-current/50"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>{lang === 'zh' ? 'EN' : '中文'}</span>
              </Link>
            )}

            {/* 集团多站快捷切换 */}
            <div className={headerStyles.sites} onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setSiteMenuOpen(false)
            }}>
              <button
                type="button"
                aria-controls="hy-sites" aria-expanded={siteMenuOpen}
                onClick={() => { setMobileOpen(false); setOpenDropdown(null); setSiteMenuOpen((v) => !v) }}
                className="inline-flex h-9 items-center gap-1.5 px-3 text-[12px] font-semibold tracking-wide text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: tokens.primary }}
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>{lang === 'en' ? 'Group Sites' : '集团矩阵'}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {siteMenuOpen && (
                <div
                  id="hy-sites" className={headerStyles.switcher + ' border p-2'}
                  style={{
                    background: tokens.isDarkBase ? '#0B1324' : '#FFFFFF',
                    borderColor: tokens.isDarkBase ? 'rgba(148,163,184,0.22)' : '#E2E8F0',
                    color: tokens.isDarkBase ? '#F8FAFC' : '#0F172A',
                  }}
                >
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-widest opacity-55">
                    {lang === 'en' ? 'Hengyuan Portal Network' : '恒源多站门户成员官网'}
                  </div>
                  {allSites.map((item) => (
                    <Link
                      key={item.slug}
                      href={`/sites/${item.slug}${lang === 'en' ? '?lang=en' : ''}`}
                      onClick={() => setSiteMenuOpen(false)}
                      className="flex items-center justify-between px-3 py-2.5 text-[13px] transition-colors hover:bg-[#0052D9]/10"
                    >
                      <div>
                        <div className="font-semibold flex items-center gap-2">
                          <span>{item.shortName}</span>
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
                  <div className="mt-1 border-t border-slate-500/15 pt-1 flex items-center justify-between px-3 py-2 text-[12px]">
                    <Link
                      href={lang === 'en' ? '/?lang=en' : '/'}
                      onClick={() => setSiteMenuOpen(false)}
                      className="font-medium hover:underline"
                    >
                      {lang === 'en' ? 'Portal Hub' : '平台总览页'}
                    </Link>
                    <Link
                      href="/admin"
                      onClick={() => setSiteMenuOpen(false)}
                      className="font-semibold"
                      style={{ color: tokens.primary }}
                    >
                      {lang === 'en' ? 'CMS Admin →' : '统一后台 →'}
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => { setSiteMenuOpen(false); setMobileOpen((v) => !v) }}
              aria-expanded={mobileOpen} aria-controls="hy-mobile-nav"
              aria-label={lang==='en'?'Site menu':'站点菜单'}
              className={headerStyles.trigger}
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* 移动端抽屉导航 */}
        {mobileOpen && (
          <div
            id="hy-mobile-nav" className={headerStyles.panel}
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
              <Link href={lang === 'en' ? '/?lang=en' : '/'} onClick={() => setMobileOpen(false)}>
                {lang === 'en' ? 'Company directory' : '成员企业'}
              </Link>
              {allSites.map((s) => (
                <Link
                  key={s.slug}
                  href={`/sites/${s.slug}${lang === 'en' ? '?lang=en' : ''}`}
                  onClick={() => setMobileOpen(false)}
                  className="border border-current/20 px-3 py-1.5 font-medium"
                >
                  {s.shortName}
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
                className="min-w-0 w-full bg-transparent text-[15px] outline-none placeholder:opacity-50"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label={lang==='en'?'Close search':'关闭搜索'} className="p-1 opacity-60 hover:opacity-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[min(420px,55dvh)] overflow-y-auto p-4" aria-live="polite">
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
