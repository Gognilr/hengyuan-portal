'use client'

import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { MasterDetail } from '../ui/MasterDetail'
import { PageHeader } from '../ui/PageHeader'
import { useCaseLock } from './IntakeWorkspace'
import type { ProtectedRoute, ProtectedSettings as Settings } from '../../../lib/intake/protected-contract'
import { language, type Locale } from './contracts'
import { same } from './merge'
import { titles, useProtectedRead, useProtectedWrite, validSettings, type ProtectedScope } from './protected-view'
import { Dialog, Notice, useLeaveWarning } from './ui'
import a from './management.module.css'
import i from './intake.module.css'
import s from './studio.module.css'

type Props = { scope:ProtectedScope; name:string; onBack:()=>void; backLabel:string; onLock:(locked:boolean)=>void }
type Action = 'save'|'cleanup'
type Confirm = Action|'back'|'reload'
const labels = { save:'保存受理设置', cleanup:'清理到期来件', back:'离开受理设置', reload:'重新读取' }
function emptyRoute(locale:Locale):ProtectedRoute {
  return {locale,guidance:'',authority:'',approved:false,open:false,recipientId:null,purpose:'',reason:'',notice:'',
    noticeVersion:'',retentionDays:0,query:false,attachment:false,anonymous:false}
}

function problem(row:ProtectedRoute,base:Settings) {
  if (row.approved && (!row.guidance.trim() || !row.authority.trim())) return '请填写核准指引和授权依据。'
  if (!row.open) return
  if (!base.enabled) return '本站收件模块已关闭，请改为不收新件。'
  if (!base.recipients.some(person => person.id === row.recipientId)) return '请指定本通道有权收件的人员。'
  if (!row.purpose.trim() || !row.reason.trim() || !row.notice.trim() || !row.noticeVersion.trim()) {
    return '请填写用途、必填理由、隐私告知和告知版本。'
  }
  if (!Number.isSafeInteger(row.retentionDays) || row.retentionDays<1 || row.retentionDays>3650) return '请填写 1 至 3650 的整数天数。'
  if (row.query && !base.selfService) return '未启用自助服务，请取消回执查询。'
  if (!row.approved) return '请核对受理设置及启用依据。'
}

function RouteFields({row,base,change}:{row:ProtectedRoute;base:Settings;change:(row:ProtectedRoute)=>void}) {
  const report = base.queue === 'report'
  const selected = base.recipients.some(person => person.id === row.recipientId)
  const update = (patch:Partial<ProtectedRoute>) => change({...row,approved:false,...patch})
  return <>
    <label>受理方式
      <select value={row.open ? 'open' : 'guide'} onChange={e => update({open:e.target.value === 'open'})}>
        <option value="guide">不收新件</option>
        <option value="open" disabled={!base.enabled || !base.recipients.length}>开放受理</option>
      </select>
    </label>
    <label>授权依据（仅内部可见）
      <input maxLength={200} value={row.authority} onChange={e => update({authority:e.target.value})}/>
    </label>
    <label className={a.full}>对外指引
      <textarea rows={3} value={row.guidance} maxLength={1000} onChange={e => update({guidance:e.target.value})}/>
      <small>不收新件或收件模块关闭时，只展示核准后的指引。未核准则收起入口。</small>
    </label>
    {!base.recipients.length && <div className={a.full}><Notice tone="warning">
      本通道暂无获授权的接收人，不能开放受理。
    </Notice></div>}
    {row.open && <>
      <label>指定收件人
        <select value={row.recipientId ?? ''} onChange={e => update({recipientId:e.target.value ? Number(e.target.value) : null})}>
          <option value="">选择本通道收件人</option>
          {!selected && row.recipientId !== null && <option value={row.recipientId} disabled>原收件人已不可用</option>}
          {base.recipients.map(person =>
            <option key={person.id} value={person.id}>{person.name} · #{person.id}</option>)}
        </select>
      </label>
      <label>收件用途<input value={row.purpose} maxLength={200} onChange={e => update({purpose:e.target.value})}/></label>
      <label className={a.full}>必填理由
        <textarea rows={2} value={row.reason} maxLength={500} onChange={e => update({reason:e.target.value})}/>
      </label>
      <label className={a.full}>隐私告知
        <textarea rows={5} value={row.notice} maxLength={3000} onChange={e => update({notice:e.target.value})}/>
      </label>
      <label>告知版本<input value={row.noticeVersion} maxLength={80} onChange={e => update({noticeVersion:e.target.value})}/></label>
      <label>保留天数<input type="number" inputMode="numeric" min={1} max={3650} step={1}
        value={row.retentionDays || ''} onChange={e => update({retentionDays:Number(e.target.value)})}/></label>
      <label className={a.switch}><input type="checkbox" checked={row.attachment}
        onChange={e => update({attachment:e.target.checked})}/>允许提交专用附件</label>
      <label className={a.switch}><input type="checkbox" checked={row.anonymous}
        onChange={e => update({anonymous:e.target.checked})}/>{report ? '允许匿名举报' : '允许匿名投诉建议'}</label>
      <label className={a.switch}><input type="checkbox" checked={row.query} disabled={!base.selfService && !row.query}
        onChange={e => update({query:e.target.checked})}/>允许凭回执查询进度</label>
      <small className={a.full}>{!base.selfService ? '须先启用本站自助服务。' : report ?
        '查询仅显示固定的进度提示。' : '办结后仅向查询人展示已复核的答复，内部记录不公开。'}</small>
    </>}
    <label className={a.full+' '+a.switch}><input type="checkbox" checked={row.approved}
      onChange={e => update({approved:e.target.checked})}/>
      {row.open ? '已核准指引、收件人、告知、保留规则和启用依据' : '已核准指引及其授权依据'}</label>
  </>
}

function Impact({routes,base}:{routes:ProtectedRoute[];base:Settings}) {
  return <div className={a.summary}>
    <strong>保存后仅应用于本站{titles[base.queue]}</strong>
    <ul className={a.changes}>{routes.map(row => {
      const person = base.recipients.find(p => p.id === row.recipientId)
      const state = row.locale === 'en' && !base.bilingual ? '语言已停用，保留原设置' :
        !row.approved ? '未核准，不展示入口' : !base.enabled || !row.open || !person ? '仅展示核准指引' :
          ['开放受理',person.name,'保留 '+row.retentionDays+' 天',row.attachment && '允许附件',
            row.anonymous && '允许匿名',row.query && '允许查询'].filter(Boolean).join(' · ')
      return <li key={row.locale}><b>{language(row.locale)}</b><span>{state}</span></li>
    })}</ul>
    <small>已收来件沿用收件时的保留期限。停收或接收人失去权限时，不转投普通收件箱。</small>
  </div>
}

export function ProtectedSettings(props:Props) {
  const {data,failed,reload} = useProtectedRead(props.scope,'settings',validSettings)
  const [notice,setNotice] = useState('')
  const [locale,select] = useState<Locale>('zh')
  const title = titles[props.scope.queue]+' · 受理设置'
  return <section className={s.studio+' '+a.shell+' '+i.settings} aria-label={title}>
    <div className={i.layout}>
      {data ? <Editor {...props} title={title} base={data} locale={locale} select={select}
        notice={notice} refresh={message => {setNotice(message);reload()}}/> :
        <>
          <PageHeader title={title} actions={<button type="button" onClick={props.onBack}>{props.backLabel}</button>}/>
          {failed ? <Notice tone="warning">暂时无法读取受理设置。<button type="button" onClick={reload}>重新读取</button></Notice>
            : <p role="status">正在读取受理设置…</p>}
        </>}
    </div>
  </section>
}

function Editor({scope,name,onBack,backLabel,title,base,locale,select,notice,refresh,onLock}:Props & {
  title:string; base:Settings; locale:Locale; select:(locale:Locale)=>void; notice:string; refresh:(message:string)=>void
}) {
  const [routes,setRoutes] = useState(base.routes)
  const [confirm,setConfirm] = useState<Confirm>()
  const [stale,setStale] = useState(false)
  const [last,setLast] = useState<Action>('save')
  const {send,pending,error,busy} = useProtectedWrite(scope,'settings')
  const languages:Locale[] = base.bilingual || base.routes.some(r => r.locale === 'en') ? ['zh','en'] : ['zh']
  const current = languages.includes(locale) ? locale : 'zh'
  const row = routes.find(r => r.locale === current) ?? emptyRoute(current)
  const disabled = current === 'en' && !base.bilingual
  const dirty = !same(routes,base.routes)
  const locked = busy || pending || stale
  const invalid = routes.find(r => (r.locale === 'zh' || base.bilingual) && problem(r,base))
  useLeaveWarning(dirty || pending)
  useCaseLock(dirty || busy || pending || !!confirm,onLock)
  function change(next:ProtectedRoute) {
    if (disabled || locked) return
    setRoutes(routes.includes(row) ? routes.map(r => r === row ? next : r) : [...routes,next])
  }
  async function commit(action:Action) {
    if (busy || stale || (action === 'save' ? !dirty || invalid : dirty || !base.expired)) return
    setLast(action)
    const result = await send({revision:base.revision,basis:base.basis,action,...(action === 'save' && {routes})})
    setConfirm(undefined)
    if (result === 'changed' || result === 'blocked') setStale(true)
    if (result === 'saved') refresh(action === 'save' ? '已保存受理设置。' : '已处理本批到期来件。')
  }
  return <>
    <PageHeader title={title} actions={
      <button type="button" disabled={busy} onClick={() => dirty || pending ? setConfirm('back') : onBack()}>{backLabel}</button>
    }/>
    <div className={s.split}>
      <div className={a.tabs} role="group" aria-label="维护语言">{languages.map(lang =>
        <button type="button" key={lang} aria-pressed={lang === current} disabled={busy}
          onClick={() => select(lang)}>{language(lang)}</button>)}</div>
      <span className={a.scope}><SymbolIcon name="lock"/>仅限{name} · v{base.revision}</span>
    </div>
    {notice && !dirty && <Notice tone="success">{notice}</Notice>}
    {error && <Notice tone="warning">{error}</Notice>}
    {stale && <Notice tone="warning">设置或授权已变化，请重新读取后核对。</Notice>}
    {(stale || pending) && <div className={s.row}>
      {pending && <button type="button" disabled={busy} onClick={() => void commit(last)}>原请求重试</button>}
      <button type="button" disabled={busy} onClick={() => setConfirm('reload')}>重新读取</button>
    </div>}
    {disabled && <Notice>英文已停用，原有设置保留。</Notice>}
    <MasterDetail>
      <section className={a.panel}>
        <header className={a.head}><h2>受理规则 · {language(current)}</h2></header>
        <form autoComplete="off" onSubmit={e => e.preventDefault()}>
          <fieldset className={a.fields} disabled={disabled || locked}>
            <RouteFields row={row} base={base} change={change}/>
          </fieldset>
        </form>
      </section>
      <aside className={a.panel}>
        <header className={a.head}><h2>操作影响</h2></header>
        <div className={a.body}>
          <Impact routes={routes} base={base}/>
          {invalid && <Notice tone="warning">{language(invalid.locale)} · {problem(invalid,base)}</Notice>}
          <div className={s.row}>
            {dirty && <button type="button" disabled={locked} onClick={() => setRoutes(base.routes)}>放弃修改</button>}
            <button type="button" className={s.primary} disabled={locked || !dirty || !!invalid}
              onClick={() => setConfirm('save')}><SymbolIcon name="save"/>{labels.save}</button>
          </div>
          {base.expired && <button type="button" className={s.danger} disabled={locked || dirty}
            onClick={() => setConfirm('cleanup')}>{labels.cleanup}</button>}
        </div>
      </aside>
    </MasterDetail>
    {confirm && <Dialog title={labels[confirm]} close={() => setConfirm(undefined)} busy={busy}>
      <strong>{name} · {titles[scope.queue]} · v{base.revision}</strong>
      {confirm === 'save' ? <Impact routes={routes} base={base}/> : confirm === 'cleanup' ?
        <Notice tone="warning">清理本通道已到期的来件和附件，清理后不能恢复原文。</Notice> :
        <p>本地输入将被清除。{pending && '上次操作结果尚未确认，请重新核对。'}</p>}
      <div className={s.row}>
        <button type="button" disabled={busy} onClick={() => setConfirm(undefined)}>取消</button>
        <button type="button" disabled={busy} className={confirm === 'cleanup' ? s.danger : s.primary}
          onClick={() => confirm === 'back' ? onBack() : confirm === 'reload' ? refresh('') : void commit(confirm)}>
          确认{labels[confirm]}</button>
      </div>
    </Dialog>}
  </>
}
