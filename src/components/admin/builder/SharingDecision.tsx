import React, { useState } from 'react'
import { validPhotoText } from '../../../lib/builder/editorial-image'
import type { SharingAction, SharingCommand, SharingFile, SharingLocale, SharingReceipt, SharingRow,
  SharingSite, SharingView } from '../../../lib/builder/sharing-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { failure, isObject, isRevision, issuesOf, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import a from './management.module.css'
import s from './studio.module.css'

export type Decision = {action:SharingAction; row?:SharingRow}
type Props = BuilderAccess & {
  site:SiteContext; path:string; view:SharingView; decision:Decision; title:string
  close:() => void; reload:() => void; done:(view:SharingView, receipt:SharingReceipt) => void
  validView:(data:unknown, site:string) => data is SharingView
}
export const siteLabel = (site:SharingSite) => site.name+'（/sites/'+site.slug+'）'
export const dateLabel = (time:string | null) => time ? new Date(time).toLocaleString('zh-CN',{hour12:false}) : '不设期限'
export const locationLabel = (locale:SharingLocale) => locale === 'zh' ? '中文下载中心' : '英文下载中心'
const fileKey = (file:SharingFile) => file.id+'/'+file.locale
const help = {
  link:'确认后，本站可从导航或单位卡选择此去向。对方需自行确认反向互链。目标站暂停或互链失效时关闭跳转。',
  request:'填写对方公布的资料编号和版次。申请只发给所选来源站，不能浏览对方资料库。',
  offer:'授权仅限指定原件和位置。接收站还须单独接受并发布。任一方都可撤销。',
  accept:'接受后仍需在本站另行发布。此项许可不含转授权或独立复制权。',
  publish:'发布后访客可在指定下载中心查看和下载此版原件。授权失效后，原链接随即停用。',
  revoke:'撤销后此项许可及其引用立即停用，其他许可和来源站原件保持不变。再次使用须重新授权。',
}
function matching(row:SharingRow, command:SharingCommand) {
  const resource = row.resource
  switch (command.action) {
    case 'link': return !resource && row.target.id === command.peerId && !row.revoked
    case 'request': return !!resource && !resource.offeredAt && row.source.id === command.peerId && resource.code === command.code &&
      resource.edition === command.edition && resource.locale === command.locale && !row.revoked
    case 'offer': return !!resource?.offeredAt && !resource.acceptedAt && !row.revoked &&
      (command.id !== null || row.target.id === command.peerId && resource.code === command.code &&
        resource.edition === command.edition && resource.locale === command.locale)
    case 'accept': return !!resource?.acceptedAt && !resource.publishedAt && !row.revoked
    case 'publish': return !!resource?.publishedAt && !row.revoked
    case 'revoke': return !!row.revoked && row.revoked.reason === command.reason
  }
}

export function SharingDecision(props:Props) {
  const {site,path,decision:{action,row},view,title,close,done,reload} = props
  const [peerId,pickPeer] = useState('')
  const [code,setCode] = useState('')
  const [edition,setEdition] = useState('')
  const [selection,pickFile] = useState('')
  const [locale,chooseLocale] = useState<SharingLocale>('zh')
  const [note,setNote] = useState('')
  const [until,setUntil] = useState('')
  const [confirmed,confirm] = useState(false)
  const [attempt,setAttempt] = useState<SharingCommand>()
  const [saved,setSaved] = useState<SharingReceipt>()
  const [message,warn] = useState('')
  const [stale,setStale] = useState(false)
  const [exit,setExit] = useState(false)
  const {run,busy,denied} = useOperation(props)
  const locked = busy || !!attempt || stale
  const link = action === 'link'
  const r = row?.resource
  const peers = view.peers.filter(p => link || p.downloads)
  const peer = peers.find(p => p.id === peerId)
  const bilingual = peer?.bilingual && view.bilingual
  const files = view.files.filter(file => r ? file.code === r.code && file.edition === r.edition && file.locale === r.locale :
    file.locale === 'zh' || bilingual)
  const file = files.find(f => fileKey(f) === selection)
  const end = new Date(until)
  const expiresAt = row ? row.expiresAt : Number.isFinite(end.getTime()) ? end.toISOString() : null
  const valid = confirmed && (row || peer && validPhotoText(note) && (link && !until || expiresAt)) &&
    (action !== 'offer' || !!file) && (action !== 'request' || validPhotoText(code,100) && validPhotoText(edition,80)) &&
    (action !== 'revoke' || validPhotoText(note))
  const dirty = !!(peerId || code || edition || selection || note || until || attempt || confirmed)
  useLeaveWarning(!denied && dirty)
  if (denied) return <NoAccess />

  function prepare():SharingCommand {
    const body:SharingCommand = {action,id:row?.id ?? null,version:row?.version ?? 0,confirmed:true,requestId:requestKey()}
    if (!row) {
      body.peerId = peerId
      body.basis = peer?.basis
      body.note = note.trim()
      body.expiresAt = expiresAt
      if (!link) {
        body.placement = 'downloads'
        body.locale = file?.locale ?? locale
        body.code = file?.code ?? code.trim()
        body.edition = file?.edition ?? edition.trim()
      }
    }
    if (action === 'offer' && file) {
      body.documentId = file.id
      body.revision = file.revision
    }
    if (action === 'revoke') body.reason = note.trim()
    return body
  }
  function cancel() {
    if (busy) return
    if (dirty || stale) setExit(true)
    else close()
  }
  async function send() {
    if (busy || stale || !attempt && !valid) return
    const body = attempt ?? prepare()
    let receipt = saved
    setAttempt(body)
    warn('')
    if (!receipt) {
      const reply = await run({method:'POST',path,body},true,30000)
      if (!reply) return
      const result = reply.body
      if (reply.status !== 200 || !isObject(result) || result.siteId !== site.id || !isRevision(result.id) ||
          body.id !== null && body.id !== result.id || !isRevision(result.version) || result.version !== body.version+1) {
        if (reply.status >= 400 && reply.status < 500 && ![408,429].includes(reply.status)) {
          setAttempt(undefined)
          if ([404,409].includes(reply.status)) setStale(true)
        }
        warn(issuesOf(result)?.map(issue => issue.message).join(' ') || failure(reply.status ? reply : undefined))
        return
      }
      receipt = {siteId:site.id,id:result.id,version:result.version}
      setSaved(receipt)
    }
    const fresh = await run({method:'GET',path},false,30000)
    if (!fresh) return
    if (fresh.status !== 200 || !props.validView(fresh.body,site.id)) {
      warn('已收到回执，尚未读到最新记录，请重新读取结果。')
      return
    }
    const savedId = receipt.id
    const updated = fresh.body.rows.find(item => item.id === savedId)
    if (!updated || updated.version !== receipt.version || !matching(updated,body)) {
      setStale(true)
      warn('回执与当前记录不一致，请重新读取并核对。')
      return
    }
    done(fresh.body,receipt)
  }

  return <Dialog title={title} close={cancel} busy={busy}>
    <p>{action === 'revoke' && !r ? '撤销后导航和单位卡将关闭此去向。其他互链与资料许可保持不变。' : help[action]}</p>
    <fieldset disabled={locked} className={s.stack} onChange={() => confirm(false)}>
      {row ? <div className={a.summary}>
        <strong>{siteLabel(row.source)} 至 {siteLabel(row.target)}</strong>
        <p>{row.note}</p>
        {r && <><p>{r.title}　{r.code} · {r.edition}</p><small>{locationLabel(r.locale)}　{r.targets.join('、')}</small></>}
        <small>有效至　{dateLabel(row.expiresAt)}</small>
      </div> : <label>{action === 'request' ? '来源站' : link ? '去向站' : '接收站'}
        <select value={peerId} onChange={e => { pickPeer(e.target.value); pickFile(''); chooseLocale('zh') }}>
          <option value="">{peers.length ? '请选择已公开的站点' : '暂无可选站点'}</option>
          {peers.map(p => <option key={p.id} value={p.id}>{siteLabel(p)}</option>)}
        </select>
      </label>}
      {action === 'request' && <>
        <label>资料编号<input value={code} maxLength={100} onChange={e => setCode(e.target.value)} /></label>
        <label>指定版次<input value={edition} maxLength={80} onChange={e => setEdition(e.target.value)} /></label>
        <label>使用位置<select value={locale} onChange={e => chooseLocale(e.target.value === 'en' ? 'en' : 'zh')}>
          <option value="zh">中文下载中心</option>{bilingual && <option value="en">英文下载中心</option>}
        </select></label>
      </>}
      {action === 'offer' && <>
        <label>本站核准原件与允许位置<select value={selection} onChange={e => pickFile(e.target.value)}>
          <option value="">{files.length ? '请选择原件和位置' : '暂无符合版次、语言和权限的原件'}</option>
          {files.map(f => <option key={fileKey(f)} value={fileKey(f)}>{f.title} · {f.code} · {f.edition} · {locationLabel(f.locale)} · #{f.id}</option>)}
        </select></label>
        {file && <div className={a.summary}>
          <strong>{file.title} · {file.code} · {file.edition}</strong>
          <small>{locationLabel(file.locale)}　{file.targets.join('、')}</small>
          <small>原件有效至　{dateLabel(file.expiresAt)}</small>
        </div>}
      </>}
      {!row && <label>{link ? '互链有效至（可不填）' : '许可有效至（本地时间）'}
        <input type="datetime-local" value={until} onChange={e => setUntil(e.target.value)} />
      </label>}
      {(!row || action === 'revoke') && <label>{link ? '去向说明' : action === 'revoke' ? '撤销原因' : '引用说明'}
        <input value={note} maxLength={300} onChange={e => setNote(e.target.value)} />
        {!link && <small>本说明由双方查看，请勿填写内部信息。</small>}
      </label>}
    </fieldset>
    <label className={a.switch}><input type="checkbox" checked={confirmed} disabled={locked}
      onChange={e => confirm(e.target.checked)} />已核对站点、范围及本次操作的影响</label>
    {message && <Notice tone="warning">{message}</Notice>}
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={cancel}>取消</button>
      {stale ? <button type="button" onClick={() => setExit(true)}>重新读取</button> :
        <button type="button" className={action === 'revoke' ? s.danger : s.primary}
          disabled={busy || !attempt && !valid} onClick={() => void send()}>
          {busy ? '正在处理…' : saved ? '重新读取结果' : attempt ? '原请求重试' : title}
        </button>}
    </div>
    {exit && <Dialog title="确认退出" close={() => setExit(false)}>
      <p>关闭将放弃尚未保存的输入。{(attempt || stale) && '记录可能已变化，将重新读取本站许可。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => setExit(false)}>继续核对</button>
        <button type="button" className={s.danger} onClick={attempt || stale ? reload : close}>放弃输入并关闭</button>
      </div>
    </Dialog>}
  </Dialog>
}
