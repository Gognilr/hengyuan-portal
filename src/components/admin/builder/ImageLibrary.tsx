import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Folder, Image as Picture, ImageOff,
  LayoutGrid, Link as LinkIcon, List, ListFilter, Maximize2, RefreshCw, Search, ShieldCheck, SquarePen,
} from 'lucide-react'
import type { ManagedSiteImage } from '../../../lib/builder/media-picker'
import { isoExpiry, photoFileType, validPhotoText } from '../../../lib/builder/editorial-image'
import { language, type BuilderAccess, type BuilderRequest, type Locale, type MediaChoice, type SiteContext } from './contracts'
import { accessLost, api, isObject, isRevision, numericId } from './transport'
import { ImageRights, ImageUploads } from './ImageMaintenance'
import { ImageUsage, type LocateImage } from './ImageUsage'
import { imagePermission, imageStatuses as statuses } from './image-details'
import { useStudioLeave } from './StudioHeader'
import { Dialog, NoAccess, Notice, useOperation } from './ui'
import s from './studio.module.css'
import css from './image-library.module.css'

type LibraryPage = { images: MediaChoice[]; managed?: ManagedSiteImage[]; page: number; nextPage: number | null }
type Target = { key: string; label: string; current?: number }
type ImageProps = BuilderAccess & {
  site: SiteContext
  locale: Locale
  pageTitle: string
  backLabel?: string
  position: 'insert' | 'default' | 'desk' | 'tablet' | 'phone' | 'manage'
  positionLabel?: string
  targets?: Target[]
  basis?: string | number
  shared?: boolean
  current?: number | null
  figure: boolean
  existingAlt?: string
  close: () => void
  apply: (image: MediaChoice, alt: string, extraKeys?: string[]) => void
  locate?: LocateImage
  openLibrary?: (kind: 'documents' | 'footage') => void
  onLocale?: (locale: Locale) => void
}
const positionNames = { insert: '新增图片与题注', default: '通用图', desk: '电脑图', tablet: '平板图', phone: '手机图', manage: '图片与使用位置' }
const mediaRoot = '/api/media/file/'

function safeSource(src: unknown, type: MediaChoice['mimeType']) {
  if (typeof src !== 'string' || !src.startsWith(mediaRoot)) return false
  const leaf = src.slice(mediaRoot.length)
  try {
    const name = decodeURIComponent(leaf)
    return !!photoFileType(name, type) && encodeURIComponent(name) === leaf
  } catch { return false }
}

function hasInfo(value: Record<string, unknown>) {
  return isRevision(value.id) && isRevision(value.revision) && typeof value.label === 'string' && !!value.label.trim() &&
    (value.brandBackground === undefined || value.brandBackground === 'light' || value.brandBackground === 'dark') &&
    typeof value.alt === 'string' && value.alt.length <= 160 &&
    typeof value.source === 'string' && value.source.length <= 300 &&
    typeof value.license === 'string' && value.license.length <= 300 &&
    (value.expiresAt === null || isoExpiry(value.expiresAt))
}
export function isChoice(value: unknown, siteId: string): value is MediaChoice {
  if (!isObject(value) || !hasInfo(value) || !isObject(value.owner) ||
      value.owner.kind !== 'site' || value.owner.siteId !== siteId || value.usage !== 'editorial' ||
      (value.mimeType !== 'image/jpeg' && value.mimeType !== 'image/png' && value.mimeType !== 'image/webp') ||
      value.category !== 'photo' || !validPhotoText(value.source) || !validPhotoText(value.license) ||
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
  const managed = body.managed
  const images = body.images
  if (managed !== undefined) {
    if (!Array.isArray(managed) || managed.length > 20 ||
      !managed.every((row): row is ManagedSiteImage => isObject(row) && hasInfo(row) &&
        !('src' in row) && typeof row.status === 'string' && Object.hasOwn(statuses, row.status)) ||
      new Set(managed.map(row => row.id)).size !== managed.length ||
      !managed.every(row => {
        const item = images.find(image => image.id === row.id)
        return !item ? row.status !== 'active' : row.status === 'active' &&
          row.revision === item.revision && row.expiresAt === item.expiresAt && row.label === item.label &&
          row.alt === item.alt && row.source === item.source && row.license === item.license &&
          row.brandBackground === item.brandBackground
      })) return
    return { images, managed, page: expected, nextPage: body.nextPage }
  }
  return { images, page: expected, nextPage: body.nextPage }
}
function unchanged(a: MediaChoice, b: MediaChoice) {
  return a.id === b.id && a.revision === b.revision && a.source === b.source && a.license === b.license &&
    a.expiresAt === b.expiresAt && a.src === b.src && a.category === b.category && a.label === b.label &&
    a.mimeType === b.mimeType && a.alt === b.alt && a.width === b.width && a.height === b.height
}
function dimensions(image: MediaChoice) {
  return image.mimeType.slice(6).toUpperCase().replace('JPEG', 'JPG') +
    (image.width && image.height ? ' · ' + image.width + ' × ' + image.height + ' px' : '')
}

const currentAt = (image: MediaChoice, time: number) => !image.expiresAt || Date.parse(image.expiresAt) > time
const numberOf = (id: number | null | undefined) => id ? '#' + id : '未单独指定'

export function ImageLibrary(props: ImageProps) {
  const { session, site, locale, position, current, targets, positionLabel, basis } = props
  if (!numericId(site.id) || !site.locales.includes(locale) ||
      !(site.permissions.edit || position === 'manage' && site.permissions.upload ||
        position !== 'manage' && props.shared && (site.permissions.configure || site.permissions.accounts ||
          site.permissions.footage || site.permissions.delivery || site.permissions.technical))) return <NoAccess />
  const scope = [session.scopeKey, site.id, site.permissions.upload, site.permissions.edit, locale, position]
  // A new placement basis invalidates the confirmation, including an in-flight recheck.
  const selection = JSON.stringify([basis, positionLabel, current, props.existingAlt, props.shared, targets])
  return <Picker key={JSON.stringify(scope)} {...props} selection={selection} />
}

type Location = { page: number; select?: number; query?: string; uploadedRevision?: number }
function imageListRequest(siteId:string, locale:Locale, {page,query}:Location):BuilderRequest {
  const root = api + '/sites/' + siteId + '/images/'
  return query ? {method:'POST',path:root+'search',body:{locale,page:String(page),query}} :
    {method:'GET',path:root+locale+'/'+page}
}
function Picker(props: ImageProps & { selection: string }) {
  const { site, session, request, locale, position, current } = props
  const [location, setLocation] = useState<Location>({ page: 1, select: current ?? undefined })
  const [notice, setNotice] = useState('')
  const [data, setData] = useState<LibraryPage>()
  const [failed, setFailed] = useState(false)
  const [checking, setChecking] = useState(false)
  const [pending, setPending] = useState(0)
  const [leaving, setLeaving] = useState<() => void>()
  const leave = useCallback((go: () => void) => {
    if (pending) setLeaving(() => go)
    else go()
  }, [pending])
  const close = () => leave(props.close)
  const manage = position === 'manage'
  useStudioLeave(manage && !checking ? leave : false)
  const siteId = site.id
  const { onAccessLost } = session
  const label = props.positionLabel || positionNames[position]

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => { controller.abort(); setFailed(true) }, 15000)
    async function read() {
      try {
        const reply = await request(imageListRequest(siteId,locale,location), controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status)) { onAccessLost(); return }
        const list = reply.status === 200 && readImagePage(reply.body, siteId, locale, location.page)
        if (!list) { setFailed(true); return }
        if (location.uploadedRevision && !list.images.some(item => item.id === location.select &&
            item.revision === location.uploadedRevision && currentAt(item, Date.now()))) {
          setNotice('上传的图片或授权已变化，未自动选用。请重新核对，原稿未变。')
        }
        setData(list)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally { clearTimeout(timer) }
    }
    void read()
    return () => { clearTimeout(timer); controller.abort() }
  }, [location, locale, onAccessLost, request, siteId])

  function reset(page: number, select?: number, message = '', query = location.query, uploadedRevision?: number) {
    setChecking(false)
    setData(undefined)
    setFailed(false)
    setNotice(message)
    setLocation({ page, select, query, uploadedRevision })
  }
  const selected = location.uploadedRevision && !data?.images.some(image =>
    image.id === location.select && image.revision === location.uploadedRevision) ? undefined : location.select
  const backLabel = props.backLabel ?? '工作台'
  const siteLabel = <b>{site.name}<ChevronsUpDown size={13} strokeWidth={1.75} aria-hidden="true" /></b>
  const content = <div className={css.inner}>
    <div className={css.heading}>
      {manage ? <div>
        <nav className={css.crumb} aria-label="当前位置">
          <button type="button" className={s.action} onClick={close}>
            {backLabel}<ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
          {siteLabel}
          <button type="button" className={s.action + ' ' + css.phoneBack} onClick={close}
            aria-label={site.name + '，返回' + backLabel}>{siteLabel}</button>
          <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />业务与内容
        </nav>
        <h1>{positionNames.manage}</h1>
      </div> : <div>
        <strong>{site.name} / {props.pageTitle} · {language(locale)} · {label}</strong>
        <small>当前图片 {numberOf(current)}</small>
      </div>}
      {manage && props.openLibrary && (site.permissions.documents || site.permissions.footage) &&
        <nav className={css.ops} aria-label="本站其他素材">
          {site.permissions.documents && <button type="button" disabled={checking}
            onClick={() => leave(() => props.openLibrary?.('documents'))}>资料与 PDF</button>}
          {site.permissions.footage && <button type="button" disabled={checking}
            onClick={() => leave(() => props.openLibrary?.('footage'))}>相册与视频</button>}
        </nav>}
      {site.permissions.upload && <ImageUploads {...{ site, session, request, locale }} disabled={checking} onPending={setPending}
        destination={manage ? undefined : props.pageTitle + ' · ' + label}
        reload={(id, revision) => reset(1, id, id ? '已上传 #' + id + '，请核对后再选用。' : '',
          id ? '#' + id : '', revision)} />}
    </div>
    {notice && <Notice>{notice}</Notice>}
    {failed ? <Notice tone="danger">
      图片列表读取或授权核对未完成，原稿未变。<button type="button" onClick={() =>
        reset(location.page, location.select, notice, location.query, location.uploadedRevision)}>重新读取</button>
    </Notice> : !data ? <p role="status" aria-busy="true">正在读取本站图片…</p> :
      <Gallery key={props.selection} {...props} data={data} query={location.query ?? ''}
        onLocale={props.onLocale && (lang => leave(() => props.onLocale?.(lang)))}
        locate={props.locate && ((...args: Parameters<LocateImage>) => leave(() => props.locate?.(...args)))}
        pending={pending}
        select={selected} reset={reset} setChecking={setChecking} />}
    {!manage && <button type="button" className={css.cancel} onClick={close}>取消，保留原稿</button>}
    {leaving && <Dialog title="还有未完成的上传" close={() => setLeaving(undefined)}>
      <p>{site.name}有 {pending} 张图片尚未确认上传结果。离开会清除本次待上传文件，已上传的图片仍保留在本站。</p>
      <div className={s.row}>
        <button type="button" onClick={() => setLeaving(undefined)}>留在本站</button>
        <button type="button" onClick={leaving}>放弃未完成的上传并离开</button>
      </div>
    </Dialog>}
  </div>
  return manage ? <section className={s.studio + ' ' + css.library + ' ' + css.standalone} aria-label={positionNames.manage}>{content}</section> :
    <Dialog title="选择本站图片" close={close} size="wide">
      <div className={css.library} data-picker="true">{content}</div>
    </Dialog>
}

type GalleryProps = ImageProps & {
  data: LibraryPage; query:string; select?: number; pending:number
  reset: (page: number, select?: number, message?: string, query?:string) => void; setChecking: (busy: boolean) => void
}
type Item = { info: ManagedSiteImage; image?: MediaChoice }

function Gallery(props: GalleryProps) {
  const { data, position, site, current, reset, setChecking } = props
  const manage = position === 'manage'
  const hasRecords = manage && site.permissions.upload && !!data.managed
  const rows = hasRecords ? data.managed! : data.images.map(image => ({ ...image, status: 'active' as const }))
  const [chosen, setChosen] = useState(props.select ?? (manage ? rows[0]?.id : undefined))
  const [query, setQuery] = useState(props.query)
  const [filter, setFilter] = useState('')
  const [list, setList] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [counts, setCounts] = useState<Record<number, number>>({})
  const [broken, setBroken] = useState<Record<number, boolean>>({})
  const [time, setTime] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const pick = useRef(false)
  const busyChanged = useCallback((checking: boolean) => { setBusy(checking); setChecking(checking) }, [setChecking])
  const count = useCallback((id: number, size: number) => setCounts(old => ({ ...old, [id]: size })), [])

  useEffect(() => {
    const next = Math.min(...data.images.map(item => item.expiresAt ? Date.parse(item.expiresAt) : Infinity)
      .filter(expiry => expiry > time))
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => setTime(Date.now()), Math.min(Math.max(1, next - Date.now()), 2147483647))
    return () => clearTimeout(timer)
  }, [data, time])
  useEffect(() => {
    if (pick.current) { heading.current?.focus(); pick.current = false }
  }, [chosen])

  const items: Item[] = rows.map(row => {
    const image = data.images.find(item => item.id === row.id && currentAt(item, time))
    const info = row.status === 'active' && !image ? { ...row, status: 'expired' as const } : row
    return { info, image }
  }).filter(({ image }) => {
    if (!image && !hasRecords) return false
    if (filter === 'valid' && !image || filter === 'other' && image) return false
    return true
  })
  const selected = items.find(item => item.info.id === chosen)
  const pageLabel = data.nextPage || data.page > 1 ? '本页' : ''
  return <div className={css.layout}>
    <section className={css.cards} aria-label="本站图片">
      <div className={css.tabs}>
        <strong><Picture size={17} />图片<span className={css.count} aria-label={pageLabel + items.length + '张图片'}>{items.length}</span></strong>
        {manage && site.locales.length > 1 && props.onLocale &&
          <select aria-label="素材语言" value={props.locale}
            onChange={e => props.onLocale?.(e.target.value as Locale)}>
            {site.locales.map(locale => <option key={locale} value={locale}>{language(locale)}</option>)}
          </select>}
        <span><ListFilter size={16} />最近上传</span>
      </div>
      <div className={css.tools}>
        <form role="search" className={css.search} onSubmit={e => {
          e.preventDefault()
          if (!busy && (!query.trim() || validPhotoText(query.trim(),80))) reset(1,undefined,'',query.trim())
        }}>
          <button type="submit" className={css.find} disabled={busy} aria-label="搜索本站图片"><Search size={16} /></button>
          <input type="search" value={query} placeholder="搜索本站图片、来源或编号" disabled={busy} maxLength={80}
            aria-label="搜索本站图片、来源或编号" onChange={e => {
              setQuery(e.target.value)
              if (!e.target.value && props.query) reset(1,undefined,'','')
            }} />
        </form>
        {hasRecords && <label className={css.filter}><Folder size={16} />
          <select value={filter} aria-label="用途" disabled={busy} onChange={e => setFilter(e.target.value)}>
            <option value="">全部用途</option><option value="valid">页面选用</option><option value="other">仅可管理</option>
          </select>
        </label>}
        <div className={css.views}>
          <button type="button" aria-label="网格视图" aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid size={17} /></button>
          <button type="button" aria-label="列表视图" aria-pressed={list} onClick={() => setList(true)}><List size={18} /></button>
        </div>
      </div>
      {!items.length ? <div className={s.empty}>
        <h3>{query || filter ? pageLabel + '没有匹配的图片' : pageLabel ? '本页没有可选图片' : '本站目前没有可选图片'}</h3>
        {query || filter ? <button type="button" onClick={() => {
          setQuery(''); setFilter('')
          if (props.query) reset(1,undefined,'','')
        }}>清除筛选</button> :
          <p>{data.nextPage ? '可继续查看下一页。' : site.permissions.upload ?
            '上传已获许可的图片，或在素材中心核对授权。' : '可请站点管理员补图，再继续编辑。'}</p>}
      </div> : <div className={css.grid} data-list={list} data-expanded={expanded}>
        {items.map(({ info, image }) => <button type="button" key={info.id} className={css.tile}
          aria-pressed={info.id === chosen} disabled={busy || !manage && !!broken[info.id]}
          onClick={() => {
            if (chosen === info.id) heading.current?.focus()
            else { pick.current = true; setChosen(info.id) }
          }}>
          <span className={css.frame}>
            {image && !broken[info.id] ?
              <img src={image.src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
                onError={() => setBroken(old => ({ ...old, [info.id]: true }))} /> :
              <span><ImageOff size={18} />{image ? '预览失败' : statuses[info.status]}</span>}
            {info.id === chosen && <b><Check size={15} strokeWidth={2.6} /></b>}
          </span>
          <span className={css.caption}>
            <strong title={info.label}>{info.label}</strong>
            <span>{counts[info.id] > 0 ? <><LinkIcon size={13} />可见 {counts[info.id]}</> :
              current === info.id ? '当前图' : '#' + info.id}</span>
          </span>
        </button>)}
      </div>}
      {items.length > 4 && <button type="button" data-tablet={items.length > 8} className={css.more}
        aria-expanded={expanded} onClick={() => setExpanded(old => !old)}>
        {expanded ? '收起' : '查看' + (pageLabel || '全部') + ' ' + items.length + ' 张图片'}<ChevronDown size={16} />
      </button>}
      <div className={css.pages}>
        {pageLabel && <>
          <button type="button" disabled={busy || data.page <= 1} onClick={() => reset(data.page - 1)}>
            <ChevronLeft size={16} />上一页
          </button>
          <span role="status">第 {data.page} 页</span>
          <button type="button" disabled={busy || !data.nextPage} onClick={() => data.nextPage && reset(data.nextPage)}>
            下一页<ChevronRight size={16} />
          </button>
        </>}
        <button type="button" className={s.action} disabled={busy} onClick={() => reset(data.page, chosen)}>
          <RefreshCw size={16} />重新读取
        </button>
      </div>
    </section>
    <aside className={css.detail}>
      <h2 tabIndex={-1} ref={heading}>图片详情</h2>
      {selected ? <Details {...props} key={selected.info.id + ':' + selected.info.revision}
        item={selected} managed={hasRecords} broken={!!broken[selected.info.id]} onCount={count}
        markBroken={() => setBroken(old => ({ ...old, [selected.info.id]: true }))}
        setChecking={busyChanged} /> :
        <small>选择一张本站图片，核对授权和引用位置。</small>}
    </aside>
  </div>
}

function Details(props: GalleryProps & {
  item: Item; managed: boolean; broken: boolean; markBroken: () => void
  onCount: (id: number, count: number) => void
}) {
  const { site, session, request, locale, item: { info, image }, managed, broken, markBroken,
    position, data, reset, setChecking, current, targets = [] } = props
  const [editing, setEditing] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [showOriginal, setShowOriginal] = useState(false)
  const [ready, setReady] = useState(false)
  const [extra, setExtra] = useState<string[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const [alt, setAlt] = useState(current === info.id && props.existingAlt ? props.existingAlt : info.alt)
  const [error, setError] = useState('')
  const { run, busy } = useOperation(props)
  const needsAlt = !props.shared
  const valid = !props.pending && ready && !broken && image && confirmed && (!props.shared || validPhotoText(image.alt, 160)) &&
    (!needsAlt || validPhotoText(alt, 160))
  const destination = props.positionLabel || positionNames[position]
  const permission = imagePermission(info.status,info.license)
  const targetCount = extra.length + 1
  useEffect(() => () => setChecking(false), [setChecking])
  async function accept() {
    if (busy || !valid || !image || position === 'manage') return
    setChecking(true)
    setError('')
    const reply = await run(imageListRequest(site.id,locale,{page:data.page,query:props.query}), false, 15000)
    if (!reply) return
    setChecking(false)
    const fresh = reply.status === 200 && readImagePage(reply.body, site.id, locale, data.page)
    if (!fresh) {
      setConfirmed(false)
      setError('未完成授权核对，原稿未变。请重新确认或重新读取素材库。')
      return
    }
    const active = fresh.images.find(item => unchanged(image, item) && currentAt(item, Date.now()))
    if (!active) {
      reset(data.page, undefined, '图片、许可或版本发生变化，尚未更换。请重新选择并核对。')
      return
    }
    props.apply(active, needsAlt ? alt.trim() : active.alt, extra.length ? extra : undefined)
  }
  return <>
    {managed && <button type="button" className={css.edit} onClick={() => setEditing(true)}>
      <SquarePen size={16} />编辑信息
    </button>}
    {image && !broken ? <div className={css.preview}>
      <img src={image.src} alt={image.alt} decoding="async" referrerPolicy="no-referrer"
        onLoad={() => setReady(true)} onError={markBroken} />
      <button type="button" aria-label="放大查看" disabled={!ready || busy} onClick={() => setZoom(true)}>
        <Maximize2 size={15} />
      </button>
      {zoom && <Dialog title={image.label} close={() => setZoom(false)} size="wide">
        <img className={css.large} src={image.src} alt={image.alt} referrerPolicy="no-referrer" onError={markBroken} />
      </Dialog>}
    </div> : <Notice tone="warning">{broken ? '图片预览失败，请重新读取或另选图片。' :
      permission.hint}</Notice>}
    <div className={css.name}>
      <h2>{info.label}</h2>
      <span data-active={!!image && !permission.hint}>{permission.label}</span>
    </div>
    <small>{image && dimensions(image) + ' · '}#{info.id} · 版本 {info.revision}</small>
    <dl className={css.meta}>
      <dt>类别</dt><dd>本站图片</dd>
      <dt>来源</dt><dd>{info.source || '未记录'}</dd>
      <dt>许可</dt><dd>{info.license || '未记录'}
        {image && permission.hint && <small className={css.licenseHint}>{permission.hint}</small>}
      </dd>
      <dt>失效</dt><dd>{info.expiresAt ? new Date(info.expiresAt).toLocaleString('zh-CN') : '未设期限'}</dd>
      <dt>图注</dt><dd>{info.alt || '未填写替代文字'}</dd>
    </dl>
    <ImageUsage {...{ request, session, site, locale }} id={info.id} onCount={props.onCount}
      locate={position === 'manage' ? props.locate : undefined} />
    {position !== 'manage' && image && <section className={css.end} aria-label="本次换图">
      {needsAlt ? <label>替代文字 · {language(locale)}
        <input required value={alt} maxLength={160} disabled={busy}
          onChange={e => { setAlt(e.target.value); setConfirmed(false) }} />
        <small>用简短文字描述图意，不会回写图库。</small>
      </label> : <small>请核对当前图位的文字说明和图片含义。</small>}
      {props.shared && !validPhotoText(image.alt, 160) &&
        <Notice tone="warning">共用图位需要素材替代文字，请另选图片。</Notice>}
      <h3>{extra.length ? '替换选中的 ' + targetCount + ' 处' : position === 'insert' ? '新增图片' : '只换此处'}</h3>
      <div className={css.change}>
        <strong>{destination}</strong>
        <span>原图 {numberOf(current)} · 新图 #{info.id}</span>
      </div>
      {current && current !== info.id ? <details onToggle={e => setShowOriginal(e.currentTarget.open)}>
        <summary>查看原图 #{current} 的引用位置</summary>
        {showOriginal && <ImageUsage {...{ request, session, site, locale }} id={current} onCount={props.onCount} />}
      </details> : null}
      {!!targets.length && <details>
        <summary>本页其他位置（已选 {extra.length} 处）</summary>
        {targets.map(target => <label key={target.key} className={s.check}>
          <input type="checkbox" checked={extra.includes(target.key)} disabled={busy}
            onChange={e => {
              setExtra(e.target.checked ? [...extra, target.key] : extra.filter(key => key !== target.key))
              setConfirmed(false)
            }} />
          <span>{target.label}<small>原图 {numberOf(target.current)} · 新图 #{info.id}</small></span>
        </label>)}
      </details>}
      {extra.length > 0 && <small>另换 {targets.filter(item => extra.includes(item.key)).map(item => item.label).join('、')}
        {needsAlt ? '。所选位置一并使用上面的替代文字。' : ''}</small>}
      <small><ShieldCheck size={14} />仅替换选中位置，保留共享原图</small>
      <label className={s.check}><input type="checkbox" checked={confirmed} disabled={busy || !ready || broken}
        onChange={e => setConfirmed(e.target.checked)} />已核对 {targetCount} 处位置、许可和图片说明</label>
      {error && <Notice tone="danger">{error}</Notice>}
      {!!props.pending && <Notice>请先在上传记录中继续或移除待上传的图片。</Notice>}
      <button type="button" className={s.primary} disabled={!valid || busy} onClick={() => void accept()}>
        <Check size={16} />{busy ? '正在核对…' : extra.length ? '确认替换 ' + targetCount + ' 处' : '用于当前图位'}
      </button>
    </section>}
    {editing && managed && <ImageRights {...{ request, session, site, locale }} image={info}
      close={() => setEditing(false)} refresh={(id, message) => reset(data.page, id, message)} />}
  </>
}
