'use client'

import React, { useState } from 'react'
import { Building2, Save, ShieldCheck } from 'lucide-react'
import { channelTitles, type ChannelChange, type ChannelReview } from '../../../lib/builder/channels-contract'
import type { BuilderAccess, BuilderRequest, Issue, SiteContext } from './contracts'
import { ChannelEditors } from './ChannelEditors'
import { channelDiff, validChannelReview } from './channel-view'
import { same } from './merge'
import { api, failure, isObject, issuesOf, numericId, requestKey, savedRevision } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type Props = BuilderAccess & {
  site: SiteContext; initial: ChannelReview; onBack: () => void; backLabel: string; onReload: () => void
  focusId?: string
}
const actions = {
  submit:'保存并送核', toggle:'更改本站展示设置', discard:'撤销待发布草稿',
  restore:'恢复上一个公开版本到草稿', publish:'核准并发布',
}
type Action = keyof typeof actions
type Attempt = { command: BuilderRequest; action: Action }

function Impact({ view,restore = false }: { view:ChannelReview; restore?:boolean }) {
  const next = restore && view.previous ? view.previous : view.draft
  const rows = channelDiff(view,view.live,next)
  const footer = rows.some(row => row.footer)
  return <>
    {footer && <p>全站页脚由首页、列表、详情和使用同一页脚的错误页共用。{view.bilingual ? '中文、英文按各自记录显示。' : '当前展示中文。'}</p>}
    {rows.length > 0 && <ul className={a.changes}>{rows.map(row => <li key={row.key}>
      <strong>{row.label}</strong>
      {row.before && <del>{row.before}</del>}
      <span>{row.after || '撤下'}</span>
    </li>)}</ul>}
  </>
}

function Selection({ change,view }: { change:ChannelChange; view:ChannelReview }) {
  if (change.type === 'links') return <Impact view={{ ...view, live:view.draft,draft:{ ...view.draft,groups:change.groups } }} />
  const row = view.draft.accounts.find(item => item.id === change.id)
  const label = (key:string) => view.positions.find(position => position.id === key)?.label ?? '已失效的位置 ' + key
  const kept = row?.positions.filter(p => !change.positions.includes(p)) ?? []
  return <>
    <strong>{change.type === 'remove' ? '撤下 ' + row?.name : change.data.name}</strong>
    <p>本次{change.type === 'remove' ? '撤下' : '更新'}　{change.positions.map(label).join('、') || '尚未选择'}</p>
    {!!kept.length && <p>继续使用原版本　{kept.map(label).join('、')}</p>}
    {change.type === 'account' && <p>{change.data.mediaId
      ? '原码 #' + change.data.mediaId + ' · 版本 ' + change.data.mediaRevision : '不展示码图'}　
      {change.data.accountApproved ? '允许复制已核准账号' : '不展示账号文字'}</p>}
    <small>其他账号和其他网站保持不变。</small>
  </>
}

export function ChannelManagement(props: Props) {
  const { site,initial,onBack,onReload,backLabel } = props
  const [view,setView] = useState(initial)
  const [change,setChange] = useState<ChannelChange | null>(null)
  const [confirm,setConfirm] = useState<Action | 'leave' | 'reload'>()
  const [attempt,setAttempt] = useState<Attempt>()
  const [issues,setIssues] = useState<Issue[]>([])
  const [message,setMessage] = useState('')
  const [receipt,setReceipt] = useState('')
  const [waiting,setWaiting] = useState(false)
  const [stale,setStale] = useState(false)
  const { busy,denied,run } = useOperation(props)
  const locked = busy || waiting || stale || !!attempt
  const { permissions,kind,draft,live,pending,previous } = view
  const name = channelTitles[kind]
  const path = api + '/sites/' + site.id + '/channels/' + kind
  const active = draft.enabled
  const title = { ...actions, toggle:active ? '关闭本站' + name : '启用本站' + name,
    leave:'返回' + backLabel, reload:'重新读取' }
  const canSubmit = permissions.edit && !!change && (change.type === 'links' || change.positions.length > 0)
  const canDiscard = pending && permissions.edit && (permissions.configure || draft.enabled === live.enabled)
  const canRestore = previous && permissions.restore && (permissions.configure || previous.enabled === live.enabled)
  useLeaveWarning(!denied && !!(change || attempt))
  if (denied || site.id !== view.siteId || !site.permissions[kind]) return <NoAccess />

  async function commit(action:Action) {
    if (busy || waiting || stale) return
    const write: Attempt = attempt ?? { action,command:{ method:'POST',path,body:{
      requestId:requestKey(),baseRevision:view.revision,basis:view.basis,operation:action,
      ...(action === 'toggle' && { enabled:!active }), ...(action === 'submit' && { change }),
    } } }
    setAttempt(write)
    setWaiting(true)
    setReceipt('')
    setMessage('')
    setIssues([])
    try {
      const reply = await run(write.command,false,20000)
      if (!reply) return
      setConfirm(undefined)
      const revision = savedRevision(reply,view.revision)
      if (revision !== view.revision + 1 || !isObject(reply.body) || !numericId(reply.body.eventId)) {
        if (reply.status >= 400 && reply.status < 500) setAttempt(undefined)
        if (reply.status === 409) setStale(true)
        setIssues(issuesOf(reply.body) ?? [])
        setMessage(failure(reply.status ? reply : undefined))
        return
      }
      const fresh = await run({ method:'GET',path },true,15000)
      if (!fresh) return
      setAttempt(undefined)
      if (fresh.status === 404 && action === 'publish' && !active) { onBack(); return }
      if (fresh.status !== 200 || !validChannelReview(fresh.body,site.id,kind) || fresh.body.revision !== revision ||
          !same(fresh.body.live,action === 'publish' ? draft : live) ||
          ((action === 'publish' || action === 'discard') && fresh.body.pending) ||
          (action === 'restore' && !same(fresh.body.draft,previous))) {
        setStale(true)
        setMessage('请求已返回版本 ' + revision + '，最新内容尚未确认。请保留输入后重新读取。')
        return
      }
      setChange(null)
      setView(fresh.body)
      setReceipt((action === 'publish' ? '已核准并发布' : action === 'discard' ? '已撤销草稿，公开内容不变' :
        fresh.body.pending ? '已保存待核草稿，公开内容不变' : '与公开版本一致，已取消待核变更') +
        ' · v' + revision + ' · 回执 ' + reply.body.eventId)
    } finally { setWaiting(false) }
  }

  return <section className={s.studio + ' ' + a.shell} aria-label={name}>
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　内容运营</small><h1>{name}</h1></div>
        <div className={s.row}>
          <button type="button" disabled={waiting} onClick={() => change || attempt ? setConfirm('leave') : onBack()}>
            <Building2 size={17} />{backLabel}</button>
          {permissions.edit && active && <button type="button" className={s.primary} disabled={locked || !canSubmit}
            onClick={() => setConfirm('submit')}><Save size={17} />{actions.submit}</button>}
        </div>
      </div>
      <div className={s.split}>
        <div className={s.row}>
          <strong>{live.enabled ? '已启用' : '未启用'}</strong><small>v{view.revision} · {pending ? '草稿待核' : '无待发布变更'}</small>
          {permissions.configure && <button type="button" disabled={locked || !!change}
            onClick={() => setConfirm('toggle')}>{title.toggle}</button>}
        </div>
        <span className={a.scope}><ShieldCheck size={16} />仅限{site.name}</span>
      </div>
      {receipt && <Notice tone="success">{receipt}</Notice>}
      {message && <Notice tone="warning">{message}</Notice>}
      <IssueList issues={issues} />
      {(attempt || stale) && <div className={s.row}>
        {attempt && <button type="button" disabled={waiting} onClick={() => void commit(attempt.action)}>原编号重试</button>}
        <button type="button" disabled={waiting} onClick={() => setConfirm('reload')}>重新读取</button>
      </div>}
      {active ? <ChannelEditors {...props} key={kind + view.revision} view={view} locked={locked} onChange={setChange} /> :
        <Notice>{pending ? '发布后将收起本站对应区域，已保存的资料会保留。' : '此展示位置尚未启用。启用后可以编辑，核准发布后访客才可见。'}</Notice>}
      <section className={a.panel}>
        <header className={a.head}><h2>发布影响</h2>
          {view.approved && <small>最近核准　账号 #{view.approved.actor} · {new Date(view.approved.at).toLocaleString('zh-CN')}</small>}
        </header>
        <div className={a.body}>
          {view.submitted && <small>送核　账号 #{view.submitted.actor} · {new Date(view.submitted.at).toLocaleString('zh-CN')}</small>}
          {pending ? <Impact view={view} /> : <small>没有待发布的变更。</small>}
          {!!view.warnings.length && <Notice tone="warning">{view.warnings.join(' ')}</Notice>}
          {!!view.blockers.length && <Notice tone="warning">{view.blockers.join(' ')}</Notice>}
          <div className={s.row}>
            {canDiscard && <button type="button" disabled={locked || !!change} onClick={() => setConfirm('discard')}>{actions.discard}</button>}
            {canRestore && !pending && <button type="button" disabled={locked || !!change || !!view.restoreIssues.length}
              onClick={() => setConfirm('restore')}>{actions.restore}</button>}
            {pending && permissions.publish && <button type="button" className={s.primary}
              disabled={locked || !!change || !!view.blockers.length} onClick={() => setConfirm('publish')}>{actions.publish}</button>}
          </div>
          {canRestore && !pending && !!view.restoreIssues.length && <small>上一版暂不能恢复。{view.restoreIssues.join(' ')}</small>}
          {pending && !permissions.publish && <small>请由本站发布负责人核准。</small>}
        </div>
      </section>
      {confirm && <Dialog title={title[confirm]} busy={waiting} close={() => setConfirm(undefined)}>
        <strong>{site.name} · {name} · v{view.revision}</strong>
        {confirm === 'submit' && change && <Selection change={change} view={view} />}
        {(confirm === 'publish' || confirm === 'restore' || confirm === 'discard') && <Impact view={view} restore={confirm === 'restore'} />}
        {confirm === 'publish' ? <p>已核对以上变更、公开范围和有效期。确认后访客将看到核准内容。</p> :
          confirm === 'leave' || confirm === 'reload' ? <p>将放弃未保存的输入。结果未确认的请求可能已经完成，请以重新读取的版本为准。</p> :
          confirm === 'discard' ? <p>撤销本栏全部待核变更，保留当前公开版本。</p> :
          <p>只更改本站本栏草稿，核准发布前不影响访客。</p>}
        <div className={s.row}>
          <button type="button" disabled={waiting} onClick={() => setConfirm(undefined)}>取消</button>
          <button type="button" className={s.primary} disabled={waiting} onClick={() => {
            if (confirm === 'leave') onBack()
            else if (confirm === 'reload') onReload()
            else void commit(confirm)
          }}>{waiting ? '正在处理…' : title[confirm]}</button>
        </div>
      </Dialog>}
    </div>
  </section>
}
