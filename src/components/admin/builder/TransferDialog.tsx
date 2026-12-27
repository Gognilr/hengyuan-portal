'use client'

import React, { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Building2, ShieldCheck } from 'lucide-react'
import type { ExchangeCommand } from '../../../lib/builder/exchange-contract'
import type { ExitCommand } from '../../../lib/builder/exit-contract'
import { transferTitles, type BuilderAccess, type SiteContext, type TransferKey } from './contracts'
import { failure, isObject, issuesOf, requestKey } from './transport'
import { transferPath } from './transfer-view'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

export type TransferProps = BuilderAccess & {
  site:SiteContext; backLabel:string; onBack:() => void
}

export function TransferFrame({kind,site,onBack,backLabel,refresh,tabs,children}:TransferProps & {
  kind:TransferKey; refresh:() => void; tabs:ReactNode; children:ReactNode
}) {
  const title = transferTitles[kind]
  return <section className={s.studio + ' ' + a.shell} aria-label={title}>
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　管理设置</small><h1>{title}</h1></div>
        <div className={s.row}>
          <button type="button" onClick={onBack}><Building2 size={17} />{backLabel}</button>
          <button type="button" onClick={refresh}>重新读取</button>
        </div>
      </div>
      <div className={s.split}>
        <div className={a.tabs} role="group" aria-label={title}>{tabs}</div>
        <span className={a.scope}><ShieldCheck size={16} />当前操作仅限{site.name}</span>
      </div>
      {children}
    </div>
  </section>
}

type Attempt<T> = T & {requestId:string;version:string}
type Confirmation<T> = TransferProps & {
  kind:TransferKey; title:string; version:string; children:ReactNode
  size?:'standard'|'wide'
  choices:{label:string;command?:T}[]
  close:() => void; refresh:() => void
  receive:(body:unknown,command:T,active:() => boolean) => boolean | Promise<boolean>
}

export function TransferDialog<T extends ExchangeCommand | ExitCommand>(props:Confirmation<T>) {
  const {kind,site,title,version,choices,refresh,close,receive,children} = props
  const {busy,denied,run} = useOperation(props)
  const mounted = useRef(false)
  const [reading,setReading] = useState(false)
  const [pending,setPending] = useState<Attempt<T>>()
  const [warning,setWarning] = useState('')
  const [stale,setStale] = useState(false)
  const locked = busy || reading
  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  },[])
  useLeaveWarning(!!pending && !denied)
  if (denied || !site.permissions[kind]) return <NoAccess />

  async function submit(command?:T) {
    if (locked || stale || (!pending && !command)) return
    const attempt = pending ?? { ...command!, requestId:requestKey(), version }
    setPending(attempt)
    setWarning('')
    const reply = await run({method:'POST',path:transferPath(site.id,kind),body:attempt},false,30000)
    if (!reply || !mounted.current) return
    if (reply.status === 200) {
      setReading(true)
      try {
        const complete = await receive(reply.body,attempt,() => mounted.current)
        if (!mounted.current) return
        if (complete) {
          setPending(undefined)
          return
        }
      } catch {
        if (mounted.current) setWarning('未能核对本地文件，未确认保存。请检查浏览器的文件和摘要计算功能，再按原编号重试。')
        return
      } finally {
        if (mounted.current) setReading(false)
      }
    }
    const code = isObject(reply.body) && reply.body.code
    if (reply.status >= 400 && reply.status < 500 && reply.status !== 408 && code !== 'RETRY_LATER') {
      setPending(undefined)
      const changed = code === 'STALE' || code === 'KEY_REUSED' || reply.status === 409
      setStale(changed)
      setWarning(issuesOf(reply.body)?.[0]?.message ?? failure(reply))
      return
    }
    setWarning('未能核对本次回执。请按原编号重试，或重新读取核对进度。')
  }
  const leave = pending || stale ? refresh : close
  return <Dialog title={title} close={leave} busy={locked} size={props.size}>
    <strong>{site.name} · 站点版本 {site.revision}</strong>
    <fieldset className={s.stack} disabled={locked || !!pending || stale} onChange={() => setWarning('')}>
      {children}
    </fieldset>
    {warning && <Notice tone="warning">{warning}</Notice>}
    {pending && <small>原请求编号　{pending.requestId}</small>}
    <div className={s.row}>
      <button type="button" disabled={locked} onClick={leave}>{pending || stale ? '重新读取' : '返回'}</button>
      {pending ? <button type="button" className={s.primary} disabled={locked}
        onClick={() => void submit()}>{locked ? '正在核对…' : '原编号重试'}</button> :
        !stale && choices.map(({label,command},index) => <button type="button" key={label}
          className={index === choices.length - 1 ? s.primary : undefined} disabled={locked || !command}
          onClick={() => void submit(command)}>{label}</button>)}
    </div>
  </Dialog>
}
