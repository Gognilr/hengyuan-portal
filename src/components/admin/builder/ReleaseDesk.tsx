'use client'

import React, { useState } from 'react'
import type { ReleaseChange, ReleaseDesk, ReleaseEvent, ReleaseField, ReleaseRule } from '../../../lib/builder/publication-contract'
import { canCheckRelease, canOpenReleases, canPublish, language, type BuilderAccess, type Locale, type PageSummary, type PublishScope, type SiteContext } from './contracts'
import { changeStates, fieldName, reviewReceipt, scopeLabels, validReleaseDesk } from './release-view'
import { useReleaseRequest } from './ReleaseRequest'
import { ReleaseFields } from './ReleaseFields'
import { ScheduleDesk } from './ReleaseSchedule'
import { useStudioLeave } from './StudioHeader'
import { PageHeader } from '../ui/PageHeader'
import { FilterBar } from '../ui/FilterBar'
import { ReviewRoleBadge, StatusBadge } from '../ui/StatusBadge'
import { SymbolIcon } from '../AdminBrand'
import { api, isRevision, numericId } from './transport'
import { Dialog, NoAccess, Notice, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import p from './publish-panel.module.css'

const sections = {releases:'送审与待核',releaseRules:'审核和发布规则',releaseAudit:'本站操作记录'}
const leaveDesk = (go: () => void) => go()
export type ReleaseSection = keyof typeof sections

export function ReleaseBadge({change,actorId}:{change:ReleaseChange;actorId?:string}) {
  const own = actorId === change.submittedBy
  if (own && change.state === 'submitted') return <ReviewRoleBadge role="submitted" />
  if (own && change.state === 'returned') return <ReviewRoleBadge role="returned" />
  if (change.state === 'submitted' && change.canReview && !change.stale) return <ReviewRoleBadge role="reviewer" />
  return <StatusBadge tone={change.state === 'approved' || change.state === 'published' ? 'verified' : 'neutral'}>
    {changeStates[change.state]}
  </StatusBadge>
}
type Props = BuilderAccess & {
  site:SiteContext; pages:PageSummary[]; desk:ReleaseDesk; section:ReleaseSection
  open:(scope:PublishScope,pageId?:string,changeId?:string) => void
  openNews?:(kind:'news'|'newsDisplay',focusId?:string) => void
  openRedesign?:() => void
  backLabel?:string
  initialChangeId?:string
  initialScheduleId?:string
  locate:(field:ReleaseField) => void
  back:() => void
  reload:(section:ReleaseSection) => void
}
const labels:Record<string,string> = {
  submit:'提交核对',approve:'核对通过',return:'退回修改',withdraw:'撤回送审',publish:'发布',
  restore:'生成恢复稿',save:'保存草稿','release-rule':'调整发布规则',
  'assist-create':'采用建站建议','assist-reference':'采用授权结构',
  'assist-revise':'采用项目版式','assist-undo':'撤销项目版式',
  'assist-translate':'采用英文标题','assist-undo-title':'撤销英文标题',
}
const targetName = (id:string,pages:PageSummary[]) => pages.find(page => page.id === id)?.title || '页面 ' + id
const timeLabel = (time:string) => Number.isFinite(Date.parse(time)) ?
  new Date(time).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}) : '时间未注明'
function RecordDetails({summary,children}:{summary:React.ReactNode; children:React.ReactNode}) {
  const [opened,setOpened] = useState(false)
  return <details onToggle={e => setOpened(e.currentTarget.open)}>
    <summary>{summary}</summary>{opened && children}
  </details>
}

export function ReleaseDeskPanel(props:Props) {
  const {site,desk,section,pages,open,back,reload} = props
  const [pending,setPending] = useState<ReleaseChange>()
  const [plans,setPlans] = useState(!!props.initialScheduleId)
  const [changeId,setChangeId] = useState(props.initialChangeId)
  const [receipt,setReceipt] = useState('')
  const [filter,setFilter] = useState('')
  const operation = useReleaseRequest(props)
  const [index,setIndex] = useState(0)
  const rules = desk.rules ?? []
  const rule = rules[index]
  const allowed = (key:ReleaseSection) => key === 'releases' ? canOpenReleases(site) : site.permissions[key] === true
  const queue = section === 'releases'
  const canPlan = !!(site.permissions.first || site.permissions.publish || site.permissions.singlePage)
  useStudioLeave(queue && allowed(section) && !operation.denied && !operation.locked && !pending && !(canPlan && plans)
    ? leaveDesk : false)
  if (!allowed(section) || operation.denied) return <NoAccess />
  const choices = pages.filter(p => canCheckRelease(site,'page',pages,p.id))
  const other = (['first','appearance','navigation','footer'] as const).filter(key =>
    (key !== 'first' || pages.length > 0) && canCheckRelease(site,key,pages))
  const visible = desk.changes.filter(change => changeId ? change.changeId === changeId : !filter || change.state === filter)
  const locked = operation.locked || !!receipt
  async function withdraw(change:ReleaseChange) {
    if (locked || !change.canWithdraw) return
    await operation.submit(api + '/sites/' + site.id + '/changes',{
      action:'withdraw',changeId:change.changeId,version:change.version,
    },body => {
      const result = reviewReceipt(body,'withdraw',change)
      if (!result) return false
      setReceipt('变更单 ' + result.changeId + ' 已撤回，未改变公开版。事件 ' + result.eventId)
      return true
    })
    setPending(undefined)
  }
  function row(change:ReleaseChange) {
    const pageId = change.scope === 'page' ? change.targets[0].id : undefined
    const field = change.fields.find(item => item.path === change.path)
    const page = field?.kind === 'page' ? pages.find(p => p.id === field.id) : undefined
    const edit = field && (field.locale === 'shared' || site.locales.includes(field.locale)) &&
      (field.kind === 'site' ? site.permissions.configure : page?.permissions?.edit &&
      page.permissions.readLocales.includes(field.locale === 'shared' ? 'zh' : field.locale))
    const current = change.state === 'submitted' || change.state === 'approved'
    return <article className={a.panel} key={change.changeId}>
      <header className={a.head}><h3>{pageId ? targetName(pageId,pages) : scopeLabels[change.scope]} · {change.locales.map(language).join('、')}</h3>
        <ReleaseBadge change={change} actorId={props.session.requestNamespace} /></header>
      <div className={a.body}>
        <small>变更单 {change.changeId} · 第 {change.version} 版 · 提交人 {change.submittedBy}
          {change.reviewedBy && ' · 核对人 ' + change.reviewedBy} · {timeLabel(change.updatedAt)} · 事件 {change.eventId}</small>
        {change.state === 'returned' && <Notice tone="warning">退回修改　{field ? fieldName(field) : '原字段已不可用，请重新核对当前草稿。'}</Notice>}
        {change.stale && <Notice tone="warning">基础版本已变化，请重新检查。</Notice>}
        <RecordDetails summary={'查看提交时的 ' + change.fields.length + ' 处差异'}>
          <ReleaseFields fields={change.fields} scope={change.scope} path={change.path} recorded
            name={item => item.kind === 'site' ? '站点设置' : targetName(item.id,pages)} />
          <small>提交时的版本　{Object.entries(change.revisions).map(([key,version]) => key + ' · v' + version).join('、')}</small>
          {change.dependencies && Object.keys(change.dependencies).length > 0 && <small>关联版本　{Object.entries(change.dependencies)
            .map(([key,version]) => key + ' · v' + version).join('、')}</small>}
        </RecordDetails>
        <div className={s.row}>
          {!change.stale && (current && (change.canReview || change.canPublish) || change.canWithdraw) &&
            canCheckRelease(site,change.scope,pages,pageId) &&
            <button type="button" disabled={locked} onClick={() => open(change.scope,pageId,change.changeId)}>
              {change.canPublish ? '重新检查并确认发布' : change.canReview ? '核对本次修改' : '查看变更单'}</button>}
          {change.stale && canCheckRelease(site,change.scope,pages,pageId) &&
            <button type="button" disabled={locked} onClick={() => open(change.scope,pageId)}>检查当前草稿</button>}
          {change.state === 'returned' && !change.stale && edit && field &&
            <button type="button" disabled={locked} onClick={() => props.locate(field)}>修改退回字段</button>}
          {change.canWithdraw && <button type="button" disabled={locked} onClick={() => setPending(change)}>撤回送审</button>}
        </div>
      </div>
    </article>
  }
  const tabs = <div className={s.split}>
    <nav className={a.tabs} aria-label="核对与记录">
      {(Object.keys(sections) as ReleaseSection[]).filter(allowed).map(key =>
        <button type="button" key={key} aria-pressed={section === key} disabled={operation.locked}
          onClick={() => reload(key)}>{queue ? <span>{sections[key]}</span> : sections[key]}</button>)}
    </nav>
    <small>{props.session.account} · 仅当前网站</small>
  </div>
  return <section className={s.studio + ' ' + a.shell + ' ' + p.desk} aria-label="审核发布">
    <div className={a.inner}>
      <PageHeader title={sections[section]} actions={<>
        <button type="button" disabled={operation.locked} onClick={() => reload(section)}><SymbolIcon name="refresh" />重新读取</button>
        <button type="button" disabled={operation.busy} onClick={back}><SymbolIcon name="arrow_back" />返回{props.backLabel ?? '工作台'}</button>
      </>}>{tabs}</PageHeader>
      {operation.status}
      {receipt && <Notice tone="success">{receipt} 请重新读取最新记录。</Notice>}
      {section === 'releases' && <div className={a.layout}>
        <div className={s.stack}>
          {changeId ? <div className={s.row}>
            <strong>交接事项 · 变更单 {changeId}</strong>
            <button type="button" onClick={() => setChangeId(undefined)}>查看全部变更单</button>
          </div> : <FilterBar label="筛选变更单"><label>变更单状态
            <select value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="">全部</option>{Object.entries(changeStates).map(([key,value]) =>
                <option key={key} value={key}>{value}</option>)}</select></label></FilterBar>}
          {visible.length ? visible.map(row) : <div className={a.panel}><p className={a.body}>
            {changeId ? '原变更单已不在当前可见范围，请返回项目重新核对。' : '暂无符合条件的变更单。'}</p></div>}
        </div>
        <aside className={a.panel}>
          <header className={a.head}><h2>发布中心</h2></header>
          <div className={a.body}>
            <p>逐项对照公开版和草稿。核对通过后仍需确认发布。</p>
            {canPlan && <button type="button" disabled={locked} onClick={() => setPlans(true)}>计划与到期</button>}
            {props.openRedesign && site.permissions.redesign &&
              <button type="button" disabled={locked} onClick={props.openRedesign}>改版与发布计划</button>}
            {other.map(key => <button key={key} type="button" disabled={locked} onClick={() => open(key)}>{scopeLabels[key]}</button>)}
            {!!choices.length && <label>单独核对页面
              <select value="" disabled={locked} onChange={e => { if (e.target.value) open('page',e.target.value) }}>
                <option value="">选择页面</option>
                {choices.map(page => <option key={page.id} value={page.id}>{page.title || '/' + page.slug} · v{page.revision}</option>)}
              </select></label>}
            {!other.length && !choices.length && <small>当前没有可提交或发布的范围。</small>}
          </div>
        </aside>
      </div>}
      {section === 'releaseRules' && <section className={a.panel}>
        <header className={a.head}><h2>按发布对象设置</h2>
          {!!rules.length && <select aria-label="发布对象" value={index} disabled={locked} onChange={e => {
            setIndex(Number(e.target.value)); operation.clear()
          }}>{rules.map((item,i) => <option value={i} key={item.scope}>{scopeLabels[item.scope]}</option>)}</select>}
        </header>
        {rule ? <RuleEditor key={rule.scope} rule={rule} site={site} operation={operation} locked={locked} done={setReceipt} /> :
          <Notice tone="warning">未取得本站可设置的规则，请重新读取。</Notice>}
      </section>}
      {section === 'releaseAudit' && <Audit {...props} />}
      {section === 'releases' && !canPlan && plans && <Notice tone="warning">当前无法查看该排期，请返回项目重新核对。</Notice>}
      {section === 'releases' && canPlan && plans && <ScheduleDesk {...props} close={() => setPlans(false)}
        check={({scope,objectId}) => {
          if (scope === 'news' || scope === 'newsDisplay') {
            if (!props.openNews || !site.news || scope === 'newsDisplay' && !site.news.design) return
            return () => props.openNews?.(scope,scope === 'news' ? objectId : undefined)
          }
          const pageId = scope === 'page' ? objectId : undefined
          if (!canPublish(site,scope,pageId) || !canCheckRelease(site,scope,pages,pageId) ||
              scope === 'page' && !pages.some(p => p.id === pageId) || scope === 'first' && !pages.length) return
          return () => open(scope,pageId)
        }}/>}
      {pending && <Dialog title="撤回这次送审？" busy={operation.busy} close={() => setPending(undefined)}>
        <p>{site.name} · 变更单 {pending.changeId} · 第 {pending.version} 版。草稿和当前公开版保持不变。</p>
        <div className={s.row}><button type="button" disabled={operation.busy} onClick={() => setPending(undefined)}>取消</button>
          <button type="button" className={s.primary} disabled={operation.busy} onClick={() => void withdraw(pending)}>确认撤回</button></div>
      </Dialog>}
    </div>
  </section>
}

function RuleEditor({site,rule,locked,operation,done}:{
  site:SiteContext; rule:ReleaseRule; locked:boolean; operation:ReturnType<typeof useReleaseRequest>; done:(message:string)=>void
}) {
  const [mode,setMode] = useState(rule.mode)
  const [locales,setLocales] = useState(rule.locales)
  const [reviewerId,setReviewerId] = useState(rule.reviewerId ?? '')
  const [confirm,setConfirm] = useState(false)
  const reviewer = rule.publishers.find(item => item.id === reviewerId)
  const invalid = !locales.length || !rule.publishers.length || mode === 'review' && !reviewer
  const unchanged = mode === rule.mode && (mode === 'direct' || rule.reviewerId === reviewerId) &&
    locales.length === rule.locales.length && rule.locales.every(lang => locales.includes(lang))
  const summary = <div className={a.summary}>
    <strong>{scopeLabels[rule.scope]} · {locales.map(language).join('、') || '请选择语言'}</strong>
    <p>{mode === 'review' ? '提交后由' + (reviewer?.name ?? '指定人员') + '核对，核对通过后另行确认发布。' :
      '有发布权的人员可直接确认。编辑只能提交核对。'}</p>
    <small>有完整范围发布权的人员　{rule.publishers.map(p => p.name).join('、') || '暂无'}</small>
    <small>所选语言以外按直接确认处理。规则不会授予任何新权限。</small>
  </div>
  async function save() {
    if (locked || invalid || unchanged) return
    await operation.submit(api + '/sites/' + site.id + '/release-rule',{
      scope:rule.scope,version:rule.version,mode,locales,...(mode === 'review' && {reviewerId}),
    },body => {
      if ((body.state === 'ready' ? body.releaseState : body.state) !== 'applied' || !isRevision(body.version) ||
          body.version !== rule.version + 1 || !numericId(body.eventId)) return false
      done(scopeLabels[rule.scope] + '规则已应用 · 版本 ' + body.version + ' · 事件 ' + body.eventId)
      return true
    })
    setConfirm(false)
  }
  return <div className={a.body}>
    <fieldset disabled={locked} className={s.stack}>
      <legend>适用语言</legend>
      <div className={s.row}>{(['zh','en'] as Locale[]).map(lang => <label key={lang} className={s.check}>
        <input type="checkbox" checked={locales.includes(lang)}
          onChange={e => setLocales(e.target.checked ? (['zh','en'] as Locale[]).filter(l => l === lang || locales.includes(l)) :
            locales.filter(l => l !== lang))} />{language(lang)}</label>)}</div>
      <label>核对方式<select value={mode} onChange={e => setMode(e.target.value === 'direct' ? 'direct' : 'review')}>
        <option value="direct">发布人直接确认</option><option value="review">指定人员核对</option>
      </select></label>
      {mode === 'review' && <label>核对人<select value={reviewer?.id ?? ''} onChange={e => setReviewerId(e.target.value)}>
        <option value="">请选择合格人员</option>
        {rule.publishers.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>}
    </fieldset>
    {invalid && <Notice tone="warning">{!locales.length ? '请选择适用语言。' : !rule.publishers.length ?
      '缺少有完整发布权限的人员，请先核对授权。' : '请指定仍具备权限的核对人。'}</Notice>}
    <h3>应用后谁能发布</h3>{summary}
    <div className={s.row}><button className={s.primary} type="button" disabled={invalid || unchanged || locked}
      onClick={() => setConfirm(true)}>应用规则</button></div>
    {confirm && <Dialog title="确认应用本站规则？" busy={operation.busy} close={() => setConfirm(false)}>
      <p>{site.name} · 规则版本 {rule.version}</p>{summary}
      <div className={s.row}><button type="button" disabled={operation.busy} onClick={() => setConfirm(false)}>取消</button>
        <button type="button" disabled={operation.busy} className={s.primary} onClick={() => void save()}>确认应用</button></div>
    </Dialog>}
  </div>
}

function Audit(props:Props) {
  const {site,desk,pages} = props
  const [events,setEvents] = useState(desk.events)
  const [next,setNext] = useState(desk.nextBefore)
  const [date,setDate] = useState('')
  const [objectId,setObjectId] = useState('')
  const [message,setMessage] = useState('')
  const {run,busy,denied} = useOperation(props)
  const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'})
  const key = (event:ReleaseEvent) => event.kind + '/' + event.id
  const shown = events?.filter(e => (!date || Number.isFinite(Date.parse(e.time)) && day.format(new Date(e.time)) === date) &&
    (!objectId || key(e) === objectId))
  async function more() {
    if (!next || busy || !events) return
    setMessage('')
    const reply = await run({method:'GET',path:api + '/sites/' + site.id + '/changes/' + next},false,15000)
    if (!reply) return
    const data = reply.body
    if (reply.status !== 200 || !validReleaseDesk(data,site) || !data.events || data.nextBefore === next) {
      setMessage('较早的操作记录未能完整读取，请重试。')
      return
    }
    const ids = new Set(events.map(event => event.eventId))
    setEvents([...events,...data.events.filter(event => !ids.has(event.eventId))]); setNext(data.nextBefore)
  }
  if (denied) return <NoAccess />
  if (!events) return <Notice tone="warning">未取得本站操作记录，请重新读取。</Notice>
  return <section className={a.panel}>
    <header className={a.head}><h2>已读取 {events.length} 条记录</h2>
      <div className={s.row}>
        <label>日期（北京时间）<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <label>操作对象<select value={objectId} onChange={e => setObjectId(e.target.value)}>
          <option value="">全部对象</option><option value={'site/' + site.id}>本站</option>
          {[...new Set(events.filter(event => event.kind === 'page').map(e => e.id))].map(id =>
            <option key={id} value={'page/' + id}>{targetName(id,pages)} · {id}</option>)}
        </select></label>
      </div>
    </header>
    <div className={a.body}>
      {!shown?.length && <p>已读取的记录中没有匹配项。</p>}
      {shown?.map(event => <RecordDetails key={event.eventId} summary={<>{timeLabel(event.time)} · {event.kind === 'site' ? site.name : targetName(event.id,pages)} · {event.scope && scopeLabels[event.scope]}
          {' '}{Object.hasOwn(labels,event.action) ? labels[event.action] : event.action} · 操作人 {event.actorId || '原记录未注明'}</>}>
        <small>事件 {event.eventId} · 请求 {event.requestId || '原记录未注明'}{event.changeId && ' · 变更单 ' + event.changeId}</small>
        <p>操作前 {event.fromRev ?? '未注明'}　操作后 {event.toRev ?? '未注明'}</p>
        {event.fields?.length ? <ReleaseFields fields={event.fields} scope={event.scope} recorded
          name={item => item.kind === 'site' ? '站点设置' : targetName(item.id,pages)} /> :
          <small>{event.paths.join('、') || '未记录可查看的字段差异。'}</small>}
      </RecordDetails>)}
      {events.some(event => event.missing) && <Notice tone="warning">部分记录不完整，无法据此确认全部变更。</Notice>}
      {message && <Notice tone="warning">{message}</Notice>}
      {next && <button type="button" disabled={busy} onClick={() => void more()}>读取更早的记录</button>}
    </div>
  </section>
}
