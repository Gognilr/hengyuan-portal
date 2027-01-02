'use client'

import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft, ChevronDown, ChevronRight, Languages, LockKeyhole, Maximize, Maximize2, Menu,
  Minimize, Monitor, MonitorSmartphone, RefreshCw, ShieldCheck, SlidersHorizontal, Smartphone,
  Tablet, ZoomIn, ZoomOut,
} from 'lucide-react'
import { language, type BuilderAccess, type Issue, type Locale, type PageSummary, type SiteContext } from './contracts'
import { encodeRouteSlug, pageRouteEnabled, readableSegment } from '../../../lib/site/routes'
import { homeFrames, previewOnlyViews, selectedRuilaiView } from '../../../lib/design/ruilai-layout'
import { selectedCarbonView } from '../../../lib/design/carbon-layout'
import { accessLost, api, isObject, isRevision, issuesOf, numericId } from './transport'
import { StudioFrame, StudioHeader } from './StudioHeader'
import s from './draft-preview.module.css'

export type PreviewGrant = {
  path: string
  carbonView?: string
  ruilaiView?: string
  expiresAt: number
  candidateId: string
  revisionSet: Record<string, number>
  publicPath?: string
  publicVersion?: string
  issues: Issue[]
}

// Add only a local section selector to an already validated grant. The
// receiving page still resolves it against its own visible draft sections.
export function carbonPreviewGrant(grant:PreviewGrant,blockKey?:string):PreviewGrant {
  const view = selectedCarbonView(blockKey)
  if (!view) return grant
  const tabs:Record<string,string> = {CD17:'sales',CD18:'sales',CD59:'raw',CD60:'supplies',CD61:'cooperation'}
  const publicQuery = tabs[view] ? '&tab='+tabs[view] : '&view='+view
  return {...grant,carbonView:view,path:grant.path+'&view='+view,
    ...(grant.publicPath && {publicPath:grant.publicPath+publicQuery})}
}
export function ruilaiPreviewGrant(grant:PreviewGrant,blockKey?:string,frame=''):PreviewGrant {
  const view = homeFrames.includes(frame) ? frame : selectedRuilaiView(blockKey)
  if (!view) return grant
  return {...grant,ruilaiView:view,path:grant.path+'&view='+view,
    publicPath:previewOnlyViews.includes(view) ? undefined : grant.publicPath && grant.publicPath+'&view='+view}
}

type Expected = Pick<PreviewGrant, 'candidateId' | 'revisionSet'>
type PreviewState = PreviewGrant | 'waiting' | 'expired' | 'error' | 'denied'
export type PreviewProps = BuilderAccess & {
  site: SiteContext
  page: PageSummary
  initialWidth?: number
  initialLocale: Locale
  expected?: Expected
  navigation?: boolean
  onReviewNavigation?: (candidateId:string)=>void
  blockKey?: string
  carbonDesign?: boolean
  ruilaiDesign?: boolean
  returnLabel?: string
  onClose: () => void
  onLocate?: (locale: Locale, path: string) => void
  onCandidate?: (locale: Locale, expected: Expected) => void
  onStale?: () => void
}
type PreviewSource = Pick<PreviewProps, 'session' | 'request' | 'site' | 'page' | 'navigation'>

function permitted(site: SiteContext, page: PageSummary, locale: Locale) {
  const routing = { designVersion: 'v1', enabledModules: Object.fromEntries(site.modules.map(key => [key, true])) }
  return site.permissions.preview && page.siteId === site.id && numericId(site.id) && numericId(page.id) &&
    isRevision(site.revision) && isRevision(page.revision) && readableSegment(site.slug) &&
    pageRouteEnabled(routing, page.slug, page.role === 'home') && site.locales.includes(locale) &&
    page.permissions?.previewLocales.includes(locale) === true
}

export function parsePreview(body: unknown, scope: {
  siteId: string; siteRevision: number; pageId: string; baseRevision: number; slug: string; page: string; locale: Locale
}): PreviewGrant | undefined {
  if (!isObject(body) || typeof body.previewPath !== 'string' || typeof body.expiresAt !== 'string' ||
      typeof body.candidateId !== 'string' || !/^[a-f0-9]{64}$/.test(body.candidateId) || !isObject(body.revisionSet)) return
  const { slug, page, locale } = scope
  const expected = '/sites/' + encodeURIComponent(slug) + (page === 'home' ? '' : '/' + encodeRouteSlug(page))
  const expiresAt = Date.parse(body.expiresAt)
  const issues = issuesOf(body)
  const versions = body.revisionSet
  if (!issues || versions['site/' + scope.siteId] !== scope.siteRevision ||
      versions['page/' + scope.pageId] !== scope.baseRevision ||
      !Object.entries(versions).every(([key, value]) => key.includes('/') && isRevision(value)) ||
      !Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 300_000 ||
      !body.previewPath.startsWith(expected + '?') || body.previewPath.includes('#') ||
      (body.publicPath !== undefined && (body.publicPath !== expected + '?lang=' + locale ||
        typeof body.publicVersion !== 'string' || !/^[a-f0-9]{64}$/.test(body.publicVersion)))) return
  const url = new URL(body.previewPath, window.location.origin)
  const token = url.searchParams.get('preview')
  if (url.origin !== window.location.origin || url.pathname !== expected || url.hash ||
      url.searchParams.size !== 2 || url.searchParams.get('lang') !== locale ||
      !token || token.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return
  return {
    path: url.pathname + url.search, expiresAt, issues, candidateId: body.candidateId,
    revisionSet: versions as Record<string, number>,
    ...(typeof body.publicPath === 'string' && typeof body.publicVersion === 'string' &&
      { publicPath: body.publicPath, publicVersion: body.publicVersion }),
  }
}

function sameCandidate(previous: Expected, next: PreviewGrant) {
  return previous.candidateId === next.candidateId &&
    Object.keys(previous.revisionSet).length === Object.keys(next.revisionSet).length &&
    Object.entries(previous.revisionSet).every(([key, revision]) => next.revisionSet[key] === revision)
}

/** A08 和 A15 共用。每次打开或切换语言重新签发，调整视口不触发请求。
 * 续开只携带同一会话、站、页和语言的版本依据，不复用过期地址。 */
export function usePagePreview({ session, request, site, page, navigation }: PreviewSource, locale: Locale,
  enabled: boolean, expected?: Expected) {
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt(value => value + 1), [])
  const allowed = permitted(site, page, locale)
  const scope = JSON.stringify([session.scopeKey, site.id, site.slug, site.revision, page.id, page.slug, page.revision, navigation])
  const saved = useRef<{ scope: string; versions: Partial<Record<Locale, Expected>> }>({ scope, versions: {} })
  const key = useMemo(() => ({
    enabled, allowed, scope, attempt, locale, request, navigation, lost: session.onAccessLost,
    slug: site.slug, page: page.slug, siteId: site.id, siteRevision: site.revision,
    pageId: page.id, baseRevision: page.revision, candidateId: expected?.candidateId, revisionSet: expected?.revisionSet,
  }), [enabled, allowed, scope, attempt, locale, request, navigation, session.onAccessLost, site.slug, page.slug, site.id,
    site.revision, page.id, page.revision, expected?.candidateId, expected?.revisionSet])
  const [result, setResult] = useState<{ key: typeof key; preview: PreviewState; stale: boolean }>()

  useLayoutEffect(() => {
    if (saved.current.scope !== key.scope || !key.allowed) saved.current = { scope: key.scope, versions: {} }
    setResult(undefined)
    if (!key.enabled || !key.allowed) return
    const { locale, siteId, siteRevision, baseRevision } = key
    const previous = key.candidateId && key.revisionSet
      ? { candidateId: key.candidateId, revisionSet: key.revisionSet } : saved.current.versions[locale] ?? (key.navigation ? saved.current.versions.zh ?? saved.current.versions.en : undefined)
    const controller = new AbortController()
    const { signal } = controller
    let expiry: ReturnType<typeof setTimeout> | undefined
    let deadline = 0
    function show(preview: PreviewState, stale = false) {
      if (!signal.aborted) setResult({ key, preview, stale })
    }
    function expire() {
      if (deadline && Date.now() >= deadline) show('expired')
    }
    const timeout = setTimeout(() => { show('error'); controller.abort() }, 12_000)
    async function load() {
      if (signal.aborted) return
      try {
        const reply = await key.request({
          method:'POST', path:key.navigation ? api+'/sites/'+siteId+'/navigation-preview' : api+'/pages/'+key.pageId+'/preview',
          body: { locale, siteId, baseRevision, siteRevision, ...(key.navigation && {pageId:key.pageId}), ...previous },
        }, signal)
        if (signal.aborted) return
        if (accessLost(reply.status)) { show('denied'); key.lost(); return }
        const grant = reply.status === 200 && parsePreview(reply.body, key)
        if (!grant || key.navigation && grant.revisionSet['navigation/'+grant.candidateId] !== 1) {
          show('error', reply.status === 409); return
        }
        if (previous && !sameCandidate(previous, grant)) { show('error', true); return }
        saved.current.versions[locale] = { candidateId: grant.candidateId, revisionSet: grant.revisionSet }
        deadline = grant.expiresAt
        show(grant)
        expiry = setTimeout(() => show('expired'), Math.max(0, deadline - Date.now()))
      } catch {
        show('error')
      } finally { clearTimeout(timeout) }
    }
    queueMicrotask(() => void load())
    document.addEventListener('visibilitychange', expire)
    window.addEventListener('pageshow', expire)
    return () => {
      controller.abort()
      clearTimeout(timeout)
      clearTimeout(expiry)
      document.removeEventListener('visibilitychange', expire)
      window.removeEventListener('pageshow', expire)
    }
  }, [key])
  const current = result?.key === key ? result : undefined
  const preview: PreviewState = !enabled ? 'waiting' : !allowed ? 'denied' : current?.preview ?? 'waiting'
  return { preview, reload, stale: current?.stale === true }
}

export function deviceHeight(width: number) {
  return width < 768 ? 844 : width < 1200 ? 1024 : 900
}

function frameDocument(frame: HTMLIFrameElement, path: string) {
  try {
    const doc = frame.contentDocument
    return doc?.URL === new URL(path, window.location.origin).href ? doc : null
  } catch { return null }
}

/** picture 会原生选图。沙箱内不运行站点脚本，替代文字也按该文档自己的媒体查询匹配。 */
export function applyPreviewAlt(page: Document) {
  const view = page.defaultView
  if (!view) return
  for (const img of page.querySelectorAll<HTMLImageElement>('picture > img[data-view-alt]')) {
    const sources = img.parentElement!.querySelectorAll<HTMLSourceElement>('source[data-view-alt]')
    const source = Array.from(sources).find(item => !item.media || view.matchMedia(item.media).matches)
    img.alt = source?.dataset.viewAlt ?? (img.hasAttribute('src') ? img.dataset.viewAlt ?? '' : '')
  }
}

export function readPreviewDocument(frame: HTMLIFrameElement, preview: Pick<PreviewGrant,'path'|'candidateId'|'expiresAt'>) {
  if (Date.now() >= preview.expiresAt) return null
  const doc = frameDocument(frame, preview.path)
  if (!doc || doc.querySelector('[data-preview-candidate]')?.getAttribute('data-preview-candidate') !== preview.candidateId) return null
  applyPreviewAlt(doc)
  return doc
}

const presets = [1440, 1280, 768, 390]
const validWidth = (width?: number): width is number =>
  width !== undefined && Number.isInteger(width) && width >= 320 && width <= 3840
const device = (width: number) => width < 768 ? Smartphone : width < 1200 ? Tablet : Monitor
const deviceName = (width: number) => width < 768 ? '手机' : width < 1200 ? '平板' : '电脑'
type Arrangement = 'pair' | 'triple' | 'single'
type Position = { top: number; left: number }

function pageOutline(doc: Document) {
  const blocks = Array.from(doc.querySelectorAll<HTMLElement>('[data-block-key]'), (node, index) => {
    const heading = node.querySelector('h1,h2,h3')?.textContent?.trim()
    return { key: node.dataset.blockKey!, label: (heading ? heading.slice(0, 36) + '　/　' : '') + '第 ' + (index + 1) + ' 层' }
  })
  const nav = doc.querySelector('header nav .hyb-menu') ?? doc.querySelector('header nav')
  const menu = Array.from(nav?.querySelectorAll('a,[aria-disabled="true"]') ?? [], node => {
    const href = node.getAttribute('href')
    const target = href?.startsWith('/sites/') ? href : undefined
    return {
      label: node.textContent?.trim(), target,
      reason: node.getAttribute('title') || (href ? '仅供核对，不可跳转' : '目标尚未公开，不可跳转'),
    }
  })
  const unavailable = Array.from(doc.querySelectorAll('a[aria-disabled="true"]:not([href])'))
    .filter(item => !item.closest('header nav'))
    .map(item => ({ label: item.textContent?.trim(), reason: item.getAttribute('title') || '目标尚未公开，不可跳转' }))
  return { blocks, menu, unavailable }
}

type DeviceProps = {
  grant: PreviewGrant
  pageId: string
  locale: Locale
  width: number
  height?: number
  zoom?: number | null
  target: string
  publicVersion: boolean
  comparing?: boolean
  positions?: React.RefObject<Map<string, Position>>
  expand?: (width: number) => void
  fail: () => void
  report?: (outline: ReturnType<typeof pageOutline>) => void
  reportScale?: (scale: number) => void
  /** A13/A14 reuse the verified A15 document and only expose its selected section. */
  isolate?: (section: HTMLElement) => boolean
}

/** A17 直接使用只读视口，版本标题和全屏动作由外层对照栏提供。 */
export function PreviewDevice(props: DeviceProps) {
  const { grant, width, publicVersion } = props
  if (publicVersion && !grant.publicPath) return <span>暂无公开版</span>
  return <Device key={[grant.candidateId, grant.expiresAt, width, publicVersion, grant.carbonView, grant.ruilaiView].join('/')} {...props} />
}

/** 外层承接滚动，内层保留真实视口宽高及媒体查询。页面不可点击、聚焦或执行脚本。 */
function Device({ grant, pageId, locale, width, height: hostHeight, zoom, target, publicVersion, comparing, positions: shared, isolate,
  expand, fail, report, reportScale }: DeviceProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const own = useRef(new Map<string, Position>())
  const positions = shared ?? own
  const [doc, setDoc] = useState<Document>()
  const [area, setArea] = useState({ available: 0, height: 0 })
  const height = deviceHeight(width)
  const scale = zoom ?? (area.available ? Math.min(1, area.available / width) : 1)
  const path = publicVersion ? grant.publicPath! : grant.path
  const positionKey = (publicVersion ? 'public' : 'draft') + width + '/' + target
  const Icon = device(width)
  const name = (comparing || !expand ? publicVersion ? '公开版 · ' : '草稿 · ' : '') + deviceName(width) + ' · ' + width + ' px'

  useEffect(() => {
    if (doc) return
    const timeout = setTimeout(fail, 20_000)
    return () => clearTimeout(timeout)
  }, [doc, fail])

  useLayoutEffect(() => {
    const host = viewport.current!
    function measure() {
      const available = host.clientWidth
      const total = isolate && doc ? doc.querySelector<HTMLElement>('[data-motion-poster]')?.offsetHeight ?? height
        : Math.max(height, doc?.scrollingElement?.scrollHeight ?? 0)
      setArea(last => last.available === available && last.height === total ? last : { available, height: total })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    if (doc?.body) observer.observe(isolate ? doc.querySelector('[data-motion-poster]') ?? doc.body : doc.body)
    return () => observer.disconnect()
  }, [doc, height, isolate])

  useLayoutEffect(() => {
    if (!doc || !area.available) return
    const host = viewport.current!
    const root = doc.scrollingElement!
    const block = target && Array.from(doc.querySelectorAll<HTMLElement>('[data-block-key]'))
      .find(node => node.dataset.blockKey === target)
    const header = isolate ? null : doc.querySelector('header')
    const overlay = header && ['fixed', 'sticky'].includes(doc.defaultView!.getComputedStyle(header).position)
      ? header.getBoundingClientRect().height : 0
    const top = block ? root.scrollTop + block.getBoundingClientRect().top - overlay : 0
    const saved = positions.current.get(positionKey)
    const offset = (saved?.top ?? Math.max(0, top)) * scale
    host.scrollTop = offset
    host.scrollLeft = saved ? saved.left * scale : Math.max(0, (width * scale - host.clientWidth) / 2)
    root.scrollTo({ top: host.scrollTop / scale, behavior: 'instant' })
    reportScale?.(scale)
  }, [doc, target, area.available, area.height, scale, width, positionKey, positions, reportScale, isolate])

  function loaded(frame: HTMLIFrameElement) {
    const document = publicVersion ? frameDocument(frame, path) : readPreviewDocument(frame, grant)
    if (!document?.scrollingElement || Date.now() >= grant.expiresAt) return fail()
    if (publicVersion) {
      const page = document.querySelector<HTMLElement>('[data-public-page]')
      if (!page || page.dataset.publicPage !== pageId || page.dataset.publicLanguage !== locale ||
          !grant.publicVersion || page.dataset.publicVersion !== grant.publicVersion ||
          document.querySelector('[data-preview-candidate]')) return fail()
      applyPreviewAlt(document)
    }
    if (isolate) {
      const root = document.querySelector<HTMLElement>('[data-preview-candidate]')
      const matches = Array.from(root?.querySelectorAll<HTMLElement>('section[data-block-key]') ?? [])
        .filter(node => node.dataset.blockKey === target)
      if (publicVersion || !root || matches.length !== 1 || !isolate(matches[0])) return fail()
      const section = matches[0]
      section.dataset.motionPoster = ''
      // Preserve the authenticated picture sources and layout ancestors. Never
      // move draft markup, links or asset credentials into the editor document.
      let node = section
      while (node.parentElement && node !== document.body) {
        const parent: HTMLElement = node.parentElement
        for (const sibling of Array.from(parent.children)) {
          if (sibling !== node && 'style' in sibling) (sibling as HTMLElement).style.setProperty('display','none','important')
        }
        node = parent
      }
      section.querySelectorAll<HTMLElement>('.hyp-motion').forEach(node => node.style.display = 'none')
    }
    document.documentElement.style.scrollbarWidth = 'none'
    report?.(pageOutline(document))
    setDoc(document)
  }

  return <div className={expand ? s.pane : s.embedded} data-device={deviceName(width)}>
    {expand && <div className={s.meta}>
      <span><Icon size={16} />{name}</span>
      <button type="button" aria-label={comparing ? '全屏对照' : '单独查看' + name}
        onClick={() => expand(width)}><Maximize2 size={15} /></button>
    </div>}
    <div className={s.window}>
      <div className={s.viewport} ref={viewport} tabIndex={0} role="region" aria-label={name + '，只读预览'}
        style={{ height: hostHeight, maxHeight: expand ? height * scale : undefined }} onScroll={event => {
          if (!doc?.scrollingElement) return
          const top = event.currentTarget.scrollTop / scale
          doc.scrollingElement.scrollTo({ top, behavior: 'instant' })
          positions.current.set(positionKey, { top, left: event.currentTarget.scrollLeft / scale })
        }}>
        <div className={s.extent} style={{ width: width * scale, height: area.height * scale }}>
          <div className={s.surface} style={{ height: height * scale }}>
            <iframe title={name + ' · ' + language(locale)} width={width} height={height}
              inert tabIndex={-1} sandbox="allow-same-origin" referrerPolicy="no-referrer" src={path}
              style={{ width, height, transform: 'scale(' + scale + ')', visibility: doc ? 'visible' : 'hidden' }}
              onLoad={event => loaded(event.currentTarget)} onError={fail} />
          </div>
        </div>
      </div>
      {!doc && <span role="status" className={s.loading}>正在载入…</span>}
    </div>
  </div>
}

export function DraftPreview(props: PreviewProps) {
  const [host, setHost] = useState<HTMLElement>()
  useLayoutEffect(() => setHost(document.body), [])
  const { session, site, page, initialLocale } = props
  const scope = JSON.stringify([session.scopeKey, site.id, site.slug, site.revision, page.id, page.slug, page.revision, initialLocale])
  return host ? createPortal(<Frame key={scope} {...props} />, host) : null
}

function PreviewHeader({ source, ready }: { source: PreviewProps; ready: boolean }) {
  const { session, site, page, initialLocale, navigation, onLocate, onClose, onCandidate } = source
  // The portal inherits the editor's site-scoped destinations. PageStudio opens
  // it only after a clean save and stays inert until the modal is dismissed.
  if (onCandidate) return <StudioHeader leave={ready && (go => { onClose(); go() })} />
  // A publication comparison must return through its own confirmation guard.
  if (!navigation && !onLocate) return <StudioHeader leave={false} />

  // Direct and navigation previews have no surrounding StudioFrame. Expose
  // only destinations supplied by that entry, never infer actions from a role.
  const locate = onLocate && page.permissions?.readLocales.includes(initialLocale) ? onLocate : undefined
  return <StudioFrame inDialog navigation={{
    account: session.account, roleLabel: session.roleLabel, area: 'design',
    overview: source.returnLabel === '返回工作台' ? onClose : () => window.location.assign('/admin?overview=1'),
    design: navigation ? onClose : locate && (() => locate(initialLocale, '/title')),
    settings: locate && site.permissions.configure ? () => locate(initialLocale, '/site/name') : undefined,
  }}>
    <StudioHeader leave={ready && (go => go())} />
  </StudioFrame>
}

function Frame(props: PreviewProps) {
  const { site, page, initialWidth, initialLocale, expected, onClose, onLocate, returnLabel = '返回编辑' } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const fullToggle = useRef<HTMLButtonElement>(null)
  const details = useRef<HTMLDivElement>(null)
  const title = useId()
  const positions = useRef(new Map<string, Position>())
  const [locale, setLocale] = useState(initialLocale)
  const [width, setWidth] = useState(() => validWidth(initialWidth) ? initialWidth :
    window.innerWidth <= 680 ? Math.max(320,Math.min(390,window.innerWidth)) : window.innerWidth <= 1100 ? 768 : 1440)
  const [arrangement, setArrangement] = useState<Arrangement>(width >= 1200 && window.innerWidth > 680 ? 'pair' : 'single')
  const [custom, setCustom] = useState(!presets.includes(width))
  const [raw, setRaw] = useState(String(width))
  const [zoom, setZoom] = useState<number | null>(null)
  const [scale, setScale] = useState(1)
  const [full, setFull] = useState(false)
  const [compare, setCompare] = useState(false)
  const [target, setTarget] = useState(props.blockKey ?? '')
  const [still,setStill] = useState('')
  const [check, setCheck] = useState<'menu' | 'language'>()
  const [outline, setOutline] = useState<ReturnType<typeof pageOutline>>()
  const [failed, setFailed] = useState(false)
  const fail = useCallback(() => { setFailed(true); setOutline(undefined) }, [])
  const { preview, reload, stale } = usePagePreview(props, locale, true, initialLocale === locale ? expected : undefined)
  const grant = useMemo(() => {
    if (failed || typeof preview !== 'object') return
    if (props.ruilaiDesign) return ruilaiPreviewGrant(preview,target,still)
    return props.carbonDesign ? carbonPreviewGrant(preview,target) : preview
  },[failed,preview,props.carbonDesign,props.ruilaiDesign,target,still])
  const lastCandidate = useRef<string>('')
  const staleReported = useRef(false)
  const { onCandidate, onStale } = props
  useLayoutEffect(() => {
    if (!onCandidate || !grant || locale !== initialLocale || lastCandidate.current === grant.candidateId) return
    lastCandidate.current = grant.candidateId
    onCandidate(locale, { candidateId: grant.candidateId, revisionSet: grant.revisionSet })
  }, [grant, initialLocale, locale, onCandidate])
  useLayoutEffect(() => {
    if (!stale || locale !== initialLocale) { staleReported.current = false; return }
    if (!onStale || staleReported.current) return
    staleReported.current = true
    onStale()
  }, [stale, locale, initialLocale, onStale])
  useLayoutEffect(() => {
    if (check && grant) details.current?.focus()
  }, [check, grant])
  const comparing = !!grant?.publicPath && compare
  const locales = site.locales.filter(lang => permitted(site, page, lang))
  const desktop = width >= 1200 ? width : 1440
  const sizes = comparing ? [width, width] : arrangement === 'triple' ? [desktop, 768, 390]
    : arrangement === 'pair' ? [desktop, 390] : [width]
  const validCustom = /^[0-9]{3,4}$/.test(raw) && validWidth(Number(raw))

  useLayoutEffect(() => {
    const owner = document.activeElement
    const el = dialog.current!
    el.showModal()
    heading.current?.focus({ preventScroll: true })
    return () => {
      el.close()
      if (owner instanceof HTMLElement && owner.isConnected) owner.focus({ preventScroll: true })
    }
  }, [])

  function choose(value: number) {
    setWidth(value)
    setCustom(!presets.includes(value))
    setRaw(String(value))
    setArrangement('single')
  }
  function switchLocale(value: Locale) {
    if (value === locale) return
    setStill('')
    positions.current.clear()
    setOutline(undefined)
    setCheck(undefined)
    setLocale(value)
  }
  function translations(lang: Locale) {
    switchLocale(lang)
    setCheck(check === 'language' && locale === lang ? undefined : 'language')
  }
  function retry() {
    setOutline(undefined)
    setFailed(false)
    reload()
  }
  function adjust(delta: number) {
    setZoom(Math.min(2, Math.max(0.1, Math.round((scale + delta) * 10) / 10)))
  }
  function toggleFull() {
    setFull(!full)
    dialog.current?.scrollTo({ top: 0 })
    if (full) fullToggle.current?.focus({ preventScroll: true })
  }
  const message = preview === 'denied' ? '登录或权限已改变，当前页面不可预览。'
    : preview === 'expired' ? '本次预览已过期。重新获取后将核对身份，并回到原位置。'
    : stale ? '页面或关联内容的版本已变化，请返回后重新读取。'
    : failed ? '未能确认页面及版本，请重新获取预览。' : '未能获取此页面的预览，请重试。'

  return <dialog ref={dialog} className={s.screen} aria-labelledby={title} data-full={full}
    onKeyDown={event => {
      event.stopPropagation()
      if (event.key === 'Escape' && (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) event.preventDefault()
    }}
    onCancel={event => { event.preventDefault(); if (full) toggleFull(); else onClose() }}>
    {!full && <PreviewHeader source={props} ready={!!grant && !stale} />}
    <div className={s.main}>
      <div className={s.heading}>
        <div>
          {!full && <div className={s.crumb}>
            <span>工作台 <ChevronRight size={13} /></span><b>{site.name}</b>
            <ChevronRight size={13} />{props.navigation ? '页面与导航' : returnLabel === '返回编辑' ? '页面编辑' : '网站'}
          </div>}
          <h1 tabIndex={-1} ref={heading} id={title}>设备预览</h1>
        </div>
        <div className={s.actions}>
          <button ref={fullToggle} type="button" className={s.button} onClick={toggleFull} aria-label={full ? '退出全屏' : '全屏预览'}>
            {full ? <Minimize size={17} /> : <Maximize size={17} />}<span>{full ? '退出全屏' : '全屏预览'}</span>
          </button>
          {grant && props.onReviewNavigation && !grant.issues.some(i => i.severity === 'error') &&
            <button type="button" className={s.button} onClick={() => props.onReviewNavigation?.(grant.candidateId)}>核对导航发布</button>}
          <button type="button" className={s.primary} onClick={onClose}><ArrowLeft size={17} />{returnLabel}</button>
        </div>
      </div>
      {!grant ? <section className={s.rejection} role="status">
        {preview === 'waiting' ? '正在获取短时预览…' : <>
          <LockKeyhole size={38} /><h2>预览暂不可见</h2><p>{message}</p>
          {preview !== 'denied' && !stale && <button type="button" className={s.primary} onClick={retry}>
            <RefreshCw size={17} />重新获取预览</button>}
        </>}
      </section> : <>
        <section className={s.panel} data-preview-candidate={grant.candidateId}>
          <div className={s.paneHead}>
            <div className={s.caption}>
              <h2>{page.title || '/' + page.slug}</h2>
              <span className={s.tag} title={'候选版本 ' + grant.candidateId}>{props.navigation ? '导航草稿' : page.draft ? '草稿' : '当前版'} v{props.navigation ? site.revision : page.revision}</span>
              {props.ruilaiDesign && page.role==='home' && outline?.blocks.some(item=>item.key==='rd-maleic') &&
                <select aria-label="顺酐模型分镜" value={still} onChange={event=>{
                  positions.current.clear();setTarget('rd-maleic');setStill(event.target.value)
                }}>
                  <option value="">首页</option>
                  <option value="RD84">0 秒</option>
                  <option value="RD85">6 秒</option>
                  <option value="RD86">12 秒</option>
                  <option value="RD87">减少动态</option>
                  <option value="RD48">缺图</option>
                </select>}
              {!!outline?.blocks.length && <select aria-label="跳转楼层" value={target}
                onChange={event => { positions.current.clear(); setStill(''); setTarget(event.target.value) }}>
                <option value="">页面顶部</option>
                {target && !outline.blocks.some(item => item.key === target) && <option value={target}>原位置不可见</option>}
                {outline.blocks.map(block => <option key={block.key} value={block.key}>{block.label}</option>)}
              </select>}
            </div>
            <div className={s.actions}>
              <div className={s.languages} role="group" aria-label="预览语言">
                {locales.map(lang => <button type="button" aria-pressed={locale === lang} key={lang}
                  onClick={() => switchLocale(lang)}>{language(lang)}</button>)}
              </div>
              <button type="button" className={s.button} aria-label="缺译检查" aria-expanded={check === 'language'}
                onClick={() => translations(!grant.issues.length && locales.includes('en') ? 'en' : locale)}>
                <Languages size={17} /><span>缺译检查</span>
              </button>
            </div>
          </div>
          {check === 'language' && <div ref={details} tabIndex={-1} className={s.details} role="region" aria-label="缺译检查结果">
            <strong>{language(locale)}内容　{grant.issues.length ? grant.issues.length + ' 项待核对' : '未发现缺项'}</strong>
            {grant.issues.map((issue, index) => {
              const allowed = issue.path.startsWith('/site/') ? site.permissions.configure : page.permissions?.readLocales.includes(locale)
              const row = /^(?:\/layout\/|layout\.)(\d+)/.exec(issue.path)
              return <div key={index}>
                <span>{row && '第 ' + (Number(row[1]) + 1) + ' 个区段 · '}{issue.message}</span>
                {onLocate && allowed && <button type="button" onClick={() => onLocate(locale, issue.path)}>定位问题</button>}
              </div>
            })}
          </div>}
          <div className={s.bar}>
            <div className={s.sizes} role="group" aria-label="预览宽度">
              {presets.map(value => {
                const Icon = device(value)
                return <button type="button" key={value} aria-pressed={!custom && sizes.includes(value)} onClick={() => choose(value)}>
                  <Icon size={16} />{value}
                </button>
              })}
              <button type="button" aria-pressed={custom} onClick={() => { setRaw(String(width)); setCustom(true) }}>
                <SlidersHorizontal size={16} />自定
              </button>
            </div>
            <div className={s.tools}>
              <label className={s.fit}>适应窗口 <ChevronDown size={14} />
                <select aria-label="适应窗口与排版方式" value="" onChange={event => {
                  const value = event.target.value
                  setZoom(null)
                  if (value === 'pair' || value === 'triple') {
                    setCustom(false)
                    setWidth(desktop)
                    setCompare(false)
                    setArrangement(value)
                  }
                }}>
                  <option value="" hidden>选择排版方式</option>
                  <option value="fit">适应窗口</option>
                  <option value="pair">电脑与手机</option>
                  <option value="triple">三端并排</option>
                </select>
              </label>
              <button type="button" onClick={() => adjust(-0.1)} aria-label="缩小" disabled={scale <= 0.1}><ZoomOut size={17} /></button>
              <button type="button" aria-label={zoom === 1 ? '恢复适应窗口' : '原尺寸 100%'}
                aria-pressed={zoom === 1} onClick={() => setZoom(zoom === 1 ? null : 1)}>
                {zoom === null ? '原尺寸' : Math.round(zoom * 100) + '%'}
              </button>
              <button type="button" onClick={() => adjust(0.1)} aria-label="放大" disabled={scale >= 2}><ZoomIn size={17} /></button>
              <button type="button" onClick={toggleFull} aria-label={full ? '退出全屏工作区' : '全屏工作区'}>
                {full ? <Minimize size={17} /> : <Maximize size={17} />}
              </button>
            </div>
          </div>
          {custom && <div className={s.custom}>
            <label>自定义宽度（像素）<input inputMode="numeric" value={raw} aria-invalid={!validCustom}
              onChange={event => {
                const value = event.target.value
                setRaw(value)
                if (/^[0-9]{3,4}$/.test(value) && validWidth(Number(value))) {
                  setWidth(Number(value))
                  setArrangement('single')
                }
              }} /></label>
            {!validCustom && <span role="alert">请输入 320 至 3840 像素</span>}
          </div>}
          <div className={s.devices} data-layout={comparing ? 'compare' : arrangement}>
            {sizes.map((value, index) => <PreviewDevice key={(comparing && index ? 'public' : 'draft') + value}
              grant={grant} pageId={page.id} locale={locale} width={value} zoom={zoom} target={target}
              publicVersion={comparing && index === 1} comparing={comparing} positions={positions} fail={fail}
              report={index === 0 ? setOutline : undefined} reportScale={index === 0 ? setScale : undefined}
              expand={value => { if (!comparing) choose(value); setFull(true) }} />)}
          </div>
          <div className={s.foot}>
            <span><ShieldCheck size={17} />仅本人可见
              <span>·　临时预览至 {new Date(grant.expiresAt).toLocaleTimeString('zh-CN', { hour12: false })}</span>
            </span>
            <div className={s.actions}>
              <button type="button" disabled={!grant.publicPath} aria-pressed={comparing}
                title={grant.publicPath ? undefined : '此页当前语言尚无可对照的公开版本'} onClick={() => setCompare(!comparing)}>
                {comparing ? '退出对照' : grant.publicPath ? '对照公开版' : '暂无公开版'}
              </button>
              <button type="button" onClick={retry}><RefreshCw size={15} />重新获取预览</button>
            </div>
          </div>
        </section>
        <section className={s.checks} aria-label="预览核对">
          <button type="button" aria-expanded={check === 'menu'} onClick={() => setCheck(check === 'menu' ? undefined : 'menu')}>
            <span><Menu size={18} />导航菜单</span><span>{check === 'menu' ? '收起' : '展开核对'}<ChevronRight size={16} /></span>
          </button>
          <button type="button" aria-expanded={check === 'language'} onClick={() => translations(locales.includes('en') ? 'en' : locale)}>
            <span><Languages size={18} />{locales.includes('en') ? '英文' : language(locale)}内容</span>
            <span>{check === 'language' ? '收起' : '待核对'}<ChevronRight size={16} /></span>
          </button>
          <button type="button" aria-pressed={!comparing && arrangement === 'triple'} onClick={() => {
            setWidth(desktop)
            setCustom(false)
            setCompare(false)
            setArrangement(!comparing && arrangement === 'triple' ? 'pair' : 'triple')
          }}>
            <span><MonitorSmartphone size={18} />三端排版</span>
            <span>{!comparing && arrangement === 'triple' ? '电脑与手机' : '检查其他尺寸'}<ChevronRight size={16} /></span>
          </button>
        </section>
        {check === 'menu' && <div ref={details} tabIndex={-1} className={s.details} role="region" aria-label="导航菜单核对">
          <strong>只读预览，链接和表单均不可操作。</strong>
          {!outline ? '正在读取导航…' : outline.menu.length ? outline.menu.map((item, index) => <div key={index}>
            <strong>{item.label}</strong><span>{item.target ?? item.reason}</span>
          </div>) : '当前页面没有可显示的导航。'}
          {!!outline?.unavailable.length && <>
            <strong>其他不可用目标</strong>
            {outline.unavailable.map((item, index) => <div key={index}>
              <span>{item.label}</span><span>{item.reason}</span>
            </div>)}
          </>}
        </div>}
      </>}
    </div>
  </dialog>
}
