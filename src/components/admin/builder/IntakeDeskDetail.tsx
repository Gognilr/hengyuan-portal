'use client'

import React, { useEffect, useId, useState } from 'react'
import { actionLabels, noticeLabels, stateLabels, type DeskCommand, type DeskDetail } from '../../../lib/intake/desk-contract'
import { RecoveryBanner } from '../ui/RecoveryBanner'
import type { BuilderAccess, BuilderReply } from './contracts'
import { CaseFields, CaseHeading, caseTime, useCaseLock } from './IntakeWorkspace'
import { failure, isObject, requestKey } from './transport'
import { Dialog, Notice, useLeaveWarning, useOperation } from './ui'
import c from './intake-desk.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {
  row:DeskDetail
  path:string
  notice:string
  update:(reply:BuilderReply,message:string)=>boolean
  reload:(message:string)=>void
  onLock:(locked:boolean)=>void
}
const actions = ['working','assign','resolved','awaiting','transfer','approve','reject'] as const
const labels = {...actionLabels, working:'记录跟进', assign:'转交经办'}
const statusLabels = {...stateLabels, claimed:'处理中', working:'处理中'}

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
  return <section className={c.timeline} aria-label="办理记录">
    <h3>办理记录</h3>
    <ol>
      {row.history.slice().reverse().map((entry,i) => <li key={i}>
        <time dateTime={entry.at}>{caseTime(entry.at)}</time>
        <span>{entry.action === 'handover' ? '岗位交接' : actionLabels[entry.action]} · 操作人 #{entry.actor}
          {entry.from ? ' · 原经办人 #'+entry.from : ''}
          {entry.to != null && (entry.to ? ' · 接收人 #'+entry.to : ' · 等待重新分配')}
          {entry.note && <span className={c.note}>{entry.note}</span>}
        </span>
      </li>)}
      {row.first && row.firstAt && <li><time dateTime={row.firstAt}>{caseTime(row.firstAt)}</time>
        <span>首次领取 · 经办人 #{row.first}</span></li>}
      <li><time dateTime={row.createdAt}>{caseTime(row.createdAt)}</time>
        <span>收到来件 · {row.reminder ? '发给我的提醒' : noticeLabels[row.notification]}</span></li>
    </ol>
    {row.internal && <p className={c.note}>历史内注　{row.internal}</p>}
    {row.notification !== 'legacy' && <details>
      <summary>站内通知 · 已尝试 {row.attempts} 次{row.notifiedAt && ' · 最近一次 '+caseTime(row.notifiedAt)}</summary>
      <ol>{row.attemptsLog.map(entry => <li key={entry.attempt}>
        <time dateTime={entry.at}>{caseTime(entry.at)}</time><span>{entry.outcome === 'sent' ? '已送达' : '未送达'}</span>
      </li>)}</ol>
    </details>}
  </section>
}

export function IntakeDeskDetail(props:Props) {
  const {row,path,reload,update,notice,onLock} = props
  const operation = useOperation(props)
  const formId = useId()
  const [next,choose] = useState<typeof actions[number]>('working')
  const [note,setNote] = useState('')
  const [reply,setReply] = useState(row.reply ?? '')
  const [publish,setPublish] = useState(false)
  const [target,setTarget] = useState('')
  const [error,setError] = useState('')
  const [pending,remember] = useState<{command:DeskCommand;kind:'timeout'|'server-error'}>()
  const [discard,setDiscard] = useState(false)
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
  const dirty = !!(note || target || publish || reply !== (row.reply ?? ''))
  const locked = operation.busy || !!pending
  const processing = row.process && row.mine && !row.claim &&
    (row.state === 'claimed' || row.state === 'working' || row.state === 'awaiting' || row.state === 'transfer')
  const ready = processing && !locked && choices.includes(next) && !!note.trim() && (!transfer || !!target)
  useLeaveWarning(dirty || !!pending)
  useCaseLock(dirty || locked,onLock)

  async function send(command:DeskCommand) {
    if (operation.busy) return
    setError('')
    const response = await operation.run({method:'POST',path:path+row.id,body:command},true,20000)
    if (!response) return
    if (response.status === 404) return reload('')
    if (response.status === 409 && isObject(response.body) && response.body.code === 'STALE') {
      reload('其他经办人已更新来件或接收者授权已变化。请核对当前状态。')
      return
    }
    const success = command.action === 'retry' ? '已重新核对通知结果。'
      : command.action === 'claim' ? '已领取此来件。' : '已记录本次'+actionLabels[command.action]+'。'
    if (update(response,success)) return
    if (!response.status || response.status === 200 || response.status>=500) {
      remember({command, kind:response.status ? 'server-error' : 'timeout'})
    } else {
      remember(undefined)
      setError(failure(response))
    }
  }
  function quick(action:'claim'|'retry') {
    if (locked || dirty || !row[action]) return
    void send({requestId:requestKey(),revision:row.revision,action})
  }
  function handle(event:React.FormEvent) {
    event.preventDefault()
    if (!ready) return
    void send({requestId:requestKey(),revision:row.revision,action:next,note:note.trim(),
      ...(transfer ? {to:Number(target)} : allowReply && publish ? {reply:reply.trim()} : {})})
  }

  return <>
    <div className={c.scroll}>
      <CaseHeading receipt={row.receipt} status={statusLabels[row.state]} expiresAt={row.expiresAt}/>
      {notice && <p className={c.message} role="status">{notice}</p>}
      {(row.claim || row.retry || row.legacyProcessing || row.attachment || row.owner) && <div className={c.row}>
        {row.claim && <button type="button" className={c.primary} disabled={locked}
          onClick={() => quick('claim')}>领取此来件</button>}
        {row.retry && <button type="button" className={c.button} disabled={locked || dirty}
          onClick={() => quick('retry')}>重试站内通知</button>}
        {row.legacyProcessing && <a href={'/admin/collections/'+legacyCollection+'/'+row.id}>
          在原后台办理此历史{row.queue === 'form' ? '表单' : '来件'}</a>}
        {!dirty && !locked && <Attachment {...props}/>}
        {row.owner && <small>{row.mine ? '当前由我经办' : '当前经办人 #'+row.owner}</small>}
      </div>}
      <CaseFields fields={row.fields}/>
      {row.claim ? <p className={c.hint}>请先点击上方「领取此来件」，领取后即可记录跟进{allowReply && '或对外答复'}。</p>
        : !row.legacyProcessing && !row.owner && (row.state === 'new' || row.state === 'transfer') &&
          <p className={c.hint}>当前仅可查看。领取此件需要本站对应的领取授权。</p>}
      {processing && <form id={formId} autoComplete="off" className={c.handle} onSubmit={handle}>
        <fieldset disabled={locked}>
          <legend>本次办理</legend>
          <div className={c.radios}>{choices.map(action => <label key={action}>
            <input type="radio" name="action" value={action} checked={next === action} onChange={() => {
              choose(action);setPublish(false);setTarget('')
            }}/>{labels[action]}
          </label>)}</div>
          {transfer && <label>接收人
            <select required value={target} onChange={event => setTarget(event.target.value)}>
              <option value="">{row.candidates.length ? '选择本站经办人' : '没有可接收的经办人'}</option>
              {row.candidates.map(person => <option key={person.id} value={person.id}>{person.name} #{person.id}</option>)}
            </select>
          </label>}
          <textarea aria-label="内部记录（仅经办人员可见）" placeholder="内部办理记录（仅经办人员可见）"
            required rows={2} maxLength={2000} value={note} onChange={event => setNote(event.target.value)}/>
          {allowReply && !transfer && <>
            <label className={c.check}><input type="checkbox" checked={publish}
              onChange={event => setPublish(event.target.checked)}/>同步更新访客可见答复</label>
            {publish && <label>对外答复（留空撤下原答复）
              <textarea maxLength={600} rows={3} value={reply} onChange={event => setReply(event.target.value)}/>
            </label>}
          </>}
        </fieldset>
      </form>}
      {allowReply ? row.reply && <p className={c.note}>当前对外答复　{row.reply}</p>
        : <small>{row.query ? '访客只能查询固定的进度提示，审核备注不公开。' : '该渠道未开放回执查询。'}</small>}
      <Timeline row={row}/>
    </div>
    {(processing || error || pending) && <div className={c.bottom}>
      {error && <Notice tone="warning">{error}</Notice>}
      {pending && !operation.busy && <div className={c.row}>
        <RecoveryBanner kind={pending.kind} requestId={pending.command.requestId}
          retry={() => void send(pending.command)}/>
        <button type="button" className={c.button} onClick={() => setDiscard(true)}>核对最新状态</button>
      </div>}
      {processing && <div className={c.submit}>
        {dirty && !locked && <button type="button" className={c.button} onClick={() => setDiscard(true)}>放弃本次输入</button>}
        <button type="submit" form={formId} className={c.primary} disabled={!ready}>
          {transfer ? '确认转交' : '确认'+labels[next]}
        </button>
      </div>}
    </div>}
    {discard && <div className={s.studio}><Dialog title={pending ? '核对最新状态' : '放弃本次输入'} close={() => setDiscard(false)}>
      <p>{pending ? '上次提交结果尚未确认。重新读取会清除本次输入和重试编号，请先核对办理记录。此操作不会重复提交。'
        : '尚未提交的办理记录与答复将被清除。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => setDiscard(false)}>取消</button>
        <button type="button" className={s.danger} onClick={() => {
          if (pending) return reload('已重新读取来件，请核对上次提交是否生效。')
          choose('working');setReply(row.reply ?? '');setNote('');setTarget('');setPublish(false);setDiscard(false)
        }}>{pending ? '确认重新读取' : '确认放弃'}</button>
      </div>
    </Dialog></div>}
  </>
}
