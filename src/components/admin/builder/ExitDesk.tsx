'use client'

import React, { useState } from 'react'
import { exitActions, exitChecks, exitPhases, type ExitAction, type ExitView } from '../../../lib/builder/exit-contract'
import { checks, ExitDialog, type ExitProps } from './ExitDialog'
import { TransferFrame } from './TransferDialog'
import { stamp } from './transfer-view'
import { NoAccess, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

const panels = {package:'移交清单',addresses:'旧址对照',continuity:'接续与恢复',history:'站内回执'}
type Panel = keyof typeof panels
const recorded:Record<ExitAction,string> = {
  prepare:'已生成移交清单',download:'已签发下载回执',accept:'接收人已签收',cancel:'已撤销移交',
  close:'已模拟关站',reopen:'已模拟重开',
}

function Receipt({event}:{event:ExitView['history'][number]}) {
  return <div className={a.summary}>
    <strong>{recorded[event.action]} · 回执 {event.eventId}</strong>
    <small>{stamp(event.at)} · 操作人编号 {event.accountId}</small>
    {event.digest && <small>对应整包 SHA-256　<code>{event.digest}</code></small>}
  </div>
}

function Checklist({view,select}:{view:ExitView;select:(panel:Panel) => void}) {
  const {counts,history,warnings,errors} = view
  const latest = history[0]
  const acceptance = history.find(event => event.action === 'accept')
  const drill = history.find(event => event.action === 'close' || event.action === 'reopen')
  return <section className={a.panel}>
    <header className={a.head}><h2>移交清单</h2><small>本站第 {view.revision} 版</small></header>
    <div className={a.body}>
      <div className={a.summary}>
        <strong>可移交内容 {counts.entries} 项 · 获准资产 {counts.assets} 项 · 排除 {counts.excluded} 项</strong>
        <small>按本站归属和许可整理公开内容、结构、版本与获准原件，附地址表、许可说明、校验报告及接续清单。</small>
      </div>
      <p>来件、私件、个人资料、内部资料、凭据和不可转移资源均不随包移交。</p>
      {!!errors.length && <Notice tone="danger"><strong>请先处理以下问题</strong>
        <ul>{errors.map((text,i) => <li key={i}>{text}</li>)}</ul></Notice>}
      {!!warnings.length && <Notice tone="warning"><ul>{warnings.map((text,i) => <li key={i}>{text}</li>)}</ul></Notice>}
      {view.digest && <div><strong>{view.phase === 'changed' ? '已失效的移交包' : '本次移交包'} · SHA-256</strong>
        <code>{view.digest}</code></div>}
      <div className={s.row}>
        <button type="button" onClick={() => select('addresses')}>核对旧址 · {view.mappings.length} 项</button>
        <button type="button" onClick={() => select('continuity')}>查看接续与恢复安排</button>
      </div>
      {latest && <>
        <div className={s.split}>
          <h3>最近回执与演练记录</h3>
          <button type="button" onClick={() => select('history')}>查看站内回执</button>
        </div>
        <Receipt event={latest} />
        {acceptance && acceptance !== latest && <Receipt event={acceptance} />}
        {drill && drill !== latest && <Receipt event={drill} />}
        <small>历史签收和演练只对应各自的移交包，本次进度以当前清单为准。</small>
      </>}
    </div>
  </section>
}

function Addresses({view}:{view:ExitView}) {
  return <section className={a.panel}>
    <header className={a.head}><h2>旧址对照</h2><small>本机登记，未更改公开跳转</small></header>
    {view.mappings.length ? <>
      <div className={a.labels}><span>本站旧址</span><span>目标地址</span><span>处理方式</span></div>
      {view.mappings.map(({from,to}) => <div key={from} className={a.module}>
        <strong>{from}</strong><span>{to ? '目标　' + to : '不跳转'}</span>
        <small>{to ? view.digest ? '等价跳转' : '待核等价' : '下架'}</small>
      </div>)}
    </> : <div className={a.body}>{view.phase === 'changed' ? '原清单已失效，请重新发起后核对。' : '当前没有已列入清单的旧址。'}</div>}
    {view.actions.includes('prepare') && <div className={a.body}>
      生成清单时可补充旧址、选择下架或逐项确认等价内容。多个旧址可指向同一目标。
    </div>}
  </section>
}

function Continuity({view}:{view:ExitView}) {
  const {inventory,phase} = view
  const closed = phase === 'closed' || phase === 'expired'
  return <section className={a.panel}>
    <header className={a.head}><h2>接续与恢复</h2><small>{closed ? '关站演练前的清单' : '本站登记范围'}</small></header>
    <div className={a.body}>
      <div className={a.summary}>
        <strong>域名登记 {inventory.domains} 项，含别名 {inventory.aliases} 项</strong>
        <small>证书托管 {inventory.certificates} 项 · 本机连接 {inventory.connections} 项</small>
      </div>
      <p>演练只记录以下安排，域名解析、证书托管、账号、回调和令牌由负责人另行办理。</p>
      <ul>{checks.map(key => <li key={key}>{exitChecks[key]}</li>)}</ul>
      <strong>{view.days ? '核定恢复期 ' + view.days + ' 天' : '请在生成移交清单时填写企业核定的恢复期。'}</strong>
      {closed && view.recoverUntil && <p>恢复期截止　{stamp(view.recoverUntil)}</p>}
      <small>关站演练将停用本机连接。重开后仅允许重新配置，原授权不恢复。恢复期满仍保留记录，等待另行核定。</small>
    </div>
  </section>
}

export function ExitDesk(props:ExitProps) {
  const {site,view,receipt,reload} = props
  const [panel,setPanel] = useState<Panel>('package')
  const [action,setAction] = useState<ExitAction>()
  if (!site.permissions.offboard || view.siteId !== site.id || view.revision !== site.revision ||
      receipt && receipt.siteId !== site.id) return <NoAccess />
  const current = receipt && receipt.version === view.version && view.history.some(row =>
    row.eventId === receipt.eventId && row.action === receipt.action && row.digest === receipt.digest)
  return <TransferFrame {...props} kind="offboard" refresh={() => reload()} tabs={
    (Object.keys(panels) as Panel[]).map(key => <button type="button" key={key} aria-pressed={panel === key}
      onClick={() => setPanel(key)}>{panels[key]}</button>)}>
    <small>本机离线移交与关站演练 · 不实际停站，不更改域名或外部账号，不删除数据</small>
    {receipt && <Notice tone={current ? 'info' : 'warning'}>
      回执 {receipt.eventId} · {current ? recorded[receipt.action] : '清单已有变化，请按当前状态重新核对。'}
      {receipt.action === 'download' && '请检查浏览器下载记录，回执不代表文件已保存或签收。'}
    </Notice>}
    <div className={a.layout}>
      {panel === 'package' && <Checklist view={view} select={setPanel} />}
      {panel === 'addresses' && <Addresses view={view} />}
      {panel === 'continuity' && <Continuity view={view} />}
      {panel === 'history' && <section className={a.panel}>
        <header className={a.head}><h2>站内回执</h2><small>最近 {view.history.length} 条</small></header>
        <div className={a.body}>
          {view.history.length ? view.history.map(event => <Receipt key={event.eventId} event={event} />)
            : <p>尚无移交或关站演练记录。</p>}
          <small>下载回执仅记录本次文件请求。关站与重开均为本机演练，未操作真实站点。</small>
        </div>
      </section>}
      <aside className={a.panel}>
        <header className={a.head}><h2>操作影响</h2><small>{exitPhases[view.phase]}</small></header>
        <div className={a.body}>
          <div className={a.summary}><strong>{site.name}</strong>
            {view.senderId && <small>发起人编号 {view.senderId}</small>}
            {view.recipientId && <small>接收人编号 {view.recipientId}</small>}
            {view.days && <small>核定恢复期 {view.days} 天</small>}
            {view.recoverUntil && view.phase !== 'reopened' && <small>恢复期截止 {stamp(view.recoverUntil)}</small>}
          </div>
          <Notice tone={view.phase === 'changed' || view.phase === 'expired' ? 'warning' : 'info'}>{view.next}</Notice>
          {view.actions.map(key => <button type="button" key={key} onClick={() => setAction(key)}
            className={key === 'prepare' || key === 'accept' || key === 'download' && !view.actions.includes('accept') ? s.primary : undefined}>
            {exitActions[key]}</button>)}
          <small>内容、许可、站点归属或双方授权有变化时，须重新核对移交范围。未完成移交时原站保持不变。</small>
        </div>
      </aside>
    </div>
    {action && <ExitDialog {...props} action={action} close={() => setAction(undefined)} />}
  </TransferFrame>
}
