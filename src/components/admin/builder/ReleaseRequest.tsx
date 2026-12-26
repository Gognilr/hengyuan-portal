'use client'

import React, { useState } from 'react'
import type { BuilderAccess, BuilderReply, Issue } from './contracts'
import { api, failure, isObject, issuesOf, requestKey } from './transport'
import { IssueList, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'

type Attempt = {
  path:string
  body:Record<string,unknown> & {requestId:string}
  accept:(receipt:Record<string,unknown>) => boolean
}

// Keep the original command in this authenticated view. Never resubmit after a
// timeout, a missing record or a partial success response.
export function useReleaseRequest(access:BuilderAccess) {
  const {busy,denied,run} = useOperation(access)
  const [attempt,setAttempt] = useState<Attempt>()
  const [lookedUp,setLookedUp] = useState(false)
  const [retryable,setRetryable] = useState(false)
  const [message,setMessage] = useState('')
  const [issues,setIssues] = useState<Issue[]>([])
  useLeaveWarning(!!attempt && !denied)

  function receive(operation:Attempt,reply:BuilderReply,lookup:boolean) {
    const {status,body} = reply
    if (status === 200 && isObject(body) && (!lookup || body.state === 'ready') && operation.accept(body)) {
      setAttempt(undefined); setMessage(''); setIssues([])
      return
    }
    if (!lookup && [400,409,422].includes(status) && isObject(body) && typeof body.code === 'string' &&
        body.code !== 'KEY_REUSED') {
      setAttempt(undefined); setMessage(failure(reply)); setIssues(issuesOf(body) ?? [])
      return
    }
    if (lookup && status === 200 && isObject(body) && body.state === 'failed' && body.retryable === true) {
      setRetryable(true)
      setMessage('原请求未完成，可用相同编号和内容续办。')
    } else if (status === 202 || lookup && status === 200 && isObject(body) && body.state === 'pending') {
      setMessage('服务器仍在处理，请稍后查询原请求。')
    } else if (lookup && status === 404) {
      setMessage('暂未查到原记录。请先核对本站权限、版本和操作记录，暂勿重复提交。')
    } else setMessage('尚未确认处理结果，请查询原请求。查询不会重复提交。')
  }
  async function send(operation:Attempt,lookup = false) {
    if (busy || denied) return
    setAttempt(operation); setRetryable(false); setMessage(''); setIssues([])
    const reply = await run(lookup ? {method:'GET',path:api + '/requests/' + operation.body.requestId} :
      {method:'POST',path:operation.path,body:operation.body},lookup,20000)
    if (reply) { setLookedUp(lookup);receive(operation,reply,lookup) }
  }
  function submit(path:string,body:Record<string,unknown>,accept:Attempt['accept']) {
    if (!attempt) return send({path,body:{...body,requestId:requestKey()},accept})
  }
  const status = <>
    {message && <Notice tone="warning">{message}</Notice>}
    <IssueList issues={issues} />
    {attempt && <div className={s.row}>
      <small>原请求编号 <code>{attempt.body.requestId}</code></small>
      <button type="button" disabled={busy} onClick={() => void send(attempt,true)}>查询原请求</button>
      {retryable && <button type="button" disabled={busy} onClick={() => void send(attempt)}>使用原编号续办</button>}
    </div>}
  </>
  return {submit,denied,busy,locked:busy || !!attempt,status,
    awaitingLookup:attempt?.body.action === 'schedule' || attempt?.body.action === 'cancel' ? !lookedUp : false,
    clear:() => { if (!attempt) { setMessage(''); setIssues([]) } }}
}
