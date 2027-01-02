'use client'

import React, { useCallback, useState } from 'react'
import { Save } from 'lucide-react'
import { resolveDesign } from '../../../lib/design/resolve'
import type { BrandIdentity, BrandReview } from '../../../lib/design/brand-contract'
import { BrandPanel, requiresMarkSelection } from './BrandPanel'
import { useStudioLeave } from './StudioHeader'
import { language, themeNames, type BuilderAccess, type Issue, type PageSummary, type SiteContext, type Theme } from './contracts'
import { ThemeTrial } from './ThemeTrial'
import { api, failure, issuesOf, requestKey, savedRevision } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import { same } from './merge'
import { SiteLanguageFields } from './SiteLanguageFields'
import { NavigationEditor } from './NavigationEditor'
import type { NavigationChoice, NavigationRow } from '../../../lib/builder/navigation-contract'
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
export type NavItem = NavigationRow
export type SiteSettingsProps = BuilderAccess & {
  site: SiteContext
  pages: PageSummary[]
  appearance?: Appearance
  navigation?: NavItem[]
  navigationChoices?: NavigationChoice[]
  navigationWarning?: string
  focusPath?: string
  languages?: SiteLanguages
  initialLocale?: 'zh' | 'en'
  mode: 'appearance' | 'navigation' | 'translation'
  currentPageId?: string
  onPage?: (id: string, locale: 'zh' | 'en', focusPath?: string) => void
  onReload?: (pageId?: string, focusPath?: string) => void
  onDashboard?: () => void
  returnLabel?: string
  onTranslate?: () => void
  onPublishNavigation?: () => void
  onPreviewNavigation?: () => void
  onRestoreNavigation?: () => void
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
  colorMode: '颜色策略', themeVersion: '主题版本',
}
const headers = { top: '顶部', overlay: '叠加', masthead: '刊头', rail: '侧边' }
const footers = { simple: '简洁', directory: '目录' }
const density = { airy: '宽松', normal: '普通', compact: '紧凑' }
const fonts = { inherit: '跟随主题', sans: '现代黑体', editorial: '典雅宋体' }

export function SiteSettings(props: SiteSettingsProps) {
  const { mode, site, session, appearance, pages } = props
  if (!site.permissions.configure || pages.some(page => page.siteId !== site.id)) return <NoAccess />
  if (mode === 'navigation') return <NavigationEditor key={JSON.stringify([session.scopeKey, site.id, site.revision])} {...props} />
  if (mode === 'translation') {
    if (!props.languages || props.languages.siteId !== site.id || props.languages.revision !== site.revision) {
      return <section className={s.studio}>
        <Notice tone="warning">无法核对同一版本的中英文站点文字。请返回编辑后重新进入，不要用中文替代英文。</Notice>
        <button type="button" onClick={props.onBack}>返回编辑</button>
      </section>
    }
    return <SiteLanguageFields key={JSON.stringify([session.scopeKey, site.id, site.revision])}
      site={site} request={props.request} session={session} languages={props.languages}
      onNavigation={props.onReload ? path => props.onReload?.(props.currentPageId, path) : undefined}
      onPreviewNavigation={props.onPreviewNavigation}
      initialLocale={props.initialLocale ?? 'zh'} focusPath={props.focusPath} onBack={props.onBack} />
  }
  if (!appearance) return <section className={s.studio}>
    <Notice tone="warning">当前内容不能安全转换，已保留原稿。这里暂时不能编辑此项。</Notice>
    <button type="button" onClick={props.onBack}>返回编辑</button>
  </section>
  return <Settings key={JSON.stringify([session.scopeKey, site.id, mode, site.revision])} {...props} />
}

function Settings(props: SiteSettingsProps) {
  const { site, session, pages, onBack, onDashboard } = props
  const [theme, setTheme] = useState<Theme>(site.theme)
  const [trial, setTrial] = useState(!!props.focusPath?.startsWith('/site/theme') && site.permissions.preview)
  const [style, setStyle] = useState(props.appearance)
  const [pending, setPending] = useState<string>()
  const [completed, setCompleted] = useState<number>()
  const [message, setMessage] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  const [confirm, setConfirm] = useState<'save' | { leave: () => void; caller: Element | null }>()
  const [stale, setStale] = useState(false)
  const { run, busy, denied } = useOperation(props)
  const changes: Record<string, unknown> = {}
  if (style) {
    if (theme !== site.theme) { changes.theme = theme; changes.themeVersion = site.themeVersion ?? 1 }
    if (style.colorMode !== props.appearance?.colorMode) changes.colorMode = style.colorMode
    for (const key of ['brandPrimary', 'brandAccent'] as const) {
      if (style.colorMode === 'custom' && style[key] !== props.appearance?.[key]) changes[key] = style[key]
    }
    if (!same(style.shell, props.appearance?.shell)) changes.shell = style.shell
    if (style.brandIdentity && !same(style.brandIdentity, props.appearance?.brandIdentity)) changes.brandIdentity = style.brandIdentity
  }
  const dirty = Object.keys(changes).length > 0 && !completed
  const baseTheme = { designVersion:'v1', themeVersion:site.themeVersion ?? 1, theme }
  const lookup = resolveDesign({ ...baseTheme, ...style })
  const defaults = resolveDesign(baseTheme)
  const invalid = lookup.kind !== 'v1' || !!lookup.issues.length || !!style && requiresMarkSelection(style)
  function cancelConfirmation() {
    if (confirm === 'save' && theme !== site.theme && !pending) setTheme(site.theme)
    if (confirm && confirm !== 'save') {
      // The shared header is still disabled when the native dialog closes.
      // Restore the caller after StudioFrame has re-enabled its controls.
      const caller = confirm.caller
      requestAnimationFrame(() => {
        if (caller instanceof HTMLElement && caller.isConnected && document.activeElement === document.body) {
          caller.focus({ preventScroll: true })
        }
      })
    }
    setConfirm(undefined)
  }
  const leave = useCallback((go: () => void) => {
    if (dirty || pending) setConfirm({ leave: go, caller: document.activeElement })
    else go()
  }, [dirty, pending])
  useStudioLeave(denied || busy || pending || confirm || trial ? false : leave)
  useLeaveWarning((dirty || !!pending) && !denied)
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
  if (trial && site.permissions.preview && !dirty && !busy && !pending && !completed && !stale) {
    return <ThemeTrial {...props} appearance={style} onBack={() => setTrial(false)}
      onAdopt={style && !requiresMarkSelection(style) ? value => {
        setTheme(value)
        setTrial(false)
        setConfirm('save')
      } : undefined} />
  }
  const locked = busy || !!pending || !!completed || stale
  const shortName = style?.brandReview?.shortName || site.name
  function reset() {
    if (locked) return
    setStyle(props.appearance)
    setTheme(site.theme)
    setIssues([])
    setMessage('')
  }
  return <section className={s.studio + ' ' + b.appearance} aria-label="品牌与页眉页脚">
    <div className={b.content}>
      <div className={b.heading}>
        <div>
          <div className={b.crumb}>
            {onDashboard && <button className={b.workspace} type="button" disabled={busy || !!pending}
              onClick={() => leave(onDashboard)}>工作台</button>}
            <strong title={site.name}>{shortName}</strong>
            {site.permissions.preview ? <button type="button" disabled={dirty || locked}
              aria-label={'主题管理 · ' + themeNames[theme]} onClick={() => setTrial(true)}>主题管理</button>
              : <span>主题管理</span>}
          </div>
          <h1>品牌管理</h1>
        </div>
        <div className={b.actions}>
          <button type="button" className={b.cancel} disabled={!dirty || locked} onClick={reset}>取消试调</button>
          <button type="button" className={b.save} disabled={!dirty || busy || invalid || stale}
            aria-label={pending ? '使用原编号重试' : '保存外观草稿'} onClick={() => setConfirm('save')}>
            <Save size={17} strokeWidth={1.75} aria-hidden />{pending ? '使用原编号重试' : '保存草稿'}
          </button>
        </div>
      </div>
      {completed && <Notice tone="success">已保存 v{completed} 草稿，公开内容尚未改变。</Notice>}
      {message && <Notice tone="danger">{message}{stale && ' 请核对下方改动，返回编辑后再载入最新版本。'}</Notice>}
      <IssueList issues={issues} />
      <fieldset disabled={locked} className={s.stack}>
        {style && <>
          <BrandPanel style={style} design={lookup.kind === 'v1' ? lookup : undefined}
            name={site.name} title={pages.find(p => p.role === 'home')?.title}
            focusMark={!!props.focusPath?.startsWith('/site/brandIdentity')}
            select={brandIdentity => setStyle({ ...style, brandIdentity })}
            dirty={dirty} onProfile={props.onProfile} onFiling={props.onFiling} onImages={props.onImages} onChannels={props.onChannels}>
          <section className={b.type}>
            <fieldset><legend>标题字体</legend>
              <div className={b.fonts}>
                {(Object.keys(fonts) as (keyof typeof fonts)[]).map(fontPreset =>
                  <button type="button" key={fontPreset} aria-pressed={style.shell.fontPreset === fontPreset}
                    autoFocus={props.focusPath === '/site/shell/fontPreset' && style.shell.fontPreset === fontPreset}
                    data-font={fontPreset === 'inherit' && defaults.kind === 'v1' ? defaults.shell.fontPreset : fontPreset}
                    onClick={() => setStyle({ ...style, shell: { ...style.shell, fontPreset } })}>
                    <strong aria-hidden="true">{Array.from(style.brandReview?.shortName || site.name).slice(0,2).join('')}</strong>
                    {fonts[fontPreset]}
                  </button>)}
              </div>
            </fieldset>
            <div className={b.pair}>
              <Choice<Appearance['shell']['header']> title="页头导航" focus={props.focusPath === '/site/shell/header'}
                options={headers} value={style.shell.header} change={header => setStyle({ ...style, shell: { ...style.shell, header } })} />
              <Choice<Appearance['shell']['footer']> title="页脚" focus={props.focusPath === '/site/shell/footer'}
                options={footers} value={style.shell.footer} change={footer => setStyle({ ...style, shell: { ...style.shell, footer } })} />
            </div>
          </section>
          <section className={s.stack + ' ' + b.settings}>
            <div className={b.pair}>
              <Choice<Appearance['colorMode']> title="颜色策略" focus={props.focusPath === '/site/colorMode'}
                options={{ inherit: '跟随主题', custom: '自定义' }} value={style.colorMode}
                change={colorMode => setStyle({ ...style, colorMode })} />
              <Choice<Appearance['shell']['density']> title="密度" focus={props.focusPath === '/site/shell/density'}
                options={density} value={style.shell.density} change={value => setStyle({ ...style, shell: { ...style.shell, density: value } })} />
              {style.colorMode === 'custom' && (['brandPrimary', 'brandAccent'] as const).map(field =>
                <label key={field}>{fieldNames[field]}
                  <input value={style[field] ?? ''} autoFocus={props.focusPath === '/site/' + field} maxLength={7} placeholder="#RRGGBB"
                    onChange={e => setStyle({ ...style, [field]: e.target.value })} />
                </label>)}
            </div>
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
        </>}
      </fieldset>
      <div className={s.row + ' ' + b.secondary}>
        <button type="button" disabled={busy} onClick={() => leave(onBack)}>返回编辑</button>
        {!dirty && props.onPublishAppearance && <button type="button" disabled={invalid} onClick={props.onPublishAppearance}>仅检查外观发布</button>}
        {!dirty && props.onRestoreAppearance && <button type="button" onClick={props.onRestoreAppearance}>查看外观历史</button>}
        <small>{site.name} · {site.locales.map(language).join(' / ')} · v{completed ?? site.revision} · {session.account}</small>
      </div>
      {confirm && <Dialog title={confirm === 'save' ? '核对草稿改动' : '离开本页？'} busy={busy} close={cancelConfirmation}>
        <p>{site.name} · v{site.revision} · 仅外观</p>
        {confirm === 'save' ? <>
          {theme !== site.theme && <p>{themeNames[site.theme]} 改为 {themeNames[theme]}。保留当前导航和页面内容。</p>}
          <ul>{Object.keys(changes).map(k => <li key={k}>{fieldNames[k] ?? k}</li>)}</ul>
          <p>不会更新公开网站。不会同时修改其他站点、页面、图片或业务记录。</p>
        </> : <p>{pending ? '上次请求尚未确认，请核对服务器版本。' : '未保存的输入将丢失，公开页面不会改变。'}</p>}
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={cancelConfirmation}>
            {confirm === 'save' && theme !== site.theme && !pending ? '取消采用' : '继续核对'}</button>
          <button type="button" className={confirm === 'save' ? s.primary : s.danger}
            disabled={busy} onClick={() => { if (confirm === 'save') void save(); else confirm.leave() }}>
            {confirm === 'save' ? '确认保存草稿' : '放弃本次输入并返回'}
          </button>
        </div>
      </Dialog>}
    </div>
  </section>
}

function Choice<T extends string>({ title, options, value, change, focus }: {
  title: string; options: Record<T, string>; value: T; change: (key: T) => void; focus?:boolean
}) {
  return <label>{title}<select value={value} autoFocus={focus} onChange={e => change(e.target.value as T)}>
    {(Object.keys(options) as T[]).map(key => <option key={key} value={key}>{options[key]}</option>)}
  </select></label>
}
