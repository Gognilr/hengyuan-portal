'use client'

import React, { useEffect, useState } from 'react'
import { actionLabels, noticeLabels, stateLabels, type DeskCommand, type DeskDetail } from '../../../lib/intake/desk-contract'
import type { BuilderAccess, BuilderReply } from './contracts'
import { failure, isObject, requestKey } from './transport'
import { Notice, useLeaveWarning, useOperation } from './ui'
import a from './management.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {
  row:DeskDetail
  path:string
  update:(reply:BuilderReply,message:string)=>boolean
  reload:(message:string)=>void
  setBusy:(busy:boolean)=>void
}
const date = (value:string) => new Date(value).toLocaleString('zh-CN',{hour12:false})
const actions = ['working','awaiting','transfer','assign','resolved','approve','reject'] as const

function Attachment({path,row,reload}:Pick<Props,'path'|'row'|'reload'>) {
  const ticket = row.attachment
  const [expired,setExpired] = useState(false)
  useEffect(() => {
    if (!ticket) return
    const timer = setTimeout(() => setExpired(true),Math.max(0,ticket.expires-Date.now()))
    return () => clearTimeout(timer)
  },[ticket])
  if (!ticket) return null
  const params = new URLSearchParams({expires:String(ticket.expires),token:ticket.token})
  return expired ? <button type="button" onClick={() => reload('已重新核对附件权限。')}>附件链接已失效，重新读取</button>
    : <a href={path+'file-'+row.id+'?'+params} download referrerPolicy="no-referrer">下载私有附件（1 分钟内有效）</a>
}

function Timeline({row}:{row:DeskDetail}) {
  return <section className={s.stack}>
    <h3>办理记录</h3>
    {row.first && row.firstAt && <small>首次领取　经办人 #{row.first}　{date(row.firstAt)}</small>}
    {row.internal && <p style={{whiteSpace:'pre-wrap'}}>历史内注　{row.internal}</p>}
    {!!row.history.length && <ol className={a.changes}>{row.history.map((entry,i) =>
      <li key={i}>
        <strong>{entry.action === 'handover' ? '岗位交接' : actionLabels[entry.action]}
          {entry.to != null && (entry.to ? '　经办人 #'+entry.to : '　等待重新分配')}</strong>
        <small>{date(entry.at)}　操作人 #{entry.actor}{entry.from ? '　原经办人 #'+entry.from : ''}</small>
        {entry.note && <span>{entry.note}</span>}
      </li>)}</ol>}
    {!row.first && !row.internal && !row.history.length && <small>暂无办理记录。</small>}
  </section>
}

export function IntakeDeskDetail(props:Props) {
  const {row,path,reload,update,setBusy} = props
  const operation = useOperation(props)
  const [next,choose] = useState<typeof actions[number]>('working')
  const [note,setNote] = useState('')
  const [reply,setReply] = useState(row.reply ?? '')
  const [publish,setPublish] = useState(false)
  const [target,setTarget] = useState('')
  const [error,setError] = useState('')
  const [pending,remember] = useState<DeskCommand>()
  const supplier = row.queue === 'supplier'
  const allowReply = row.query && !supplier
  const legacyCollection = supplier ? 'suppliers' : row.queue === 'form' ? 'form-submissions' : 'inquiries'
  const choices = actions.filter(action => {
    if (action === 'assign') return row.assign
    if (action === 'transfer') return row.queue !== 'form'
    if (action === 'resolved') return !supplier
    if (action === 'approve' || action === 'reject') return supplier
    return true
  })
  const transfer = next === 'assign'
  const dirty = !!(note.trim() || target || publish)
  const locked = operation.busy || !!pending
  useLeaveWarning(dirty || !!pending)

  async function send(command:DeskCommand) {
    if (operation.busy) return
    setError('');setBusy(true)
    try {
      const response = await operation.run({method:'POST',path:path+row.id,body:command},true,20000)
      if (!response) return
      if (response.status === 404) return reload('')
      if (response.status === 409 && isObject(response.body) && response.body.code === 'STALE') {
        reload('其他经办人已更新来件或接收者授权已变化。请核对当前状态。')
        return
      }
      const success = command.action === 'retry' ? '已重新核对通知结果。' : '已记录本次'+actionLabels[command.action]+'。'
      if (update(response,success)) return
      if (!response.status || response.status === 200 || response.status>=500) {
        remember(command)
        setError('尚未确认办理结果，请使用原请求重试。')
      } else setError(failure(response))
    } finally { setBusy(false) }
  }
  function quick(action:'claim'|'retry') {
    void send({requestId:requestKey(),revision:row.revision,action})
  }
  function handle(event:React.FormEvent) {
    event.preventDefault()
    if (locked || !choices.includes(next) || !note.trim() || (transfer && !target)) return
    void send({requestId:requestKey(),revision:row.revision,action:next,note:note.trim(),
      ...(transfer ? {to:Number(target)} : allowReply && publish ? {reply:reply.trim()} : {})})
  }

  return <div className={a.layout} style={{overflowWrap:'anywhere'}}>
    <section className={s.stack}>
      <h3>{row.subject}　{stateLabels[row.state]}</h3>
      <div className={a.summary}><strong>回执编号</strong>{row.receipt}
        <p>收到时间　{date(row.createdAt)}</p>
        {row.expiresAt && <p>保留至　{date(row.expiresAt)}</p>}
      </div>
      <dl className={a.fields}>{row.fields.map(({label,value},index) =>
        <div className={value.length>50 ? a.full : undefined} key={index}>
          <dt><small>{label}</small></dt><dd style={{whiteSpace:'pre-wrap'}}>{value}</dd>
        </div>)}</dl>
      {!dirty && !locked && <Attachment {...props}/>}
      <Timeline row={row}/>
    </section>
    <aside className={s.stack}>
      <h3>办理进度</h3>
      <p>{row.mine ? '当前由我经办' : row.owner ? '当前经办人 #'+row.owner : stateLabels[row.state]}</p>
      {row.claim && <button type="button" className={s.primary} disabled={locked} onClick={() => quick('claim')}>领取</button>}
      {row.legacyProcessing ? <a href={'/admin/collections/'+legacyCollection+'/'+row.id}>
        在原后台办理此历史{row.queue === 'form' ? '表单' : '来件'}</a> :
        !row.claim && !row.owner && (row.state === 'new' || row.state === 'transfer') &&
          <small>当前仅可查看。领取此件需要本站对应的领取授权。</small>}
      {row.process && <form autoComplete="off" className={s.stack} onSubmit={handle}>
        <fieldset className={s.stack} disabled={locked}>
          <label>本次办理
            <select value={next} onChange={event => {
              choose(event.target.value as typeof next);setPublish(false);setTarget('')
            }}>{choices.map(action =>
              <option key={action} value={action}>{actionLabels[action]}</option>)}</select>
          </label>
          {transfer && <label>接收人
            <select required value={target} onChange={event => setTarget(event.target.value)}>
              <option value="">{row.candidates.length ? '选择本站经办人' : '没有可接收的经办人'}</option>
              {row.candidates.map(person => <option key={person.id} value={person.id}>{person.name} #{person.id}</option>)}
            </select>
          </label>}
          <label>内部记录（仅经办人员可见）
            <textarea required maxLength={2000} value={note} onChange={event => setNote(event.target.value)}/>
          </label>
          {allowReply && !transfer && <>
            <label className={a.switch}><input type="checkbox" checked={publish}
              onChange={event => setPublish(event.target.checked)}/>更新访客可见答复</label>
            {publish && <label>对外答复（留空撤下原答复）
              <textarea maxLength={600} value={reply} onChange={event => setReply(event.target.value)}/>
            </label>}
          </>}
          <button type="submit" className={s.primary} disabled={!note.trim() || (transfer && !target)}>
            {next === 'working' ? '记录跟进' : '确认'+actionLabels[next]}
          </button>
        </fieldset>
      </form>}
      {allowReply ? <div className={a.summary}><strong>当前对外答复</strong>{row.reply || '尚未填写'}</div>
        : row.query ? <small>访客只能查询固定的进度提示，审核备注不公开。</small>
        : <small>该渠道未开放回执查询。</small>}
      <h3>站内通知</h3>
      <p>{row.reminder ? '发给我的提醒' : noticeLabels[row.notification]}</p>
      {row.notification !== 'legacy' && <small>已尝试 {row.attempts} 次
        {row.notifiedAt && '　最近一次 '+date(row.notifiedAt)}</small>}
      {!!row.attemptsLog.length && <details><summary>通知记录</summary>
        <ol className={a.changes}>{row.attemptsLog.map(entry => <li key={entry.attempt}>
          {date(entry.at)}　{entry.outcome === 'sent' ? '已送达' : '未送达'}</li>)}</ol>
      </details>}
      {row.retry && <button type="button" disabled={locked || dirty} onClick={() => quick('retry')}>重试通知</button>}
      {error && <Notice tone="warning">{error}</Notice>}
      {pending && <button type="button" disabled={operation.busy} onClick={() => void send(pending)}>原请求重试</button>}
    </aside>
  </div>
}
