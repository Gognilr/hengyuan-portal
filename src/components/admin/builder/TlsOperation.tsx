'use client'

import React, { useState } from 'react'
import { domainModes, type DomainRow, type DomainView } from '../../../lib/builder/domain-contract'
import { tlsActions, tlsEvents, tlsLayouts, type TlsAction, type TlsCommand, type TlsDesk,
  type TlsEvent, type TlsLayout } from '../../../lib/builder/tls-contract'
import type { BuilderAccess, Issue, SiteContext } from './contracts'
import type { DomainReceipt } from './domain-view'
import { api, failure, isObject, isRevision, issuesOf, numericId, requestKey } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'

type Props = BuilderAccess & {
  site: SiteContext; view: DomainView; row: DomainRow; desk: TlsDesk; action: TlsAction
  close: () => void; refresh: (host: string, receipt?: DomainReceipt) => void
}

const effects = {
  enroll:'确认本站此主机的入口范围。每个入口仅由选定的管理方负责更新证书。',
  authorize:'按当前权限和入口范围重新授权已停止的本机计划。请先核对续期责任方。',
  run:'仅处理已到期的本机计划。入口核验完成前，请勿将签发记录作为生效依据。',
  renew:'在计划时间前尝试更新。新版本须通过验证，并逐个核对入口。',
  retry:'重试未完成的步骤。已通过校验的候选版本优先用于未完成的入口。',
  manual:'使用本机模拟的人工更新结果。平台不自动续签，无需上传证书或私钥。',
  sample:'只读取外部管理方的模拟结果。平台不代为签发或部署。',
  inspect:'核对各个模拟入口返回的证书和到站身份。异常或失联时，入口可能被隔离。',
  restore:'仅恢复仍符合条件的上一版本。恢复后需核对所有入口，无法恢复时禁止改用明文访问。',
  claim:'仅认领本站此主机的告警。仍需完成处理并通过入口复查。',
} satisfies Record<TlsAction, string>

export function TlsOperation(props: Props) {
  const { site, session, view, row, desk, action, close, refresh } = props
  const { busy, denied, run } = useOperation(props)
  const [layout, setLayout] = useState<TlsLayout | ''>('')
  const [event, setEvent] = useState<TlsEvent | ''>('')
  const [attempt, setAttempt] = useState<TlsCommand>()
  const [stale, setStale] = useState(false)
  const [message, setMessage] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  const [leaving, setLeaving] = useState<'close'|'reload'>()
  const changed = !!(attempt || layout || event)
  useLeaveWarning(!denied && changed)
  if (denied || !session.platform?.lifecycle || !site.permissions.configure || !view.simulation || !view.operate ||
      view.siteId !== site.id || view.revision !== site.revision || row.desk !== desk ||
      !view.rows.includes(row) || !desk.actions.includes(action)) return <NoAccess />
  const options = desk.events[action] ?? []
  const ready = (action !== 'enroll' || !!layout && Object.hasOwn(tlsLayouts, layout)) &&
    (!options.length || !!event && options.includes(event))
  const danger = action === 'restore'
  async function submit() {
    if (busy || stale || (!attempt && !ready)) return
    const command: TlsCommand = attempt ?? {
      requestId:requestKey(), baseRevision:view.revision, version:view.version,
      host:row.host, bindingId:desk.bindingId, action,
      ...(layout && action === 'enroll' && { layout }), ...(event && options.includes(event) && { event }),
    }
    setAttempt(command)
    setMessage('')
    setIssues([])
    const reply = await run({ method:'POST', path:api + '/sites/' + site.id + '/tls', body:command }, false, 20000)
    if (!reply) return
    const { status, body } = reply
    if (status === 200 && isObject(body) && body.siteId === site.id && numericId(body.eventId) &&
        isRevision(body.version) && body.version === command.version + 1 && body.revision === command.baseRevision &&
        typeof body.message === 'string' && body.message.trim()) {
      refresh(command.host, { tls:true, siteId:site.id, action, host:command.host, eventId:body.eventId,
        revision:body.revision, version:body.version, message:body.message })
      return
    }
    const code = isObject(body) && body.code
    if (status >= 400 && status < 500 && status !== 408 && code !== 'RETRY_LATER') {
      setAttempt(undefined)
      setStale(status === 409 || code === 'STALE' || code === 'KEY_REUSED')
      setIssues(issuesOf(body) ?? [])
      setMessage(failure(reply))
      return
    }
    setMessage('本次操作的结果尚未确认。请使用原编号重试，避免重复提交。')
  }
  function leave() {
    if (busy) return
    if (changed) setLeaving('close')
    else close()
  }
  return <Dialog title={tlsActions[action] + ' · 本机模拟'} close={leave} busy={busy}>
    <p>{site.name} · {row.host} · 域名版本 {view.version}</p>
    <p>{domainModes[row.mode]}{row.mode === 'external' && '，平台仅监测'} · {desk.owner}
      {desk.layout && ' · ' + tlsLayouts[desk.layout]}</p>
    <Notice tone={danger ? 'warning' : 'info'}>{effects[action]}</Notice>
    {danger && <p>上一版本　{desk.previous || '未知'}</p>}
    {(action === 'enroll' || options.length > 0) && <fieldset className={s.stack} disabled={busy || stale || !!attempt}>
      {action === 'enroll' && <label>HTTPS 入口
        <select value={layout} onChange={e => setLayout(e.target.value as TlsLayout | '')}>
          <option value="">请选择入口范围</option>
          {Object.entries(tlsLayouts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>}
      {options.length > 0 && <label>本机预设情境
        <select value={event} onChange={e => setEvent(e.target.value as TlsEvent | '')}>
          <option value="">请选择本次模拟情境</option>
          {options.map(key => <option key={key} value={key}>{tlsEvents[key]}</option>)}
        </select>
      </label>}
    </fieldset>}
    {message && <Notice tone="warning">{message}</Notice>}
    <IssueList issues={issues} />
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={leave}>返回</button>
      {stale ? <button type="button" onClick={() => changed ? setLeaving('reload') : refresh(row.host)}>重新读取</button> :
        <button type="button" className={danger ? s.danger : s.primary} disabled={busy || (!attempt && !ready)}
          onClick={() => void submit()}>{busy ? '正在提交…' : attempt ? '原编号重试' :
            action === 'enroll' ? tlsActions[action] : '确认' + tlsActions[action]}</button>}
    </div>
    {leaving && <Dialog title={attempt ? '离开未确认的操作？' : '放弃本次选择？'} close={() => setLeaving(undefined)}>
      <p>{attempt ? '离开不会撤销请求。重新操作前请先核对作业与故障记录。' : '离开后将清除本次选择。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => setLeaving(undefined)}>继续核对</button>
        <button type="button" className={s.danger} onClick={() => leaving === 'reload' ? refresh(row.host) : close()}>
          {leaving === 'reload' ? '放弃并重新读取' : '确认离开'}
        </button>
      </div>
    </Dialog>}
  </Dialog>
}
