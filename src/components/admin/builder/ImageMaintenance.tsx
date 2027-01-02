import React, { useEffect, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type { ManagedSiteImage } from '../../../lib/builder/media-picker'
import { photoFileType, validPhotoText } from '../../../lib/builder/editorial-image'
import type { BuilderAccess, BuilderReply, Locale, SiteContext } from './contracts'
import { imageRestriction } from './image-details'
import { api, failure, isObject, isRevision, requestKey } from './transport'
import { Dialog, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import css from './image-library.module.css'
import h from './news-media.module.css'

type Access = BuilderAccess & { site: SiteContext; locale: Locale }
type Rights = { source: string; license: string; expiresAt: string | null; brandBackground?: 'light' | 'dark' | null }
type WriteResult =
  | { kind: 'done'; id: number; revision: number }
  | { kind: 'retry' | 'change' | 'reload'; message: string }
type UploadRow = Rights & {
  key: string; name: string; file?: File; alt: string; confirmed: boolean
  requestId?: string; result?: WriteResult
}
const pathFor = (id: string) => api + '/sites/' + id + '/images'
const licensed = (info: Rights) => validPhotoText(info.source) && validPhotoText(info.license) &&
  (info.expiresAt === null || Date.parse(info.expiresAt) > Date.now())

function resultOf(reply: BuilderReply, siteId: string, previous?: ManagedSiteImage): WriteResult {
  const { status, body } = reply
  if ((status === 201 || status === 200) && isObject(body) && body.siteId === siteId &&
    isRevision(body.mediaId) && isRevision(body.revision) &&
    (!previous || body.mediaId === previous.id && body.revision > previous.revision)) {
    return { kind: 'done', id: body.mediaId, revision: body.revision }
  }
  if (status === 409 || status === 404) return {
    kind: 'reload', message: '记录或权限已变化。请重新读取素材库并核对，原确认已取消。',
  }
  if (status === 413) return { kind: 'change', message: '图片过大。请另选不超过 10 MiB 的图片。' }
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return {
    kind: 'change', message: '请核对图片格式、来源、使用许可和失效时间。输入已保留。',
  }
  return { kind: 'retry', message: failure(status ? reply : undefined) }
}

function RightsFields({ value, change, disabled }: {
  value: Rights; change: (patch: Partial<Rights>) => void; disabled: boolean
}) {
  const date = value.expiresAt && new Date(value.expiresAt)
  const local = date ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16) : ''
  return <>
    <label>来源<input value={value.source} maxLength={300} disabled={disabled}
      placeholder="拍摄单位、原始出处或来源版本" onChange={e => change({ source: e.target.value })} /></label>
    <label>使用许可<input value={value.license} maxLength={300} disabled={disabled}
      placeholder="许可依据及可公开使用的范围" onChange={e => change({ license: e.target.value })} /></label>
    <label>标志用途
      <select disabled={disabled} value={value.brandBackground ?? ''}
        onChange={e => change({ brandBackground: e.target.value === 'light' ? 'light' : e.target.value === 'dark' ? 'dark' : null })}>
        <option value="">未授权作标志</option>
        <option value="light">已核准原色标志 · 白底</option>
        <option value="dark">已核准原色标志 · 深底</option>
      </select>
      <small>仅在许可明确覆盖该底色时选择。改版或续期后须在「品牌与页眉页脚」重新选用。</small>
    </label>
    <label>授权失效时间（本地时间）
      <input type="datetime-local" value={local} disabled={disabled}
        onChange={e => change({ expiresAt: e.target.value ? new Date(e.target.value).toISOString() : null })} />
      <small>{date && date.getTime() <= Date.now() ? '授权已过期。请按新许可填写未来的失效时间。' : '仅在授权没有期限时留空。'}</small>
    </label>
  </>
}

/** Keep each unconfirmed file and its original request in this site/session only. */
export function ImageUploads(props: Access & {
  disabled: boolean; destination?: string; reload: (id?: number, revision?: number) => void
  onPending?: (count: number) => void
}) {
  const { site, locale, disabled, reload, destination } = props
  const [rows, setRows] = useState<UploadRow[]>([])
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const row = rows.find(item => item.key === current)
  const { run, busy } = useOperation(props)
  const pending = rows.filter(item => !!item.file).length
  useEffect(() => { props.onPending?.(pending) }, [props.onPending, pending])
  useLeaveWarning(pending > 0)
  const frozen = busy || row?.result?.kind === 'retry' || row?.result?.kind === 'reload'
  const modify = (patch: Partial<UploadRow>) => setRows(list => list.map(item =>
    item.key === current ? { ...item, ...patch } : item))
  const change = (patch: Partial<UploadRow>) => modify({ ...patch, confirmed: false, result: undefined, requestId: undefined })
  function add(files: FileList | null) {
    if (!files?.length) return
    const next = Array.from(files, file => ({
      file, key: requestKey(), name: file.name, alt: '', source: '', license: '', expiresAt: null, confirmed: false,
    }))
    setRows(old => [...old, ...next])
    setCurrent(next[0].key)
  }
  const file = row?.file
  const restriction = row && imageRestriction(row.license)
  const invalid = file && (!photoFileType(file.name, file.type) || file.size < 1 || file.size > 10 * 1024 * 1024)
  const valid = row && file && !invalid && (row.requestId || row.confirmed && validPhotoText(row.alt, 160) && licensed(row))
  async function upload() {
    if (!row || !file || !valid || busy || !site.permissions.upload) return
    const requestId = row.requestId ?? requestKey()
    const body = new FormData()
    body.set('requestId', requestId)
    body.set('locale', locale)
    body.set('file', file)
    body.set('alt', row.alt.trim())
    body.set('source', row.source.trim())
    body.set('license', row.license.trim())
    if (row.brandBackground) body.set('brandBackground', row.brandBackground)
    body.set('expiresAt', row.expiresAt ?? '')
    const reply = await run({ method: 'POST', path: pathFor(site.id), body }, true, 60000)
    if (!reply) return
    const result = resultOf(reply, site.id)
    if (result.kind === 'done') {
      modify({ result, file: undefined, requestId: undefined })
      reload(result.id, result.revision)
      if (destination) setOpen(false)
    } else {
      modify({ result, requestId: result.kind === 'retry' ? requestId : undefined, confirmed: false })
    }
  }
  if (!site.permissions.upload) return null
  return <div className={destination ? css.ops : h.tools}>
    <button type="button" disabled={disabled} className={css.history} onClick={() => { setCurrent(''); setOpen(true) }}>
      <SymbolIcon name="history"/>上传记录
    </button>
    <button type="button" disabled={disabled || open} data-primary className={destination ? '' : s.primary} onClick={() => setOpen(true)}>
      <SymbolIcon name="add_photo_alternate"/>上传图片{pending ? '（' + pending + '）' : ''}
    </button>
    {open && <Dialog title="上传图片" close={() => setOpen(false)} busy={busy}>
      <strong>{site.name} · {locale === 'en' ? '英文' : '中文'} · 本站公开图片</strong>
      {destination && <small>上传后返回{destination}，核对图片和许可后再选用。</small>}
      <label>添加图片
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple={!destination} disabled={busy || !!destination && pending > 0}
          onChange={e => { add(e.target.files); e.target.value = '' }} />
        <small>每张不超过 10 MiB，支持静态 JPG、PNG 和 WebP。逐张核对后上传，原图不会被覆盖。</small>
      </label>
      <div>
        <h3>上传记录</h3>
        <small>只保留本次打开素材库期间的记录和待上传文件。</small>
        {rows.map(item => <button key={item.key} type="button" disabled={busy}
          className={css.record} aria-pressed={item.key === current} onClick={() => setCurrent(item.key)}>
          <span>{item.name}</span><span>{item.result?.kind === 'done' ? '已上传 #' + item.result.id :
            item.requestId ? '待确认' : item.result ? '需处理' : '待上传'}</span>
        </button>)}
      </div>
      {row?.result?.kind === 'done' && <Notice tone="success">
        已上传 #{row.result.id} · 版本 {row.result.revision}。返回素材库后可核对使用位置。
        {destination && <button type="button" onClick={() => {
          if (row.result?.kind !== 'done') return
          reload(row.result.id, row.result.revision)
          setOpen(false)
        }}>选用此图</button>}
      </Notice>}
      {row && file && <>
        <strong>{row.name}</strong>
        {invalid && <Notice tone="danger">请核对文件名、格式和大小，文件不能为空或超过 10 MiB。请移除此项并另选图片。</Notice>}
        <label>替代文字<input value={row.alt} maxLength={160} disabled={frozen}
          onChange={e => change({ alt: e.target.value })} /></label>
        <RightsFields value={row} change={change} disabled={frozen} />
        {row.result && row.result.kind !== 'done' && <Notice tone="warning">{row.result.message}</Notice>}
        {row.result?.kind === 'reload' ?
          <button type="button" onClick={() => { change({}); reload(); setOpen(false) }}>重新读取素材库</button> :
          <>
            {!row.requestId && restriction &&
              <Notice tone="warning">许可范围为“{restriction}”。请先取得本站公开使用许可，或另选图片。</Notice>}
            {!row.requestId && <label className={s.check}>
              <input type="checkbox" checked={row.confirmed} disabled={busy}
                onChange={e => modify({ confirmed: e.target.checked })} />已确认许可允许本站公开使用这张图片
            </label>}
            <div className={s.row}>
              <button type="button" className={s.primary} disabled={!valid || busy} onClick={() => void upload()}>
                {busy ? '正在上传…' : row.requestId ? '用原请求重试' : '上传此图'}
              </button>
              {!row.requestId && <button type="button" disabled={busy} onClick={() => {
                setRows(list => list.filter(item => item.key !== current)); setCurrent('')
              }}>移除此项</button>}
            </div>
          </>}
      </>}
      <button type="button" disabled={busy} onClick={() => setOpen(false)}>返回素材库</button>
    </Dialog>}
  </div>
}

export function ImageRights(props: Access & {
  image: ManagedSiteImage; close: () => void; refresh: (id: number, message: string) => void
}) {
  const { image, close, site, locale, refresh } = props
  const [info, setInfo] = useState<Rights>(image)
  const [alt, setAlt] = useState(image.alt)
  const [authorized, setAuthorized] = useState(image.status !== 'missing')
  const [confirmed, setConfirmed] = useState(false)
  const [retry, setRetry] = useState('')
  const [problem, setProblem] = useState<Exclude<WriteResult, { kind: 'done' }>>()
  const { run, busy } = useOperation(props)
  const locked = busy || !!retry || problem?.kind === 'reload'
  const restriction = authorized && imageRestriction(info.license)
  const valid = !!retry || confirmed && (!authorized || licensed(info) && image.status !== 'missing' &&
    (!alt.trim() || validPhotoText(alt, 160)))
  async function save() {
    if (!site.permissions.upload || !valid || busy || problem?.kind === 'reload') return
    const requestId = retry || requestKey()
    const reply = await run({ method: 'POST', path: pathFor(site.id), body: {
      requestId, locale, mediaId: image.id, revision: image.revision, authorized,
      source: info.source.trim(), license: info.license.trim(), expiresAt: info.expiresAt,
      brandBackground: info.brandBackground ?? null,
      ...(authorized && alt.trim() && alt.trim() !== image.alt ? { alt: alt.trim() } : {}),
    } }, true, 15000)
    if (!reply) return
    const result = resultOf(reply, site.id, image)
    if (result.kind === 'done') {
      refresh(result.id, '已' + (authorized ? '更新授权' : '撤回授权') + ' · #' + result.id + ' · 版本 ' + result.revision)
    } else {
      setRetry(result.kind === 'retry' ? requestId : '')
      setConfirmed(false)
      setProblem(result)
    }
  }
  if (!site.permissions.upload) return null
  return <Dialog title="编辑信息" busy={busy} close={close}>
    <strong>{site.name} / {image.label} · #{image.id} · 版本 {image.revision}</strong>
    {authorized && <label>素材替代文字 · {locale === 'zh' ? '中文' : '英文'}
      <input value={alt} maxLength={160} disabled={locked} onChange={e => {
        setAlt(e.target.value); setConfirmed(false); setProblem(undefined)
      }} />
      <small>留空保留原说明。仅更新本语言的素材说明，各图位的独立说明保持不变。</small>
    </label>}
    <RightsFields value={info} disabled={locked} change={patch => {
      setInfo(old => ({ ...old, ...patch })); setConfirmed(false); setProblem(undefined)
    }} />
    <label>公开使用
      <select disabled={locked} value={authorized ? 'yes' : 'no'} onChange={e => {
        setAuthorized(e.target.value === 'yes'); setConfirmed(false); setProblem(undefined)
      }}>
        {image.status !== 'missing' && <option value="yes">{image.status === 'active' ? '更新公开许可' : '重新授权'}</option>}
        <option value="no">撤回授权</option>
      </select>
    </label>
    <Notice tone={authorized ? 'info' : 'warning'}>
      变更适用于本站各语言和设备上的所有引用。{authorized ? '请核对来源与实际授权范围。' :
        '撤回后原图将不可选用，受影响的页面需更换图片或使用文字。'}
    </Notice>
    {problem && <Notice tone="warning">{problem.message}</Notice>}
    {!locked && restriction &&
      <Notice tone="warning">许可范围为“{restriction}”。请先取得并登记公开使用许可，或选择撤回授权。</Notice>}
    {!locked && <label className={s.check}><input type="checkbox" checked={confirmed}
      onChange={e => setConfirmed(e.target.checked)} />{authorized ? '确认当前许可允许本站公开使用' : '确认撤回本站所有位置的授权'}</label>}
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={close}>取消</button>
      {problem?.kind === 'reload' ? <button type="button" onClick={() => refresh(image.id, problem.message)}>重新读取</button> :
        <button type="button" className={authorized ? s.primary : s.danger} disabled={!valid || busy}
          onClick={() => void save()}>{busy ? '正在保存…' : retry ? '用原请求重试' : authorized ? '保存授权' : '撤回授权'}</button>}
    </div>
  </Dialog>
}
