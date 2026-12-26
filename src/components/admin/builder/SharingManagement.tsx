'use client'

import React, { useEffect, useState } from 'react'
import { Building2, ShieldCheck } from 'lucide-react'
import { isoExpiry } from '../../../lib/builder/editorial-image'
import type { SharingAction, SharingRow, SharingView } from '../../../lib/builder/sharing-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { SharingDecision, dateLabel, locationLabel, siteLabel, type Decision } from './SharingDecision'
import { accessLost, api, isObject, isRevision, numericId, validSegment } from './transport'
import { NoAccess, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import c from './channels.module.css'

type Props = BuilderAccess & {site:SiteContext; onBack:() => void; backLabel:string}
const optionalDate = (v:unknown) => v === null || isoExpiry(v)
const party = (v:unknown) => isObject(v) && numericId(v.id) && typeof v.name === 'string' && validSegment(v.slug)
const targets = (v:unknown) => Array.isArray(v) && v.every(t => typeof t === 'string')
const locale = (v:unknown) => v === 'zh' || v === 'en'

function validView(data:unknown, site:string):data is SharingView {
  if (!isObject(data) || data.siteId !== site || !isObject(data.permissions) ||
      ![data.permissions.edit,data.permissions.publish,data.permissions.withdraw,data.active,data.downloads,data.bilingual]
        .every(v => typeof v === 'boolean')) return false
  return Array.isArray(data.peers) && data.peers.every(p => party(p) && p.id !== site && typeof p.basis === 'string' &&
    typeof p.downloads === 'boolean' && typeof p.bilingual === 'boolean') &&
    Array.isArray(data.files) && data.files.every(file => isObject(file) && isRevision(file.id) &&
      isRevision(file.revision) && typeof file.title === 'string' && typeof file.code === 'string' &&
      typeof file.edition === 'string' && locale(file.locale) && optionalDate(file.expiresAt) && targets(file.targets)) &&
    Array.isArray(data.rows) && data.rows.every(row => {
      if (!isObject(row) || !isRevision(row.id) || !isRevision(row.version) || !isObject(row.source) ||
          !isObject(row.target) || !party(row.source) || !party(row.target) || row.source.id === row.target.id ||
          row.source.id !== site && row.target.id !== site || !isoExpiry(row.createdAt) || !optionalDate(row.expiresAt) ||
          typeof row.note !== 'string' || row.unavailable !== null && typeof row.unavailable !== 'string') return false
      const {resource:r,revoked} = row
      if (revoked !== null && (!isObject(revoked) || !isoExpiry(revoked.at) || typeof revoked.reason !== 'string' ||
          revoked.siteId !== row.source.id && revoked.siteId !== row.target.id)) return false
      return r === null ? row.source.id === site : isObject(r) && r.placement === 'downloads' && locale(r.locale) &&
        typeof r.code === 'string' && typeof r.edition === 'string' && (r.title === null || typeof r.title === 'string') &&
        targets(r.targets) && isoExpiry(row.expiresAt) && optionalDate(r.offeredAt) &&
        optionalDate(r.acceptedAt) && optionalDate(r.publishedAt)
    }) && new Set(data.rows.map(r => r.id)).size === data.rows.length
}

const tabs = {all:'全部记录',link:'单向互链',sent:'本站提供',received:'本站引用',revoked:'撤销记录'}
type Tab = keyof typeof tabs
const labels:Record<SharingAction,string> = {
  link:'确认单向互链',request:'申请引用',offer:'授权此版原件',accept:'接受许可',publish:'发布引用',revoke:'撤销',
}

function state({resource:r,unavailable,revoked}:SharingRow) {
  if (revoked) return '已撤销'
  if (unavailable) return unavailable === '已到期' ? unavailable : '已停用'
  if (!r) return '可选作去向'
  return r.publishedAt ? '已发布' : r.acceptedAt ? '待接收站发布' : r.offeredAt ? '待接收站接受' : '待来源站授权'
}

function Detail({row,view,open}:{row:SharingRow; view:SharingView; open:(decision:Decision) => void}) {
  const {source,target,resource:r,revoked,unavailable} = row
  const sourceSide = source.id === view.siteId
  const {edit,publish,withdraw} = view.permissions
  const next = r && !unavailable && !revoked && !r.publishedAt &&
    (sourceSide && !r.offeredAt && publish ? 'offer' : !sourceSide && r.offeredAt &&
      (!r.acceptedAt && edit ? 'accept' : r.acceptedAt && publish ? 'publish' : null))
  return <section className={a.panel}>
    <header className={a.head}><h2>{r ? '许可范围与受影响站点' : '互链去向'}</h2><small>#{row.id} · 第 {row.version} 版</small></header>
    <div className={a.body}>
      <dl className={s.summary}>
        <dt>{r ? '来源站' : '出发站'}</dt><dd>{siteLabel(source)}</dd>
        <dt>{r ? '接收站' : '去向站'}</dt><dd>{siteLabel(target)}</dd>
        {r && <>
          <dt>资料与版次</dt><dd>{r.title && <strong>{r.title}<br /></strong>}{r.code} · {r.edition}</dd>
          <dt>可用位置</dt><dd>{locationLabel(r.locale)}<small>/sites/{target.slug}/downloads{r.locale === 'en' && '?lang=en'}</small></dd>
          {!!r.targets.length && <><dt>原件适用范围</dt><dd>{r.targets.join('、')}</dd></>}
        </>}
        <dt>{r ? '引用说明' : '去向说明'}</dt><dd>{row.note}</dd>
        <dt>有效至</dt><dd>{dateLabel(row.expiresAt)}</dd>
        <dt>当前状态</dt><dd><strong>{state(row)}</strong></dd>
      </dl>
      {unavailable && <Notice tone="warning">{unavailable}</Notice>}
      <div className={a.summary}>
        <strong>{r ? '引用与撤销记录' : '生效与撤销记录'}</strong>
        <small>登记　{dateLabel(row.createdAt)}</small>
        {r?.offeredAt && <small>来源站授权　{dateLabel(r.offeredAt)}</small>}
        {r?.acceptedAt && <small>接收站接受　{dateLabel(r.acceptedAt)}</small>}
        {r?.publishedAt && <small>接收站发布　{dateLabel(r.publishedAt)}</small>}
        {revoked && <><small>{revoked.siteId === source.id ? source.name : target.name} 撤销　{dateLabel(revoked.at)}</small>
          <p>{revoked.reason}</p></>}
      </div>
      <small>{r ? '许可仅限此版。来源站撤回原件、许可到期或任一方撤销后，接收站引用及其下载地址随即停用。' :
        '导航和单位卡可选择此去向。目标站暂停或互链失效时收起跳转，保留单位说明。反向互链须由对方另行确认。'}</small>
      <div className={s.row}>
        {next && <button type="button" className={s.primary} onClick={() => open({action:next,row})}>{labels[next]}</button>}
        {!revoked && withdraw && <button type="button" className={s.danger} onClick={() => open({action:'revoke',row})}>
          {r ? r.offeredAt ? '撤销许可' : '撤销申请' : '撤销互链'}</button>}
      </div>
    </div>
  </section>
}

export function SharingManagement(props:Props) {
  if (!numericId(props.site.id)) return <NoAccess />
  return <Workspace key={JSON.stringify([props.session.scopeKey,props.site.id,props.site.revision])} {...props} />
}

function Workspace(props:Props) {
  const {site,request,session:{onAccessLost},backLabel,onBack} = props
  const path = api+'/sites/'+site.id+'/sharing'
  const [view,setView] = useState<SharingView>()
  const [load,reload] = useState(0)
  const [error,setError] = useState(false)
  const [tab,setTab] = useState<Tab>('all')
  const [selected,select] = useState<number>()
  const [decision,open] = useState<Decision>()
  const [receipt,setReceipt] = useState('')
  const [keyword,search] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => { controller.abort(); setError(true) },30000)
    async function read() {
      try {
        const reply = await request({method:'GET',path},controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status)) return onAccessLost()
        if (reply.status === 200 && validView(reply.body,site.id)) setView(reply.body)
        else setError(true)
      } catch { if (!controller.signal.aborted) setError(true) }
      finally { clearTimeout(timeout) }
    }
    void read()
    return () => { controller.abort(); clearTimeout(timeout) }
  },[site.id,request,path,onAccessLost,load])
  function refresh() {
    open(undefined); setView(undefined); setError(false); setReceipt(''); reload(v => v+1)
  }
  const rows = (view?.rows ?? []).filter(row => {
    const visible = tab === 'all' || (tab === 'revoked' ? !!row.revoked : tab === 'link' ? !row.resource :
      !!row.resource && (tab === 'sent' ? row.source.id : row.target.id) === site.id)
    return visible && [row.source.name,row.source.slug,row.target.name,row.target.slug,row.resource?.code,
      row.resource?.edition,row.resource?.title,row.note,state(row)].join(' ').toLowerCase().includes(keyword.trim().toLowerCase())
  })
  const row = rows.find(item => item.id === selected) ?? rows[0]
  return <section className={s.studio+' '+a.shell} aria-label="互链与资料许可">
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　管理设置</small><h1>互链与资料许可</h1></div>
        <div className={s.row}>
          <button type="button" onClick={onBack}><Building2 size={17} />{backLabel}</button>
          {view && <button type="button" onClick={refresh}>刷新状态</button>}
          {view?.active && view.permissions.publish && <button type="button" onClick={() => open({action:'link'})}>添加单向互链</button>}
          {view?.downloads && view.permissions.edit && <button type="button" onClick={() => open({action:'request'})}>申请引用</button>}
          {!!view?.files.length && <button type="button" className={s.primary} onClick={() => open({action:'offer'})}>授权本站原件</button>}
        </div>
      </div>
      {!view ? error ? <Notice tone="warning">未能读取本站许可。<button type="button" onClick={refresh}>重新读取</button></Notice> :
        <p role="status" aria-busy="true">正在读取{site.name}的互链与资料许可…</p> : <>
        {receipt && <Notice tone="success">{receipt}</Notice>}
        {!view.active ? <Notice>本站尚未开放。已有记录仍可查看和撤销。</Notice> :
          !view.downloads && <Notice>本站下载中心暂未开放。已有资料许可仍可查看和撤销。</Notice>}
        <div className={s.split}>
          <div className={a.tabs}>{(Object.keys(tabs) as Tab[]).map(k => <button type="button" key={k}
            aria-pressed={tab===k} onClick={() => setTab(k)}>{tabs[k]}</button>)}</div>
          <span className={a.scope}><ShieldCheck size={16} />互链不授予资料或账号访问权</span>
        </div>
        <div className={c.grid}>
          <section className={a.panel}>
            <header className={a.head}><h2>{tabs[tab]} · {rows.length}</h2>
              <input type="search" value={keyword} aria-label="检索许可记录" placeholder="站点、编号、版次或状态" onChange={e => search(e.target.value)} />
            </header>
            <div className={a.body}>
              <div className={c.records}>{rows.map(item => <button type="button" key={item.id} aria-pressed={item === row}
                onClick={() => select(item.id)}>
                <strong>{item.resource ? item.resource.code+' · '+item.resource.edition : '单向互链'}　{state(item)}</strong>
                <span>{item.source.id === site.id ? '至 '+siteLabel(item.target) : '来自 '+siteLabel(item.source)}</span>
                <small>有效至　{dateLabel(item.expiresAt)}</small>
              </button>)}</div>
              {!rows.length && <p>{keyword ? '没有找到匹配记录。' : '此处暂无记录。'}</p>}
            </div>
          </section>
          {row ? <Detail row={row} view={view} open={open} /> :
            <section className={a.panel}><header className={a.head}><h2>使用范围</h2></header>
              <div className={a.body}><p>互链仅开放一个方向的站点去向。资料需单独申请，指定原件版次、接收站、位置和期限。</p>
                <small>接收站需先接受，再发布。双方都可从记录中查看影响并撤销。</small></div>
            </section>}
        </div>
        {decision && <SharingDecision {...props} path={path} view={view} decision={decision} title={labels[decision.action]}
          close={() => open(undefined)} reload={refresh} validView={validView}
          done={(next,saved) => {
            setView(next); setTab('all'); search(''); select(saved.id); open(undefined)
            setReceipt(labels[decision.action]+'已完成，记录 #'+saved.id+' · 第 '+saved.version+' 版。')
          }} />}
      </>}
    </div>
  </section>
}
