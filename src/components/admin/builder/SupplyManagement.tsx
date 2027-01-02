'use client'

import React, { useEffect, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import {
  supplyKey, supplyLabels, supplyLibrary, supplyState, type SupplyEntry, type SupplyLibrary,
} from '../../../lib/builder/supply-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { ProductHeader } from './ProductHeader'
import { useBusinessNavigation } from './BusinessNavigation'
import h from './product-header.module.css'
import { SupplyEditor } from './SupplyEditor'
import { accessLost, api, numericId } from './transport'
import { NoAccess, Notice } from './ui'
import c from './certificate.module.css'
import a from './management.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {site:SiteContext; onBack:() => void; backLabel:string}
const filters = {all:'全部产品与形态',pending:'待核准',expired:'到期复核',...supplyLabels}
function summary(entry:SupplyEntry,now:number) {
  const decision = entry.history.find(event => event.action !== 'save')
  const live = decision?.action === 'publish' ? decision : undefined
  const latest = entry.history[0]
  const draft = latest?.action === 'save' && latest.productVersion === entry.productVersion && entry.active
  const pending = draft && Date.parse(latest.evidence.validUntil) > now
  const expired = !!live && Date.parse(live.evidence.validUntil) <= now
  const state = entry.active ? supplyState(live,entry.productVersion,'',now) : 'unverified'
  const reason = !entry.active ? '对象未公开' : live && live.productVersion !== entry.productVersion ? '产品已换版' :
    expired ? '已到期' : decision?.action === 'withdraw' ? '已撤回' : ''
  return {state,reason,pending,expired:expired || draft && !pending,live}
}

export function SupplyManagement(props:Props) {
  if (!numericId(props.site.id)) return <NoAccess/>
  return <Board key={JSON.stringify([props.session.scopeKey,props.site.id,props.site.revision])} {...props}/>
}

function Board({site,request,session,onBack,backLabel}:Props) {
  const navigation = useBusinessNavigation()
  const path = api + '/sites/' + site.id + '/supply'
  const {onAccessLost} = session
  const [library,setLibrary] = useState<SupplyLibrary>()
  const [attempt,retry] = useState(0)
  const [failed,setFailed] = useState(false)
  const [entry,select] = useState<SupplyEntry>()
  const [filter,setFilter] = useState('all')
  const [search,setSearch] = useState('')
  const [receipt,setReceipt] = useState('')
  const [now,setNow] = useState(() => Date.now())
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => { controller.abort(); setFailed(true) },20000)
    async function load() {
      try {
        const reply = await request({method:'GET',path},controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status)) return onAccessLost()
        if (reply.status !== 200 || !supplyLibrary(reply.body,site.id)) setFailed(true)
        else { setLibrary(reply.body); setNow(Date.now()) }
      } catch { if (!controller.signal.aborted) setFailed(true) }
      finally { clearTimeout(timer) }
    }
    void load()
    return () => { clearTimeout(timer); controller.abort() }
  },[attempt,path,site.id,request,onAccessLost])
  useEffect(() => {
    if (!library) return
    let next = Infinity
    for (const item of library.entries) {
      for (const event of [item.history[0],item.history.find(e => e.action !== 'save')]) {
        if (!event) continue
        const expiry = Date.parse(event.evidence.validUntil)
        if (expiry > now) next = Math.min(next,expiry)
      }
    }
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => setNow(Date.now()),Math.min(2_000_000_000,Math.max(1,next-Date.now())))
    return () => clearTimeout(timer)
  },[library,now])
  function reload() {
    select(undefined)
    setFailed(false)
    setReceipt('')
    setLibrary(undefined)
    retry(n => n+1)
  }
  const query = search.trim().toLowerCase()
  const rows = library?.entries.map(item => ({item,...summary(item,now)}))
    .filter(({item,state,pending,expired}) => {
      if (filter !== 'all' && filter !== state && !(filter === 'pending' && pending) &&
          !(filter === 'expired' && expired)) return false
      return [item.name,item.formName,supplyKey(item.productId,item.formKey)].some(text => text.toLowerCase().includes(query))
    }) ?? []
  return <>
    {navigation && <ProductHeader/>}
    <section className={s.studio+' '+a.shell+(navigation ? ' '+h.embedded : '')} aria-label="生产与供应状态">
    <div className={navigation ? h.inner : a.inner}>
      {!navigation && <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　产品与服务</small><h1>生产与供应状态</h1></div>
        <button type="button" onClick={onBack}>{backLabel}</button>
      </div>}
      {receipt && <Notice tone="success">{receipt}</Notice>}
      {failed ? <Notice tone="warning">未能读取供应记录。<button type="button" onClick={reload}>重新读取</button></Notice> :
        !library ? <p role="status" aria-busy="true">正在读取{site.name}的供应记录…</p> :
        <div className={c.layout}>
          <section className={a.panel}>
            <div className={a.body}>
              <h2>供应核实</h2>
              <div className={c.nav}>
                {Object.entries(filters).map(([key,label]) => <button type="button" key={key}
                  aria-pressed={key === filter} onClick={() => setFilter(key)}>
                  <SymbolIcon name="assignment_turned_in"/>{label}</button>)}
              </div>
              <select className={c.select} aria-label="供应核实" value={filter} onChange={event => setFilter(event.target.value)}>
                {Object.entries(filters).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
          </section>
          <section className={a.panel}>
            <div className={a.head}>
              <div className={c.search}><span className={h.searchIcon}><SymbolIcon name="search"/></span>
                <input type="search" placeholder="搜索产品、形态或标识" aria-label="搜索产品、形态或标识"
                  value={search} onChange={event => setSearch(event.target.value)}/></div>
              <small>各形态单独核实，到期回到待核。</small>
            </div>
            <div className={c.labels}><span>产品与形态</span><span>生产记录</span><span>公开状态</span><span>操作</span></div>
            {rows.map(({item,state,reason,pending,live}) => <div key={supplyKey(item.productId,item.formKey)} className={c.item}>
              <div className={c.identity}>
                <span><SymbolIcon name="inventory_2"/></span>
                <div><strong>{item.name}{item.formName && ' · ' + item.formName}</strong>
                  <small>#{item.productId}{item.formKey && ' / ' + item.formKey}
                    {live && state !== 'unverified' && ' · 有效至 ' + new Date(live.evidence.validUntil).toLocaleString('zh-CN')}</small></div>
              </div>
              <span>{item.hasProduction ? '生产依据已登记' : '无生产记录'}</span>
              <div className={c.status}><span data-warning={state === 'unverified'}>{supplyLabels[state]}</span>
                {reason && <span data-warning>{reason}</span>}{pending && <span>待核准</span>}</div>
              <button type="button" className={s.action} onClick={() => { select(item); setReceipt('') }}>
                {item.canPublish && pending ? '核准' : item.canEdit ? '登记' : '查看'}</button>
            </div>)}
            {!rows.length && <div className={a.body} role="status">{library.entries.length ?
              '没有符合条件的记录。' : '暂无可核实的产品。请先发布本站产品和适用形态。'}</div>}
            <div className={a.head}><button type="button" className={s.action} onClick={reload}>重新读取</button>
              <small>共 {rows.length} 条</small></div>
          </section>
          {entry && <SupplyEditor {...{site,session,request,entry,now,path,reload}} close={() => select(undefined)}
            done={(next,message) => {
              setLibrary(next)
              setNow(Date.now())
              select(undefined)
              setReceipt(message)
            }}/>}
        </div>}
    </div>
    </section>
  </>
}
