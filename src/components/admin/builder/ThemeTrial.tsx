'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronRight, Maximize, Monitor, RotateCcw, Save, Smartphone, Tablet } from 'lucide-react'
import { resolveDesign } from '../../../lib/design/resolve'
import { themeKeys, themeNames, type BuilderAccess, type Locale, type PageSummary, type SiteContext, type Theme } from './contracts'
import { deviceHeight, readPreviewDocument, usePagePreview, type PreviewGrant } from './DraftPreview'
import type { Appearance } from './SiteSettings'
import { EditionPolicy } from './EditionPolicy'
import { Dialog, NoAccess, Notice } from './ui'
import s from './studio.module.css'
import t from './theme-trial.module.css'

type Props = BuilderAccess & {
  site: SiteContext
  pages: PageSummary[]
  initialLocale?: Locale
  appearance?: Appearance
  onAdopt?: (theme: Theme) => void
  onBack: () => void
}
const views = { home:'首页', catalog:'目录', detail:'详情', noimg:'无图' }
type View = keyof typeof views
const devices = [[1440, '电脑', Monitor], [768, '平板', Tablet], [390, '手机', Smartphone]] as const
type Report = { path:string; base?:Theme; issue:string; colors?:string[]; font?:string }

function trialPath(grant: PreviewGrant, view: View, theme: Theme, appearance?: Appearance) {
  const url = new URL(grant.path, window.location.origin)
  if (appearance) {
    const { header, footer, density, fontPreset } = appearance.shell
    const custom = appearance.colorMode === 'custom'
    url.searchParams.set('style', [header, footer, density, fontPreset, appearance.colorMode,
      custom ? appearance.brandPrimary : '', custom ? appearance.brandAccent : ''].join('.'))
  }
  return '/theme-trial/' + theme + '/' + view + url.pathname.slice('/sites'.length) + url.search
}

function TrialFrame({ grant, path, theme, view, width, mini, report, themeVersion = 1 }: {
  grant:PreviewGrant; path:string; theme:Theme; view:View; width:number; mini?:boolean
  themeVersion:SiteContext['themeVersion']
  report?:(result:Report) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<Document>()
  const [area, setArea] = useState({ width:0, height:0 })
  const [failed, setFailed] = useState(false)
  const height = deviceHeight(width)
  const scale = Math.min(1, area.width / width)
  useLayoutEffect(() => {
    const el = host.current
    if (!el) return
    const measure = () => setArea({ width:el.clientWidth, height:doc?.scrollingElement?.scrollHeight ?? height })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    if (doc?.body) observer.observe(doc.body)
    measure()
    return () => observer.disconnect()
  }, [doc, height])
  function fail() {
    setDoc(undefined)
    setFailed(true)
    report?.({ path, issue:'无法核对同一版本，请重新载入。' })
  }
  function loaded(frame: HTMLIFrameElement) {
    const document = readPreviewDocument(frame, { ...grant, path })
    const root = document?.querySelector<HTMLElement>('[data-preview-candidate]')
    const base = themeKeys.find(key => key === root?.dataset.baseTheme)
    const shell = root?.querySelector<HTMLElement>('.hyb-frame[data-theme="' + theme + '"]')
    if (!document?.scrollingElement || !root || !base || !shell || root.dataset.trialTheme !== theme ||
        root.dataset.trialView !== view || root.dataset.themeVersion !== String(themeVersion)) return fail()
    document.documentElement.style.scrollbarWidth = 'none'
    setDoc(document)
    report?.({ path, base, issue:root.dataset.trialIssues ?? '', font:shell.dataset.font,
      colors:['--hy-action','--hy-accent','--hy-paper'].map(key => shell.style.getPropertyValue(key)) })
  }
  const title = themeNames[theme] + ' · ' + views[view]
  return <div className={t.viewport} data-mini={mini || undefined} ref={host}
    role={mini ? undefined : 'region'} aria-label={mini ? undefined : title} tabIndex={mini ? undefined : 0}
    style={{ aspectRatio:width + ' / ' + height, maxWidth:width }}
    onScroll={event => { if (doc?.scrollingElement && scale) doc.scrollingElement.scrollTop = event.currentTarget.scrollTop / scale }}>
    {!doc && !mini && <span role="status">{failed ? '无法载入' : '正在核对同一稿件…'}</span>}
    {!failed && <div style={{ height:(mini ? height : area.height) * scale }}>
      <div className={t.sticky} style={{ height:height * scale }}>
        <iframe title={title} width={width} height={height} inert tabIndex={-1} sandbox="allow-same-origin"
          referrerPolicy="no-referrer" src={path} onLoad={event => loaded(event.currentTarget)} onError={fail}
          style={{ width, height, transform:'scale(' + scale + ')', visibility:doc ? 'visible' : 'hidden' }} />
      </div>
    </div>}
  </div>
}

export function ThemeTrial(props: Props) {
  const { site, pages, session } = props
  if (!(site.permissions.configure || site.permissions.edit) || !site.permissions.preview ||
      pages.some(page => page.siteId !== site.id)) return <NoAccess />
  const locale = props.initialLocale ?? site.previewLocale ?? site.locales[0]
  const allowed = pages.filter(page => page.permissions?.previewLocales.includes(locale))
  if (!allowed.length) return <section className={s.studio}>
    <Notice tone="warning">此语言暂无可供比较的页面。</Notice>
    <button type="button" onClick={props.onBack}>返回编辑</button>
  </section>
  return <Trial key={JSON.stringify([session.scopeKey, site.id, site.revision, site.theme, locale])}
    {...props} pages={allowed} locale={locale} />
}

function Trial({ site, pages, onBack, onAdopt, appearance, session, request, locale }: Props & { locale:Locale }) {
  const [view, setView] = useState<View>('home')
  const [theme, setTheme] = useState<Theme>(() => themeKeys.find(key => key !== site.theme) ?? site.theme)
  // A06 compares the desktop composition initially, even when the two
  // previews are stacked. Only the device selector changes their viewport.
  const [width, setDevice] = useState<number>(1440)
  const [detail, setDetail] = useState('')
  const [expanded, setExpanded] = useState<Theme>()
  const [left, setLeft] = useState<Report>()
  const [right, setRight] = useState<Report>()
  const home = pages.find(page => page.role === 'home')
  const options = pages.filter(page => page.role !== 'home')
  const selected = view === 'detail' ? options.find(item => item.id === detail) ??
    options.find(item => item.role === 'standard') ?? options[0] : home
  const canSave = Boolean(site.permissions.configure && appearance && onAdopt)
  const page = selected ?? pages[0]
  const available = !!selected
  const { preview, stale, reload } = usePagePreview({ site, page, session, request }, locale, available)
  const grant = typeof preview === 'object' ? preview : undefined
  const path = (key:Theme) => grant ? trialPath(grant, view, key, appearance) : ''
  const original = left?.path === path(site.theme) ? left : undefined
  const trial = right?.path === path(theme) ? right : undefined
  const issue = original?.issue || trial?.issue || (grant && original && trial && original.base !== trial.base
    ? '主题版本已变化，请重新载入。' : '')
  const ready = !!(grant && original && trial && !issue)
  function pane(key:Theme, current:boolean) {
    const design = resolveDesign({ designVersion:'v1', themeVersion:site.themeVersion ?? 1, theme:key, ...appearance })
    if (design.kind !== 'v1') return null
    const surface = design.surfaces[design.tone]
    const result = current ? original : trial
    const colors = result?.colors ?? [surface.action, surface.accent, surface.paper]
    return <section className={t.panel} data-trial={!current || undefined}>
      <div className={t.head}>
        <div><h2>{themeNames[key]}</h2><span className={t.tag}>{current ? '当前主题' : '试用中'}</span></div>
        <button type="button" disabled={!grant} onClick={() => setExpanded(key)}><Maximize size={16} />放大</button>
      </div>
      <div className={t.frame}>
        {grant && <TrialFrame key={path(key) + width} path={path(key)} grant={grant} theme={key} themeVersion={site.themeVersion}
          view={view} width={width} report={current ? setLeft : setRight} />}
      </div>
      <div className={t.caption}>
        <div><span className={t.colors} aria-hidden="true">{colors.map((color,i) =>
          <i key={i} style={{ background:color }} />)}</span>
          {(result?.font ?? design.shell.fontPreset) === 'editorial' ? '宋体标题' : '黑体标题'} · v{design.themeVersion}</div>
        {canSave && <button type="button" onClick={onBack}>{current ? '查看设置' : '调整品牌'}</button>}
      </div>
    </section>
  }
  if (preview === 'denied') return <NoAccess />
  return <section className={s.studio} aria-label="主题管理">
    <div className={t.content}>
      <div className={t.title}>
        <div className={t.context}>
          <button type="button" onClick={onBack}>
            <span className={t.wide}>工作台<ChevronRight size={13} aria-hidden="true" /></span>
            <b>{site.name}</b><ChevronRight size={13} aria-hidden="true" />页面设计
          </button>
          <h1>主题管理</h1>
        </div>
        <div>
          {canSave ? <>
          <button type="button" onClick={onBack}>品牌管理</button>
          <button type="button" className={s.primary} disabled={!ready || theme === site.theme}
            onClick={() => { if (ready && grant && Date.now() < grant.expiresAt) onAdopt?.(theme) }}>
            <Save size={17} />存外观草稿</button>
        </> : <span>只读试看</span>}</div>
      </div>
      <div className={t.bar}>
        <div className={t.segment} role="group" aria-label="对比内容">
          {(Object.keys(views) as View[]).map(key => <button type="button" key={key} aria-pressed={view === key}
            onClick={() => setView(key)}>{views[key]}</button>)}
        </div>
        {view === 'detail' && !!options.length && <select aria-label="详情页面" value={available ? page.id : ''}
          onChange={event => setDetail(event.target.value)}>
          {options.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>}
        <div><span className={t.wide}>并排对比</span>
          <div className={t.segment} role="group" aria-label="预览设备">
            {devices.map(([size, label, Icon]) => <button key={size} type="button" aria-label={label}
              aria-pressed={width === size} onClick={() => setDevice(size)}><Icon size={17} /></button>)}
          </div>
        </div>
      </div>
      {!available ? <Notice tone="warning">当前语言没有可预览的{views[view]}页面。</Notice> :
        !grant ? <div role="status">{preview === 'waiting' ? '正在核对权限与版本…' :
          stale ? '稿件已变化，退出后请重新载入。' : <>
            {preview === 'expired' ? '本次试用已过期。' : '无法载入同一版本。'}
            <button type="button" onClick={reload}>重新获取</button></>}</div> :
          <div className={t.duo} data-preview-candidate={grant.candidateId}>{pane(site.theme,true)}{pane(theme,false)}</div>}
      <section className={t.panel}>
        <div className={t.head}>
          <div><h2>切换试用主题</h2><span className={t.wide}>试用期间，公开网站保持不变</span></div>
          <button type="button" onClick={onBack}><RotateCcw size={15} />退出试用</button>
        </div>
        <div className={t.tiles}>
          {[site.theme,...themeKeys.filter(key => key !== site.theme)].map(key =>
            <div key={key} className={t.tile} data-selected={theme === key || undefined}>
              <div className={t.thumb} aria-hidden="true">{grant &&
                <TrialFrame key={path(key)} path={path(key)} theme={key} themeVersion={site.themeVersion} view={view} grant={grant} width={1440} mini />}</div>
              <button type="button" aria-pressed={theme === key} onClick={() => setTheme(key)}>
                <strong>{themeNames[key]}</strong>
                <span>{key === site.theme ? '当前主题' : key === theme ? '正在试用' : '试用'}</span>
                {theme === key && <CheckCircle2 size={18} />}
              </button>
            </div>)}
        </div>
        <div className={t.diff} aria-live="polite">
          {site.published && original?.base && <span>预览原稿 · {themeNames[original.base]} v{site.themeVersion ?? 1}</span>}
          <span>本站草稿 v{site.revision} · {themeNames[site.theme]} v{site.themeVersion ?? 1}</span>
          <span>试用 · {themeNames[theme]} v{site.themeVersion ?? 1}</span>
          {site.permissions.configure && <EditionPolicy session={session} request={request} siteId={site.id} />}
          {ready && <span>{theme === site.theme ? '主题相同' : '仅更换主题，保留内容、导航和品牌设置'}</span>}
          {issue && <Notice tone="warning">{issue} 已保留原版。<button type="button" onClick={reload}>重新载入</button></Notice>}
        </div>
      </section>
      {expanded && grant && <Dialog title={themeNames[expanded] + ' · ' + views[view]} size="preview" close={() => setExpanded(undefined)}>
        <TrialFrame key={path(expanded) + width} grant={grant} theme={expanded} themeVersion={site.themeVersion} path={path(expanded)} view={view} width={width} />
      </Dialog>}
    </div>
  </section>
}
