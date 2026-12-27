'use client'

import React, { useId, useRef, useState } from 'react'
import { Building2, Search, ShieldCheck } from 'lucide-react'
import { monitorActions, monitorCauses, monitorDevices, monitorFreshMs, monitorMeasures, monitorPaths,
  monitorPoints, monitorQueues, monitorResults, monitorReviews, monitorSections, monitorSources, monitorStates,
  monitorTasks as pathNames, monitorTitles, type Incident, type MonitorAction, type MonitorCommand, type MonitorMetric,
  type MonitorObservation, type MonitorReceipt, type MonitorSection, type MonitorView } from '../../../lib/builder/monitor-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { stamp } from './domain-view'
import { metricKey, monitorPath, validMonitorReceipt, validPerformance } from './monitor-view'
import { isObject, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type DeskReceipt = MonitorReceipt & { selection?: string }
type Props = BuilderAccess & {
  site: SiteContext; view: MonitorView; section: MonitorSection; receipt?: DeskReceipt
  backLabel: string; onBack: () => void
  reload: (section: MonitorSection, receipt?: DeskReceipt) => void
}

const locales = { zh:'中文', en:'英文' }
const conditions = (row: MonitorMetric) =>
  [monitorSources[row.source], monitorDevices[row.device], locales[row.locale], monitorPoints[row.point],
    monitorCauses[row.cause]].join(' · ')

type Entry<T> = {
  key: string; title: string; description: string; status: string; group: string
  keywords?: string; record: T
}

function Records<T>({ title, columns, search, groups, empty, rows, initial, children }: {
  title: string; columns: [string, string, string]; search: string; groups: string; empty: string
  rows: Entry<T>[]; initial?: string; children: (record: T) => React.ReactNode
}) {
  const [selected, setSelected] = useState(initial)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const detail = useRef<HTMLElement>(null)
  const id = useId()
  const needle = query.trim().toLowerCase()
  const visible = rows.filter(row => (!group || group === row.group) &&
    [row.title, row.description, row.status, row.group, row.keywords].some(value => value?.toLowerCase().includes(needle)))
  const current = visible.find(row => row.key === selected) ?? visible[0]
  return <div className={a.layout}>
    <section className={a.panel}>
      <header className={a.head}>
        <h2>{title}　{visible.length}</h2>
        <div className={s.row}>
          <label className={s.search}><Search size={17} aria-hidden="true" />
            <input type="search" aria-label={search} placeholder={search} value={query}
              onChange={event => setQuery(event.target.value)} />
          </label>
          <select aria-label={groups} value={group} onChange={event => setGroup(event.target.value)}>
            <option value="">全部{groups}</option>
            {Array.from(new Set(rows.map(row => row.group)), key => <option key={key}>{key}</option>)}
          </select>
        </div>
      </header>
      <div className={a.labels}>{columns.map(label => <span key={label}>{label}</span>)}</div>
      {visible.map(row => <div className={a.module} key={row.key} data-selected={row === current}>
        <button type="button" aria-pressed={row === current} aria-controls={id}
          onClick={() => { setSelected(row.key); detail.current?.focus() }}>{row.title}</button>
        <span>{row.description}</span><strong>{row.status}</strong>
      </div>)}
      {!current && <div className={a.body} role="status">{rows.length ? '没有符合条件的记录，请调整筛选。' : empty}</div>}
    </section>
    {current && <aside className={a.panel} id={id} ref={detail} tabIndex={-1} aria-label={current.title}>
      {children(current.record)}
    </aside>}
  </div>
}

function Confirmation(props: Props & {
  action: MonitorAction; command?: MonitorCommand; selection: string; close: () => void; children: React.ReactNode
}) {
  const { site, section, reload, close, action, command, selection, children } = props
  const { busy, denied, run } = useOperation(props)
  const [pending, setPending] = useState<MonitorCommand>()
  const [message, setMessage] = useState('')
  const rejected = !!message && !pending
  useLeaveWarning(!!pending && !denied)
  if (denied) return <NoAccess />
  async function submit() {
    const attempt = pending ?? command
    if (!attempt || busy || rejected || attempt.action !== action || attempt.version !== props.view.version) return
    setPending(attempt)
    setMessage('')
    const reply = await run({ method:'POST', path:monitorPath(site.id), body:attempt }, false, 20000)
    if (!reply) return
    const { status, body } = reply
    if (status === 200 && validMonitorReceipt(body, site.id, action)) {
      setPending(undefined)
      reload(section, { action, siteId:site.id, eventId:body.eventId, version:body.version, selection })
      return
    }
    const code = isObject(body) && body.code
    if ([400, 409, 422].includes(status) && code !== 'RETRY_LATER') {
      setPending(undefined)
      setMessage(code === 'KEY_REUSED' ? '请求编号与原记录不符，请重新读取后核对。' :
        '当前版本、记录或操作条件已变化，请重新读取后核对。')
      return
    }
    setMessage('尚未确认处理结果。请用原编号重试，重新读取不会撤销请求。')
  }
  function leave() {
    if (pending || rejected) reload(section)
    else close()
  }
  return <Dialog title={monitorActions[action]} close={leave} busy={busy}>
    <p>{site.name} · 站点版本 {props.view.revision}</p>
    <fieldset className={s.stack} disabled={busy || !!pending || rejected}>{children}</fieldset>
    {message && <Notice tone="warning">{message}</Notice>}
    {pending && <small>原请求编号　{pending.requestId}</small>}
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={leave}>{pending || rejected ? '重新读取' : '返回'}</button>
      {!rejected && <button type="button" className={s.primary} disabled={busy || (!pending && !command)}
        onClick={() => void submit()}>{busy ? '正在提交…' : pending ? '原编号重试' : '确认' + monitorActions[action]}</button>}
    </div>
  </Dialog>
}

function Choice<T extends string>({ label, labels, options, value, change }: {
  label: string; labels: Record<T, string>; options?: readonly NoInfer<T>[]; value: NoInfer<T> | ''; change: (key: NoInfer<T>) => void
}) {
  const keys = options ?? Object.keys(labels) as T[]
  return <label>{label}
    <select value={value} onChange={event => {
      const key = keys.find(item => item === event.target.value)
      if (key) change(key)
    }}>
      {!value && <option value="">请选择</option>}
      {keys.map(key => <option value={key} key={key}>{labels[key]}</option>)}
    </select>
  </label>
}

function measure(input: string, decimal = false) {
  if (!input) return null
  return (decimal ? /^\d+(?:\.\d+)?$/ : /^\d+$/).test(input) ? Number(input) : NaN
}

function Observation(props: Props & { metric: MonitorMetric; close: () => void }) {
  const { view, site, metric } = props
  const [requestId] = useState(requestKey)
  const [source, setSource] = useState(metric.source)
  const [device, setDevice] = useState(metric.device)
  const [locale, setLocale] = useState(site.locales.includes(metric.locale) ? metric.locale : site.locales[0] ?? 'zh')
  const [point, setPoint] = useState(metric.point)
  const [result, setResult] = useState<MonitorObservation['result'] | ''>('')
  const [cause, setCause] = useState(metric.cause)
  const [timing, setTiming] = useState({ lcp:'', inp:'', cls:'' })
  const performance = source === 'synthetic' && (result === 'pass' || result === 'fail')
  const lcp = performance ? measure(timing.lcp) : null
  const inp = performance ? measure(timing.inp) : null
  const cls = performance ? measure(timing.cls, true) : null
  const valid = validPerformance(lcp, inp, cls)
  const path = metric.path
  const command: MonitorCommand | undefined = result && valid && view.paths.includes(path) &&
    view.sources.includes(source) && site.locales.includes(locale) ? {
      requestId, version:view.version, action:'observe', observation:{ path, source, device, locale, point,
        result, cause, lcp, inp, cls },
    } : undefined
  function reset() {
    setResult('')
    setTiming({ lcp:'', inp:'', cls:'' })
  }
  return <Confirmation {...props} command={command} action="observe" selection={metricKey({ path, source, device, locale, point, cause })}>
    <div><strong>{pathNames[path]}</strong><p>{monitorPaths[path]}</p></div>
    <Notice>只登记已有的本机结果，不发起访问、生成来件或投递通知。请按原条件复测共用入口。</Notice>
    <Choice label="观测来源" labels={monitorSources} options={view.sources} value={source}
      change={key => { reset(); setSource(key); setCause('single') }} />
    <Choice label="设备" labels={monitorDevices} value={device} change={key => { reset(); setDevice(key) }} />
    <Choice label="语言" labels={locales} options={site.locales} value={locale} change={key => { reset(); setLocale(key) }} />
    <Choice label="访问入口" labels={monitorPoints} value={point} change={key => { reset(); setPoint(key); setCause('single') }} />
    {source === 'synthetic' && point !== 'origin' && <Choice label="共用范围" labels={monitorCauses}
      options={['single', point === 'edge' ? 'sharedEdge' : 'sharedBackup']} value={cause} change={key => { reset(); setCause(key) }} />}
    <Choice label="本次结果" labels={monitorResults} value={result}
      change={key => { setResult(key); setTiming({ lcp:'', inp:'', cls:'' }) }} />
    {performance && <>
      <small>性能数据可选。未测量的项目请留空。</small>
      {(['lcp', 'inp', 'cls'] as const).map(key => <label key={key}>
        {{ lcp:'主要内容加载时间 LCP（毫秒）', inp:'交互响应时间 INP（毫秒）', cls:'布局偏移 CLS' }[key]}
        <input value={timing[key]} inputMode={key === 'cls' ? 'decimal' : 'numeric'} maxLength={16}
          onChange={event => setTiming({ ...timing, [key]:event.target.value })} />
      </label>)}
      {!valid && <Notice tone="warning">加载和交互时间请填 0 至 600000 的整数，布局偏移请填 0 至 100 的数值。</Notice>}
    </>}
  </Confirmation>
}

function successRate(row: MonitorMetric) {
  if (!row.total) return '无有效样本'
  return '成功 ' + row.passed + '/' + row.total + '（' +
    (row.passed / row.total).toLocaleString('zh-CN', { style:'percent', maximumFractionDigits:2 }) + '）'
}

function Quality(props: Props) {
  const { view, receipt } = props
  const [recording, setRecording] = useState<MonitorMetric>()
  const rows = view.metrics.map(row => ({
    key:metricKey(row), title:pathNames[row.path], record:row, status:monitorStates[row.state],
    description:conditions(row) + ' · ' + successRate(row), group:monitorSources[row.source],
    keywords:monitorPaths[row.path] + ' ' + row.reason,
  }))
  return <>
    <Records title="本站关键路径" columns={['访客任务','观测条件与成功率','当前状态']} rows={rows}
      initial={receipt?.selection} search="搜索任务或观测条件" groups="来源" empty="尚无可查看的路径，当前体验未知。">
      {row => <React.Fragment key={metricKey(row)}>
        <header className={a.head}><h2>任务详情</h2><small>版本 {row.revision}</small></header>
        <div className={a.body}>
          <div className={a.summary}><strong>{monitorPaths[row.path]}</strong><small>{conditions(row)}</small></div>
          <Notice tone={row.state === 'normal' ? 'info' : 'warning'}>{monitorStates[row.state]} · {row.reason}</Notice>
          <button type="button" className={s.primary} onClick={() => setRecording(row)}>{monitorActions.observe}</button>
          <ul className={s.summaryRows}>
            <li><strong>本版成功率</strong><span>{successRate(row)}</span></li>
            <li><strong>上次观测</strong><span>{stamp(row.lastAt)}</span></li>
            <li><strong>上次成功</strong><span>{stamp(row.lastSuccess)}</span></li>
            {row.source === 'synthetic' && <li><strong>本机性能 P75</strong>
              <span>主要内容加载 LCP　{row.lcp === null ? '未知' : row.lcp + ' 毫秒'}
                <small>交互响应 INP　{row.inp === null ? '未知' : row.inp + ' 毫秒'}</small>
                <small>布局偏移 CLS　{row.cls ?? '未知'}</small>
              </span>
            </li>}
            <li><strong>同条件早期版本</strong><span>{row.previous ?? '没有可比记录'}</span></li>
          </ul>
          <small>失联、维护不计入成功率。超过 {monitorFreshMs / 3600000} 小时未更新，当前状态未知。合成结果仍需人工复验。本页没有真实访客体验样本。</small>
        </div>
      </React.Fragment>}
    </Records>
    {!!view.notifications.length && <section className={a.panel}>
      <header className={a.head}><h2>本站受理与通知</h2><small>仅统计有权查看的来件，不含模拟结果。</small></header>
      <div className={a.body}>
        <ul className={s.summaryRows}>{view.notifications.map(row => <li key={row.channel}>
          <strong>{monitorQueues[row.channel]}<small>{row.total ? '已受理 ' + row.total + ' 件' : '无可用样本，通知状态未知'}</small></strong>
          <span>已通知 {row.delivered} · 通知失败 {row.failed} · 待确认 {row.pending}
            <small>最近记录　{stamp(row.lastAt)}　最近通知成功　{stamp(row.lastSuccess)}</small>
            {!!(row.pending || row.failed) && <small>来件已收。请到业务收件核对通知记录，避免重复提交。</small>}
          </span>
        </li>)}</ul>
      </div>
    </section>}
    {recording && <Observation {...props} metric={recording} close={() => setRecording(undefined)} />}
  </>
}

function Audit({ view }: { view: MonitorView }) {
  const rows = view.audit.map(entry => ({
    key:entry.id, record:entry, title:entry.action, description:stamp(entry.at) + ' · ' + entry.target,
    group:entry.category, status:entry.gap ? '待核对' : entry.outcome,
    keywords:[entry.id, entry.actor, entry.revision, entry.outcome].join(' '),
  }))
  return <>
    {(view.truncated || view.gaps > 0) && <Notice tone="warning">
      {view.truncated && '仅列出最近 ' + rows.length + ' 条记录。'}
      {view.gaps > 0 && '本次记录中有 ' + view.gaps + ' 处审计缺口，请按编号核对原作业。'}
    </Notice>}
    <Records title="本站变更轨迹" rows={rows} columns={['操作','时间与对象','结果']}
      groups="类别" search="搜索编号、操作或账号" empty="当前范围内暂无可查看的审计记录。">
      {entry => <>
        <header className={a.head}><h2>运行记录</h2><small>{entry.category}</small></header>
        <div className={a.body}>
          <div className={a.summary}><strong>{entry.action}</strong><small>{stamp(entry.at)}</small></div>
          <ul className={s.summaryRows}>
            <li><strong>记录编号</strong><span>{entry.id}</span></li>
            <li><strong>操作人</strong><span>{entry.actor}</span></li>
            <li><strong>操作对象</strong><span>{entry.target}</span></li>
            <li><strong>版本</strong><span>{entry.revision}</span></li>
            <li><strong>结果</strong><span>{entry.outcome}</span></li>
          </ul>
          {entry.gap && <Notice tone="warning">记录不完整。请核对原作业及回执，完成核对前无法确认全部变更。</Notice>}
          <small>仅显示本站脱敏记录。变更时间可用于排查，故障原因仍需核实。内容误改请到“历史与恢复”处理。</small>
        </div>
      </>}
    </Records>
  </>
}

type IncidentAction = Incident['actions'][number]
type Decision = { incident: Incident; action: IncidentAction }
const effects = {
  claim:'由当前账号负责跟进本站事件。请先核对影响范围，优先限制仍在暴露的入口。',
  mitigate:'只登记已经采取的措施。这里不会隔离入口、回退版本、清理缓存或重发通知。',
  verify:'请按原条件逐项人工复验。未通过时需重新缓解，不能解除告警。',
  resolve:'只解除本站这条告警。请核对恢复判据和人工复验记录，其他站点需分别确认。',
  review:'登记后续改进方向。改进工作需由负责人另行落实。',
} satisfies Record<IncidentAction, string>

function IncidentDialog(props: Props & Decision & { close: () => void }) {
  const { action, incident, view } = props
  const [requestId] = useState(requestKey)
  const [measureKey, setMeasureKey] = useState<keyof typeof monitorMeasures | ''>('')
  const [improvement, setImprovement] = useState<keyof typeof monitorReviews | ''>('')
  const [result, setResult] = useState<'pass' | 'fail' | ''>('')
  if (!incident.actions.includes(action)) return <NoAccess />
  const base = { requestId, version:view.version, incidentId:incident.id }
  let command: MonitorCommand | undefined
  if (action === 'claim' || action === 'resolve') command = { ...base, action }
  if (action === 'mitigate' && measureKey) command = { ...base, action, measure:measureKey }
  if (action === 'verify' && result) command = { ...base, action, passed:result === 'pass' }
  if (action === 'review' && improvement) command = { ...base, action, improvement }
  return <Confirmation {...props} command={command} selection={incident.id}>
    <div><strong>{incident.title}</strong><small>{incident.source} · {incident.condition}</small>
      {incident.simulated && <small>本机演练，不计入客户事件。</small>}
    </div>
    <Notice tone="warning">{effects[action]}</Notice>
    {(action === 'verify' || action === 'resolve') && <div><strong>恢复判据</strong><p>{incident.criterion}</p></div>}
    {action === 'mitigate' && <Choice label="已采取的缓解措施" labels={monitorMeasures} options={incident.measures}
      value={measureKey} change={setMeasureKey} />}
    {action === 'verify' && <Choice label="人工复验结论" labels={{ pass:'已逐项确认通过', fail:'复验未通过' }}
      value={result} change={setResult} />}
    {action === 'review' && <Choice label="后续改进" labels={monitorReviews} value={improvement} change={setImprovement} />}
  </Confirmation>
}

function Incidents(props: Props) {
  const { view, receipt, site } = props
  const [decision, setDecision] = useState<Decision>()
  const rows = view.incidents.map(incident => ({
    key:incident.id, record:incident, title:incident.title, status:incident.state, group:incident.state,
    description:[incident.simulated ? '本机演练' : incident.source, incident.level, incident.condition].join(' · '),
    keywords:[incident.source, incident.owner, ...incident.affected.map(item => item.name)].join(' '),
  }))
  return <>
    <Records title="本站告警" rows={rows} columns={['事件','来源、级别与条件','处置状态']}
      groups="状态" search="搜索事件、站点或负责人" initial={receipt?.selection}
      empty="当前范围内没有可查看的告警。未观测的任务仍需单独核对。">
      {incident => <>
        <header className={a.head}><h2>处置与恢复</h2><small>{incident.level} · {incident.state}</small></header>
        <div className={a.body}>
          <div className={a.summary}><strong>{incident.title}</strong><small>{incident.source} · {incident.condition}</small>
            {incident.simulated && <small>本机演练，不计入客户事件。</small>}
            <small>开始时间　{stamp(incident.since)}</small><small>负责人　{incident.owner ?? '待认领'}</small>
          </div>
          <Notice>{incident.next}</Notice>
          <div><h3>受影响的授权站点</h3>
            <ul className={s.summaryRows}>{incident.affected.map(item => <li key={item.siteId}>
              <strong>{item.name}{item.siteId === site.id ? '（本站）' : ''}</strong><span>{item.impact}</span>
            </li>)}</ul>
          </div>
          <div><h3>恢复判据</h3><p>{incident.criterion}</p></div>
          {!!incident.actions.length && <div className={s.row}>{incident.actions.map(action =>
            <button type="button" key={action} className={action === 'resolve' ? s.danger : s.primary}
              onClick={() => setDecision({ incident, action })}>{monitorActions[action]}</button>)}</div>}
          <div><h3>故障时间线</h3>
            {incident.timeline.length ? <ol className={a.changes}>{incident.timeline.map(event => <li key={event.id}>
              <small>{stamp(event.at)} · {event.actor}</small><strong>{event.message}</strong>
            </li>)}</ol> : <small>尚未取得可核对的记录。</small>}
          </div>
        </div>
      </>}
    </Records>
    {decision && <IncidentDialog {...props} {...decision} close={() => setDecision(undefined)} />}
  </>
}

export function MonitorDesk(props: Props) {
  const { site, view, section, receipt, reload, onBack, backLabel } = props
  const sections = monitorSections.filter(key => view.access[key])
  if (site.id !== view.siteId || !sections.includes(section) || sections.some(key => !site.permissions[key]) ||
      (receipt && (receipt.siteId !== site.id || section !== (receipt.action === 'observe' ? 'quality' : 'incident')))) return <NoAccess />
  if (site.revision !== view.revision) return <section className={s.studio}>
    <Notice tone="warning">站点版本已变化，请重新读取后核对。
      <button type="button" onClick={() => reload(section)}>重新读取</button>
      <button type="button" onClick={onBack}>{backLabel}</button>
    </Notice>
  </section>
  const title = monitorTitles[section]
  const current = receipt && receipt.version === view.version
  return <section className={s.studio + ' ' + a.shell} aria-label={title}>
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　{section === 'quality' ? '运营分析' : '平台管理'}</small><h1>{title}</h1></div>
        <div className={s.row}>
          <button type="button" onClick={onBack}><Building2 size={17} />{backLabel}</button>
          <button type="button" onClick={() => reload(section)}>重新读取</button>
        </div>
      </div>
      <div className={s.split}>
        <div className={a.tabs} role="group" aria-label="运行监测">
          {sections.map(key => <button type="button" key={key} aria-pressed={section === key}
            onClick={() => { if (section !== key) reload(key) }}>{monitorTitles[key]}</button>)}
        </div>
        <span className={a.scope}><ShieldCheck size={16} />当前操作仅限{site.name}</span>
      </div>
      <small>站点版本 {view.revision} · 数据截至 {stamp(view.asOf)}</small>
      {receipt && <Notice tone={current ? 'info' : 'warning'}>
        {monitorActions[receipt.action]} · 回执 {receipt.eventId}。
        {current ? '已读回本次登记。' : '记录已变化，请按最新状态核对。'}
      </Notice>}
      {section === 'quality' ? <Quality {...props} /> :
        section === 'runAudit' ? <Audit view={view} /> : <Incidents {...props} />}
    </div>
  </section>
}
