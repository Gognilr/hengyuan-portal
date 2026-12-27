'use client'

import React, { useRef, useState } from 'react'
import type { Edition, EditionReceipt } from '../../../lib/builder/edition-contract'
import type { BuilderAccess, BuilderRequest } from './contracts'
import { editionProblem, editionReceipt, editionRequest, type EditionChange } from './edition-client'
import { Dialog, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import q from './provision.module.css'

export const kinds = {theme:'主题',template:'模板',component:'组件',module:'模块'}
export const editionStates = {registered:'待发行',published:'可选用',deprecated:'已弃用'}

export function EditionName({edition}:{edition:Edition}) {
  return <div>
    <h3>{kinds[edition.spec.kind]} · {edition.label} · 第 {edition.number} 版</h3>
    <small>原版 {edition.fromLabel}　新版 {edition.toLabel}</small>
    <small>{edition.compatibility}</small>
  </div>
}

export function EditionLoading({error,refresh}:{error?:string;refresh:()=>void}) {
  return error ? <Notice tone="warning">{error} <button type="button" onClick={refresh}>重新读取</button></Notice>
    : <div role="status" className={s.empty}>正在读取最新版本与权限…</div>
}

export function EditionPager({page,total,go}:{page:number;total:number;go:(page:number)=>void}) {
  const last = Math.max(1,Math.ceil(total / 10))
  return <div className={s.split + ' ' + q.foot}>
    <small role="status">共 {total} 条 · 第 {page} / {last} 页</small>
    <div className={s.row}>
      <button type="button" disabled={page <= 1} onClick={() => go(page - 1)}>上一页</button>
      <button type="button" disabled={page >= last} onClick={() => go(page + 1)}>下一页</button>
      {last > 2 && <button type="button" disabled={page >= last} onClick={() => go(last)}>末页</button>}
    </div>
  </div>
}

type Step = {change:EditionChange;command:BuilderRequest}
type Confirmation = BuilderAccess & {
  title:string
  changes:EditionChange[]
  pause?:{action:'pause';jobId:string;version:number}
  children:React.ReactNode
  close:(refresh:boolean,uncertain:boolean)=>void
  done:(receipt:EditionReceipt,received:number)=>void
}

// Keep the original request only for the one uncertain operation. Previously
// acknowledged stations are never resubmitted as part of a transport retry.
export function EditionConfirm(props:Confirmation) {
  const {title,children,changes,pause,close,done} = props
  const {run,denied} = useOperation(props)
  const stop = useRef(false)
  const [running,setRunning] = useState(false)
  const [stopping,setStopping] = useState(false)
  const [completed,setCompleted] = useState(0)
  const [uncertain,setUncertain] = useState<Step>()
  const [problem,setProblem] = useState('')
  const [stale,setStale] = useState(false)
  useLeaveWarning(!denied && (running || !!uncertain))
  const refresh = !!uncertain || stale || completed > 0
  const cancel = () => close(refresh,!!uncertain)
  async function submit() {
    if (running || stale || !changes.length) return
    setRunning(true)
    setProblem('')
    for (let index = completed; index < changes.length; index++) {
      const change = stop.current && pause ? pause : changes[index]
      const step = uncertain && index === completed ? uncertain : {change,command:editionRequest(change)}
      const reply = await run(step.command,false,30000)
      if (!reply) return
      if (!editionReceipt(reply,step.change)) {
        const unknown = reply.status < 400 || reply.status >= 500
        setUncertain(unknown ? step : undefined)
        setStale(!unknown && (reply.status === 409 || index > 0 || stop.current))
        setProblem(unknown ? '尚未取得完整回执，请按原编号重试或重新读取最新记录。' : editionProblem(reply))
        setRunning(false)
        return
      }
      setUncertain(undefined)
      setCompleted(index + 1)
      if (step.change.action === 'pause' || index + 1 === changes.length || (stop.current && !pause)) {
        done(reply.body,step.change.action === 'pause' ? index : index + 1)
        return
      }
    }
  }
  if (denied) return null
  return <Dialog title={title} close={cancel} busy={running}>
    <fieldset className={s.stack} disabled={running || refresh}>{children}</fieldset>
    {changes.length > 1 && <small role="status">已收到 {completed} / {changes.length} 份回执。逐站结果以作业明细为准。</small>}
    {problem && <Notice tone="warning">{problem}</Notice>}
    <div className={s.row}>
      {running && completed + 1 < changes.length && <button type="button" disabled={stopping}
        onClick={() => { stop.current = true; setStopping(true) }}>
        {stopping ? '等待本站回执…' : pause ? '本站结束后暂停作业' : '本站结束后停止本批'}
      </button>}
      <button type="button" disabled={running} onClick={cancel}>{refresh ? '重新读取' : '取消'}</button>
      {!stale && <button type="button" className={s.primary} disabled={running || !changes.length}
        onClick={() => void submit()}>{running ? '正在处理…' : uncertain ? '用原编号重试' : '确认' + title}</button>}
    </div>
  </Dialog>
}
