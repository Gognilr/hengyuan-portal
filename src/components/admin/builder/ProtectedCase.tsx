'use client'

import React, { useState } from 'react'
import { protectedActions, type ProtectedAction, type ProtectedDetail } from '../../../lib/intake/protected-contract'
import {
  date, states, titles, useProtectedRead, useProtectedWrite, useRetention, validDetail, type ProtectedScope,
} from './protected-view'
import { Dialog, Notice, useLeaveWarning } from './ui'
import a from './management.module.css'
import n from './news-desk.module.css'
import s from './studio.module.css'

type Props = {scope:ProtectedScope; id:number; close:(message?:string)=>void}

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
  return <section className={s.stack}>
    <div className={a.summary}>
      <strong>回执编号　{row.receipt}</strong>
      <p>收到时间　{date(row.createdAt)}</p>
      {row.expiresAt && <p>保留至　{date(row.expiresAt)}</p>}
    </div>
    <dl className={a.fields}>{row.fields.map(({label,value},i) =>
      <div className={value.length>50 ? a.full : undefined} key={i}>
        <dt><small>{label}</small></dt><dd style={{whiteSpace:'pre-wrap'}}>{value}</dd>
      </div>)}</dl>
    {row.internal && <div className={a.summary}><strong>内部记录</strong>
      <p style={{whiteSpace:'pre-wrap'}}>{row.internal}</p></div>}
    {row.queue === 'complaint' && row.proposed && <div className={a.summary}><strong>待复核答复 · 尚未公开</strong>
      <p style={{whiteSpace:'pre-wrap'}}>{row.proposed}</p></div>}
    {row.queue === 'complaint' && row.reply && <div className={a.summary}><strong>访客可见答复</strong>
      <p style={{whiteSpace:'pre-wrap'}}>{row.reply}</p></div>}
    <h3>办理记录</h3>
    {row.first && <small>首次领取人 #{row.first}</small>}
    {row.history.length ? <ol className={a.changes}>{row.history.map((entry,i) =>
      <li key={i}>
        <strong>{entry.action}{entry.to && '　接收人 #'+entry.to}</strong>
        <small>{date(entry.at)}{entry.actor && '　操作人 #'+entry.actor}</small>
      </li>)}</ol> : <small>暂无办理记录。</small>}
  </section>
}

export function ProtectedCase({scope,id,close}:Props) {
  const {data:row,failed,reload} = useProtectedRead(scope,id,validDetail)
  const {send,busy,pending,error} = useProtectedWrite(scope,id)
  const [action,choose] = useState<ProtectedAction|''>('')
  const [text,setText] = useState('')
  const [target,setTarget] = useState('')
  const [confirm,setConfirm] = useState<'discard'|'commit'>()
  const [notice,setNotice] = useState('')
  const dirty = !!(text || target || pending)
  const locked = busy || pending
  const recipient = row?.candidates.find(person => String(person.id) === target)
  const requiresText = action === 'note' || action === 'propose'
  const allowed = !!(row && action && row.actions.includes(action) && (!requiresText || text.trim()) &&
    (action !== 'assign' || recipient) && (action !== 'approve' || row.proposed))
  useLeaveWarning(dirty)
  useRetention(row?.expiresAt ? Date.parse(row.expiresAt) : Infinity,() => close('该来件的保留期限已到。'))

  function leave() {
    if (dirty) setConfirm('discard')
    else close()
  }
  async function commit() {
    if (!row || !action || !allowed || busy) return
    const result = await send({
      revision:row.revision,action,
      ...(action === 'assign' && {to:recipient?.id}),
      ...(action === 'note' && {note:text.trim()}),
      ...(action === 'propose' && {reply:text.trim()}),
    })
    setConfirm(undefined)
    if (result === 'blocked') return close('已拦截转交，原件仍在本通道。请重新核对接收人资格。')
    if (result === 'changed') return close('来件版本或请求有冲突，请核对最新来件。')
    if (result !== 'saved') return
    if (action === 'seal') return close('已限制访问，原件保留在本通道。')
    if (action === 'assign') return close('已在本通道转交。')
    if (action === 'approve' || action === 'resolve') return close('已办结。')
    choose('');setText('');setTarget('');setNotice('已'+protectedActions[action]+'。')
    reload()
  }
  return <Dialog title={titles[scope.queue]+' · 来件详情'} size="wide" close={leave} busy={busy}>
    {notice && <Notice>{notice}</Notice>}
    {failed ? <Notice tone="warning">暂时无法读取详情。<button type="button" onClick={reload}>重新读取</button></Notice> :
      !row ? <p role="status">正在读取…</p> : <div className={a.layout}>
        <Record row={row}/>
        <aside className={s.stack}>
          <h3>办理进度　{states[row.state]}</h3>
          {row.owner && <p>{row.mine ? '当前由我经办' : '当前经办人 #'+row.owner}</p>}
          {!dirty && !locked && <Attachment row={row} path={scope.path} reload={reload}/>}
          {row.actions.length > 0 && <form className={s.stack} autoComplete="off" onSubmit={event => {
            event.preventDefault()
            if (locked || !allowed) return
            if (action === 'claim' || action === 'note') void commit()
            else setConfirm('commit')
          }}>
            <fieldset className={s.stack} disabled={locked}>
              <label>本次办理
                <select required value={action} onChange={event => {
                  choose(event.target.value as ProtectedAction|'')
                  setNotice('')
                }} disabled={dirty}>
                  <option value="">选择操作</option>
                  {row.actions.map(key => <option key={key} value={key}>{protectedActions[key]}</option>)}
                </select>
              </label>
              {action === 'assign' && <label>本通道接收人
                <select required value={target} onChange={event => setTarget(event.target.value)}>
                  <option value="">{row.candidates.length ? '选择接收人' : '暂无获授权的接收人'}</option>
                  {row.candidates.map(person =>
                    <option key={person.id} value={person.id}>{person.name} · #{person.id}</option>)}
                </select>
              </label>}
              {action === 'seal' && <Notice tone="warning">误投涉及敏感内容时，请先封存。仅限制访问，不转发或复制原件。</Notice>}
              {requiresText && <label>{action === 'note' ? '内部记录 · 访客不可见' : '拟对外答复 · 复核后对访客可见'}
                <textarea required rows={5} value={text} spellCheck={false} maxLength={action === 'note' ? 2000 : 1000}
                  onChange={event => setText(event.target.value)}/>
              </label>}
              {action && <div className={n.bar}>
                {dirty && <button type="button" onClick={() => {setText('');setTarget('')}}>清空输入</button>}
                <button type="submit" className={action === 'seal' ? s.danger : s.primary} disabled={!allowed}>
                  {protectedActions[action]}</button>
              </div>}
            </fieldset>
          </form>}
          {error && <Notice tone="warning">{error}</Notice>}
          {pending && <button type="button" disabled={busy} onClick={() => void commit()}>原请求重试</button>}
        </aside>
        {confirm && <Dialog title={confirm === 'discard' ? '关闭详情' : action ? protectedActions[action] : '确认办理'}
          close={() => setConfirm(undefined)} busy={busy}>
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
            <button type="button" disabled={busy} onClick={() => setConfirm(undefined)}>取消</button>
            <button type="button" disabled={busy} className={confirm === 'discard' || action === 'seal' ? s.danger : s.primary}
              onClick={() => confirm === 'discard' ? close() : void commit()}>
              {confirm === 'discard' ? '确认关闭' : action && '确认'+protectedActions[action]}
            </button>
          </div>
        </Dialog>}
      </div>}
  </Dialog>
}
