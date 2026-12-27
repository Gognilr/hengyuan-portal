'use client'

import React, { useState } from 'react'
import { Building2, Plus, ShieldCheck } from 'lucide-react'
import { domainModes, domainRoles, type DomainRow, type DomainView } from '../../../lib/builder/domain-contract'
import { tlsActions } from '../../../lib/builder/tls-contract'
import type { SiteReview } from '../../../lib/builder/settings-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { allowed, controlLabels, coverageLabels, dnsLabels, domainLabels, expiryLabels, routeLabels,
  stamp, trialLabels, type Action, type DomainReceipt } from './domain-view'
import { DomainOperation } from './DomainOperation'
import { TlsPanel } from './TlsPanel'
import { NoAccess, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type Props = BuilderAccess & {
  site: SiteContext; settings: SiteReview; view: DomainView; platform: boolean
  host?: string; receipt?: DomainReceipt; backLabel: string; onBack: () => void
  tls?: boolean; openTls: (siteId: string, host: string, fromHost: string) => void
  reload: (host?: string, receipt?: DomainReceipt, tls?: boolean) => void
}
const requests = { bind:'申请绑定', primary:'申请切换主域名', detach:'申请解绑' }
const routeStatus = (row: DomainRow) => routeLabels[row.route] +
  ((row.route === 'primary' || row.route === 'alias') && !row.active ? ' · 已隔离' : '')

function Records({ row }: { row: DomainRow }) {
  const [message, setMessage] = useState('')
  if (!row.records.length) return null
  async function copy() {
    const lines = row.records.map(entry => [entry.type, entry.name, entry.value].join('　'))
    try {
      await navigator.clipboard.writeText(['仅供本机模拟，勿写入实际解析', row.host, ...lines].join('\n'))
      setMessage('已复制本机模拟指引。')
    } catch {
      setMessage('未能复制，请手动选择下方记录。')
    }
  }
  return <div className={s.stack}>
    <div className={s.split}><h3>解析指引 · 本机模拟</h3>
      <button type="button" onClick={() => void copy()}>复制解析指引</button></div>
    <small>仅供本机核对，请勿写入真实解析。{message && <span role="status">{message}</span>}</small>
    <ul className={s.summaryRows}>{row.records.map(entry => <li key={entry.type + '/' + entry.name}>
      <div><strong>{entry.type}</strong><small>名称　{entry.name}</small></div>
      <span>期望值　{entry.value}<br />检测结果　{entry.result}</span>
    </li>)}</ul>
  </div>
}

function Details({ row, view, platform, choose, openTls }: {
  row: DomainRow; view: DomainView; platform: boolean; choose: (action: Action) => void; openTls?: () => void
}) {
  const buttons = allowed(row, view, platform)
  return <aside className={a.panel}>
    <header className={a.head}><h2>{platform ? '接入详情' : '域名详情'}</h2>
      <span>{domainRoles[row.role]}</span></header>
    <div className={a.body}>
      <div className={a.summary}><strong>{row.host}</strong>
        <small>{routeStatus(row)}{row.request && ' · ' + requests[row.request]}</small>
      </div>
      <Notice>{row.next}</Notice>
      {buttons.length > 0 && <div className={s.row}>{buttons.map(action => <button type="button"
        className={action === 'detach' || action === 'reject' ? s.danger : undefined} key={action}
        onClick={() => choose(action)}>{domainLabels[action]}</button>)}</div>}
      <div>
        <h3>域名注册</h3>
        <p>到期日　{row.expiresOn ?? '未知'}{row.expiresOn && ' · ' + expiryLabels[row.expiry]}</p>
        <small>来源　{row.source || '未知'}<br />核对时间　{stamp(row.checkedAt)}</small>
        <small>注册续费由企业办理，与 SSL 证书续期分开。</small>
      </div>
      <div>
        <h3>SSL 证书</h3>
        <p>管理方式　{domainModes[row.mode]}{row.mode === 'external' && '，平台仅监测'}
          <br />提醒人　{row.contact || '未填写'}</p>
        {view.simulation && row.tls ? <>
          <p>本机模拟　{row.tls.status}</p>
          <small>入口证书到期时间　{stamp(row.tls.expiresAt)}<br />最近检查　{stamp(row.tls.checkedAt)}</small>
          <p>{row.tls.next}</p>
        </> : <small>线上到期日　未知 · 尚未接入</small>}
        {openTls && <button type="button" onClick={openTls}>证书托管与巡检</button>}
      </div>
      <div>
        <h3>接入进度</h3>
        <p>控制权　{controlLabels[row.control]}<br />解析　{dnsLabels[row.dns]}<br />
          备案　{row.reviewed ? '已复核' : '待复核'}<br />
          模拟证书覆盖　{coverageLabels[row.coverage]}<br />模拟试切　{trialLabels[row.trial]}</p>
        <small>最近模拟时间　{stamp(row.observedAt)}</small>
        {row.coolingUntil && <small>解绑冷却至　{stamp(row.coolingUntil)}</small>}
      </div>
      <Records key={row.host} row={row} />
      <div>
        <h3>操作影响</h3>
        <p>本机主域名　{view.primary || '尚未绑定'}</p>
        {platform && <small>上一个主域名　{view.previous || '无'}</small>}
        <small>{platform
          ? '切换前须按新域名复核备案，切换后核对规范网址、站点地图、分享和旧链接。'
          : '提交申请后由平台核准。申请不会直接切换主域名、修改解析或启用证书托管。'}</small>
      </div>
    </div>
  </aside>
}

export function DomainDesk(props: Props) {
  const { site, view, settings, platform, receipt, session, reload, host, backLabel, onBack } = props
  const canOperateTls = !!(session.platform?.lifecycle && view.operate && view.simulation)
  const startTls = canOperateTls && platform && props.tls
  const [selected, setSelected] = useState(receipt?.version === view.version && receipt.action === 'apply'
    ? view.history[0]?.host ?? host : host ?? (startTls ? view.rows.find(entry => entry.desk?.alert)?.host : null) ?? view.primary)
  const [tab, setTab] = useState<'hosts'|'history'|'tls'>(startTls ? 'tls' : 'hosts')
  const [action, setAction] = useState<Action>()
  const selectedRow = view.rows.find(entry => entry.host === selected)
  const row = selectedRow ?? view.rows[0]
  if (!site.permissions.configure || view.siteId !== site.id || settings.siteId !== site.id ||
      view.revision !== site.revision || settings.revision !== site.revision ||
      (platform && (!session.platform?.lifecycle || !view.operate)) ||
      (receipt?.tls && (!platform || !canOperateTls || receipt.siteId !== site.id))) return <NoAccess />
  const tls = tab === 'tls' && canOperateTls && platform
  const missing = tls && !!selected && !selectedRow
  const title = tls ? '证书托管与巡检' : platform ? '域名接入与解析' : '本站域名与证书'
  const current = !receipt || (receipt.version === view.version && receipt.revision === view.revision)
  const unavailable = !!receipt && (receipt.version > view.version || receipt.revision > view.revision)
  return <section className={s.studio + ' ' + a.shell} aria-label={title}>
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　{platform ? '平台管理' : '管理设置'}</small><h1>{title}</h1></div>
        <div className={s.row}>
          <button type="button" onClick={onBack}><Building2 size={17} />{backLabel}</button>
          {!platform && !unavailable && <button type="button" className={s.primary} onClick={() => setAction('apply')}>
            <Plus size={17} />申请绑定</button>}
        </div>
      </div>
      <div className={s.split}>
        <div className={a.tabs} role="group" aria-label="域名管理">
          <button type="button" aria-pressed={tab === 'hosts'} onClick={() => setTab('hosts')}>主域名与别名</button>
          {platform && canOperateTls && <button type="button" aria-pressed={tls}
            onClick={() => setTab('tls')}>证书托管与巡检</button>}
          <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>变更记录</button>
        </div>
        <span className={a.scope}><ShieldCheck size={16} />当前操作仅限{site.name}</span>
      </div>
      {receipt && <Notice tone={current ? receipt.tls ? 'info' : 'success' : 'warning'}>
        {receipt.host} · {receipt.tls ? '本机模拟 · ' + tlsActions[receipt.action] : domainLabels[receipt.action]}
        {' · 回执 '}{receipt.eventId} · 域名版本 {receipt.version}。
        {receipt.tls && current && <p>{receipt.message}</p>}
        {current ? '已读取对应版本。' : unavailable ? '暂时无法核对该版本，请重新读取。' : '内容已再次变更，请核对最新记录。'}
      </Notice>}
      <div className={s.split}>
        <p>{view.summary}</p>
        <button type="button" onClick={() => reload(missing ? selected ?? undefined : row?.host, receipt, tls)}>重新读取</button>
      </div>
      {settings.domain && settings.domain !== view.primary &&
        <Notice>原站登记域名　{settings.domain}。本机接入记录与原站登记分开显示。</Notice>}
      {site.state === 'paused' && <Notice tone="warning">本站已暂停访问。保留接入记录期间，官网仍处于暂停状态。</Notice>}
      {missing && <Notice tone="warning">当前域名已不在本站列表中，请重新选择要核对的主机名。</Notice>}
      {!unavailable && (tls ? <TlsPanel {...props} row={missing ? undefined : row} select={setSelected}
        refresh={(target,result) => reload(target, result, true)} /> :
        tab === 'history' ? <section className={a.panel}>
        <header className={a.head}><h2>变更记录</h2><small>域名版本 {view.version}</small></header>
        <div className={a.body}>
          {view.history.length ? <ul className={s.summaryRows}>{view.history.map((entry,index) =>
            <li key={index}><div><strong>{entry.host}</strong><small>{stamp(entry.at)}</small></div>
              <span>{entry.message}</span></li>)}</ul> : <p>本站尚无域名变更记录。</p>}
        </div>
      </section> : <div className={a.layout}>
        <section className={a.panel}>
          <header className={a.head}><h2>本站域名 · {view.rows.length}</h2>
            <small>站点 v{view.revision} · 域名版本 {view.version}</small></header>
          {row ? <>
            <div className={a.labels}><span>主机名</span><span>接入状态与下一步</span><span>注册到期日</span></div>
            {view.rows.map(entry => <div key={entry.host} className={a.module} data-selected={entry.host === row.host}>
              <button type="button" aria-pressed={entry.host === row.host}
                onClick={() => setSelected(entry.host)}>{entry.host}</button>
              <span>{routeStatus(entry)} · {entry.next}
                {view.simulation && entry.tls && <small>SSL 证书 · 本机模拟 · {entry.tls.status}</small>}</span>
              <small>{entry.expiresOn || '未知'}{entry.expiresOn && <><br />{expiryLabels[entry.expiry]}</>}</small>
            </div>)}
          </> : <div className={a.body}><p>{platform ? '本站暂无域名申请。' : '尚未登记域名，可先申请绑定主域名或别名。'}</p></div>}
          <div className={a.body}><small>{view.simulation
            ? '本机模拟仅支持 .test 和 .invalid 结尾的主机名。其他域名只登记申请。'
            : '本机模拟未开启，实际解析与证书服务尚未接入。'}</small></div>
        </section>
        {row ? <Details row={row} view={view} platform={platform} choose={setAction}
          openTls={canOperateTls && row.desk ? () => platform ? setTab('tls') : props.openTls(site.id, row.host, row.host) : undefined} /> :
          <aside className={a.panel}>
            <header className={a.head}><h2>操作影响</h2></header>
            <div className={a.body}>
              <p>本机主域名　{view.primary || '尚未绑定'}</p>
              <small>注册到期日　未知<br />SSL 证书到期日　未知 · 尚未接入</small>
              <p>申请不会直接更改访问地址。域名续费和证书续期分别办理。</p>
            </div>
          </aside>}
      </div>)}
      {action && <DomainOperation {...props} action={action} row={action === 'apply' ? undefined : row}
        close={() => setAction(undefined)} />}
    </div>
  </section>
}
