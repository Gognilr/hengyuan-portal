'use client'

import React, { useEffect, useState } from 'react'
import { Eye, FileText, Inbox, ListChecks, RefreshCw, Search, Settings2 } from 'lucide-react'
import type { WorkbenchSite } from '../../../lib/builder/workbench-contract'
import type { DiscoveryCommand, DiscoveryDays, DiscoveryView } from '../../../lib/discovery/contract'
import type { BuilderAccess } from './contracts'
import { language } from './contracts'
import { DiscoveryDialog, type DiscoveryEdit } from './DiscoveryDialog'
import { DiscoveryResults, type OpenSource } from './DiscoveryResults'
import {
  actionLabels, discoveryTitles, initialPoint, readDiscovery, sections, timestamp,
  type Change, type DiscoveryPoint, type Section,
} from './discovery-view'
import { api, failure, isObject, issuesOf, numericId, requestKey } from './transport'
import { NoAccess, Notice, useOperation } from './ui'
import a from './management.module.css'
import n from './news-desk.module.css'
import d from './discovery.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {
  site:WorkbenchSite; initial?:DiscoveryPoint; onBack:()=>void; backLabel:string; openSource:OpenSource
}
const icons = {issues:ListChecks,traffic:Eye,gaps:Search,queues:Inbox,items:FileText,settings:Settings2}
const periods:DiscoveryDays[] = [7,30,90]

function Menu({available,section,choose,locked}:{
  available:Section[];section:Section;choose:(value:Section)=>void;locked:boolean
}) {
  return <nav className={a.panel + ' ' + n.nav} aria-label="运营分析与收录">
    {(['运营分析','管理设置'] as const).map(group => {
      const rows = available.filter(key => (key === 'settings') === (group === '管理设置'))
      if (!rows.length) return null
      return <React.Fragment key={group}>
        <h2>{group}</h2>
        <div className={n.modes}>{rows.map(key => {
          const Icon = icons[key]
          return <button type="button" key={key} aria-pressed={section === key} disabled={locked}
            onClick={() => choose(key)}><Icon size={18} aria-hidden/>{discoveryTitles[key]}</button>
        })}</div>
      </React.Fragment>
    })}
    <select value={section} disabled={locked} aria-label="运营分析与收录" onChange={e => {
      const selected = available.find(key => key === e.target.value)
      if (selected) choose(selected)
    }}>{available.map(key => <option key={key} value={key}>{discoveryTitles[key]}</option>)}</select>
  </nav>
}

function IndexHistory({view}:{view:DiscoveryView}) {
  if (!view.history && !view.version) return null
  return <section className={a.panel}>
    <div className={a.body}>
      <div className={s.split}>
        <strong>{language(view.locale)}公开索引　·　{view.search ? '本站搜索已启用' : '本站搜索已停用'}</strong>
        <small>读取时间　{timestamp(view.checkedAt)}</small>
      </div>
      {view.version && <small className={d.version}>当前授权范围内的版本　{view.version}</small>}
      {view.history && <details className={s.group}>
        <summary>索引更新与问题关闭记录</summary>
        <small>记录手动复查和设置变更，关闭数量以同一授权范围内的复查结果为准。</small>
        {!view.history.length ? <p>暂无复查或变更记录。</p> : <ul className={a.changes}>
          {view.history.map((event,i) => <li key={i}>
            <strong>{timestamp(event.time)}　{event.action}</strong>
            <span>{event.indexed !== undefined && '可收录 ' + event.indexed + ' 项　·　'}
              关闭 {event.closed} 项　·　仍有 {event.remaining} 项</span>
            {!!event.closedRefs?.length && <small>关闭的问题编号　{event.closedRefs.join('、')}</small>}
            <small className={d.version}>索引版本　{event.version}</small>
          </li>)}
        </ul>}
      </details>}
    </div>
  </section>
}

export function DiscoveryDesk(props:Props) {
  if (props.site.discovery !== true || !numericId(props.site.id)) return <NoAccess/>
  return <Desk {...props} key={JSON.stringify([props.session.scopeKey,props.site.id])}/>
}

function Desk(props:Props) {
  const {site,initial,onBack,backLabel,openSource} = props
  const {run,busy,denied} = useOperation(props)
  const [point,change] = useState(initial ?? initialPoint)
  const [view,show] = useState<DiscoveryView>()
  const [edit,setEdit] = useState<DiscoveryEdit>()
  const [error,report] = useState('')
  const [receipt,notify] = useState('')
  const [pending,hold] = useState<DiscoveryCommand>()
  const [stale,block] = useState(false)
  const {locale,days} = point
  const path = api + '/sites/' + site.id + '/discovery/' + locale + '/' + days
  const available = view ? sections(view) : []
  const section = point.section && available.includes(point.section) ? point.section : available[0]
  const title = section ? discoveryTitles[section] : '运营分析与收录'
  const locked = busy || stale || !!pending

  async function read(confirmed?:DiscoveryCommand) {
    report('');notify('');show(undefined);block(false);hold(undefined);setEdit(undefined)
    const reply = await run({method:'GET',path},false,30000)
    if (!reply) return
    if (reply.status !== 200 || !readDiscovery(reply.body,site.id,locale,days)) {
      report(confirmed ? '已收到操作回执，尚未读到最新版本，请重新读取，勿重复提交。' : '未能读取本站当前语言的数据，请重新读取。')
      return
    }
    const next = reply.body
    if (point.section && !sections(next).includes(point.section)) change({...initialPoint,locale,days})
    show(next)
    if (confirmed) notify(actionLabels[confirmed.action] + '已完成，已重新读取当前公开版本。')
  }
  useEffect(() => { void read() },[path])
  async function write(change:Change) {
    if (!view || busy || stale) return
    const command:DiscoveryCommand = pending ?? {...change,basis:view.basis,requestId:requestKey()}
    hold(command);report('');notify('')
    const reply = await run({method:'POST',path,body:command},false,30000)
    if (!reply) return
    if (reply.status === 200 && isObject(reply.body) && reply.body.ok === true) {
      await read(command)
      return
    }
    if (reply.status >= 400 && reply.status < 500) hold(undefined)
    if (reply.status === 409) block(true)
    const issue = issuesOf(reply.body)?.[0]
    report(issue?.message ?? failure(reply.status ? reply : undefined))
  }
  if (denied) return <NoAccess/>
  function navigate(next:DiscoveryPoint) {
    if (locked) return
    if (next.locale !== locale || next.days !== days) show(undefined)
    change(next);report('');notify('')
  }
  const status = <>
    {busy && <Notice>{pending ? '正在处理本次操作…' : '正在读取本站数据…'}</Notice>}
    {error && <Notice tone="warning">{error}</Notice>}
    {!busy && pending && <div className={s.row}>
      <button type="button" onClick={() => void write(pending)}>用原编号重试</button>
      <button type="button" onClick={() => void read()}>重新读取并核对记录</button>
    </div>}
    {stale && !pending && <Notice tone="warning">
      内容或授权范围已有变化。请保留需要的输入，再读取最新版本。
      <button type="button" disabled={busy} onClick={() => void read()}>放弃输入并重新读取</button>
    </Notice>}
  </>
  const timed = section === 'traffic' || section === 'gaps' || section === 'queues'
  return <section className={s.studio + ' ' + a.shell + ' ' + n.desk + ' ' + d.desk} aria-label={title}>
    <div className={n.inner}>
      <header className={n.heading}>
        <div>
          <div className={n.crumb}>
            <button type="button" disabled={busy} onClick={onBack}>{backLabel}</button>
            <span>/</span><b>{site.name}</b><span>/</span>{section === 'settings' ? '管理设置' : '运营分析'}
          </div>
          <h1>{title}</h1>
        </div>
        <div className={s.row}>
          {view && <div className={d.selectors}>
            {section !== 'queues' && (view.bilingual ?
              <select aria-label="公开语言" value={locale} disabled={locked} onChange={e => navigate({
                ...initialPoint,days,section,locale:e.target.value === 'en' ? 'en' : 'zh',
              })}><option value="zh">中文</option><option value="en">英文</option></select> : <span>中文</span>)}
            {(timed || section === 'items') && <select aria-label={timed ? '统计时段' : '内容更新时段'}
              value={days} disabled={locked} onChange={e => {
              const period = periods.find(n => n === Number(e.target.value))
              if (period) navigate({...point,section,days:period,page:1,anchor:undefined})
            }}>
              {periods.map(n => <option key={n} value={n}>近 {n} 天</option>)}
            </select>}
          </div>}
          <button type="button" disabled={locked} onClick={() => void read()}><RefreshCw size={17}/>重新读取</button>
          {view?.history && !timed && <button type="button" disabled={locked} className={s.primary}
            onClick={() => void write({action:'rescan'})}>复查并记录</button>}
        </div>
      </header>
      {!edit && status}
      {receipt && <Notice tone="success">{receipt}</Notice>}
      {view && !section && <Notice>当前没有可查看的项目。</Notice>}
      {view && section && <div className={n.layout}>
        <Menu available={available} section={section} locked={locked}
          choose={key => navigate({...initialPoint,locale,days,section:key})}/>
        <div className={s.stack}>
          {timed && <small>数据读取时间　{timestamp(view.checkedAt)}</small>}
          <DiscoveryResults {...{site,view,point,section,locked,openSource}} edit={value => {
            report('');notify('');setEdit(value)
          }} change={navigate}/>
          {(!timed || section === 'gaps') && <IndexHistory view={view}/>}
        </div>
      </div>}
      {view && edit && <DiscoveryDialog name={site.name} {...{view,edit,busy,locked,status}}
        close={() => setEdit(undefined)} submit={value => void write(value)}/>}
    </div>
  </section>
}
