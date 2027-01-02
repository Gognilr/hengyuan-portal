'use client'

import { AdminLogo } from '../AdminBrand'
import React, { useEffect, useState } from 'react'
import { ChevronRight, FlaskConical, Menu, Sparkles } from 'lucide-react'
import {
  assistTimeoutMaxMs, isAssistConfigView, isAssistSimulation, type AssistConfigHistory,
  type AssistConfigView, type AssistSimulation, type OfflineConfig,
} from '../../../lib/builder/offline/config-contract'
import type { BuilderAccess, BuilderReply, BuilderRequest } from './contracts'
import { api, failure, isObject, numericId, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import { ConfigFields, ConfigHistory, RunStatus, describeConfig, type ConfigEdit } from './AssistantConfigFields'
import ui from './studio.module.css'
import shell from './site-center.module.css'
import s from './assistant-config.module.css'

type Props = {
  access: BuilderAccess
  enabled: boolean
  onChange: (enabled: boolean) => void
  onTry?: () => void
  onBack: () => void
}
type Command = { request: BuilderRequest; action: 'save' | 'restore' | 'activate' | 'simulate' }
type Confirm = 'history' | 'activate' | 'simulate' | 'leave' | { restore: AssistConfigHistory }
type Scenario = 'ok' | 'timeout' | 'limit'
const path = api + '/assist/config'
const editable = (config: OfflineConfig): ConfigEdit => ({ enabled: config.enabled, timeout: String(config.timeoutMs) })
const same = (a: OfflineConfig, b: OfflineConfig) => a.enabled === b.enabled && a.timeoutMs === b.timeoutMs

function receipt(reply: BuilderReply, action: Command['action'], revision: number) {
  const { body } = reply
  if (reply.status !== 200) return
  if (action === 'simulate') {
    if (isAssistSimulation(body) && body.revision === revision) return { revision, simulation: body }
    return
  }
  if (!isObject(body) || Object.keys(body).length !== 3 || body.revision !== revision + 1 || !numericId(body.eventId) ||
    (action === 'activate' ? body.activeRevision !== body.revision : body.state !== 'draft')) return
  return { revision: revision + 1 }
}

function matches(view: AssistConfigView, result: { revision: number; simulation?: AssistSimulation },
  command: Command, previous: AssistConfigView) {
  if (view.revision !== result.revision) return false
  if (command.action === 'activate') return !!previous.draft && !view.draft &&
    view.activeRevision === result.revision && same(view.active, previous.draft)
  if (view.activeRevision !== previous.activeRevision || !view.draft || !same(view.active, previous.active)) return false
  if (command.action === 'simulate') return !!result.simulation && !!previous.draft && same(view.draft, previous.draft) &&
    view.simulation?.revision === result.revision && view.simulation.ok === result.simulation.ok &&
    view.simulation.issues[0]?.code === result.simulation.issues[0]?.code
  const body = command.request.body
  if (!isObject(body)) return false
  if (command.action === 'restore') {
    const entry = previous.history.find(item => item.revision === body.restoreRevision)
    return !!entry && same(view.draft, entry.config)
  }
  return isObject(body.changes) && view.draft.enabled === body.changes.enabled && view.draft.timeoutMs === body.changes.timeoutMs
}

export function AssistantConfig(props: Props) {
  const { session } = props.access
  if (session.role !== 'super_admin' || !session.platform?.assistant) return <NoAccess />
  return <ConfigEditor key={session.scopeKey} {...props} />
}

function ConfigEditor({ access, enabled, onChange, onTry, onBack }: Props) {
  const { session } = access
  const { busy, denied, run } = useOperation(access)
  const [view, setView] = useState<AssistConfigView>()
  const [edit, setEdit] = useState<ConfigEdit>()
  const [modal, setModal] = useState<Confirm>()
  const [scenario, setScenario] = useState<Scenario>('ok')
  const [retry, setRetry] = useState<Command>()
  const [canRetry, setCanRetry] = useState(false)
  const [stale, setStale] = useState(false)
  const [problem, setProblem] = useState('')
  const [message, setMessage] = useState('')
  const saved = view?.draft ?? view?.active
  const form = edit ?? (saved && editable(saved))
  const dirty = !!(saved && form && (form.enabled !== saved.enabled || form.timeout !== String(saved.timeoutMs)))
  const valid = !!form && /^[1-9][0-9]*$/.test(form.timeout) && Number(form.timeout) <= assistTimeoutMaxMs
  const locked = busy || !!retry || stale
  const canSimulate = !locked && !dirty && !!view?.draft?.enabled
  const canActivate = !locked && !dirty && !!view?.draft && (!view.draft.enabled ||
    (view.simulation?.revision === view.revision && view.simulation.ok))
  useLeaveWarning(dirty || !!retry)

  async function read() {
    const reply = await run({ method: 'GET', path }, false, 15000)
    if (!reply) return
    if (reply.status !== 200 || !isAssistConfigView(reply.body)) {
      setStale(true)
      setProblem('未能读取有效的离线设置。请重新读取后再操作。')
      return
    }
    const next = reply.body
    setView(next)
    setStale(false)
    setProblem('')
    setRetry(undefined)
    onChange(next.active.enabled)
    return next
  }
  // This editor remounts with the server-issued session scope.
  useEffect(() => { void read() }, [])

  async function reload() {
    setMessage('')
    const next = await read()
    if (!next) return
    if (!dirty) setEdit(undefined)
    else setMessage('已保留你的修改。服务器上次保存的是 ' + describeConfig(next.draft ?? next.active) + '，请核对后再保存。')
  }

  async function send(command: Command, lookup = false) {
    if (!view || busy || stale || (retry && command !== retry)) return
    if (retry && !lookup && !canRetry) return
    setModal(undefined)
    setMessage('')
    setProblem('')
    setCanRetry(false)
    let reply: BuilderReply | undefined
    if (lookup) {
      const input = command.request.body
      if (!isObject(input) || typeof input.requestId !== 'string') return
      const original = await run({ method: 'GET', path: api + '/requests/' + input.requestId }, true, 20000)
      if (!original) return
      const { body } = original
      const operation = command.action === 'activate' ? 'assist/config/activate' : 'assist/config'
      if (original.status !== 200 || !isObject(body) || body.configOperation !== operation) {
        setProblem('无法确认原请求，请核对账号权限和最新设置。')
        return
      }
      if (body.state !== 'ready') {
        const failed = body.state === 'failed' && body.retryable === true
        setCanRetry(failed)
        setProblem(failed ? '原请求未完成，可用原编号重试。' : '原请求仍待确认，请稍后再查询。')
        return
      }
      reply = { status: 200, body: body.receipt }
    } else reply = await run(command.request, false, 20000)
    if (!reply) return
    const result = receipt(reply, command.action, view.revision)
    if (!result) {
      const uncertain = reply.status < 400 || reply.status >= 500
      const replay = uncertain && command.action !== 'simulate'
      const changed = reply.status === 409 || (command.action === 'activate' && reply.status === 422)
      setRetry(replay ? command : undefined)
      setStale(changed || (uncertain && !replay))
      setProblem(replay ? '暂时无法确认保存结果，请先查询原请求。' :
        uncertain ? '未能确认模拟结果，请重新读取。' : changed ?
          '设置或模拟结果已变化，请重新读取并核对。' : failure(reply))
      return
    }
    setRetry(undefined)
    // Replays can return older receipts. Only the fresh platform snapshot determines availability.
    const next = await read()
    if (!next) return
    if (!matches(next, result, command, view)) {
      setProblem('最新设置与本次回执不一致，请核对当前生效版和草稿后再操作。')
      return
    }
    setEdit(undefined)
    if (command.action === 'simulate') return
    if (command.action === 'activate') {
      setMessage('版本 v' + next.activeRevision + ' 已生效。' + (!next.active.enabled ? '助手已停用，可继续手工编辑。' :
        enabled ? '本机助手已启用。' : '运行总开关已关闭，仍可手工编辑。'))
    } else {
      setMessage((command.action === 'restore' ? '已恢复为新草稿' : '已保存草稿') + ' v' + next.revision +
        '，生效版未变。' + (next.draft?.enabled ? '请先测试已保存的设置，再启用。' : '确认停用后生效，无需模拟。'))
    }
  }
  if (denied) return null
  function save() {
    if (!view || !form || locked || !valid) return
    const changes = { enabled: form.enabled, timeoutMs: Number(form.timeout) }
    void send({ action: 'save', request: { method: 'PATCH', path,
      body: { requestId: requestKey(), baseRevision: view.revision, changes } } })
  }
  function leave() {
    if (busy) return
    if (dirty || retry) setModal('leave')
    else onBack()
  }
  const history = () => { if (!busy) setModal('history') }
  return <>
    <section className={shell.center} aria-label="模型与 API" aria-busy={busy}>
      <div className={shell.screen + ' ' + s.screen}>
        <header className={shell.header}>
          <button type="button" className={shell.brand} disabled={busy} onClick={leave} aria-label="千屿工作室，返回工作台">
            <AdminLogo /><strong>工作室</strong>
          </button>
          <nav className={shell.nav} aria-label="工作室导航">
            <button type="button" disabled={busy} onClick={leave}>网站</button>
            <span className={s.current} aria-current="location">平台设置</span>
          </nav>
          <div className={shell.profile}>
            <span className={s.local}><FlaskConical size={14} />离线模式</span>
            <div className={shell.user + ' ' + s.row}>
              <b className={shell.avatar}>{Array.from(session.account.trim())[0]}</b>
              <span><strong>{session.account}</strong><small>{session.roleLabel ?? '平台管理员'}</small></span>
            </div>
            <details className={shell.mobileMenu} onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
            }} onKeyDown={event => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                event.currentTarget.open = false
                event.currentTarget.querySelector('summary')?.focus()
              }
            }}>
              <summary aria-label="工作室导航"><Menu size={20} /></summary>
              <nav aria-label="工作室导航">
                <button type="button" disabled={busy} onClick={leave}>返回工作台</button>
                {view && <button type="button" disabled={busy} onClick={history}>变更记录</button>}
              </nav>
            </details>
          </div>
        </header>
        <div className={shell.main}>
          <div className={shell.heading}>
            <div><div className={shell.crumb}>
              <button type="button" onClick={leave} disabled={busy}>工作台<ChevronRight size={16} /></button>平台设置
            </div><h1>模型与 API</h1></div>
            {onTry && session.platform?.create && <button type="button" className={shell.button}
              disabled={locked || dirty || !enabled || !view?.active.enabled} onClick={onTry}><Sparkles size={17} />试用建站</button>}
          </div>
          {!view && !problem && <div className={shell.message} role="status">正在读取平台设置…</div>}
          {problem && <div className={s.message} role="alert">
            <span>{problem}</span>
            {retry && <button type="button" className={shell.button} disabled={busy} onClick={() => void send(retry, !canRetry)}>
              {canRetry ? '用原请求重试' : '查询原请求'}
            </button>}
            {(retry || stale) && <button type="button" className={shell.button} disabled={busy} onClick={() => void reload()}>重新读取</button>}
          </div>}
          {message && <div className={s.message} role="status">{message}</div>}
          {view && form && <div className={s.grid}>
            <ConfigFields view={view} form={form} locked={locked} dirty={dirty} valid={valid} canActivate={canActivate}
              change={value => { setEdit(value); setMessage(''); setProblem('') }} history={history}
              discard={() => { setEdit(undefined); setMessage(''); setProblem('') }} save={save} activate={() => setModal('activate')} />
            <RunStatus enabled={enabled} view={view} canSimulate={canSimulate}
              simulate={() => { setScenario('ok'); setModal('simulate') }} />
          </div>}
        </div>
      </div>
    </section>
    {modal && view && <div className={ui.studio}>
      <Dialog title={modal === 'history' ? '变更记录与恢复' : modal === 'simulate' ? '测试已保存的设置' :
        modal === 'activate' ? '确认生效' : modal === 'leave' ? '返回工作台' : '恢复历史版本'}
        close={() => setModal(undefined)} busy={busy} size={modal === 'history' ? 'wide' : 'standard'}>
        {modal === 'leave' && <>
          <Notice tone="warning">{retry ? '操作结果待确认，返回后请重新进入并核对当前版本。' : '返回将放弃尚未保存的修改。'}</Notice>
          <div className={ui.row}>
            <button type="button" onClick={() => setModal(undefined)}>继续编辑</button>
            <button type="button" onClick={onBack}>返回工作台</button>
          </div>
        </>}
        {modal === 'history' && <ConfigHistory view={view} locked={locked || dirty}
          restore={restore => setModal({ restore })} />}
        {modal === 'simulate' && <>
          <p>使用固定输入模拟草稿 v{view.revision}。不提交网站资料，不访问外部服务。</p>
          <label>模拟情境<select value={scenario} onChange={event => setScenario(event.target.value as Scenario)}>
            <option value="ok">正常返回</option><option value="timeout">响应超时</option><option value="limit">预算不足</option>
          </select></label>
          <div className={ui.row}>
            <button type="button" onClick={() => setModal(undefined)}>取消</button>
            <button type="button" className={ui.primary} disabled={!canSimulate} onClick={() => void send({ action: 'simulate',
              request: { method: 'POST', path: path + '/simulate', body: { revision: view.revision, scenario } } })}>开始本地模拟</button>
          </div>
        </>}
        {modal === 'activate' && view.draft && <>
          <p>当前生效版 v{view.activeRevision}　{describeConfig(view.active)}</p>
          <p>待生效草稿 v{view.revision}　{describeConfig(view.draft)}</p>
          <Notice tone="warning">此操作影响所有网站。旧建议将失效，已保存的网站草稿仍可手工编辑。
            {!enabled && view.draft.enabled && '运行总开关已关闭，生效后仍无法试用。'}</Notice>
          <div className={ui.row}>
            <button type="button" onClick={() => setModal(undefined)}>取消</button>
            <button type="button" className={ui.primary} disabled={!canActivate} onClick={() => void send({ action: 'activate',
              request: { method: 'POST', path: path + '/activate', body: { requestId: requestKey(), baseRevision: view.revision } } })}>
              {view.draft.enabled ? '确认启用' : '确认停用'}
            </button>
          </div>
        </>}
        {typeof modal === 'object' && <>
          <p>历史版本 v{modal.restore.revision}　{describeConfig(modal.restore.config)}</p>
          <Notice tone="warning">恢复会{view.draft && '替换现有草稿并'}创建新草稿，当前生效版保持不变。恢复后需重新核对设置。</Notice>
          <div className={ui.row}>
            <button type="button" onClick={history}>取消</button>
            <button type="button" className={ui.primary} disabled={locked || dirty}
              onClick={() => void send({ action: 'restore', request: { method: 'PATCH', path,
                body: { requestId: requestKey(), baseRevision: view.revision, restoreRevision: modal.restore.revision } } })}>恢复为草稿</button>
          </div>
        </>}
      </Dialog>
    </div>}
  </>
}
