'use client'

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Columns2, Eye } from 'lucide-react'
import { decodeRoutePath, encodeRouteSlug, readablePageSlug, readableSegment } from '../../../lib/site/routes'
import { canRestoreHistory, language, type BuilderAccess, type HistoryVersion, type Locale, type PageSummary, type SiteContext } from './contracts'
import { readPreviewDocument, type PreviewGrant } from './DraftPreview'
import { api, isObject, issuesOf, numericId } from './transport'
import { Notice, useOperation } from './ui'
import n from './navigation-review.module.css'

type Source = BuilderAccess & {site:SiteContext; version:HistoryVersion; page?:PageSummary}
type Side = Pick<PreviewGrant,'path'|'candidateId'|'expiresAt'> & {renderId:string}
type Pair = {current:Side;restored:Side}
const expired = '恢复预览已过期，请重新预览。'
const unavailable = '未能载入同一版本的两侧预览，请重新核对历史版本。'

function readPair(body:unknown, {site,version,session}:Source, page:PageSummary, locale:Locale, groups?:string[]):Pair | undefined {
  if (!isObject(body) || body.siteId !== site.id || body.pageId !== page.id ||
      body.versionId !== version.versionId || body.baseRevision !== version.baseRevision ||
      typeof body.expiresAt !== 'string' || !readableSegment(site.slug)) return
  const expiresAt = Date.parse(body.expiresAt)
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 300_000) return
  const root = '/sites/' + encodeURIComponent(site.slug)
  function readSide(item:unknown, side:keyof Pair) {
    if (!isObject(item) || typeof item.candidateId !== 'string' || !/^[a-f0-9]{64}$/.test(item.candidateId) ||
        typeof item.previewPath !== 'string' || !item.previewPath.startsWith(root)) return
    const url = new URL(item.previewPath,window.location.origin)
    const token = url.searchParams.get('preview')
    if (url.origin !== window.location.origin || !token || token.length > 2048 ||
        !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return
    // 恢复页面路径时两侧地址可以不同。仅允许本站的规范页面路径和这次签发的语言。
    const suffix = url.pathname.slice(root.length)
    const slug = suffix ? decodeRoutePath(suffix)?.slice(1) : 'home'
    if (!readablePageSlug(slug,page.role === 'home') || (side === 'current' && slug !== page.slug)) return
    const path = root + (slug === 'home' ? '' : '/' + encodeRouteSlug(slug)) +
      '?' + new URLSearchParams({preview:token,lang:locale})
    if (path !== item.previewPath) return
    // 客户端只核对回执配对。签名、登录会话及当前权限仍由服务端逐帧校验。
    let claim:unknown
    try {
      const raw = atob(token.split('.')[0].replaceAll('-','+').replaceAll('_','/'))
      claim = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c => c.charCodeAt(0))))
    } catch { return }
    if (!isObject(claim) || claim.view !== 'recovery' || claim.side !== side || claim.candidateId !== item.candidateId ||
        claim.site !== site.slug || claim.page !== slug || claim.lang !== locale || claim.expires !== expiresAt ||
        claim.s !== Number(site.id) || claim.p !== Number(page.id) || !numericId(claim.u) ||
        (session.requestNamespace && session.requestNamespace !== claim.u) ||
        typeof claim.policy !== 'number' || !Number.isSafeInteger(claim.policy) || claim.policy < 0 ||
        typeof claim.renderId !== 'string' || !/^[a-f0-9]{64}$/.test(claim.renderId) || !isObject(claim.recovery)) return
    const choice = claim.recovery
    if (choice.scope !== version.scope || choice.objectId !== version.objectId || choice.versionId !== version.versionId ||
        choice.baseRevision !== version.baseRevision || JSON.stringify(choice.groups) !== JSON.stringify(groups)) return
    return {path,candidateId:item.candidateId,expiresAt,renderId:claim.renderId,actor:claim.u,policy:claim.policy}
  }
  const current = readSide(body.current,'current')
  const restored = readSide(body.restored,'restored')
  if (!current || !restored || current.renderId !== restored.renderId || current.actor !== restored.actor ||
      current.policy !== restored.policy || current.path.split('?')[1] === restored.path.split('?')[1]) return
  return {current,restored}
}

/** 候选只留在当前会话的当前选择中。两边都读到签发的文档后才显示对照。 */
function Comparison({pair,version,locale,block,close,onReady}:{
  pair:Pair;version:HistoryVersion;locale:Locale;block?:string;close:(pair:Pair,message:string)=>void
  onReady?:(renderId:string)=>void
}) {
  const [visible,setVisible] = useState({current:false,restored:false})
  const [position,setPosition] = useState(50)
  const ready = visible.current && visible.restored
  const frames = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const deadline = pair.current.expiresAt
    const expire = () => { if (Date.now() >= deadline) close(pair,expired) }
    const timer = setTimeout(() => close(pair,expired),Math.max(0,deadline - Date.now()))
    const loading = ready ? undefined : setTimeout(() => close(pair,unavailable),20_000)
    document.addEventListener('visibilitychange',expire)
    window.addEventListener('pageshow',expire)
    return () => {
      clearTimeout(timer)
      clearTimeout(loading)
      document.removeEventListener('visibilitychange',expire)
      window.removeEventListener('pageshow',expire)
    }
  },[pair,ready,close])

  useLayoutEffect(() => {
    if (!ready || !frames.current) return
    onReady?.(pair.current.renderId)
    const observer = new ResizeObserver(positionViews)
    function positionViews() {
      for (const frame of frames.current?.querySelectorAll('iframe') ?? []) {
        const doc = frame.contentDocument
        const root = doc?.scrollingElement
        if (!doc || !root) continue
        const target = block && Array.from(doc.querySelectorAll<HTMLElement>('[data-block-key]'))
          .find(item => item.dataset.blockKey === block)
        const header = doc.querySelector('header')
        const overlay = header && ['fixed','sticky'].includes(doc.defaultView!.getComputedStyle(header).position)
          ? header.getBoundingClientRect().height : 0
        const top = version.scope === 'footer' ? root.scrollHeight :
          target ? root.scrollTop + target.getBoundingClientRect().top - overlay : 0
        root.scrollTo({top,behavior:'instant'})
      }
    }
    positionViews()
    if (version.scope !== 'appearance' || !document.activeElement?.closest('dialog[open]')) {
      frames.current.querySelector('input')?.focus()
    }
    observer.observe(frames.current)
    for (const frame of frames.current.querySelectorAll('iframe')) {
      const body = frame.contentDocument?.body
      if (body) observer.observe(body)
    }
    return () => observer.disconnect()
  },[ready,block,version.scope,onReady,pair])

  function loaded(key:keyof Pair, frame:HTMLIFrameElement) {
    const doc = readPreviewDocument(frame,pair[key])
    if (!doc?.scrollingElement) return close(pair,Date.now() >= pair.current.expiresAt ? expired : unavailable)
    doc.documentElement.style.scrollbarWidth = 'none'
    setVisible(last => ({...last,[key]:true}))
  }
  return <div ref={frames} className={n.compare} aria-busy={!ready}>
    {(['current','restored'] as const).map(key => <iframe key={key}
      title={(key === 'current' ? '当前草稿' : '恢复后') + ' · ' + language(locale)}
      sandbox="allow-same-origin" tabIndex={-1} inert referrerPolicy="no-referrer" src={pair[key].path}
      style={{visibility:ready ? 'visible' : 'hidden',clipPath:key === 'restored' ? 'inset(0 0 0 ' + position + '%)' : undefined}}
      onLoad={event => loaded(key,event.currentTarget)} onError={() => close(pair,unavailable)} />)}
    {ready ? <>
      <div className={n.badges}><b>当前草稿 v{version.baseRevision}</b><b>恢复后 · 源自 v{version.versionId}</b></div>
      <div className={n.divider} aria-hidden="true" style={{left:position + '%'}}>
        <span><ChevronLeft size={15} strokeWidth={2.35} /><ChevronRight size={15} strokeWidth={2.35} /></span>
      </div>
      <input type="range" min={0} max={100} value={position} aria-label="拖动或用左右方向键对比恢复结果"
        aria-valuetext={'当前草稿 ' + position + '%，恢复后 ' + (100-position) + '%'}
        onChange={event => setPosition(event.target.valueAsNumber)} />
    </> : <span role="status">正在载入两侧预览…</span>}
  </div>
}

export function useRestorePreview(source:Source, enabled:boolean, groups?:string[]) {
  const {site,version,page} = source
  const operation = useOperation(source)
  const [response,setResponse] = useState<Pair|string>()
  const [readyId,setReadyId] = useState<string>()
  const close = useCallback((pair:Pair,message:string) => setResponse(last => last === pair ? message : last),[])
  const locales = site.locales.filter(lang => (lang === 'zh' || site.liveEnglish) &&
    (version.scope === 'page' || (page?.publicLocales?.includes(lang) ?? page?.publishedSlug === 'home')) &&
    (!version.restoreLocale || lang === version.restoreLocale) &&
    page?.permissions?.previewLocales.includes(lang) && page.permissions.readLocales.includes(lang))
  const [locale,setLocale] = useState<Locale>(() => locales[0] ?? 'zh')
  const allowed = enabled && !operation.denied && site.state === 'active' && site.published &&
    site.permissions.preview && canRestoreHistory(site,version,page) &&
    page?.siteId === site.id && numericId(page.id) && locales.includes(locale) &&
    (version.scope === 'page' ? page.id === version.objectId && page.revision === version.baseRevision :
      page.role === 'home' && page.slug === 'home')
  function clear() {
    operation.cancel()
    setResponse(undefined)
  }
  async function open() {
    if (!allowed || !page || operation.busy) return
    setReadyId(undefined)
    setResponse(undefined)
    const selection = groups && groups.length < new Set(version.fields.map(field => field.group)).size ? groups : undefined
    const reply = await operation.run({method:'POST',path:api + '/sites/' + site.id + '/restore-preview',body:{
      scope:version.scope,versionId:version.versionId,objectId:version.objectId,baseRevision:version.baseRevision,
      locale,...(selection && {groups:selection}),
    }},false,15_000)
    if (!reply) return
    const pair = reply.status === 200 ? readPair(reply.body,source,page,locale,selection) : undefined
    setResponse(pair ?? issuesOf(reply.body)?.[0]?.message ?? unavailable)
  }
  const block = groups?.find(value => value.startsWith('layout.'))?.slice('layout.'.length)
  // A signed pair is not yet a loaded comparison. Only this issuance's two
  // validated documents can release a pending appearance confirmation.
  const appearance = version.scope === 'appearance'
  const pending = appearance && (operation.busy ||
    typeof response === 'object' && response.current.renderId !== readyId)
  return {
    clear,denied:operation.denied,
    pending,failed:appearance && typeof response === 'string',
    button:allowed && <button type="button" disabled={operation.busy} onClick={() => void open()}>
      <Eye size={16} />{operation.busy ? '正在获取预览…' : '预览恢复结果'}</button>,
    view:allowed && <>
      {(locales.length > 1 || typeof response === 'object') && <div className={n.compareOptions}>
        {locales.length > 1 && <label>预览语言<select value={locale} onChange={event => {
          clear()
          setLocale(event.target.value as Locale)
        }}>{locales.map(lang => <option key={lang} value={lang}>{language(lang)}</option>)}</select></label>}
        {typeof response === 'object' && <small><Columns2 size={16} />拖动分隔线对比</small>}
      </div>}
      {typeof response === 'string' ? <Notice tone="warning">{response}</Notice> : response &&
        <Comparison key={response.current.renderId} pair={response} version={version} locale={locale} block={block}
          close={close} onReady={appearance ? setReadyId : undefined} />}
    </>,
  }
}
