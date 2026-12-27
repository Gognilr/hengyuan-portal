'use client'

import React, { useState } from 'react'
import type { ProjectChange, ProjectView } from '../../../lib/builder/project-contract'
import { pendingTarget, personOption, projectLinks, projectPerson, taskDate, type ProjectDestinations, type ProjectTarget } from './project-view'
import { Dialog, Notice, useLeaveWarning } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

const titles = { offer:'发起交接', accept:'确认接手', cancel:'取消本次交接', claim:'接管项目' }
type Action = keyof typeof titles
type Props = {
  siteName:string; view:ProjectView; locked:boolean; destinations:ProjectDestinations
  onRequest:(change:ProjectChange) => void
  onPending:(target:ProjectTarget) => void
}
const time = (value:string) => new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})

export function ProjectHandover({siteName,view,locked,destinations,onRequest,onPending}:Props) {
  const [action,setAction] = useState<Action>()
  const [successor,setSuccessor] = useState('')
  const [confirmed,setConfirmed] = useState<string[]>([])
  const {ownerId,successorId,handover,version,basis} = view
  const owner = projectPerson(view,ownerId)
  const candidates = view.people.filter(row => row.id !== ownerId)
  const open = view.tasks.filter(task => !task.done)
  const total = view.tasks.length + view.pending.length
  const ready = !view.blockers.length
  const allowed = {
    offer:view.canOffer && ready && candidates.some(row => row.id === successor),
    accept:view.canAccept && ready && confirmed.length === total,
    cancel:view.canCancel, claim:view.canClaim,
  }
  useLeaveWarning(!!action)

  function close() {
    setAction(undefined)
    setSuccessor('')
    setConfirmed([])
  }
  function submit() {
    if (!action || locked || !allowed[action]) return
    if (action === 'offer') onRequest({action,version,basis,successorId:successor})
    else if (action === 'accept') onRequest({action,version,basis,confirmed})
    else onRequest({action,version,basis})
    close()
  }
  function entry(key:string,label:string,detail:string) {
    if (action !== 'accept') return <div key={key}><strong>{label}</strong><small>{detail}</small></div>
    return <label key={key} className={s.check}>
      <input type="checkbox" checked={confirmed.includes(key)}
        onChange={e => setConfirmed(e.target.checked ? [...confirmed,key] : confirmed.filter(value => value !== key))} />
      <span>{label}<small>{detail}</small></span>
    </label>
  }

  return <section className={a.panel}>
    <header className={a.head}><h2>负责人交接</h2><small>项目负责人　{owner}</small></header>
    <div className={a.body}>
      {view.state === 'offered' && <Notice>待 {projectPerson(view,successorId)} 接手。确认前由 {owner} 继续负责。</Notice>}
      {handover && <div className={a.summary}>
        <strong>{projectPerson(view,handover.fromId)} 交给 {projectPerson(view,handover.toId)}</strong>
        <small>发起于 {time(handover.offeredAt)}{handover.acceptedAt && '　接手于 ' + time(handover.acceptedAt)}</small>
      </div>}
      <h3>未结事项 · {open.length + view.pending.length}</h3>
      {!open.length && !view.pending.length && <p>当前没有待跟进事项。</p>}
      {open.map(task => <div key={task.key}>
        <strong>{task.title} · {task.required ? '交接前须完成' : '后续跟进'}</strong>
        <small>{projectPerson(view,task.ownerId)}　{taskDate(task) || '未定日期'}</small>
      </div>)}
      {view.pending.map(row => {
        const target = pendingTarget(row)
        const openSource = destinations[row.link]
        return <div key={row.key} className={s.split}>
          <div><strong>{row.label}</strong><small>跟进人　{projectPerson(view,row.ownerId)}</small></div>
          {openSource ? <button type="button" disabled={locked} onClick={target ? () => onPending(target) : openSource}>
            {projectLinks[row.link]}</button> : <small>{projectLinks[row.link]} · 请联系对应负责人</small>}
        </div>
      })}
      <p>接手人继续跟进未结事项。交接只变更项目责任，不转授账号权限，不改动原业务记录，也不会发布网站。</p>
      <div className={s.row}>
        {view.canOffer && <button type="button" className={s.primary}
          disabled={locked || !ready || !candidates.length} onClick={() => setAction('offer')}>指定接手人</button>}
        {view.canAccept && <button type="button" className={s.primary} disabled={locked || !ready}
          onClick={() => setAction('accept')}>逐项核对并接手</button>}
        {view.canCancel && <button type="button" disabled={locked} onClick={() => setAction('cancel')}>取消本次交接</button>}
        {view.canClaim && <button type="button" disabled={locked} onClick={() => setAction('claim')}>接管项目</button>}
      </div>
      {view.canOffer && !candidates.length && <Notice>当前没有其他可接手的本站成员，请联系管理员核对本站职责。</Notice>}
      {!view.canOffer && !view.canAccept && !view.canCancel && !view.canClaim && ready &&
        view.state !== 'offered' && <small>请由具备本站交接权限的负责人发起交接。</small>}
    </div>
    {action && <Dialog title={titles[action]} close={close} busy={locked}>
      <strong>{siteName} · 第 {version} 版</strong>
      {action === 'offer' && <label>接手人
        <select value={successor} onChange={e => setSuccessor(e.target.value)}>
          <option value="">选择本站成员</option>
          {candidates.map(row => <option key={row.id} value={row.id}>{personOption(row)}</option>)}
        </select>
        <small>发起后等对方逐项确认，期间可收回交接。</small>
      </label>}
      {action === 'accept' && <>
        <p>确认后由你负责日常运营。请逐项核对交付物和未结事项。</p>
        <strong>已核对 {confirmed.length} / {total} 项</strong>
      </>}
      {(action === 'offer' || action === 'accept') && <>
        {(action === 'accept' ? view.tasks : open).map(task => entry(task.key,task.title,
          [task.done ? '已完成' : '待跟进',projectPerson(view,task.ownerId),taskDate(task),task.evidence].filter(Boolean).join(' · ')))}
        {view.pending.map(row => entry(row.key,row.label,'待接续 · ' + projectLinks[row.link] + ' · ' + projectPerson(view,row.ownerId)))}
      </>}
      {action === 'cancel' && <p>取消 {owner} 与 {projectPerson(view,successorId)} 的本次交接，继续由 {owner} 负责。已保存的清单保留。</p>}
      {action === 'claim' && <p>原负责人 {owner} 的本站职责已失效。接管后由你负责，请重新核对所有未结事项。</p>}
      <small>本次只处理项目责任。网站访问、业务记录和账号权限保持原状。</small>
      <div className={s.row}>
        <button type="button" disabled={locked} onClick={close}>{action === 'cancel' ? '保留交接' : '取消'}</button>
        <button type="button" className={s.primary} disabled={locked || !allowed[action]} onClick={submit}>{titles[action]}</button>
      </div>
    </Dialog>}
  </section>
}
