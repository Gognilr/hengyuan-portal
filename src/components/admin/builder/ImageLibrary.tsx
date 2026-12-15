import React, { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { canEdit, language, type BuilderAccess, type Locale, type MediaChoice, type SiteContext } from './contracts'
import { accessLost, api, isObject, isRevision, numericId } from './transport'
import { Dialog, NoAccess, Notice } from './ui'
import s from './studio.module.css'

type LibraryPage = { images: MediaChoice[]; page: number; nextPage: number | null }
type ImageProps = BuilderAccess & {
  site: SiteContext
  locale: Locale
  pageTitle: string
  position: 'insert' | 'default' | 'phone'
  current?: number | null
  figure: boolean
  existingAlt?: string
  close: () => void
  apply: (image: MediaChoice, alt: string) => void
}
type Load = 'reading' | 'checking' | 'failed' | 'ready'
const formats: Record<MediaChoice['mimeType'], RegExp> = {
  'image/jpeg': /\.jpe?g$/i, 'image/png': /\.png$/i, 'image/webp': /\.webp$/i,
}
const mediaRoot = '/api/media/file/'

function safeSource(src: unknown, type: MediaChoice['mimeType']) {
  if (typeof src !== 'string' || !src.startsWith(mediaRoot)) return false
  const leaf = src.slice(mediaRoot.length)
  try {
    const name = decodeURIComponent(leaf)
    return !!name && name.length <= 255 && name === name.trim() &&
      !/[/\\%?#:<>|*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name) &&
      formats[type].test(name) && encodeURIComponent(name) === leaf
  } catch { return false }
}

function isChoice(value: unknown, siteId: string): value is MediaChoice {
  if (!isObject(value) || !isRevision(value.id) || !isObject(value.owner) ||
      value.owner.kind !== 'site' || value.owner.siteId !== siteId || value.usage !== 'editorial' ||
      (value.mimeType !== 'image/jpeg' && value.mimeType !== 'image/png' && value.mimeType !== 'image/webp') ||
      (value.category !== 'brand' && value.category !== 'photo') || typeof value.alt !== 'string' ||
      value.alt.length > 160 || typeof value.label !== 'string' || !value.label.trim() ||
      !safeSource(value.src, value.mimeType)) return false
  return value.width === undefined && value.height === undefined || isRevision(value.width) && isRevision(value.height)
}

// Do not silently filter a mismatched response into the empty-library state.
export function readImagePage(body: unknown, siteId: string, locale: Locale, expected: number): LibraryPage | undefined {
  if (!isObject(body) || body.siteId !== siteId || body.locale !== locale || !isRevision(expected) ||
      expected > 10000 || body.page !== expected || !(body.nextPage === null ||
        isRevision(body.nextPage) && body.nextPage <= 10000 && body.nextPage === expected + 1) ||
      !Array.isArray(body.images) || body.images.length > 20 ||
      !body.images.every((row): row is MediaChoice => isChoice(row, siteId)) ||
      new Set(body.images.map(row => row.id)).size !== body.images.length) return
  return { images: body.images, page: expected, nextPage: body.nextPage }
}
function unchanged(a: MediaChoice, b: MediaChoice) {
  return a.id === b.id && a.src === b.src && a.category === b.category && a.label === b.label &&
    a.mimeType === b.mimeType && a.alt === b.alt && a.width === b.width && a.height === b.height
}
function dimensions(image: MediaChoice) {
  return (image.category === 'photo' ? '摄影' : '品牌') + ' · ' + image.mimeType +
    (image.width && image.height ? ' · ' + image.width + ' × ' + image.height : '')
}

export function ImageLibrary(props: ImageProps) {
  const { session, site, locale, position } = props
  if (!canEdit(session.role) || !numericId(site.id) || !site.permissions.edit || !site.locales.includes(locale)) return <NoAccess />
  return <Picker key={JSON.stringify([session.scopeKey, site.id, locale, position])} {...props} />
}

function Picker(props: ImageProps) {
  const { site, session, request, locale, position, figure, close, current } = props
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<Load>('reading')
  const [notice, setNotice] = useState('')
  const [data, setData] = useState<LibraryPage>()
  const [selected, setSelected] = useState<MediaChoice>()
  const [seen, setSeen] = useState<Record<number, boolean>>({})
  const [alt, setAlt] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const verifying = useRef<AbortController | null>(null)
  const detail = useRef<HTMLHeadingElement>(null)
  const siteId = site.id
  const { onAccessLost } = session
  const needsAlt = figure && position !== 'phone'
  const label = position === 'insert' ? '新增图片与题注' : position === 'phone' ? '手机图' : '默认图'
  const valid = selected && seen[selected.id] === true && acknowledged &&
    (!needsAlt || !!alt.trim() && alt.length <= 160)
  const path = api + '/sites/' + siteId + '/images/' + locale + '/' + page

  useEffect(() => {
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, 15000)
    async function read() {
      try {
        const reply = await request({ method: 'GET', path }, controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status)) { onAccessLost(); return }
        const list = reply.status === 200 && readImagePage(reply.body, siteId, locale, page)
        if (!list) { setStatus('failed'); return }
        setStatus('ready'); setData(list)
      } catch {
        if (!controller.signal.aborted || timedOut) setStatus('failed')
      } finally { clearTimeout(timer) }
    }
    void read()
    return () => { clearTimeout(timer); controller.abort(); verifying.current?.abort() }
  }, [attempt, path, page, locale, onAccessLost, request, siteId])
  useEffect(() => {
    if (selected) detail.current?.focus()
  }, [selected])

  function reset(target: number) {
    if (verifying.current) return
    setSelected(undefined); setAcknowledged(false); setSeen({}); setAlt('')
    setData(undefined); setNotice(''); setStatus('reading')
    setPage(target); setAttempt(old => old + 1)
  }
  function choose(image: MediaChoice) {
    if (status !== 'ready' || !seen[image.id]) return
    setSelected(image)
    setAlt(image.id === current && props.existingAlt ? props.existingAlt : image.alt)
    setAcknowledged(false); setNotice('')
  }

  // Re-read the exact authorized page before changing local state. The write
  // and publication commands will independently re-evaluate Media references.
  async function accept() {
    if (!selected || !valid || status !== 'ready' || verifying.current) return
    const controller = new AbortController()
    verifying.current = controller
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, 15000)
    setStatus('checking'); setNotice('')
    try {
      const reply = await request({ method: 'GET', path }, controller.signal)
      if (controller.signal.aborted) return
      if (accessLost(reply.status)) { onAccessLost(); return }
      const fresh = reply.status === 200 && readImagePage(reply.body, siteId, locale, page)
      if (!fresh) { setData(undefined); setSelected(undefined); setStatus('failed'); return }
      const active = fresh.images.find(image => unchanged(image, selected))
      if (!active) {
        setData(fresh); setSelected(undefined); setAcknowledged(false); setStatus('ready')
        setNotice('可用图片或资料发生变化，尚未更换。请重新核对。')
        return
      }
      props.apply(active, needsAlt ? alt.trim() : active.alt)
    } catch {
      if (!controller.signal.aborted || timedOut) {
        setData(undefined); setSelected(undefined); setStatus('failed')
      }
    } finally {
      clearTimeout(timer)
      if (verifying.current === controller) verifying.current = null
    }
  }

  const checking = status === 'checking'
  return <Dialog title="选择本站图片" close={close} size="wide">
    <div className={s.split}>
      <strong>{site.name} / {props.pageTitle} · {language(locale)} · {label}</strong>
      <small>{current ? '当前引用 #' + current : '当前未单独指定图片'}</small>
    </div>
    <Notice>仅列本站标为可公开的编辑图片。来源与许可未记录，未提供完整引用清单。请自行核对使用范围。本次只替换当前图位，不修改库文件。</Notice>
    {notice && <Notice tone="warning">{notice}</Notice>}
    {status === 'reading' ? <p role="status" aria-busy="true">正在读取本站图片…</p> :
      status === 'failed' || !data ? <Notice tone="danger">
        图片列表读取或授权核对未完成，原稿未变。<button type="button" onClick={() => reset(page)}>重新读取</button>
      </Notice> : <div className={s.withAside}>
        <div className={s.stack}>
          {!data.images.length ? <div className={s.empty}>
            <h3>{data.nextPage || page > 1 ? '本页没有可选图片' : '本站目前没有可选图片'}</h3>
            <p>{data.nextPage ? '可继续查看下一页。' : '可以返回编辑器使用文字布局，或请站点管理员维护本站图片。'}</p>
          </div> : <div className={s.imageGrid}>
            {data.images.map(image => <button type="button" key={image.id + ':' + image.src}
              className={s.imageTile} disabled={checking || seen[image.id] !== true}
              aria-pressed={image.id === selected?.id} onClick={() => choose(image)}>
              <span className={s.imageFrame}>
                {/* A one-segment, same-origin Payload path only. Do not proxy through an image optimizer. */}
                <img src={image.src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
                  onLoad={() => setSeen(old => ({ ...old, [image.id]: true }))}
                  onError={() => {
                    setSeen(old => ({ ...old, [image.id]: false }))
                    if (selected?.id === image.id) { setSelected(undefined); setAcknowledged(false) }
                  }} />
              </span>
              <strong>{image.label}</strong>
              <small>{dimensions(image)}</small>
              {seen[image.id] !== true ? <small>{seen[image.id] === false ? '图片未能读取，不可选' : '等待预览'}</small> :
                image.id === current ? <small>当前图位使用中</small> : null}
            </button>)}
          </div>}
          <div className={s.row}>
            <button type="button" disabled={checking || page <= 1} onClick={() => reset(page - 1)}>
              <ChevronLeft size={16} />上一页
            </button>
            <span role="status">第 {data.page} 页</span>
            <button type="button" disabled={checking || !data.nextPage} onClick={() => data.nextPage && reset(data.nextPage)}>
              下一页<ChevronRight size={16} />
            </button>
            <button type="button" disabled={checking} onClick={() => reset(page)}><RefreshCw size={16} />重新读取</button>
          </div>
        </div>
        <aside className={s.panel}>
          <h3 tabIndex={-1} ref={detail}>{selected ? '核对当前图位' : '选择一张图片'}</h3>
          {selected ? <>
            <strong>{selected.label} · #{selected.id}</strong>
            <small>{dimensions(selected)}</small>
            {needsAlt ? <label>替代文字 · {language(locale)}
              <input required value={alt} maxLength={160} disabled={checking}
                onChange={e => { setAlt(e.target.value); setAcknowledged(false) }} />
              <small>用简短文字描述图意，不会回写图库。</small></label> :
              <p>{position === 'phone' ? '沿用默认图的文字说明，请选含义一致的图片。'
                : '引言沿用素材替代文字：' + (selected.alt || '未记录')}</p>}
            {site.locales.length > 1 && <small>图片和裁切焦点由中英文共用。请分别核对两种语言。</small>}
            <label className={s.check}><input type="checkbox" checked={acknowledged} disabled={checking}
              onChange={e => setAcknowledged(e.target.checked)} />已核对使用范围和图片说明</label>
            <button type="button" className={s.primary} disabled={!valid || checking} onClick={() => void accept()}>
              <Check size={16} />{checking ? '正在核对…' : '用于当前图位'}
            </button>
          </> : <small>确认选择前不改动草稿。公开发布需要另行检查。</small>}
        </aside>
      </div>}
    <button type="button" onClick={close}>取消，保留原稿</button>
  </Dialog>
}
