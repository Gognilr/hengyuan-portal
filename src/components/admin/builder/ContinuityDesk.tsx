'use client'

import React, { useState } from 'react'
import { Building2, ShieldCheck } from 'lucide-react'
import { continuityActions, type ContinuityAction, type ContinuityReceipt, type ContinuityView,
  type RecoveryReadback } from '../../../lib/builder/continuity-contract'
import type { BuilderAccess, Issue, SiteContext } from './contracts'
import { continuityPath, continuityPhases, continuitySections, continuityTitles,
  validContinuityReceipt, type ContinuitySection } from './continuity-view'
import { stamp } from './domain-view'
import { isObject, issuesOf, requestKey } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type Props = BuilderAccess & {
  site: SiteContext; view: ContinuityView; section: ContinuitySection; receipt?: ContinuityReceipt
  backLabel: string; onBack: () => void
  reload: (section: ContinuitySection, receipt?: ContinuityReceipt) => void
}
const effects = {
  request:'只申请在隔离副本中提取本站数据。提交后需由另一位有恢复权的人员审批。',
  approve:'只批准本站隔离提取。请核对恢复点和版本，下一步由环境运维人员安排停写核对。',
  window:'只记录核对安排。实际停写与隔离操作须按恢复手册另行办理。',
  cancel:'取消这次安排。已保留的快照和演练副本保持不变。',
} satisfies Record<ContinuityAction, string>

function duration(ms: number | null, missing: string) {
  if (ms === null) return missing
  const units = [[86400000,'天'],[3600000,'小时'],[60000,'分钟'],[1000,'秒'],[1,'毫秒']] as const
  const parts: string[] = []
  let left = ms
  for (const [size,unit] of units) {
    if (left >= size) parts.push(Math.floor(left / size) + ' ' + unit)
    left %= size
  }
  return parts.join(' ') || '0 毫秒'
}

function Readback({ result }: { result: RecoveryReadback | null }) {
  if (!result) return <Notice tone="warning">可恢复性待验证。尚未读到本次演练结果。</Notice>
  const failed = result.status === 'failed'
  return <>
    <Notice tone={failed ? 'danger' : 'info'}>{failed
      ? '隔离提取失败。保留失败副本，查明原因后换用全新目录。'
      : '本站隔离提取就绪，尚未写回线上。'}</Notice>
    <ul className={s.summaryRows}>
      <li><strong>{failed ? '失败副本' : '隔离副本'}</strong><span>{result.copyId}</span></li>
      <li><strong>结束时间</strong><span>{stamp(result.finishedAt)} · {result.stage}</span></li>
      <li><strong>实际损失窗口</strong><span>{duration(result.lossMs, '未取得')}
        <small>两次停写快照之间的风险时长，实际丢失的数据量需另行核对。</small></span></li>
      <li><strong>本机隔离耗时</strong><span>{duration(result.elapsedMs, '未取得')}</span></li>
      <li><strong>本站提取范围</strong><span>记录 {result.objects ?? '未取得'} · 文件 {result.files ?? '未取得'}</span></li>
      <li><strong>其他站点摘要</strong><span>{result.othersUnchanged ? '核对一致' : '未确认一致，请停止后续操作'}</span></li>
    </ul>
  </>
}

function Backup({ view }: { view: ContinuityView }) {
  const { point, result } = view
  return <section className={a.panel}>
    <header className={a.head}><h2>备份清单</h2><small>{point ? stamp(point.capturedAt) : '暂无可核对的恢复点'}</small></header>
    <div className={a.body}>
      {point ? <ul className={s.summaryRows}>
        <li><strong>范围</strong><span>一致快照与配套文件 · 仅提取本站</span></li>
        <li><strong>清单摘要</strong><span>{point.digest}</span></li>
        <li><strong>快照与文件</strong><span>{point.files} 份 · {point.bytes.toLocaleString('zh-CN')} 字节
          <small>私有文件 {point.privateFiles} 份</small></span></li>
        <li><strong>责任人</strong><span>{point.owner} · 保留 {point.retentionDays} 天</span></li>
        <li><strong>异地副本</strong><span>{point.offsite === 'recorded' ? '已登记，尚未核实读回' : '未知'}</span></li>
        <li><strong>允许损失窗口</strong><span>{duration(point.lossTargetMs, '未设定')}</span></li>
        <li><strong>最长中断目标</strong><span>{duration(point.durationTargetMs, '未设定')}</span></li>
      </ul> : <p>请由备份运维人员核对一致快照、原件及版本清单。</p>}
      <h3>本次隔离演练</h3>
      <Readback result={result} />
    </div>
  </section>
}

function Environment({ view }: { view: ContinuityView }) {
  return <section className={a.panel}>
    <header className={a.head}><h2>环境与版本</h2><small>{view.profile}</small></header>
    <div className={a.body}>
      <ul className={s.summaryRows}>
        <li><strong>隔离状态</strong><span>{view.isolated ? '本机样本路径与配置已核对' : '隔离未确认'}
          <small>网络隔离需另行确认，禁止外发。</small></span></li>
        <li><strong>程序版本</strong><span>{view.release ?? '未知'}</span></li>
        <li><strong>配置版本</strong><span>{view.config ?? '未知'}</span></li>
        <li><strong>数据迁移版本</strong><span>{view.migration ?? '未知'}</span></li>
        <li><strong>版本匹配</strong><span>{view.compatible ? '已匹配' : '未确认匹配，请先核对版本清单'}</span></li>
      </ul>
      <div><h3>程序回退</h3>
        <p>确认目标程序能够读取当前数据，再按受影响的入口核对服务和缓存。未完成回读前保留原版本。</p></div>
      <small>这里不会切换程序、刷新缓存或发送外部通知。内容误改请到“历史与恢复”生成新草稿。</small>
    </div>
  </section>
}

function Confirmation(props: Props & { action: ContinuityAction; close: () => void }) {
  const { view, site, section, action, close, reload } = props
  const { busy, denied, run } = useOperation(props)
  const [requestId] = useState(requestKey)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  useLeaveWarning(pending && !denied)
  if (denied) return <NoAccess />
  const rejected = !!message && !pending
  async function submit() {
    if (busy || rejected || !view.actions.includes(action)) return
    setPending(true)
    setMessage('')
    const reply = await run({ method:'POST', path:continuityPath(site.id),
      body:{ requestId, action, version:view.version } }, false, 20000)
    if (!reply) return
    const { status, body } = reply
    if (status === 200 && validContinuityReceipt(body, site.id, action)) {
      setPending(false)
      reload(section, body)
      return
    }
    const code = isObject(body) && body.code
    if ([400,409,422].includes(status) && code !== 'RETRY_LATER') {
      setPending(false)
      setIssues(issuesOf(body) ?? [])
      setMessage(code === 'KEY_REUSED' ? '请求编号与原记录不符，请重新读取并核对本次安排。' :
        '当前安排或操作条件已变化，请重新读取后核对。')
      return
    }
    setMessage('尚未确认处理结果。请用原编号重试，重新读取不会撤销请求。')
  }
  function leave() {
    if (pending || rejected) reload(section)
    else close()
  }
  return <Dialog title={continuityActions[action]} close={leave} busy={busy}>
    <p>{site.name} · {view.profile} · {continuityPhases[view.phase]}</p>
    {section === 'recovery' && view.point && <small>恢复点　{stamp(view.point.capturedAt)}<br />清单摘要　{view.point.digest}</small>}
    <Notice tone="warning">{effects[action]}这里不会停写、还原或覆盖共享数据库。</Notice>
    {message && <Notice tone="warning">{message}</Notice>}
    {pending && <small>原请求编号　{requestId}</small>}
    <IssueList issues={issues} />
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={leave}>{pending || rejected ? '重新读取' : '返回'}</button>
      {!rejected && <button type="button" disabled={busy} className={action === 'cancel' ? s.danger : s.primary}
        onClick={() => void submit()}>{busy ? '正在提交…' : pending ? '原编号重试' : '确认' + continuityActions[action]}</button>}
    </div>
  </Dialog>
}

export function ContinuityDesk(props: Props) {
  const { site, view, section, receipt, session, reload, onBack, backLabel } = props
  const [selected, setSelected] = useState<ContinuityAction>()
  const sections = continuitySections.filter(key => session.platform?.[key] && view[key])
  if (!site.permissions.configure || site.id !== view.siteId || !sections.includes(section) ||
      (receipt && receipt.siteId !== site.id)) return <NoAccess />
  const recovery = section === 'recovery'
  const actions = view.actions.filter(key => key === 'cancel' || (recovery ? key === 'request' || key === 'approve' : key === 'window'))
  const other = sections.find(key => key !== section)
  const switchForAction = other && view.actions.some(key => !actions.includes(key)) ? continuityTitles[other] : undefined
  const current = receipt && receipt.eventId === view.eventId && receipt.version === view.version
  const title = continuityTitles[section]
  return <section className={s.studio + ' ' + a.shell} aria-label={title}>
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　平台管理</small><h1>{title}</h1></div>
        <div className={s.row}>
          <button type="button" onClick={onBack}><Building2 size={17} />{backLabel}</button>
          <button type="button" onClick={() => reload(section)}>重新读取</button>
        </div>
      </div>
      <div className={s.split}>
        <div className={a.tabs} role="group" aria-label="平台管理">
          {sections.map(key => <button type="button" key={key} aria-pressed={key === section}
            onClick={() => { if (key !== section) reload(key) }}>{continuityTitles[key]}</button>)}
        </div>
        <span className={a.scope}><ShieldCheck size={16} />当前操作仅限{site.name}</span>
      </div>
      {receipt && <Notice tone={current ? 'info' : 'warning'}>
        {continuityActions[receipt.action]} · 回执 {receipt.eventId}。
        {current ? '已读回本次安排。' : '当前记录已变化，请按最新状态核对。'}
      </Notice>}
      {view.issue && view.issue !== view.next && <Notice tone="warning">{view.issue}</Notice>}
      <div className={a.layout}>
        {recovery ? <Backup view={view} /> : <Environment view={view} />}
        <aside className={a.panel}>
          <header className={a.head}><h2>操作影响</h2><small>{view.profile}</small></header>
          <div className={a.body}>
            <div className={a.summary}><strong>{site.name}</strong><small>{continuityPhases[view.phase]}</small>
              {view.eventId && <small>记录编号　{view.eventId}</small>}
              {view.expiresAt && <small>有效期至　{stamp(view.expiresAt)}</small>}
            </div>
            <Notice tone={view.issue ? 'warning' : 'info'}>{view.next}
              {switchForAction && <small>请在“{switchForAction}”中办理。</small>}
            </Notice>
            {actions.length > 0 && <div className={s.row}>{actions.map(action => <button type="button" key={action}
              className={action === 'cancel' ? s.danger : s.primary} onClick={() => setSelected(action)}>
              {continuityActions[action]}</button>)}</div>}
            {recovery && <small>{view.isolated ? '本机样本路径与配置已核对' : '隔离待核对'} · {view.compatible ? '版本已匹配' : '版本待核对'}</small>}
            <div><h3>恢复手册</h3>
              <p>{recovery
                ? '先把整库快照还原到隔离的新目录，再提取本站。逐项核对现行授权、撤回与删除记录、私有原件和期间新来件。禁止覆盖共享库。'
                : '安排核对后，按手册另行确认停写范围、变更前快照和退出路径。仅在隔离的新目录操作，失败时保留原服务和失败副本。'}</p></div>
            <small>申请、批准和安排均不会执行停写或线上还原。</small>
          </div>
        </aside>
      </div>
      {selected && actions.includes(selected) && <Confirmation {...props} action={selected} close={() => setSelected(undefined)} />}
    </div>
  </section>
}
