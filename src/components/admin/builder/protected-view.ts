import { useCallback, useEffect, useState } from 'react'
import {
  protectedActions, type ProtectedDetail, type ProtectedItem, type ProtectedPage,
  type ProtectedQueue, type ProtectedSettings,
} from '../../../lib/intake/protected-contract'
import type { BuilderAccess, BuilderRequest } from './contracts'
import { accessLost, failure, isObject, isRevision, requestKey } from './transport'
import { useOperation } from './ui'

export type ProtectedScope = BuilderAccess & { path:string; siteId:string; queue:ProtectedQueue }
export const titles = { complaint:'投诉建议', report:'违规举报' }
export const states = { new:'待领取', working:'办理中', resolved:'已办结', sealed:'已封存' }
export const date = (value:string) => new Date(value).toLocaleString('zh-CN',{hour12:false})
const validTime = (value:unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const validPerson = (value:unknown) => isObject(value) && isRevision(value.id) && typeof value.name === 'string'

export function validItem(value:unknown):value is ProtectedItem {
  return isObject(value) && isRevision(value.id) && isRevision(value.revision) &&
    typeof value.receipt === 'string' && typeof value.state === 'string' && Object.hasOwn(states,value.state) &&
    validTime(value.createdAt) && (value.expiresAt === null || validTime(value.expiresAt)) &&
    typeof value.mine === 'boolean' && typeof value.reminder === 'boolean'
}
export function validPage(value:unknown):value is ProtectedPage {
  return isObject(value) && [value.receive,value.configure,value.sealed,value.exportable,value.more]
    .every(flag => typeof flag === 'boolean') && Array.isArray(value.rows) && value.rows.every(validItem) &&
    (value.receive === true || value.configure === true && value.rows.length === 0 &&
      value.total === undefined && !value.exportable && !value.sealed && !value.more) &&
    (value.queue !== 'report' || value.total === undefined && !value.exportable) &&
    (value.total === undefined || value.total === 0 || isRevision(value.total))
}
export function validDetail(value:unknown, id:string|number):value is ProtectedDetail {
  return isObject(value) && value.id === id &&
    [value.first,value.owner].every(n => n === null || isRevision(n)) &&
    [value.internal,value.reply,value.proposed].every(text => text === null || typeof text === 'string') &&
    (value.queue !== 'report' || value.proposed === null && value.reply === null) &&
    Array.isArray(value.fields) && value.fields.every(field => isObject(field) &&
      typeof field.label === 'string' && typeof field.value === 'string') &&
    Array.isArray(value.actions) && value.actions.every(action => typeof action === 'string' &&
      Object.hasOwn(protectedActions,action) && (value.queue !== 'report' || action !== 'approve' && action !== 'propose')) &&
    Array.isArray(value.candidates) && value.candidates.every(validPerson) &&
    Array.isArray(value.history) && value.history.every(entry => isObject(entry) &&
      typeof entry.action === 'string' && validTime(entry.at) && (entry.actor === null || isRevision(entry.actor)) &&
      (entry.to === null || isRevision(entry.to))) &&
    (value.attachment === undefined || isObject(value.attachment) &&
      typeof value.attachment.token === 'string' && isRevision(value.attachment.expires)) && validItem(value)
}
export function validSettings(value:unknown):value is ProtectedSettings {
  return isObject(value) && isRevision(value.revision) && typeof value.basis === 'string' &&
    [value.enabled,value.bilingual,value.selfService,value.expired].every(flag => typeof flag === 'boolean') &&
    Array.isArray(value.recipients) && value.recipients.every(validPerson) &&
    Array.isArray(value.routes) && value.routes.every(row => isObject(row) &&
      (row.locale === 'zh' || row.locale === 'en') && (row.recipientId === null || isRevision(row.recipientId)) &&
      [row.approved,row.open,row.query,row.attachment,row.anonymous].every(flag => typeof flag === 'boolean') &&
      [row.guidance,row.authority,row.purpose,row.reason,row.notice,row.noticeVersion].every(text => typeof text === 'string') &&
      (row.retentionDays === 0 || isRevision(row.retentionDays))) &&
    new Set(value.routes.map(row => row.locale)).size === value.routes.length
}

export function useProtectedRead<T>(
  {request,session,siteId,queue,path}:ProtectedScope, target:string|number,
  valid:(body:unknown,target:string|number)=>body is T, query?:object,
) {
  const [result,setResult] = useState<{query?:object;data?:T}>()
  const [attempt,setAttempt] = useState(0)
  const reload = useCallback(() => { setResult(undefined); setAttempt(n => n+1) },[])
  useEffect(() => {
    const controller = new AbortController()
    const failed = () => setResult({query})
    const timer = setTimeout(() => { controller.abort(); failed() },20000)
    const command:BuilderRequest = query ? {method:'POST',path:path+target,body:query} : {method:'GET',path:path+target}
    request(command,controller.signal).then(({status,body}) => {
      if (controller.signal.aborted) return
      if (accessLost(status)) return session.onAccessLost()
      if (status !== 200 || !isObject(body) || body.siteId !== siteId || body.queue !== queue ||
          !valid(body,target)) return failed()
      setResult({query,data:body})
    }).catch(() => { if (!controller.signal.aborted) failed() }).finally(() => clearTimeout(timer))
    return () => { controller.abort(); clearTimeout(timer) }
  },[request,session,path,siteId,queue,target,query,valid,attempt])
  const current = result?.query === query ? result : undefined
  return {data:current?.data, failed:!!current && !current.data, reload}
}

export function useProtectedWrite(scope:ProtectedScope, target:string|number) {
  const {run,busy} = useOperation(scope)
  const [pending,setPending] = useState<BuilderRequest>()
  const [error,setError] = useState('')
  async function send(fields:object) {
    if (busy) return
    setError('')
    const command:BuilderRequest = pending ?? {
      method:'POST', path:scope.path+target, body:{...fields,requestId:requestKey()},
    }
    const response = await run(command,false,20000)
    if (!response) return
    if (response.status === 200 && isObject(response.body) && typeof response.body.ok === 'boolean') {
      setPending(undefined)
      return response.body.ok ? 'saved' : 'blocked'
    }
    if (!response.status || response.status >= 500 || response.status === 200) {
      setPending(command)
      setError('尚未确认操作结果，请用原请求重试。')
      return
    }
    setPending(undefined)
    if (response.status === 409) return 'changed'
    setError(failure(response))
  }
  return {send,busy,pending:!!pending,error}
}

export function useRetention(until:number, expire:()=>void) {
  useEffect(() => {
    if (!Number.isFinite(until)) return
    let timer:ReturnType<typeof setTimeout>
    function check() {
      const delay = until-Date.now()
      if (delay <= 0) expire()
      else timer = setTimeout(check,Math.min(delay,2_147_483_647))
    }
    check()
    return () => clearTimeout(timer)
  },[until,expire])
}
