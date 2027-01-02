'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { SymbolIcon } from './AdminBrand'
import { PageHeader } from './ui/PageHeader'
import { FilterBar } from './ui/FilterBar'
import { MasterDetail } from './ui/MasterDetail'
import { StatusBadge } from './ui/StatusBadge'
import {
  actionLabels, dutyLabels, grantTemplates, resourceLabels,
  type AccountCommand, type AccountRow, type AccountView, type Action, type Duty,
  type Grant, type GrantInput, type Resource,
} from '../../access/account-contract'
import { active, covers, validGrant } from '../../access/policy'
import { useStudioLeave } from './builder/StudioHeader'
import s from './AccountAccess.module.css'

type Site = AccountView['sites'][number]
type Area = 'site' | 'accounts' | 'security'
type Operation = AccountCommand['action']
type Edit = { action: Operation; grant?: Grant; trigger: HTMLButtonElement }
type Submit = (command: AccountCommand) => void
type Selection = { actor: number; area: Area; site?: number; account?: number }

const areas = { site: '本站人员与交接', accounts: '平台账号与授权', security: '账号与服务安全' }
const operations: Record<Operation, string> = {
  bind: '绑定人员', revoke: '撤销授权', handover: '交接职责', convert: '确认旧账号转换',
  signOut: '回收会话', freeze: '冻结账号', unfreeze: '解冻账号', request: '申请授权',
  dismiss: '办结申请', requireStrong: '强制使用强验证',
}
const strongState = {
  unconfigured: '强验证未配置。需先接入一次性验证服务。',
  unavailable: '强验证服务不可用。管理操作已暂停，请联系安全管理员恢复服务。',
  available: '强验证服务已配置，尚未强制使用。',
  required: '平台已要求强验证。每次授权与安全变更都需新的验证凭证。',
}
const legacy: Record<string, string> = {
  super_admin: '平台超级管理员', site_admin: '子公司管理员', site_editor: '子公司内容编辑',
  business: '商务专员', hr: '招聘专员', compliance: '合规专员', procurement: '招采专员',
}
const duties = Object.keys(dutyLabels) as Duty[]
const maxDuration = 30 * 24 * 60 * 60 * 1000
const date = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false })
const localInput = (time: number) => {
  const instant = new Date(time)
  return new Date(time - instant.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const unique = (labels: string[]) => [...new Set(labels)].join('、')

function RoleSummary({ grants }: { grants: GrantInput[] }) {
  const labels = [...new Set(grants.map(grant => dutyLabels[grant.duty]))]
  return <span className={s.post} title={labels.join('、')}>
    {labels.slice(0, 2).join('、') || '—'}{labels.length > 2 && <small>共 {labels.length} 项职责</small>}
  </span>
}
const siteTitle = (site: Site) => site.shortName || site.name
const siteLabel = (view: AccountView, id?: number) => {
  if (!id) return '平台'
  const site = view.sites.find(item => item.id === id)
  return site ? siteTitle(site) : '站点 #' + id
}

function ranges(grant: GrantInput) {
  if (grantTemplates[grant.duty].platform) return ['平台']
  const resources = grant.resource ? [grant.resource] : grantTemplates[grant.duty].resources
  const scope = (grant.objectId ? ' #' + grant.objectId : '') +
    (grant.locale ? (grant.locale === 'zh' ? ' · 中文' : ' · 英文') : '')
  return resources.map(key => resourceLabels[key] + scope)
}

const canBindCreator = (person: AccountRow) => person.creatorEligible === true && !person.frozen
const inactiveCreator = (person: AccountRow, grant: GrantInput) => grant.duty === 'creator' && !canBindCreator(person)
const assigned = (person: AccountRow, grant: GrantInput) => active(grant) && !inactiveCreator(person, grant)

function Notice({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
  return <div className={s.note + (warn ? ' ' + s.warn : '')}>
    <SymbolIcon name="info" /><div>{children}</div>
  </div>
}

function GrantSummary({ view, person, grant }: { view: AccountView; person: AccountRow; grant: GrantInput }) {
  return <>
    <b>{siteLabel(view, grant.site)} · {dutyLabels[grant.duty]}</b>
    {grant.site && <small>{ranges(grant).join('、')}</small>}
    <div className={s.row}>{grant.actions.map(a => actionLabels[a]).join('、')}</div>
    <small>{inactiveCreator(person, grant) ? '建站职责不生效' :
      grant.expiresAt ? date(grant.expiresAt) + (active(grant) ? ' 到期' : ' 已过期') : '长期有效'}</small>
  </>
}

function LegacyNotice({ person }: { person: AccountRow }) {
  if (!person.legacyRole) return null
  if (person.legacyRole === 'super_admin') return <Notice>
    有效的超级管理员拥有全部网站的操作权限，包括编辑和发布，无需逐站授权。
  </Notice>
  return <Notice warn>
    旧角色为{legacy[person.legacyRole] || person.legacyRole}。当前按下列范围兼容，首次调整会保存逐站授权。
    {person.legacyRole === 'site_admin' && '人员管理和业务收件需另行授权。'}
    {person.legacyRole === 'site_editor' && '仅限页面、新闻和产品，发布与上传需另行授权。'}
  </Notice>
}

function GrantFields({ view, person, site }: { view: AccountView; person: AccountRow; site?: Site }) {
  const [duty, setDuty] = useState<Duty | ''>('')
  const [resource, setResource] = useState<Resource | ''>('')
  const [locale, setLocale] = useState('')
  const [temporary, setTemporary] = useState(false)
  const template = duty && grantTemplates[duty]
  const resources = template && template.resources
  const scoped = ['pages', 'posts', 'products'].includes(resource)
  const actions = template && template.actions.filter(a =>
    (!locale || a === 'read' || a === 'preview') &&
    (resource !== 'redirects' || (a !== 'people' && a !== 'handover')))
  return <>
    <label>职责
      <select name="duty" required value={duty} onChange={event => {
        const key = event.target.value as Duty | ''
        const options = key ? grantTemplates[key].resources : []
        setDuty(key)
        setResource(options.length === 1 ? options[0] : '')
        setLocale('')
        setTemporary(false)
      }}>
        <option value="">请选择职责</option>
        {[false, true].map(platform => <optgroup key={String(platform)} label={platform ? '平台职责' : '站内职责'}>
          {duties.filter(key => grantTemplates[key].platform === platform &&
            (key !== 'creator' || canBindCreator(person))).map(key =>
            <option key={key} value={key} disabled={!platform && !view.sites.length}>{dutyLabels[key]}</option>)}
        </optgroup>)}
      </select>
    </label>
    {template && !template.platform && resources && <>
      <label>仅限网站
        <select name="site" defaultValue={site?.id ?? ''} required>
          <option value="">请选择网站</option>
          {view.sites.map(item => <option key={item.id} value={item.id}>{item.name} · #{item.id}</option>)}
        </select>
      </label>
      <label>管理范围
        <select name="resource" value={resource} onChange={event => {
          setResource(event.target.value as Resource | '')
          setLocale('')
        }}>
          {resources.length > 1 && <option value="">本职责全部范围</option>}
          {resources.map(key => <option key={key} value={key}>{resourceLabels[key]}</option>)}
        </select>
        {!resource && <small>{resources.map(key => resourceLabels[key]).join('、')}</small>}
      </label>
      {resource && duty !== 'analyst' && duty !== 'queue_analyst' &&
        !['sites','links','accounts','sharing','intake','contacts'].includes(resource) && <label key={resource}>
        {resource === 'form' ? '指定表单编号' : '限定对象编号（留空包含此类全部对象）'}
        <input name="objectId" type="number" min={1} step={1} max={Number.MAX_SAFE_INTEGER} required={resource === 'form'} />
      </label>}
      {scoped && <label>语种
        <select name="locale" value={locale} onChange={event => setLocale(event.target.value)}>
          <option value="">全部语种</option><option value="zh">中文</option><option value="en">英文</option>
        </select>
        {locale && <small>限定语种时只能查看或预览，不能修改双语共用字段。</small>}
      </label>}
    </>}
    {actions && <fieldset key={duty + ':' + resource + ':' + locale}>
      <legend>允许的操作（至少选择一项）</legend>
      <div className={s.row}>{actions.map(key => <label className={s.check} key={key}>
        <input type="checkbox" name="actions" value={key} />{actionLabels[key]}
      </label>)}</div>
    </fieldset>}
    {duty && (duty === 'security' || duty === 'accounts' || duty === 'creator'
      ? <small>此职责需要长期责任人，交接时请先安排其他管理员。</small>
      : <><label className={s.check}>
        <input type="checkbox" checked={temporary} onChange={event => setTemporary(event.target.checked)} />
        临时授权（最长 30 天）
      </label>
      {temporary && <label>到期时间（本机时区）
        <input name="expiresAt" type="datetime-local" required min={localInput(Date.now())} max={localInput(Date.now() + maxDuration)} />
      </label>}</>)}
  </>
}

function grantFrom(data: FormData): GrantInput {
  const grant: GrantInput = {
    duty: data.get('duty') as Duty,
    actions: data.getAll('actions') as Action[],
  }
  if (data.get('site')) grant.site = Number(data.get('site'))
  if (data.get('resource')) grant.resource = data.get('resource') as Resource
  if (data.get('objectId')) grant.objectId = Number(data.get('objectId'))
  if (data.get('locale')) grant.locale = data.get('locale') as GrantInput['locale']
  if (data.get('expiresAt')) {
    const expires = new Date(String(data.get('expiresAt'))).getTime()
    const now = Date.now()
    if (!Number.isFinite(expires) || expires <= now || expires > now + maxDuration) {
      throw new Error('请选择未来 30 天内的到期时间。')
    }
    grant.expiresAt = new Date(expires).toISOString()
  }
  if (!grant.actions.length) throw new Error('请勾选允许的操作。')
  if (!validGrant(grant)) throw new Error('请核对职责、管理范围和允许的操作。')
  return grant
}

const effect: Record<Operation, string> = {
  bind: '本次只新增勾选的权限，原有授权保留。如有申请将一并办结。对方需要重新登录。',
  revoke: '立即撤销这一项授权，回收旧会话。其他授权保留。涉及未结工作时，请优先办理交接。',
  handover: '先核对未结工作。接手人须已具备同站同职责的全部所需权限，期限不能短于原授权。交接将转交范围内已领取的未结来件并撤销原授权。',
  convert: '确认按下列清单保存授权。转换后该账号需要重新登录。',
  signOut: '将回收该账号的全部会话，下次访问需要重新登录。',
  freeze: '立即暂停该账号在所有站点和平台的访问，回收全部会话。请安排接手人处理未结工作。',
  unfreeze: '解除冻结后，账号可重新登录。已过期和已撤销的权限不会恢复。',
  request: '请写明所需网站、职责、工作范围和期限。申请由平台授权人处理，请勿填写来件内容或凭据。',
  dismiss: '仅办结这条申请，不新增任何授权。如需授权，请取消后绑定相应职责。',
  requireStrong: '开启后，授权与安全变更都需一次性验证凭证。请先确认其他管理员也可完成验证。',
}

function CommandForm({ view, site, person, edit, onCancel, onSubmit }: {
  view: AccountView; site?: Site; person: AccountRow; edit: Edit; onCancel: () => void; onSubmit: Submit
}) {
  const { action, grant } = edit
  const [message, setMessage] = useState('')
  const successors = action === 'handover' && grant ? view.accounts.filter(candidate =>
    candidate.id !== person.id && !candidate.frozen && candidate.grants.some(item => covers(item, grant))) : []
  const needsProof = action === 'requireStrong' || (action !== 'request' && view.strong === 'required')
  const showLegacy = person.legacyRole && ['convert', 'bind', 'revoke', 'signOut', 'freeze'].includes(action)
  const blocked = action !== 'request' && view.strong === 'unavailable'
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (blocked) return
    const data = new FormData(event.currentTarget)
    const reason = String(data.get('reason') ?? '').trim()
    if (!reason) return setMessage('请填写申请内容或操作原因。')
    const command: AccountCommand = {
      action, sessionScope: view.sessionScope, target: person.id, version: person.version, reason, requestId: crypto.randomUUID(),
    }
    if (grant) command.grantId = grant.id
    if (action === 'bind') {
      try { command.grant = grantFrom(data) }
      catch (error) { return setMessage(error instanceof Error ? error.message : '请核对授权范围。') }
    }
    if (action === 'handover') {
      const successor = successors.find(item => item.id === Number(data.get('successor')))
      if (!successor) return setMessage('请先选择已获相应权限的接手人。')
      command.successor = successor.id
      command.successorVersion = successor.version
    }
    if (needsProof) {
      command.proof = String(data.get('proof') ?? '').trim()
      if (!command.proof) return setMessage('请填写一次性验证凭证。')
    }
    onSubmit(command)
  }
  return <>
    <div className={s.split + ' ' + s.head}>
      <h3>{operations[action]}</h3>
      <button className={s.link} type="button" onClick={onCancel}>取消</button>
    </div>
    <form className={s.form} onSubmit={submit} autoComplete="off" onKeyDown={event => {
      if (event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.key !== 'Escape') return
      event.preventDefault()
      onCancel()
    }}>
      {action !== 'requireStrong' && <div><b>{person.name} · #{person.id}</b><small>{person.email}</small></div>}
      <Notice warn={['freeze', 'revoke', 'requireStrong'].includes(action)}>{effect[action]}</Notice>
      {showLegacy && <>
        <LegacyNotice person={person} />
        <details open={action === 'convert'} className={s.entry}>
          <summary>转换后的授权清单</summary>
          {person.grants.map(item => <div key={item.id} className={s.entry}>
            <GrantSummary view={view} person={person} grant={item} />
            {action === 'revoke' && item.id === grant?.id && <small>本次撤销</small>}
          </div>)}
          {!person.grants.length && <p>无授权</p>}
        </details>
      </>}
      {grant && <div><GrantSummary view={view} person={person} grant={grant} /></div>}
      {person.request && ['request', 'dismiss', 'bind'].includes(action) &&
        <div><b>待处理申请</b><p>{person.request}</p></div>}
      {action === 'bind' && <GrantFields view={view} person={person} site={site} />}
      {action === 'handover' && (successors.length ? <>
        <label>接手人
          <select name="successor" required defaultValue="">
            <option value="">请选择接手人</option>
            {successors.map(item => <option value={item.id} key={item.id}>{item.name} · #{item.id}</option>)}
          </select>
        </label>
        <label className={s.check}>
          <input type="checkbox" required />已与接手人核对未结工作及影响范围
        </label>
      </> : <Notice warn>暂无符合条件的接手人。请先联系平台授权人安排相应权限。</Notice>)}
      <label>{action === 'request' ? '申请内容' : '操作原因'}
        <textarea name="reason" rows={3} required maxLength={200} />
      </label>
      {needsProof && <label>一次性验证凭证
        <input name="proof" type="password" required maxLength={2048} autoComplete="one-time-code" />
      </label>}
      {blocked && <Notice warn>{strongState.unavailable}</Notice>}
      {message && <div role="alert"><Notice warn>{message}</Notice></div>}
      <div className={s.split}>
        <button type="button" className={s.btn} onClick={onCancel}>取消</button>
        <button type="submit" className={s.btn + ' ' + s.primary}
          disabled={blocked || (action === 'handover' && !successors.length)}>
          {action === 'request' ? '提交申请' : action === 'convert' ? '确认转换' : '确认' + operations[action]}
        </button>
      </div>
    </form>
  </>
}

function Details({ person, view, area, site, begin }: {
  person: AccountRow; view: AccountView; area: Area; site?: Site; begin: (edit: Edit) => void
}) {
  const admin = area === 'accounts' && view.manage
  const security = area === 'security' && view.security
  const self = person.id === view.actorId
  const grants = area === 'site' && site ? person.grants.filter(item => item.site === site.id) : person.grants
  const events = area === 'site' ? [] : view.events.filter(event => event.target === person.id)
  const bound = grants.some(item => assigned(person, item))
  const blocked = view.strong === 'unavailable'
  const actionButton = (action: Operation, grant?: Grant, danger = false) =>
    <button type="button" className={danger ? s.btn + ' ' + s.danger : s.link}
      data-operation={action} data-grant={grant?.id}
      disabled={blocked && action !== 'request'} onClick={event => begin({ action, grant, trigger: event.currentTarget })}>
      {operations[action]}
    </button>
  return <>
    <div className={s.head + ' ' + s.split}>
      <h3>权限详情</h3>
      {admin && !self && !person.frozen &&
        <button type="button" className={s.link} disabled={blocked} data-operation="bind"
          onClick={event => begin({ action: 'bind', trigger: event.currentTarget })}>
          <SymbolIcon name="add" />新增职责
        </button>}
    </div>
    <div className={s.detail}>
      <div>
        <div className={s.selected}>
          <b className={s.avatar} aria-hidden>{person.name.charAt(0)}</b>
          <div>
            <h3>{person.name}</h3>
            <div className={s.sub}>{unique(grants.filter(item => assigned(person, item)).map(item => dutyLabels[item.duty])) || '未绑定'}</div>
            <small>账号 #{person.id}{area !== 'site' && person.email ? ' · ' + person.email : ''}</small>
          </div>
        </div>
        {area === 'site' && site && <div className={s.company}>
          <div><b>{siteTitle(site)}</b><small>{siteTitle(site) === site.name ? '网站 #' + site.id : site.name}</small></div>
        </div>}
        {admin && <LegacyNotice person={person} />}
        {security && typeof person.sessions === 'number' && <p className={s.entry}>登录会话 {person.sessions} 个</p>}
        {person.request && (admin || self) && <div className={s.entry}>
          <b>待处理申请</b><p>{person.request}</p>{admin && actionButton('dismiss')}
        </div>}
      </div>
      <div className={s.entries}>
        <h4>逐站授权明细（{grants.length}）</h4>
        {grants.map(grant => <div key={grant.id}>
          <GrantSummary grant={grant} person={person} view={view} />
          <div className={s.split}>
            <span className={s.row + ' ' + (assigned(person, grant) && !person.frozen ? s.accent : s.sub)}>
              {assigned(person, grant) && !person.frozen ? <><SymbolIcon name="check" />已绑定</> :
                <><SymbolIcon name="lock" />{person.frozen ? '已冻结' : inactiveCreator(person, grant) ? '不生效' : '已过期'}</>}
            </span>
            {grant.site && active(grant) && (admin || (area === 'site' && (view.manage || site?.handover))) && actionButton('handover', grant)}
            {(admin || (security && grant.expiresAt)) && actionButton('revoke', grant, true)}
          </div>
        </div>)}
        {!grants.length && <p className={s.sub}>暂无授权。</p>}
      </div>
      <div className={s.closing}>
        {area === 'site' && <Notice>{site
          ? '交接仅影响本站所选职责，其他站点的权限不变。'
          : '请向平台授权人说明所需网站、职责和期限。'}</Notice>}
        {admin && <Notice>撤销所选授权后，其他授权保留。最后一位管理员须先安排接手人。</Notice>}
        {security && <Notice warn={person.frozen}>{person.frozen
          ? '该账号已冻结。解冻后需重新登录。'
          : '冻结将暂停所有站点和平台访问。仅需结束登录时，请回收会话。'}</Notice>}
        <footer className={s.split}>
          {self && !person.request && actionButton('request')}
          {admin && person.legacyRole && actionButton('convert')}
          {security && actionButton('signOut')}
          {security && (person.frozen ? actionButton('unfreeze') : actionButton('freeze', undefined, true))}
          {!bound && !person.frozen && admin && self && <small>不能给自己新增授权。</small>}
        </footer>
        {(admin || security) && <details className={s.entry}>
          <summary><SymbolIcon name="history" /> 变更记录</summary>
          {events.map((event, index) => <div className={s.entry} key={index}>
            <b>{operations[event.action as Operation] ?? '账号变更'}</b>
            <small>{date(event.time)} · 操作人 #{event.actor}
              {event.successor && <> · 接手人 #{event.successor}</>}
              {event.duty && <> · {siteLabel(view, event.site)} · {dutyLabels[event.duty]}</>}
            </small><p>{event.reason}</p>
          </div>)}
          {!events.length && <p className={s.sub}>暂无可见记录。</p>}
        </details>}
      </div>
    </div>
  </>
}

const leaveWorkspace = (go: () => void) => go()

function Workspace({ view, onSubmit, reload, previous }: {
  view: AccountView; onSubmit: Submit; reload: () => void; previous: React.RefObject<Selection | undefined>
}) {
  const actor = view.accounts.find(person => person.id === view.actorId)
  const sections = (Object.keys(areas) as Area[]).filter(key => {
    if (key === 'accounts') return view.manage
    if (key === 'security') return view.security
    return view.sites.length || (!view.manage && !view.security)
  })
  const last = previous.current?.actor === view.actorId ? previous.current : undefined
  const [area, setArea] = useState<Area>(last && sections.includes(last.area) ? last.area :
    view.manage ? 'accounts' : view.security ? 'security' : 'site')
  const [siteId, setSiteId] = useState(view.sites.find(item => item.id === last?.site)?.id ?? view.sites[0]?.id)
  const site = view.sites.find(item => item.id === siteId)
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('')
  const [selection, setSelection] = useState(last?.account)
  const [edit, setEdit] = useState<Edit>()
  // Edit includes confirmation. Submitting or reloading unmounts this guard.
  useStudioLeave(edit ? false : leaveWorkspace)
  const aside = useRef<HTMLElement>(null)
  const admin = area === 'accounts' && view.manage
  const security = area === 'security' && view.security
  const people = view.manage || site?.handover || site?.people
  const ownOnly = area === 'site' && (!site || !people)
  const grantsFor = (person: AccountRow) => area === 'site' && site
    ? person.grants.filter(grant => grant.site === siteId) : person.grants
  const accounts = area !== 'site' ? view.accounts : view.accounts.filter(person =>
    ownOnly ? person.id === view.actorId : grantsFor(person).length > 0)
  const available = new Set(accounts.flatMap(person => grantsFor(person).map(grant => grant.duty)))
  const results = accounts.filter(person =>
    (person.name + ' ' + person.id + (area === 'site' ? '' : ' ' + (person.email || '')))
      .toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()) &&
    (!role || grantsFor(person).some(grant => grant.duty === role)))
  const selected = results.find(person => person.id === selection) ?? results[0]
  const target = edit?.action === 'request' || edit?.action === 'requireStrong' ? actor : selected
  const blocked = view.strong === 'unavailable'
  const count = accounts.filter(person => !person.frozen && grantsFor(person).some(grant => assigned(person, grant))).length

  useEffect(() => {
    previous.current = { actor: view.actorId, area, site: siteId, account: selected?.id }
  }, [area, siteId, previous, selected?.id, view.actorId])

  function reset() {
    setSelection(undefined)
    setEdit(undefined)
    setQuery('')
    setRole('')
  }
  function focusDetails() {
    requestAnimationFrame(() => {
      const panel = aside.current
      if (!panel) return
      panel.focus({ preventScroll: true })
      panel.scrollIntoView({ block: panel.offsetHeight > window.innerHeight ? 'start' : 'nearest' })
    })
  }
  function begin(next: Edit) {
    setEdit(next)
    focusDetails()
  }
  function cancel() {
    setEdit(undefined)
    if (!edit) return
    requestAnimationFrame(() => {
      if (edit.trigger.isConnected) return edit.trigger.focus()
      // The form replaces the details. Restore the exact grant's newly mounted action.
      const buttons = aside.current?.querySelectorAll<HTMLButtonElement>('button[data-operation]')
      const source = Array.from(buttons ?? []).find(button =>
        button.dataset.operation === edit.action && button.dataset.grant === edit.grant?.id)
      const target = source ?? aside.current
      target?.focus()
    })
  }

  if (ownOnly && !site && !view.manage && !view.security && actor && !actor.grants.length) {
    return <div className={s.stack}>
      <div className={s.heading + ' ' + s.split}><h2>申请授权</h2></div>
      <section className={s.panel}>
        <div className={s.form}>
          <Notice>请说明所需网站、工作内容和期限，由平台授权人处理。</Notice>
          {!edit && <div className={s.row}>
            <button type="button" className={s.btn + ' ' + s.primary} onClick={event => begin({ action: 'request', trigger: event.currentTarget })}>
              申请授权
            </button>
            <button type="button" className={s.link} onClick={reload}>刷新权限</button>
          </div>}
        </div>
        {edit && <CommandForm view={view} person={actor} edit={edit}
          onCancel={() => setEdit(undefined)} onSubmit={onSubmit} />}
      </section>
    </div>
  }

  const siteScope = area === 'site' && site &&
    <span className={s.sub + ' ' + s.row + ' ' + s.siteScope}>
      <SymbolIcon name="verified_user" />当前操作仅限{siteTitle(site)}
    </span>

  return <>
    <PageHeader title={ownOnly ? '我的权限' : '人员与权限'} actions={!edit && <>
        {admin && <>
          {!blocked && <a className={s.btn} href="/admin/collections/users/create">新建账号</a>}
          <button type="button" className={s.btn + ' ' + s.primary}
            disabled={blocked || !selected || selected.id === view.actorId || selected.frozen}
            title={selected && selected.id !== view.actorId && !selected.frozen ? undefined : '请先选择其他未冻结的账号'}
            onClick={event => begin({ action: 'bind', trigger: event.currentTarget })}>
            <SymbolIcon name="add" />绑定人员
          </button>
        </>}
        {area === 'site' && actor && !actor.request &&
          <button type="button" className={s.btn + ' ' + s.primary} onClick={event => begin({ action: 'request', trigger: event.currentTarget })}>
            申请授权
          </button>}
        {security && actor && view.strong === 'available' &&
          <button type="button" className={s.btn + ' ' + s.primary} onClick={event => begin({ action: 'requireStrong', trigger: event.currentTarget })}>
            强制使用强验证
          </button>}
    </>} />
    <div className={s.tools + ' ' + s.split}>
      {sections.length > 1 && <div className={s.segments} role="group" aria-label="人员管理范围">
        {sections.map(key => <button type="button" key={key} aria-pressed={area === key}
          onClick={() => { if (key !== area) { setArea(key); reset() } }}><span>{areas[key]}</span></button>)}
      </div>}
      {area === 'site' && site && <label className={s.filter}>
        <select aria-label="切换网站" value={siteId} onChange={event => { setSiteId(Number(event.target.value)); reset() }}>
          {view.sites.map(item => <option key={item.id} value={item.id}>{siteTitle(item)} · #{item.id}</option>)}
        </select>
      </label>}
      {siteScope}
      {(security || blocked || admin) &&
        <Notice warn={blocked || view.strong === 'unconfigured'}>{strongState[view.strong]}</Notice>}
    </div>
    <MasterDetail balanced>
      <section className={s.panel + ' ' + s.roster} aria-label={area === 'site' ? '本站人员' : '平台账号'}>
        <FilterBar label="筛选人员">
          {!ownOnly && <>
            <label className={s.search}>
              <SymbolIcon name="search" />
              <input type="search" aria-label="搜索姓名或账号编号" placeholder={area === 'site' ? '搜索姓名或账号编号' : '搜索姓名、邮箱或账号编号'} value={query}
                onChange={event => { setQuery(event.target.value); setSelection(undefined); setEdit(undefined) }} />
            </label>
            <label className={s.filter}>
              <SymbolIcon name="filter_list" />
              <select value={role} aria-label="按职责筛选"
                onChange={event => { setRole(event.target.value); setSelection(undefined); setEdit(undefined) }}>
                <option value="">全部职责</option>
                {duties.filter(duty => available.has(duty)).map(duty =>
                  <option key={duty} value={duty}>{dutyLabels[duty]}</option>)}
              </select>
            </label>
          </>}
          <button className={s.btn} type="button" onClick={reload}><SymbolIcon name="refresh" />刷新权限</button>
        </FilterBar>
        <div className={s.columns + ' ' + s.labels}>
          <span>账号与姓名</span><span>职责</span><span>管理范围</span><span>账号状态</span><span>操作</span>
        </div>
        {results.map(person => {
          const records = grantsFor(person)
          const grants = records.filter(grant => assigned(person, grant))
          const current = person.id === selected?.id
          const status = person.frozen ? '已冻结' : admin && person.request ? '待处理' :
            grants.length ? '已绑定' : records.some(grant => inactiveCreator(person, grant)) ? '不生效' :
              records.length ? '已过期' : '未绑定'
          return <button key={person.id} type="button" className={s.columns + ' ' + s.member}
            aria-pressed={current} onClick={() => { setSelection(person.id); setEdit(undefined); focusDetails() }}>
            <b><span className={s.avatar} aria-hidden>{person.name.charAt(0)}</span>
              <span>{person.name}<small>{area !== 'site' && person.email || '#' + person.id}</small></span>
            </b>
            <RoleSummary grants={grants} />
            <span className={s.area}>{unique(area === 'site' ? grants.flatMap(ranges) :
              grants.map(grant => siteLabel(view, grant.site))) || '—'}</span>
            <span className={s.badge}>
              <StatusBadge tone={status === '已绑定' ? 'verified' : status === '待处理' ? 'warning' : 'neutral'}>{status}</StatusBadge>
            </span>
            <b className={s.row + ' ' + s.accent}>{current ? '查看中' : '查看'}<SymbolIcon name="chevron_right" /></b>
          </button>
        })}
        {!results.length && <div className={s.empty}>{accounts.length ? '没有符合条件的人员。' : '暂无可见人员。'}</div>}
        <footer className={s.split}>
          <span className={s.sub}>已绑定 {count} 人 / 共 {accounts.length} 个可见账号</span>
        </footer>
      </section>
      <aside ref={aside} className={s.panel} tabIndex={-1} aria-label={edit ? operations[edit.action] : '权限详情'}>
        {edit && target ? <CommandForm key={target.id + ':' + edit.action + ':' + edit.grant?.id}
          view={view} person={target} edit={edit} site={area === 'site' ? site : undefined}
          onCancel={cancel} onSubmit={onSubmit} />
          : selected ? <Details key={selected.id} person={selected} view={view} area={area} site={site} begin={begin} />
            : <div className={s.empty}>选择人员后查看授权范围。</div>}
      </aside>
    </MasterDetail>
  </>
}

const endpoint = '/api/account-access'
const accessRequest = { credentials: 'same-origin', cache: 'no-store', redirect: 'error' } as const

export function AccountAccess() {
  const router = useRouter()
  const [view, setView] = useState<AccountView>()
  const [feedback, setFeedback] = useState<{ text: string; warn?: boolean }>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useStudioLeave(saving ? false : leaveWorkspace)
  const busy = useRef(false)
  const previous = useRef<Selection | undefined>(undefined)
  const read = useRef<AbortController | null>(null)
  const channel = useRef<BroadcastChannel | null>(null)

  const reload = useCallback(async () => {
    if (busy.current) return
    read.current?.abort()
    const controller = new AbortController()
    read.current = controller
    setView(undefined)
    setError('')
    try {
      const response = await fetch(endpoint, { ...accessRequest, signal: controller.signal })
      if (controller.signal.aborted) return
      if (response.status === 401 || response.status === 403) {
        setError('当前会话已失效或权限已变更，请重新登录。')
        return
      }
      if (!response.ok) throw new Error()
      const current: AccountView = await response.json()
      if (!current.actorId || !Array.isArray(current.accounts) || !Array.isArray(current.sites)) throw new Error()
      if (!controller.signal.aborted) setView(current)
    } catch {
      if (!controller.signal.aborted) setError('暂时无法读取最新权限，请重新加载。')
    }
  }, [])

  useEffect(() => {
    void reload()
    const invalidate = () => {
      setFeedback(undefined)
      void reload()
    }
    const hide = () => { read.current?.abort(); setView(undefined) }
    const show = (event: PageTransitionEvent) => { if (event.persisted) invalidate() }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', show)
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel('qianyu-account-access')
      channel.current.onmessage = invalidate
    }
    return () => {
      read.current?.abort()
      channel.current?.close()
      channel.current = null
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', show)
    }
  }, [reload])

  useEffect(() => {
    if (!view) return
    const now = Date.now()
    const deadlines = view.accounts.flatMap(person => person.grants.flatMap(grant =>
      grant.expiresAt && Date.parse(grant.expiresAt) > now ? [Date.parse(grant.expiresAt)] : []))
    if (!deadlines.length) return
    const next = deadlines.reduce((a, b) => Math.min(a, b))
    const timer = window.setTimeout(reload, Math.min(next - now, 2 ** 31 - 1))
    return () => window.clearTimeout(timer)
  }, [reload, view])

  async function submit(command: AccountCommand) {
    if (busy.current) return
    busy.current = true
    read.current?.abort()
    setSaving(true)
    setView(undefined)
    setFeedback(undefined)
    try {
      const response = await fetch(endpoint, {
        ...accessRequest, method: 'POST', body: JSON.stringify(command),
        headers: { 'Content-Type': 'application/json', 'X-Qianyu-Request': 'account-access' },
      })
      const result = await response.json()
      if (response.ok && result?.ok === true) {
        setFeedback({ text: operations[command.action] + '操作已完成。' })
        channel.current?.postMessage('changed')
        router.refresh()
      } else if (typeof result?.error === 'string') {
        setFeedback({ text: result.error, warn: true })
      } else throw new Error()
    } catch {
      setFeedback({ text: '尚未确认操作结果，请核对最新权限和变更记录，避免重复提交。', warn: true })
    } finally {
      busy.current = false
      setSaving(false)
      void reload()
    }
  }

  return <section className={s.account} aria-label="人员与账号安全">
    <div className={s.frame}>
      {feedback && <div role="status"><Notice warn={feedback.warn}>{feedback.text}</Notice></div>}
      {error ? <div className={s.empty + ' ' + s.split} role="alert">
        {error}<button type="button" className={s.link} onClick={() => void reload()}>重新加载</button>
      </div> : view ? <Workspace view={view} onSubmit={submit} reload={() => void reload()} previous={previous} />
        : <div className={s.empty} role="status">{saving ? '正在提交操作…' : '正在读取授权范围…'}</div>}
    </div>
  </section>
}
