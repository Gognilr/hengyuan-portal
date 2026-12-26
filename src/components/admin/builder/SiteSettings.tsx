'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { resolveDesign } from '../../../lib/design/resolve'
import type { BrandIdentity, BrandReview } from '../../../lib/design/brand-contract'
import { BrandPanel, requiresMarkSelection } from './BrandPanel'
import { language, themeKeys, themeNames, type BuilderAccess, type Issue, type PageSummary, type SiteContext, type Theme } from './contracts'
import { api, failure, issuesOf, requestKey, savedRevision } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import { same } from './merge'
import { SiteLanguageFields } from './SiteLanguageFields'
import type { SiteLanguages } from './site-translation'
import s from './studio.module.css'
import b from './brand.module.css'

export type Appearance = {
  colorMode: 'inherit' | 'custom'
  brandPrimary?: string | null
  brandAccent?: string | null
  brandIdentity?: BrandIdentity | null
  brandReview?: BrandReview
  shell: {
    header: 'top' | 'overlay' | 'masthead' | 'rail'
    footer: 'simple' | 'directory'
    density: 'normal' | 'airy' | 'compact'
    fontPreset: 'inherit' | 'sans' | 'editorial'
  }
}
type Child = { id?: string; label: string; pageId: number; targetKind: 'page'; href: string; description?: string }
export type NavItem = Omit<Child, 'description'> & { badge?: string; children?: Child[] }
export type SiteSettingsProps = BuilderAccess & {
  site: SiteContext
  pages: PageSummary[]
  appearance?: Appearance
  navigation?: NavItem[]
  focusPath?: string
  languages?: SiteLanguages
  initialLocale?: 'zh' | 'en'
  mode: 'appearance' | 'navigation'
  onBack: () => void
  onPublishAppearance?: () => void
  onRestoreAppearance?: () => void
  onProfile?: () => void
  onFiling?: () => void
  onChannels?: (kind: 'links' | 'accounts') => void
  onImages?: () => void
}
const fieldNames: Record<string, string> = {
  theme: '主题', brandIdentity: '页眉与页脚标志', brandPrimary: '主色', brandAccent: '辅色', shell: '页头、页脚、字号与密度',
  navigation: '站内导航', colorMode: '颜色策略', themeVersion: '主题版本',
}
const headers = { top: '顶部', overlay: '叠加', masthead: '刊头', rail: '侧边' }
const footers = { simple: '简洁', directory: '目录' }
const density = { airy: '宽松', normal: '普通', compact: '紧凑' }
const fonts = { inherit: '跟随主题', sans: '现代黑体', editorial: '典雅宋体' }

export function SiteSettings(props: SiteSettingsProps) {
  const { mode, site, session, navigation, appearance, pages } = props
  if (!site.permissions.configure || pages.some(page => page.siteId !== site.id)) return <NoAccess />
  if (mode === 'navigation' && site.locales.includes('en')) {
    if (!props.languages || props.languages.siteId !== site.id || props.languages.revision !== site.revision) {
      return <section className={s.studio}>
        <Notice tone="warning">无法核对同一版本的中英文站点文字。请返回编辑后重新进入，不要用中文替代英文。</Notice>
        <button type="button" onClick={props.onBack}>返回编辑</button>
      </section>
    }
    return <SiteLanguageFields key={JSON.stringify([session.scopeKey, site.id, site.revision])}
      site={site} request={props.request} session={session} languages={props.languages}
      initialLocale={props.initialLocale ?? 'zh'} focusPath={props.focusPath} onBack={props.onBack} />
  }
  if (mode === 'appearance' ? !appearance : !navigation) return <section className={s.studio}>
    <Notice tone="warning">当前内容不能安全转换，已保留原稿。这里暂时不能编辑此项。</Notice>
    <button type="button" onClick={props.onBack}>返回编辑</button>
  </section>
  return <Settings key={JSON.stringify([session.scopeKey, site.id, mode, site.revision])} {...props} />
}

function Settings(props: SiteSettingsProps) {
  const { site, session, mode, pages, onBack } = props
  const [theme, setTheme] = useState<Theme>(site.theme)
  const [style, setStyle] = useState(props.appearance)
  const [navigation, setNavigation] = useState<NavItem[]>(props.navigation ?? [])
  const [pending, setPending] = useState<string>()
  const [completed, setCompleted] = useState<number>()
  const [message, setMessage] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  const [confirm, setConfirm] = useState<'save' | 'leave'>()
  const [stale, setStale] = useState(false)
  const { run, busy, denied } = useOperation(props)
  const visual = mode === 'appearance'
  const navPanel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!props.focusPath || !navPanel.current) return
    const fields = navPanel.current.querySelectorAll<HTMLElement>('[data-nav-field]')
    Array.from(fields).find(input => input.dataset.navField === props.focusPath)?.focus()
  }, [props.focusPath])
  const changes: Record<string, unknown> = {}
  if (visual && style) {
    if (theme !== site.theme) { changes.theme = theme; changes.themeVersion = 1 }
    if (style.colorMode !== props.appearance?.colorMode) changes.colorMode = style.colorMode
    for (const key of ['brandPrimary', 'brandAccent'] as const) {
      if (style.colorMode === 'custom' && style[key] !== props.appearance?.[key]) changes[key] = style[key]
    }
    if (!same(style.shell, props.appearance?.shell)) changes.shell = style.shell
    if (style.brandIdentity && !same(style.brandIdentity, props.appearance?.brandIdentity)) changes.brandIdentity = style.brandIdentity
  }
  if (!visual && !same(navigation, props.navigation)) changes.navigation = navigation
  const dirty = Object.keys(changes).length > 0 && !completed
  const lookup = resolveDesign({ designVersion: 'v1', themeVersion: 1, theme, ...style })
  const invalid = visual ? lookup.kind !== 'v1' || !!lookup.issues.length || !!style && requiresMarkSelection(style) :
    navigation.flatMap(item => [item, ...(item.children ?? [])]).some(item => !item.label.trim() ||
      !pages.some(page => Number(page.id) === item.pageId))
  useLeaveWarning(dirty && !denied)
  async function save() {
    if (busy || invalid || !dirty || stale || confirm !== 'save') return
    const id = pending ?? requestKey()
    setPending(id)
    const reply = await run({ method: 'PATCH', path: api + '/sites/' + site.id + '/draft',
      body: { requestId: id, baseRevision: site.revision, changes } })
    if (!reply) return
    setConfirm(undefined)
    setIssues(issuesOf(reply.body) ?? [])
    const revision = savedRevision(reply, site.revision)
    if (revision) { setPending(undefined); setCompleted(revision); setMessage(''); return }
    if (reply.status >= 400 && reply.status < 500) setPending(undefined)
    if (reply.status === 409) setStale(true)
    setMessage(failure(reply.status ? reply : undefined))
  }
  if (denied) return <NoAccess />
  return <section className={s.studio} aria-label={visual ? '品牌与页眉页脚' : '站内导航'}>
    <div className={s.topbar}>
      <button type="button" disabled={busy} onClick={() => dirty ? setConfirm('leave') : onBack()}>返回编辑</button>
      <strong className={s.grow}>{site.name} · {visual ? '品牌与页眉页脚' : '站内导航'}</strong>
      <span>{visual ? site.locales.map(language).join(' / ') : '中文'} · v{completed ?? site.revision} · {session.account}</span>
    </div>
    <div className={s.content}>
      {completed && <Notice tone="success">已保存 v{completed} 草稿，公开内容尚未改变。</Notice>}
      {message && <Notice tone="danger">{message}{stale && ' 请核对下方改动，返回编辑后再载入最新版本。'}</Notice>}
      <IssueList issues={issues} />
      <fieldset disabled={busy || !!pending || !!completed || stale} className={s.stack}>
        {visual && style ? <>
          <BrandPanel style={style} design={lookup.kind === 'v1' ? lookup : undefined}
            name={site.name} title={pages.find(p => p.role === 'home')?.title}
            focusMark={props.focusPath === '/site/brandIdentity'}
            select={brandIdentity => setStyle({ ...style, brandIdentity })}
            reset={() => { setStyle(props.appearance); setTheme(site.theme) }}
            dirty={dirty} onProfile={props.onProfile} onFiling={props.onFiling} onImages={props.onImages} onChannels={props.onChannels}>
          <details className={s.panel}>
            <summary>比较外观 · {themeNames[theme]}</summary>
            <p>下方为同一内容的无图排版示意。选择仅试用，保存外观草稿后可在页面预览中查看实际效果。</p>
            <div className={s.two}>
              {[site.theme, ...themeKeys.filter(key => key !== site.theme)].map(key => <div key={key} className={s.theme} data-theme={key}>
                <div className={s.sample}><small>{site.name}</small><strong>{pages.find(p => p.role === 'home')?.title}</strong>
                  <span>{pages.slice(0, 5).map(p => p.title).join(' · ')}</span></div>
                <button type="button" aria-pressed={key === theme} onClick={() => setTheme(key)}>
                  {themeNames[key]}{key === site.theme ? ' · 原主题' : key === theme ? ' · 试用中' : ''}
                </button>
              </div>)}
            </div>
          </details>
          <section className={s.stack}>
            <h3>网站配色</h3>
            <div className={s.two}>
              <Choice<Appearance['colorMode']> title="颜色策略" options={{ inherit: '跟随主题', custom: '自定义' }} value={style.colorMode}
                change={colorMode => setStyle({ ...style, colorMode })} />
              {style.colorMode === 'custom' && (['brandPrimary', 'brandAccent'] as const).map(field =>
                <label key={field}>{fieldNames[field]}
                  <input value={style[field] ?? ''} maxLength={7} placeholder="#123456"
                    onChange={e => setStyle({ ...style, [field]: e.target.value })} />
                </label>)}
              <Choice<Appearance['shell']['header']> title="页头导航" options={headers} value={style.shell.header} change={header => setStyle({ ...style, shell: { ...style.shell, header } })} />
              <Choice<Appearance['shell']['footer']> title="页脚" options={footers} value={style.shell.footer} change={footer => setStyle({ ...style, shell: { ...style.shell, footer } })} />
              <Choice<Appearance['shell']['density']> title="密度" options={density} value={style.shell.density} change={value => setStyle({ ...style, shell: { ...style.shell, density: value } })} />
            </div>
            <fieldset><legend>标题字体</legend>
              <div className={b.fonts}>
                {(Object.keys(fonts) as (keyof typeof fonts)[]).map(fontPreset =>
                  <button type="button" key={fontPreset} aria-pressed={style.shell.fontPreset === fontPreset}
                    data-font={fontPreset === 'inherit' ? theme === 'editorial-gallery' ? 'editorial' : 'sans' : fontPreset}
                    onClick={() => setStyle({ ...style, shell: { ...style.shell, fontPreset } })}>
                    <strong aria-hidden="true">{Array.from(style.brandReview?.shortName || site.name).slice(0,2).join('')}</strong>
                    {fonts[fontPreset]}
                  </button>)}
              </div>
            </fieldset>
            {lookup.kind === 'v1' && lookup.issues.map((issue, i) => <Notice key={i} tone="danger">
              {issue.code === 'low-contrast' ? '主色 ' + style.brandPrimary + ' 与背景 ' + lookup.surfaces[lookup.tone].paper +
                ' 对比不足。请调整主色或改为跟随主题。' : (fieldNames[issue.field] ?? issue.field) + ' 不符合规范，请核对输入。'}
            </Notice>)}
            {style.brandReview?.pack && style.brandIdentity &&
              (style.brandIdentity.header !== 'text' || style.brandIdentity.footer !== 'text') &&
              <small>使用本站定稿标志时，页眉沿用原稿顶部布局。刊头和侧边仅在通用版式下生效。</small>}
            {style.shell.header === 'overlay' && <small>首屏介绍或首张轮播有可用主图时叠加，缺图时回到顶部。</small>}
            {style.shell.footer === 'directory' && <small>页脚目录跟随本站已发布的导航，空目录不显示。</small>}
            <small>站名、联系方式、版权及备案在网站设置中单独保存和发布。</small>
          </section>
          </BrandPanel>
        </> : <section ref={navPanel} className={s.panel}>
          <h2>站内导航</h2>
          <p>这里只编辑中文导航，保存不会改变访客菜单。移出导航只移除菜单入口，不等于下架页面；地址跟随所选页面，最多两级。</p>
          <NavRows entries={navigation} pages={pages} change={setNavigation} />
          {invalid && <Notice tone="warning">请为每个入口填写名称并选择本站页面。</Notice>}
        </section>}
      </fieldset>
      <div className={s.row}>
        {dirty && <button type="button" className={s.primary} disabled={busy || invalid || stale}
          onClick={() => setConfirm('save')}>{pending ? '使用原编号重试' : visual ? '保存外观草稿' : '保存导航草稿'}</button>}
        {visual && !dirty && props.onPublishAppearance && <button type="button" disabled={invalid} onClick={props.onPublishAppearance}>仅检查外观发布</button>}
        {visual && !dirty && props.onRestoreAppearance && <button type="button" onClick={props.onRestoreAppearance}>查看外观历史</button>}
      </div>
      {confirm && <Dialog title={confirm === 'save' ? '核对草稿改动' : '离开本页？'} busy={busy} close={() => setConfirm(undefined)}>
        <p>{site.name} · v{site.revision} · {visual ? '仅外观' : '仅导航'}</p>
        {confirm === 'save' ? <>
          <ul>{Object.keys(changes).map(k => <li key={k}>{fieldNames[k] ?? k}</li>)}</ul>
          <p>不会更新公开网站。不会同时修改其他站点、页面、图片或业务记录。</p>
        </> : <p>{pending ? '上次请求尚未确认，请核对服务器版本。' : '未保存的输入将丢失，公开页面不会改变。'}</p>}
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={() => setConfirm(undefined)}>继续核对</button>
          <button type="button" className={confirm === 'save' ? s.primary : s.danger}
            disabled={busy} onClick={() => { if (confirm === 'save') void save(); else onBack() }}>
            {confirm === 'save' ? '确认保存草稿' : '放弃本次输入并返回'}
          </button>
        </div>
      </Dialog>}
    </div>
  </section>
}

function Choice<T extends string>({ title, options, value, change }: {
  title: string; options: Record<T, string>; value: T; change: (key: T) => void
}) {
  return <label>{title}<select value={value} onChange={e => change(e.target.value as T)}>
    {(Object.keys(options) as T[]).map(key => <option key={key} value={key}>{options[key]}</option>)}
  </select></label>
}
function NavRows({ entries, pages, change, nested = false, path = '/site/navigation' }: {
  entries: NavItem[]; pages: PageSummary[]; change: (next: NavItem[]) => void; nested?: boolean; path?: string
}) {
  function update(index: number, patch: Partial<NavItem>) {
    change(entries.map((item, i) => index === i ? { ...item, ...patch } : item))
  }
  function move(from: number, to: number) {
    const items = entries.slice()
    items.splice(to, 0, ...items.splice(from, 1))
    change(items)
  }
  return <div className={s.stack}>
    {entries.map((entry, i) => <div className={s.navRow} key={entry.id ?? 'new-' + i}>
      <div className={s.row}>
        <label>入口 {i + 1}<input data-nav-field={path + '/' + i + '/label'} type="text" maxLength={24} value={entry.label}
          onChange={e => update(i, { label: e.target.value })} /></label>
        <label>目标<select data-nav-field={path + '/' + i + '/pageId'} value={entry.pageId} onChange={e => {
          const page = pages.find(p => p.id === e.target.value)!
          update(i, { pageId: Number(page.id), href: page.role === 'home' ? '/' : '/' + page.slug })
        }}>{pages.map(p => <option key={p.id} value={p.id}>{p.title} · /{p.slug}</option>)}</select></label>
        <button type="button" className={s.icon} aria-label={'上移 ' + entry.label} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp size={16} /></button>
        <button type="button" className={s.icon} aria-label={'下移 ' + entry.label} disabled={i === entries.length - 1} onClick={() => move(i, i + 1)}><ArrowDown size={16} /></button>
        <button type="button" className={s.icon} aria-label={'移除 ' + entry.label} disabled={!!entry.children?.length}
          onClick={() => change(entries.filter((_, k) => k !== i))}><Trash2 size={16} /></button>
      </div>
      {!nested && <NavRows nested path={path + '/' + i + '/children'} entries={entry.children ?? []} pages={pages}
        change={children => update(i, { children })} />}
    </div>)}
    <button type="button" disabled={!pages.length || entries.length >= (nested ? 8 : 12)}
      onClick={() => {
        const page = pages[0]
        change([...entries, { label: page.title.slice(0, 24), targetKind: 'page', pageId: Number(page.id),
          href: page.role === 'home' ? '/' : '/' + page.slug }])
      }}><Plus size={16} />{nested ? '添加二级入口' : '添加一级入口'}</button>
  </div>
}
