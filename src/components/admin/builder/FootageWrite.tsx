import React, { useState, type ReactNode } from 'react'
import { isoExpiry } from '../../../lib/builder/editorial-image'
import {
  footageLimits, type FootageCommand, type FootageLibrary, type FootageReceipt,
} from '../../../lib/builder/footage-contract'
import type { BuilderAccess, Locale, SiteContext } from './contracts'
import { isChoice } from './ImageLibrary'
import { api, failure, isObject, isRevision, issuesOf, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'

export const footagePath = (site: SiteContext) => api + '/sites/' + site.id + '/footage'
const optionalId = (v: unknown) => v === null || isRevision(v)
const distinct = (rows: { id:number }[]) => new Set(rows.map(row => row.id)).size === rows.length

export function readFootage(value: unknown, site: SiteContext): value is FootageLibrary {
  if (!isObject(value) || value.siteId !== site.id || !Array.isArray(value.locales) || !value.locales.length ||
      !value.locales.every(locale => site.locales.includes(locale)) ||
      typeof value.canCreate !== 'boolean' || typeof value.canUpload !== 'boolean') return false
  const locales = value.locales
  return Array.isArray(value.pages) && value.pages.every(page => isObject(page) && isRevision(page.id) &&
    locales.includes(page.locale) && typeof page.title === 'string') &&
    Array.isArray(value.images) && value.images.every(image => isChoice(image,site.id)) && distinct(value.images) &&
    Array.isArray(value.assets) && value.assets.every(asset => isObject(asset) &&
      isRevision(asset.id) && isRevision(asset.version) && locales.includes(asset.locale) &&
      (asset.kind === 'video' || asset.kind === 'captions') && typeof asset.name === 'string' &&
      typeof asset.source === 'string' && typeof asset.license === 'string' && typeof asset.authorized === 'boolean' &&
      (asset.expiresAt === null || isoExpiry(asset.expiresAt)) && typeof asset.status === 'string' &&
      ['active','expired','revoked','missing'].includes(asset.status)) && distinct(value.assets) &&
    Array.isArray(value.entries) && value.entries.every(entry => {
      if (!isObject(entry) || !isRevision(entry.id) || !isRevision(entry.version) || !locales.includes(entry.locale) ||
          !optionalId(entry.publishedVersion) || !Array.isArray(entry.history) ||
          !entry.history.every(row => isObject(row) && isRevision(row.version) && isRevision(row.pageId) &&
            typeof row.title === 'string' && typeof row.publishedAt === 'string') ||
          ![entry.canEdit,entry.canPublish,entry.canWithdraw,entry.canRestore].every(flag => typeof flag === 'boolean')) return false
      const live = entry.published
      if (live !== undefined && (!isObject(live) || typeof live.title !== 'string' || !isRevision(live.pageId) ||
          ![live.posterId,live.videoId,live.captionsId].every(optionalId) ||
          !Array.isArray(live.photoIds) || !live.photoIds.every(isRevision))) return false
      const draft = entry.draft
      return isObject(draft) && isRevision(draft.pageId) && typeof draft.title === 'string' &&
        [draft.videoId,draft.captionsId,draft.coverId,draft.posterId].every(optionalId) &&
        typeof draft.transcript === 'string' && Array.isArray(draft.photos) && draft.photos.length <= footageLimits.photos &&
        draft.photos.every(item => isObject(item) && isRevision(item.mediaId) && typeof item.caption === 'string')
    }) && distinct(value.entries)
}

export type FootageAccess = BuilderAccess & { site:SiteContext; locale:Locale; library:FootageLibrary }
export type FootageResult = {
  close: () => void
  reload: () => void
  done: (library:FootageLibrary, receipt:FootageReceipt) => void
}
type Write = FormData | FootageCommand
function confirmed(data:FootageLibrary, receipt:FootageReceipt, body:Write, locale:Locale) {
  const matches = (row:{ id:number; version:number; locale:Locale }) =>
    row.id === receipt.id && row.version === receipt.version && row.locale === locale
  if (body instanceof FormData) return data.assets.some(asset => matches(asset) && asset.kind === body.get('kind'))
  if (body.action === 'license') return data.assets.some(asset => matches(asset) &&
    asset.authorized === body.rights.authorized && asset.expiresAt === body.rights.expiresAt &&
    asset.source === body.rights.source && asset.license === body.rights.license)
  const entry = data.entries.find(matches)
  if (!entry) return false
  if (body.action === 'publish') return entry.publishedVersion === receipt.version
  if (body.action === 'withdraw') return entry.publishedVersion === null
  if (body.action === 'restore') return entry.history.some(row => row.version === body.restoreVersion &&
    row.title === entry.draft.title && row.pageId === entry.draft.pageId)
  return body.action === 'save' && entry.draft.pageId === body.draft.pageId && entry.draft.title === body.draft.title
}
type Props = FootageAccess & FootageResult & {
  title:string; label:string; wide?:boolean; valid:boolean; changed?:boolean
  prepare:(key:string) => Write; children:(locked:boolean) => ReactNode
}

// Keep the exact body (including the File) until a receipt arrives. Once issued,
// a receipt is checked with a fresh read, never with a second, new write.
export function FootageWrite(props: Props) {
  const { site,locale,close,done,prepare,changed,children } = props
  const [pending,setPending] = useState<Write>()
  const [receipt,setReceipt] = useState<FootageReceipt>()
  const [message,setMessage] = useState('')
  const [stale,setStale] = useState(false)
  const [exit,setExit] = useState<'cancel' | 'reload'>()
  const { run,busy,denied } = useOperation(props)
  const locked = busy || !!pending || stale
  const path = footagePath(site)
  useLeaveWarning(!denied && !!(pending || changed))
  if (denied) return <NoAccess />
  function cancel() {
    if (busy) return
    if (pending || changed) setExit('cancel')
    else close()
  }
  async function send() {
    if (busy || stale || (!pending && !props.valid)) return
    const body = pending ?? prepare(requestKey())
    const upload = body instanceof FormData
    setPending(body)
    setMessage('')
    let saved = receipt
    if (!saved) {
      const reply = await run({ method:'POST',path,body },true,upload ? 180000 : 20000)
      if (!reply) return
      const { status,body:result } = reply
      if ((status !== 200 && status !== 201) || !isObject(result) || result.siteId !== site.id ||
          !isRevision(result.id) || !isRevision(result.version) ||
          (!upload && ((body.id !== null && result.id !== body.id) || result.version !== body.version + 1))) {
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
          setPending(undefined)
          const reason = issuesOf(result)?.map(issue => issue.message).join(' ')
          if (status === 409 || status === 404) {
            setStale(true)
            setMessage(reason || '影像、关联页面或许可已变化。输入已保留，请核对后重新读取。')
          } else if (status === 413) setMessage('文件过大。请检查文件类型和大小，重新选择。')
          else setMessage(reason || (upload ? '未能上传。请核对文件格式、内容、语言和许可。' :
            '操作未完成。请核对本站页面、图片、片源、文字稿和授权期限。'))
        } else setMessage(failure(status ? reply : undefined))
        return
      }
      saved = { siteId:site.id,id:result.id,version:result.version }
      setReceipt(saved)
    }
    const fresh = await run({ method:'GET',path },false,20000)
    if (!fresh) return
    if (fresh.status !== 200 || !readFootage(fresh.body,site)) {
      setMessage('已收到版本 ' + saved.version + ' 的回执，尚未读到最新记录。请重新读取结果。')
      return
    }
    if (!confirmed(fresh.body,saved,body,locale)) {
      setStale(true)
      setMessage('回执与最新记录不一致。请重新读取本站影像，核对版本和公开状态。')
      return
    }
    done(fresh.body,saved)
  }
  return <Dialog title={props.title} close={cancel} busy={busy} size={props.wide ? 'wide' : 'standard'}>
    {children(locked)}
    {message && <Notice tone="warning">{message}</Notice>}
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={cancel}>取消</button>
      {stale ? <button type="button" onClick={() => setExit('reload')}>重新读取本站影像</button> :
        <button type="button" disabled={busy || !pending && !props.valid} className={s.primary} onClick={() => void send()}>
          {busy ? '正在处理…' : receipt ? '重新读取结果' : pending ? '原请求重试' : props.label}
        </button>}
    </div>
    {exit && <Dialog title="确认退出编辑" close={() => setExit(undefined)}>
      <p>{exit === 'reload' ? '重新读取会关闭所有影像编辑窗口，放弃未保存的输入。' : '将放弃当前窗口未保存的输入。'}
        {pending && '请求可能已经完成，请以重新读取的记录为准。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => setExit(undefined)}>继续核对</button>
        <button type="button" className={s.danger} onClick={exit === 'reload' ? props.reload : close}>
          {exit === 'reload' ? '放弃输入并重新读取' : '关闭窗口'}
        </button>
      </div>
    </Dialog>}
  </Dialog>
}
