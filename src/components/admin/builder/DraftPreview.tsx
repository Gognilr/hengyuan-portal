'use client'

import React, { useEffect, useState } from 'react'
import { Maximize2, Minimize2, RefreshCw } from 'lucide-react'
import { language, type BuilderAccess, type Locale, type PageSummary, type SiteContext } from './contracts'
import { encodeRouteSlug, pageRouteEnabled, readableSegment } from '../../../lib/site/routes'
import { accessLost, api, isObject, numericId } from './transport'
import { DeviceSize, Dialog, NoAccess, Notice, Viewport } from './ui'
import s from './studio.module.css'

export type PreviewProps = BuilderAccess & {
  site: SiteContext
  page: PageSummary
  initialWidth?: number
  initialLocale: Locale
  onClose: () => void
}
type PreviewState = { path: string; expiresAt: number } | 'waiting' | 'expired' | 'error' | 'denied'

/** Never follow a backend-provided URL until it is bound to the exact preview
 * requested. Identity and signature validity are still checked by the server. */
function parsePreview(body: unknown, slug: string, page: string, locale: Locale) {
  if (!isObject(body) || typeof body.previewPath !== 'string' || typeof body.expiresAt !== 'string') return
  const expected = '/sites/' + encodeURIComponent(slug) + (page === 'home' ? '' : '/' + encodeRouteSlug(page))
  const expiresAt = Date.parse(body.expiresAt)
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 300_000 ||
      !body.previewPath.startsWith(expected + '?') || body.previewPath.includes('#')) return
  const url = new URL(body.previewPath, window.location.origin)
  const token = url.searchParams.get('preview')
  if (url.origin !== window.location.origin || url.pathname !== expected || url.hash ||
      url.searchParams.size !== 2 || url.searchParams.get('lang') !== locale ||
      !token || token.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return
  return { path: url.pathname + url.search, expiresAt }
}

export function DraftPreview(props: PreviewProps) {
  const { session, site, page, initialLocale } = props
  const routing = { designVersion: 'v1', enabledModules: Object.fromEntries(site.modules.map(key => [key, true])) }
  if (!page.permissions?.previewLocales.includes(initialLocale) || !site.permissions.preview || page.siteId !== site.id ||
    !numericId(page.id) || !readableSegment(site.slug) || !pageRouteEnabled(routing, page.slug, page.role === 'home') ||
    !site.locales.includes(initialLocale)) return <NoAccess />
  return <Frame key={JSON.stringify([session.scopeKey, site.id, page.id, page.slug, page.revision, initialLocale])} {...props} />
}

function Frame({ session, site, page, initialWidth, initialLocale, onClose, request }: PreviewProps) {
  const [locale, setLocale] = useState(initialLocale)
  const [width, setWidth] = useState(initialWidth ?? 1440)
  const [actual, setActual] = useState(false)
  const [full, setFull] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [preview, setPreview] = useState<PreviewState>('waiting')
  const { onAccessLost } = session
  useEffect(() => {
    const controller = new AbortController()
    let expiry: ReturnType<typeof setTimeout> | undefined
    async function load() {
      try {
        const reply = await request({ method: 'POST', path: api + '/pages/' + page.id + '/preview', body: { locale } }, controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status)) { setPreview('denied'); onAccessLost(); return }
        const valid = reply.status === 200 && parsePreview(reply.body, site.slug, page.slug, locale)
        if (!valid) { setPreview('error'); return }
        setPreview(valid)
        expiry = setTimeout(() => setPreview('expired'), Math.max(0, valid.expiresAt - Date.now()))
      } catch {
        if (!controller.signal.aborted) setPreview('error')
      }
    }
    setPreview('waiting')
    void load()
    return () => { controller.abort(); clearTimeout(expiry) }
  }, [attempt, locale, onAccessLost, page.id, page.slug, request, site.slug])
  if (preview === 'denied') return <NoAccess />
  return <Dialog title={'草稿预览 · ' + site.name + ' / ' + page.title} size={full ? 'preview' : 'wide'} close={onClose}>
    <div className={s.split}>
      <div className={s.row}>
        <DeviceSize value={width} onChange={setWidth} />
        <select value={locale} aria-label="预览语言" onChange={e => {
          setPreview('waiting'); setLocale(e.target.value as Locale)
        }}>
          {page.permissions?.previewLocales.map(lang => <option value={lang} key={lang}>{language(lang)}</option>)}
        </select>
        <button type="button" aria-pressed={actual} onClick={() => setActual(!actual)}>原尺寸 100%</button>
        <button type="button" onClick={() => setFull(!full)}>
          {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}{full ? '退出全屏' : '全屏预览'}
        </button>
      </div>
      <small>已保存草稿 · {language(locale)} · {typeof preview === 'object'
        ? '预览到 ' + new Date(preview.expiresAt).toLocaleTimeString('zh-CN') : '仅当前账号可见'}</small>
    </div>
    {typeof preview === 'object' ? <>
      <div className={s.split}>
        <p className={s.muted}>此处展示已保存的草稿。脚本和表单提交已禁用，链接仍可能在预览框内打开其他页面。</p>
        <button type="button" onClick={() => { setPreview('waiting'); setAttempt(n => n + 1) }}>
          <RefreshCw size={16} />重新载入原草稿
        </button>
      </div>
      <Viewport width={width} actual={actual} label="只读预览" height={width < 768 ? 844 : 900}>
        <iframe title="本站草稿" src={preview.path} width={width} height={width < 768 ? 844 : 900}
          sandbox="" referrerPolicy="no-referrer" className={s.frame} />
      </Viewport>
    </> : preview === 'waiting' ? <p role="status">正在获取短时预览…</p> :
      <Notice tone="warning">{preview === 'expired' ? '预览已到期。' : '未能获取此页面的预览。'}
        <button type="button" onClick={() => { setPreview('waiting'); setAttempt(n => n + 1) }}>
          <RefreshCw size={16} />重新获取
        </button>
      </Notice>}
    <button type="button" onClick={onClose}>返回编辑位置</button>
  </Dialog>
}
