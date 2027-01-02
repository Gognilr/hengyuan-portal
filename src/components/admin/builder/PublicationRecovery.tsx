'use client'

import React, { useEffect, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { StatusBadge } from '../ui/StatusBadge'
import type { BuilderAccess, PublicationReceipt, SiteContext } from './contracts'
import { language } from './contracts'
import type { PublicationAttempt } from './publication-journal'
import { api, isObject, publicationReceipt, targetKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'

const names = { first: '首次发布', page: '单页发布', appearance: '仅发布外观', navigation: '仅发布导航', footer:'仅发布页脚版权' }
type Row = BuilderAccess & {
  site: SiteContext
  entry: PublicationAttempt
  refresh: () => void
  open?: () => void
  retry?: () => void
  back?: () => void
}
type Phase = 'unknown' | 'pending' | 'missing' | 'failed' | 'unavailable'

/** A status query cannot issue or repeat a publication. Even after a server
 * rollback the editor must re-check the original selection and confirm again. */
export function PublicationRecovery(props: Row) {
  const { entry, site, session, refresh, open, retry, back } = props
  const { run, busy, denied } = useOperation(props)
  const journal = session.publications
  const volatile = !journal || journal.volatile(entry)
  const [expired, setExpired] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [receipt, setReceipt] = useState<PublicationReceipt>()
  const [phase, setPhase] = useState<Phase>('unknown')
  useLeaveWarning(volatile && !expired && !receipt)

  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, entry.expires - Date.now()))
    return () => clearTimeout(timer)
  }, [entry.expires])

  async function lookup() {
    if (busy || confirm || expired || receipt || entry.expires <= Date.now()) return
    setPhase('unknown')
    const reply = await run({ method: 'GET', path: api + '/requests/' + entry.requestId }, true, 15_000)
    if (!reply || entry.expires <= Date.now()) return
    const { status, body } = reply
    if (isObject(body)) {
      if (status === 404 && body.code === 'NOT_FOUND') return setPhase('missing')
      if (status === 200) {
        if (body.state === 'pending') return setPhase('pending')
        if (body.state === 'failed' && body.retryable === true) return setPhase('failed')
        if (body.state === 'ready') {
          const versions = Object.fromEntries(entry.objects.map(t => [targetKey(t), t.revision]))
          if (entry.confirmation) versions[entry.confirmation] = 1
          const result = publicationReceipt(reply, site.slug, entry.objects, versions,undefined,entry.changeId)
          if (result) {
            journal?.forget(entry)
            setReceipt(result)
            return
          }
        }
      }
    }
    setPhase('unavailable')
  }

  if (denied) return <NoAccess />
  if (receipt) return <div className={s.panel}>
    <Notice tone="success">{site.name} · 已确认发布{receipt.changeId && ' · 变更单 ' + receipt.changeId} · 事件 {receipt.eventId}</Notice>
    <p>{receipt.objects.map(t => (t.kind === 'page' ? '页面 ' : '站点 ') + t.id + ' · v' + t.revision).join('、')}</p>
    <div className={s.row}>
      <a href={receipt.visitorPath} target="_blank" rel="noreferrer">打开访客页面</a>
      <button type="button" onClick={refresh}><SymbolIcon name="refresh" />刷新工作台</button>
    </div>
  </div>
  if (expired) return <Notice tone="warning">本地跟踪时限已到，不代表发布失败。请先核对最新版本。
    <button type="button" onClick={refresh}>刷新工作台</button>
  </Notice>
  const resumable = phase === 'failed'
  return <section className={s.panel} aria-label={site.name + '待核对发布'}>
    <h3>{site.name} · {names[entry.scope]} <StatusBadge tone="warning">结果待核对</StatusBadge></h3>
    <small>{(entry.affected ?? entry.locales).map(language).join('、')} · {entry.objects.length} 个目标 · 请求编号 <code>{entry.requestId}</code></small>
    <small>跟踪至北京时间 {new Date(entry.expires).toLocaleString('zh-CN', { timeZone:'Asia/Shanghai',hour12:false })}。查询不会重新发布。</small>
    {volatile && <Notice tone="warning">浏览器暂时不能保存编号。请先记下编号，刷新或关闭此页可能丢失跟踪。</Notice>}
    {phase === 'pending' && <Notice>服务器仍在处理。请稍后查询，不要重新提交。</Notice>}
    {phase === 'missing' && <Notice tone="warning">暂未查到记录，不能据此判断是否发布。请先核对站点和当前版本。</Notice>}
    {phase === 'failed' && <Notice tone="warning">原请求未完成。只能用原编号和相同范围重新检查后续办。</Notice>}
    {phase === 'unavailable' && <Notice tone="danger">无法核实这次发布的完整回执，未重新提交。请稍后再查。</Notice>}
    {resumable && !retry && !open && <p>当前范围、站点状态或版本和原请求不同，不能在这里续办。</p>}
    <div className={s.row}>
      {back && <button type="button" onClick={back} disabled={busy}>返回编辑</button>}
      <button type="button" onClick={() => void lookup()} disabled={busy}>
        <SymbolIcon name="search" />{busy ? '正在查询…' : '查询原请求'}</button>
      {open && phase !== 'pending' && <button type="button" onClick={open} disabled={busy}>打开原发布范围</button>}
      {retry && resumable && <button type="button" onClick={retry} disabled={busy}>重新核对并续办</button>}
      {(resumable || phase === 'missing' || phase === 'unavailable') && <button type="button" onClick={() => setConfirm(true)}
        disabled={busy}>已另行核对，结束跟踪</button>}
    </div>
    {confirm && <Dialog title="结束本地跟踪？" close={() => setConfirm(false)}>
      <p>只移除此处的请求编号，不会取消服务器上的发布。若实际结果尚不明确，请保留编号。</p>
      <div className={s.row}>
        <button type="button" onClick={() => setConfirm(false)}>继续跟踪</button>
        <button type="button" className={s.primary} onClick={() => { journal?.forget(entry); refresh() }}>已核对，移除本地编号</button>
      </div>
    </Dialog>}
  </section>
}

export function PublicationInbox(props: BuilderAccess & {
  sites: SiteContext[]; refresh: () => void; open: (entry: PublicationAttempt) => void
}) {
  // First publication changes the target site's status. Reconciliation must
  // still be reachable even when a second "first publish" is no longer legal.
  const [entries] = useState(() => props.session.publications?.list() ?? [])
  return <>{entries.map(entry => {
    const site = props.sites.find(s => s.id === entry.siteId)
    if (!site) return null
    const editable = entry.scope === 'first' ? site.state === 'staging' && !site.published :
      site.state === 'active' && site.published
    return <PublicationRecovery session={props.session} request={props.request} key={entry.requestId}
      entry={entry} site={site} refresh={props.refresh} open={editable ? () => props.open(entry) : undefined} />
  })}</>
}
