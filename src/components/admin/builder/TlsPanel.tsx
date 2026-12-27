'use client'

import React, { useState } from 'react'
import { domainModes, type DomainRow, type DomainView } from '../../../lib/builder/domain-contract'
import { tlsActions, tlsLayouts, tlsPoints, type TlsAction, type TlsDesk } from '../../../lib/builder/tls-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { stamp, type DomainReceipt } from './domain-view'
import { TlsOperation } from './TlsOperation'
import { NoAccess, Notice } from './ui'
import a from './management.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {
  site: SiteContext; view: DomainView; row?: DomainRow; select: (host: string) => void
  openTls: (siteId: string, host: string, fromHost: string) => void
  refresh: (host: string, receipt?: DomainReceipt) => void
}

function Observations({ host, desk }: { host: string; desk: TlsDesk }) {
  return <div className={a.body}>
    <div>
      <h3>入口核验 · {host}</h3>
      <small>本机模拟。逐个核对 HTTPS 入口返回的证书，签发后仍需确认全部入口生效。</small>
    </div>
    {desk.points.length ? <ul className={s.summaryRows}>{desk.points.map(entry =>
      <li key={entry.point}>
        <div><strong>{tlsPoints[entry.point]}</strong><small>{entry.status}</small></div>
        <span>入口版本　{entry.id || '未知'}<br />证书到期　{stamp(entry.expiresAt)}
          <br />最近核验　{stamp(entry.checkedAt)}</span>
      </li>)}</ul> : <p>暂无入口核验结果。</p>}
    <h3>作业与故障记录</h3>
    {desk.history.length ? <ul className={s.summaryRows}>{desk.history.map((entry, index) =>
      <li key={index}><small>{stamp(entry.at)}</small><span>{entry.message}</span></li>)}</ul> :
      <p>尚无本机模拟记录。</p>}
  </div>
}

export function TlsPanel(props: Props) {
  const { site, session, view, row, select, openTls } = props
  const [action, setAction] = useState<TlsAction>()
  if (!site.permissions.configure || !session.platform?.lifecycle || !view.simulation || !view.operate ||
      view.siteId !== site.id || view.revision !== site.revision) return <NoAccess />
  const desk = row?.desk
  const alert = desk?.alert
  return <div className={a.layout}>
    <section className={a.panel}>
      <header className={a.head}><h2>SSL 证书 · 本机模拟</h2>
        <small>站点 v{view.revision} · 域名版本 {view.version}</small></header>
      {view.rows.length ? <>
        <div className={a.labels}><span>主机名</span><span>托管与入口状态</span><span>证书到期时间</span></div>
        {view.rows.map(entry => <div key={entry.host} className={a.module} data-selected={entry.host === row?.host}>
          <button type="button" aria-pressed={entry.host === row?.host}
            onClick={() => select(entry.host)}>{entry.host}</button>
          <span>{domainModes[entry.mode]} · {entry.tls?.status || '尚未接入'}
            {entry.desk?.alert && <small>{entry.desk.alert.level} · {entry.desk.alert.claimed ? '已认领' : '待认领'}</small>}
          </span>
          <small>{stamp(entry.tls?.expiresAt ?? null)}</small>
        </div>)}
      </> : <div className={a.body}>本站尚未登记域名。</div>}
      {row && desk && <Observations host={row.host} desk={desk} />}
    </section>
    <aside className={a.panel}>
      <header className={a.head}><h2>操作影响</h2><span>仅限本机模拟</span></header>
      <div className={a.body}>
        {row && <div className={a.summary}><strong>{row.host}</strong>
          <small>{domainModes[row.mode]}{row.mode === 'external' && '，平台仅监测'}</small>
          <small>提醒人　{row.contact || '未填写'}</small>
        </div>}
        {row && desk ? <>
          {alert && <Notice tone="warning">
            <strong>{alert.level} · {alert.claimed ? '已认领' : '待认领'}</strong>
            <p>{alert.message}</p><small>发现时间　{stamp(alert.since)}</small>
            {alert.related > 1 && <>
              <p>同一故障涉及 {alert.related} 个可管理站点，需逐站核对。</p>
              <div className={s.row}>{alert.sites.filter(entry => entry.siteId !== site.id).map(entry =>
                <button key={entry.siteId} type="button" onClick={() => openTls(entry.siteId, entry.host, row.host)}>
                  查看{entry.name}
                </button>)}</div>
            </>}
          </Notice>}
          {row.tls && <div><p>{row.tls.next}</p><small>最近检查　{stamp(row.tls.checkedAt)}</small></div>}
          {desk.actions.length > 0 && <div className={s.row}>{desk.actions.map(key =>
            <button type="button" key={key} className={key === 'restore' ? s.danger : undefined}
              onClick={() => setAction(key)}>{tlsActions[key]}</button>)}</div>}
          <div>
            <h3>证书管理</h3>
            <p>续期方　{desk.owner}<br />入口　{desk.layout ? tlsLayouts[desk.layout] : '待确认'}</p>
            <small>验证方式　{desk.validation}<br />签发机构　{desk.issuer}</small>
          </div>
          <div>
            <h3>续期进度</h3>
            <p>计划时间　{desk.plannedAt ? stamp(desk.plannedAt) : '未安排'}<br />
              上次尝试　{desk.attemptedAt ? stamp(desk.attemptedAt) : '暂无'}<br />
              下次重试　{desk.retryAt ? stamp(desk.retryAt) : '未安排'}</p>
            <small>候选版本　{desk.candidate || '无'}<br />上一版本　{desk.previous || '无'}</small>
          </div>
          <small>入口异常时保留告警。仅可恢复仍符合条件的旧版，无法恢复时隔离故障入口，禁止降为明文。</small>
        </> : <p>{row?.tls?.next || row?.next || (view.rows.length ? '请选择主机名。' : '请先在本站域名与证书中申请绑定。')}</p>}
        <small>不会向外部签发机构下单、修改真实入口或续费域名。</small>
      </div>
    </aside>
    {action && row && desk && <TlsOperation {...props} row={row} desk={desk}
      action={action} close={() => setAction(undefined)} />}
  </div>
}
