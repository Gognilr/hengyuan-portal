'use client'

import React, { useId, useState } from 'react'
import { protectedActions, type ProtectedAction, type ProtectedDetail } from '../../../lib/intake/protected-contract'
import {
  states, titles, useProtectedRead, useProtectedWrite, useRetention, validDetail, type ProtectedScope,
} from './protected-view'
import { Dialog, Notice, useLeaveWarning } from './ui'
import a from './management.module.css'
import { CaseFields, CaseHeading, caseTime, useCaseLock } from './IntakeWorkspace'
import c from './intake-desk.module.css'
import s from './studio.module.css'

type Props = {
  scope:ProtectedScope; id:number; close:(message?:string)=>void
  onLock:(locked:boolean)=>void; changed:(action:ProtectedAction)=>void
}

function Attachment({row,path,reload}:{row:ProtectedDetail;path:string;reload:()=>void}) {
  const ticket = row.attachment
  const [expired,setExpired] = useState(false)
  useRetention(expired ? Infinity : ticket?.expires ?? Infinity,() => setExpired(true))
  if (!ticket) return null
  if (expired || ticket.expires <= Date.now()) {
    return <button type="button" onClick={reload}>附件链接已失效，重新核对权限</button>
  }
  const params = new URLSearchParams({expires:String(ticket.expires),token:ticket.token})
  return <a href={path+'file-'+row.id+'?'+params} download referrerPolicy="no-referrer">下载专用附件</a>
}

function Record({row}:{row:ProtectedDetail}) {
  return <>
    <CaseFields fields={row.fields}/>
    {row.internal && <p className={c.note}>内部记录　{row.internal}</p>}
    {row.queue === 'complaint' && row.proposed && <p className={c.note}>待复核答复 · 尚未公开　{row.proposed}</p>}
    {row.queue === 'complaint' && row.reply && <p className={c.note}>访客可见答复　{row.reply}</p>}
  </>
}

export function ProtectedCase({scope,id,close,onLock,changed}:Props) {
  const {data:row,failed,reload} = useProtectedRead(scope,id,validDetail)
  const {send,busy,pending,error} = useProtectedWrite(scope,id)
  const formId = useId()
  const [choice,choose] = useState<ProtectedAction|''>('')
  const [text,setText] = useState('')
  const [target,setTarget] = useState('')
  const [confirm,setConfirm] = useState<'discard'|'commit'>()
  const [notice,setNotice] = useState('')
  const dirty = !!(text || target || pending)
  const locked = busy || pending
  // Restriction of a misdirected item must remain possible even before a first claim.
  const options = row && row.state !== 'new' ? row.actions.filter(key => key !== 'claim' && key !== 'seal') : []
  const action = choice === 'seal' && !confirm && !locked ? options[0] || '' : choice || options[0] || ''
  const recipient = row?.candidates.find(person => String(person.id) === target)
  const requiresText = action === 'note' || action === 'propose'
  const allowed = !!(row && action && row.actions.includes(action) && (!requiresText || text.trim()) &&
    (action !== 'assign' || recipient) && (action !== 'approve' || row.proposed))
  useLeaveWarning(dirty)
  useCaseLock(dirty || busy || !!confirm,onLock)
  useRetention(row?.expiresAt ? Date.parse(row.expiresAt) : Infinity,() => close('该来件的保留期限已到。'))

  async function commit(next:ProtectedAction|''=action) {
    if (!row || !next || !row.actions.includes(next) || busy || (next !== 'claim' && !allowed)) return
    choose(next)
    const result = await send({
      revision:row.revision,action:next,
      ...(next === 'assign' && {to:recipient?.id}),
      ...(next === 'note' && {note:text.trim()}),
      ...(next === 'propose' && {reply:text.trim()}),
    })
    setConfirm(undefined)
    if (result === 'blocked') return close('已拦截转交，原件仍在本通道。请重新核对接收人资格。')
    if (result === 'changed') return close('来件版本或请求有冲突，请核对最新来件。')
    if (result !== 'saved') return
    if (next === 'seal') return close('已限制访问，原件保留在本通道。')
    if (next === 'assign') return close('已在本通道转交。')
    if (next === 'approve' || next === 'resolve') return close('已办结。')
    choose('');setText('');setTarget('');setNotice('已'+protectedActions[next]+'。')
    changed(next)
    reload()
  }
  function cancelConfirm() {
    if (action === 'seal' && !pending) choose('')
    setConfirm(undefined)
  }
  if (failed) return <Notice tone="warning">暂时无法读取详情。<button type="button" onClick={reload}>重新读取</button></Notice>
  if (!row) return <p role="status" className={c.empty}>正在读取…</p>
  return <>
    <div className={c.scroll}>
      <CaseHeading receipt={row.receipt} status={row.state === 'working' ? '处理中' : states[row.state]}
        expiresAt={row.expiresAt}/>
      {notice && <p className={c.message} role="status">{notice}</p>}
      <div className={c.row}>
        {row.actions.includes('claim') && <button type="button" className={c.primary} disabled={locked || dirty}
          onClick={() => void commit('claim')}>领取此来件</button>}
        {row.actions.includes('seal') && <button type="button" className={c.button} disabled={locked || dirty}
          onClick={() => {choose('seal');setConfirm('commit')}}>误投封存</button>}
        {!dirty && !locked && <Attachment row={row} path={scope.path} reload={reload}/>}
        {row.owner && <small>{row.mine ? '当前由我经办' : '当前经办人 #'+row.owner}</small>}
      </div>
      <Record row={row}/>
      {row.actions.includes('claim') && <p className={c.hint}>请先点击上方「领取此来件」，领取后即可记录核实情况。</p>}
      {options.length > 0 && action !== 'seal' && <form id={formId} className={c.handle} autoComplete="off" onSubmit={event => {
        event.preventDefault()
        if (locked || !allowed) return
        if (action === 'note') void commit()
        else setConfirm('commit')
      }}>
        <fieldset disabled={locked}>
          <legend>{row.state === 'sealed' ? '封存件核阅' : '本次办理'}</legend>
          <div className={c.radios}>{options.map(key => <label key={key}>
            <input type="radio" name="protected-action" checked={key === action} disabled={dirty}
              onChange={() => {choose(key);setNotice('')}}/>{protectedActions[key]}
          </label>)}</div>
          {action === 'assign' && <label>本通道接收人
            <select required value={target} onChange={event => setTarget(event.target.value)}>
              <option value="">{row.candidates.length ? '选择接收人' : '暂无获授权的接收人'}</option>
              {row.candidates.map(person =>
                <option key={person.id} value={person.id}>{person.name} · #{person.id}</option>)}
            </select>
          </label>}
          {requiresText && <label>{action === 'note' ? '内部记录 · 访客不可见' : '拟对外答复 · 复核后对访客可见'}
            <textarea required rows={3} value={text} spellCheck={false} maxLength={action === 'note' ? 2000 : 1000}
              onChange={event => setText(event.target.value)}/>
          </label>}
        </fieldset>
      </form>}
      <section className={c.timeline} aria-label="办理记录">
        <h3>办理记录</h3>
        <small>收到时间　{caseTime(row.createdAt)}{row.first && ' · 首次领取人 #'+row.first}</small>
        {row.history.length ? <ol>{row.history.map((entry,i) => <li key={i}>
          <time dateTime={entry.at}>{caseTime(entry.at)}</time>
          <span>{entry.action}{entry.to && ' · 接收人 #'+entry.to}{entry.actor && ' · 操作人 #'+entry.actor}</span>
        </li>)}</ol> : <small>暂无办理记录。</small>}
      </section>
    </div>
    {(!!options.length || error || pending) && <div className={c.bottom}>
      {error && <Notice tone="warning">{error}</Notice>}
      <div className={c.submit}>
        {dirty && <button type="button" disabled={busy} className={c.button} onClick={() => setConfirm('discard')}>关闭详情</button>}
        {pending ? <button type="button" className={c.button} disabled={busy} onClick={() => void commit()}>原请求重试</button>
          : !!options.length && action && action !== 'seal' && <button type="submit" disabled={locked || !allowed}
            form={formId} className={c.primary}>确认{protectedActions[action]}</button>}
      </div>
    </div>}
    {confirm && <div className={s.studio}><Dialog title={confirm === 'discard' ? '关闭详情' : action ? protectedActions[action] : '确认办理'}
      close={cancelConfirm} busy={busy}>
      {confirm === 'discard' ? <p>{pending ? '上次操作结果尚未确认，关闭后请重新核对来件。' : '关闭将放弃未提交的输入。'}</p> :
        <>
          <strong>{titles[scope.queue]}　{row.receipt}</strong>
          {action === 'assign' && <p>仅转交给本通道的 {recipient?.name} · #{recipient?.id}。</p>}
          {action === 'seal' && <Notice tone="warning">封存后仅获专项授权的人员可查看，原件不会转入其他队列。</Notice>}
          {action === 'resolve' && <p>确认结束本次办理。</p>}
          {row.proposed && (action === 'assign' || action === 'resolve' || action === 'seal') &&
            <Notice tone="warning">本次操作将清除待复核答复。</Notice>}
          {row.reply && action === 'seal' && <Notice tone="warning">封存后访客无法继续查询原答复。</Notice>}
          {(action === 'propose' || action === 'approve') && <div className={a.summary}>
            <strong>{action === 'approve' ? '核准后，访客凭回执可查看以下答复' : '将以下答复提交复核'}</strong>
            <p style={{whiteSpace:'pre-wrap'}}>{action === 'approve' ? row.proposed : text.trim()}</p>
          </div>}
        </>}
      <div className={s.row}>
        <button type="button" disabled={busy} onClick={cancelConfirm}>取消</button>
        <button type="button" disabled={busy} className={confirm === 'discard' || action === 'seal' ? s.danger : s.primary}
          onClick={() => confirm === 'discard' ? close() : void commit()}>
          {confirm === 'discard' ? '确认关闭' : action && '确认'+protectedActions[action]}
        </button>
      </div>
    </Dialog></div>}
  </>

}
