'use client'

import React, { useState } from 'react'
import { domainEvents, domainModes, domainRoles, type DomainAction, type DomainCommand, type DomainEvent,
  type DomainMode, type DomainRole, type DomainRow, type DomainView } from '../../../lib/builder/domain-contract'
import { emptyFiling, filingInputs, type Filing } from '../../../lib/builder/filing-contract'
import type { SiteReview } from '../../../lib/builder/settings-contract'
import type { BuilderAccess, Issue, SiteContext } from './contracts'
import { allowed, domainLabels, domainPath, type Action, type DomainReceipt } from './domain-view'
import { FilingEditor } from './FilingEditor'
import { failure, isObject, isRevision, issuesOf, numericId, requestKey } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'

type Props = BuilderAccess & {
  action: Action; row?: DomainRow; platform: boolean; view: DomainView; settings: SiteReview; site: SiteContext
  close: () => void; reload: (host?: string, receipt?: DomainReceipt) => void
}
const effects = {
  apply: '仅提交本站申请，待平台核准。不会更改访问地址、写入解析或启用自动续期。',
  cancel: '撤回当前申请，已生效的路由保持不变。',
  requestDetach: '请先核对旧链接和外部引用。平台完成解绑前，原有路由保持不变。',
  requestPrimary: '平台须核对新域名的备案、解析、证书覆盖和试切结果，再切换主域名。',
  approve: '核对申请归属并为本站保留该主机名。仍需验证控制权、核对解析与试切。',
  reject: '驳回这次申请。已有的合法路由保持不变。',
  observe: '仅写入所选的本机模拟结果。失权或解析异常可能导致该入口被隔离。证书请到“证书托管与巡检”核对。',
  expiry: '只登记域名注册期限。到期可能导致入口被隔离，不会购买或续费域名。',
  filing: '核准资料仅用于该域名。更换主办者或原备案信息后需重新核对。',
  activateAlias: '启用后，此别名指向本站主域名。请确认控制权、所有模拟入口的证书和试切结果。',
  switch: '切换主域名将同步更新备案和规范网址。切换后请核对旧链接、站点地图、搜索与分享。',
  rollback: '仅恢复仍符合接入条件的上一个主域名。当前主域名将停用，请核对旧流量和外部链接。',
  detach: '解绑后停止使用该入口。请再登记遗留解析清理结果。本机冷却期为 24 小时。',
} satisfies Record<Action, string>

export function DomainOperation(props: Props) {
  const { site, settings, view, action, row, platform, close, reload } = props
  const { busy, denied, run } = useOperation(props)
  const prior = settings.preferences.requestedDomain
  const [host, setHost] = useState(row?.host ?? (prior && !view.rows.some(item => item.host === prior) ? prior : ''))
  const [role, setRole] = useState<DomainRole | ''>('')
  const [mode, setMode] = useState<DomainMode | ''>('')
  const [contact, setContact] = useState('')
  const [event, setEvent] = useState<DomainEvent | ''>('')
  const [expiresOn, setExpiresOn] = useState(row?.expiresOn ?? '')
  const [source, setSource] = useState(row?.source ?? '')
  const [reason, setReason] = useState('')
  const [redirect, setRedirect] = useState('')
  const [filing, setFiling] = useState<Filing>(() => ({
    ...(settings.current?.filing ?? emptyFiling), organizer:settings.filingContext.organizer, domain:host,
    state:'draft', reviewedAt:'', basis:'',
  }))
  const [dirty, setDirty] = useState(false)
  const [leaving, setLeaving] = useState<'close'|'reload'>()
  const [attempt, setAttempt] = useState<DomainCommand>()
  const [stale, setStale] = useState(false)
  const [issues, setIssues] = useState<Issue[]>([])
  const [message, setMessage] = useState('')
  const locked = busy || stale || !!attempt
  const changed = dirty || !!attempt
  const old = view.rows.find(entry => entry.host === view.primary && entry.host !== host)
  const mayRedirect = old?.active && old.request !== 'detach'
  const danger = action === 'detach' || action === 'reject' || action === 'rollback'
  useLeaveWarning(!denied && changed)
  if (denied || (action === 'apply' ? platform : !row || !allowed(row, view, platform).includes(action))) return <NoAccess />

  function changes(): DomainAction | undefined {
    switch (action) {
      case 'apply':
        if (role && mode && host.trim() && contact.trim()) return { action, role, mode, contact:contact.trim() }
        return
      case 'observe':
        if (event && row?.events.includes(event)) return { action, event }
        return
      case 'expiry':
        if (expiresOn && source.trim()) return { action, expiresOn, source:source.trim() }
        return
      case 'filing': {
        if (filing.state !== 'reviewed' || !filing.basis.trim()) return
        const data = Object.fromEntries(filingInputs.map(key => [key, filing[key]])) as Omit<Filing,'state'|'reviewedAt'>
        const basis = filing.basis.trim()
        return { action, basis, data:{ ...data, basis } }
      }
      case 'switch':
        if (!old || redirect) return { action, redirectOld:redirect === 'redirect' }
        return
      case 'detach':
        if (reason.trim()) return { action, reason:reason.trim() }
        return
      default: return { action }
    }
  }
  const change = changes()
  async function submit() {
    if (busy || stale || (!change && !attempt)) return
    const command = attempt ?? (change && { ...change, host:host.trim(), baseRevision:view.revision,
      version:view.version, requestId:requestKey() })
    if (!command) return
    setAttempt(command)
    setMessage('')
    setIssues([])
    const reply = await run({ method:'POST', path:domainPath(site.id), body:command }, false, 20000)
    if (!reply) return
    const { body, status } = reply
    const changesSite = action === 'switch' || action === 'rollback' || (action === 'detach' && row?.route === 'primary')
    if (status === 200 && isObject(body) && body.siteId === site.id && numericId(body.eventId) &&
        isRevision(body.version) && body.version === command.version + 1 && isRevision(body.revision) &&
        (changesSite ? body.revision > command.baseRevision : body.revision === command.baseRevision)) {
      reload(command.host, { host:command.host, action, eventId:body.eventId, revision:body.revision, version:body.version })
      return
    }
    const code = isObject(body) && body.code
    if (status >= 400 && status < 500 && status !== 408 && code !== 'RETRY_LATER') {
      setAttempt(undefined)
      setStale(code === 'STALE' || code === 'KEY_REUSED' || (status === 409 && code !== 'PATH_TAKEN'))
      setIssues(issuesOf(body) ?? [])
      setMessage(code === 'PATH_TAKEN' ? '该主机名暂不可用。请核对归属或等待解绑冷却结束。' : failure(reply))
      return
    }
    setMessage('尚未确认处理结果。请使用原编号重试，避免重复提交。')
  }
  function leave() {
    if (busy) return
    if (changed) setLeaving('close')
    else close()
  }
  return <Dialog title={domainLabels[action]} close={leave} busy={busy} size={action === 'filing' ? 'wide' : 'standard'}>
    <p>{site.name}{row && ' · ' + row.host} · 域名版本 {view.version}</p>
    <Notice tone={danger ? 'warning' : 'info'}>{effects[action]}</Notice>
    <fieldset className={s.stack} disabled={locked} onChange={() => setDirty(true)}>
      {action === 'apply' && <>
        <label>完整主机名<input value={host} maxLength={253} autoCapitalize="none" autoComplete="off"
          spellCheck={false} onChange={e => setHost(e.target.value)} />
          <small>根域名、www 和其他别名分别申请。请勿填写协议、端口或路径。</small>
        </label>
        <label>申请用途<select value={role} onChange={e => setRole(e.target.value as DomainRole | '')}>
          <option value="">请选择用途</option>
          {Object.entries(domainRoles).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>SSL 证书管理方式<select value={mode} onChange={e => setMode(e.target.value as DomainMode | '')}>
          <option value="">请选择管理方式</option>
          {Object.entries(domainModes).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>提醒人<input value={contact} maxLength={80} onChange={e => setContact(e.target.value)} />
          <small>填写本站责任人或岗位，不要填写账号密码和密钥。</small>
        </label>
      </>}
      {action === 'observe' && row && <label>本机预设结果
        <select value={event} onChange={e => setEvent(e.target.value as DomainEvent | '')}>
          <option value="">请选择本次模拟结果</option>
          {row.events.map(key => <option key={key} value={key}>{domainEvents[key]}</option>)}
        </select>
      </label>}
      {action === 'expiry' && <>
        <label>域名注册到期日<input type="date" value={expiresOn} onChange={e => setExpiresOn(e.target.value)} /></label>
        <label>到期日来源<input value={source} maxLength={160} onChange={e => setSource(e.target.value)} /></label>
      </>}
      {action === 'filing' && <FilingEditor candidate site={site} request={props.request} session={props.session}
        saved={emptyFiling} value={filing} locked={locked} change={next => { setDirty(true); setFiling(next) }}
        context={{ ...settings.filingContext, domain:host, reasons:[], publicReasons:[] }} />}
      {action === 'switch' && old && <label>原主域名 {old.host} 的处理方式
        <select value={redirect} onChange={e => setRedirect(e.target.value)}>
          <option value="">请选择原主域名的处理方式</option>
          <option value="stop">停用原主域名</option>
          <option value="redirect" disabled={!mayRedirect}>保留为别名并转向新主域名</option>
        </select>
        <small>{mayRedirect ? '仅仍受控且证书有效的原主域名可以保留跳转。' : '原主域名已隔离或正在申请解绑，不能保留跳转。'}</small>
      </label>}
      {action === 'rollback' && <p>原主域名　{view.primary || '未绑定'}<br />恢复到　{host}</p>}
      {action === 'detach' && <label>外链与旧流量核对结论
        <input maxLength={240} value={reason} onChange={e => setReason(e.target.value)} />
      </label>}
    </fieldset>
    {message && <Notice tone="warning">{message}</Notice>}
    <IssueList issues={issues} />
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={leave}>返回</button>
      {stale ? <button type="button" onClick={() => changed ? setLeaving('reload') : reload(row?.host)}>重新读取</button> :
        <button type="button" className={danger ? s.danger : s.primary} disabled={busy || (!change && !attempt)}
          onClick={() => void submit()}>{busy ? '正在提交…' : attempt ? '原编号重试' : '确认' + domainLabels[action]}</button>}
    </div>
    {leaving && <Dialog title={attempt ? '离开未确认的操作？' : '放弃本次输入？'} close={() => setLeaving(undefined)}>
      <p>{attempt ? '请求可能已提交。离开不会撤销请求，重新操作前请先核对变更记录。' : '离开后本地输入将丢失。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => setLeaving(undefined)}>继续核对</button>
        <button type="button" className={s.danger} onClick={() => leaving === 'reload' ? reload(row?.host) : close()}>
          {leaving === 'reload' ? '放弃并重新读取' : '确认离开'}
        </button>
      </div>
    </Dialog>}
  </Dialog>
}
