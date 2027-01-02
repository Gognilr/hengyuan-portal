'use client'

import React, { useEffect, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { deliveryDraft, newSubstance, substanceDraft, type DeliveryCommand, type DeliveryLibrary,
  type DeliveryDraft, type ProductDelivery, type SubstanceEntry } from '../../../lib/builder/delivery-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { ProductHeader, useProductEditing } from './ProductHeader'
import { useBusinessNavigation } from './BusinessNavigation'
import h from './product-header.module.css'
import { productWorkspaceHref } from './content-modules'
import { FormFields, SubstanceFields } from './DeliveryFields'
import { same } from './merge'
import { accessLost, api, failure, isObject, isRevision, issuesOf, numericId, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import a from './management.module.css'
import s from './studio.module.css'
import c from './certificate.module.css'

type Props = BuilderAccess & {site:SiteContext;onBack:()=>void;backLabel:string}
type Selection = {product:ProductDelivery}|{substance:SubstanceEntry|undefined}
const labels = {save:'保存草稿',publish:'核准发布',withdraw:'撤回物质身份',restore:'恢复为草稿'}

function valid(value:unknown,site:string):value is DeliveryLibrary {
  if (!isObject(value) || value.kind !== 'delivery' || value.siteId !== site || !isRevision(value.siteRevision) ||
      ![value.editIdentity,value.publishIdentity,value.withdrawIdentity,value.restoreIdentity].every(v=>typeof v === 'boolean') ||
      !Array.isArray(value.choices) || !Array.isArray(value.products) || !Array.isArray(value.substances)) return false
  return value.choices.every(o => isObject(o) && isRevision(o.id) && isRevision(o.version) &&
      typeof o.name === 'string' && typeof o.cas === 'string') &&
    value.products.every(p => isObject(p) && isRevision(p.id) && typeof p.name === 'string' &&
      typeof p.slug === 'string' && typeof p.revision === 'string' && (p.version === 0 || isRevision(p.version)) &&
      deliveryDraft(p.draft) &&
      [p.published,p.pending,p.canEdit,p.canPublish,p.fullReview].every(b=>typeof b === 'boolean') &&
      Array.isArray(p.versions) && p.versions.every(v=>isObject(v) && isRevision(v.id) && typeof v.label === 'string')) &&
    value.substances.every(row => isObject(row) && isRevision(row.id) && isRevision(row.version) &&
      substanceDraft(row.draft) && (row.live === null || isObject(row.live) && isRevision(row.live.version) &&
        substanceDraft(row.live.value)) && Array.isArray(row.history) && row.history.every(v => isObject(v) &&
        isRevision(v.version) && typeof v.title === 'string'))
}

export function DeliveryManagement(props:Props) {
  if (!numericId(props.site.id) || !props.site.permissions.delivery) return <NoAccess/>
  return <Board {...props} key={JSON.stringify([props.session.scopeKey,props.site.id,props.site.revision])}/>
}

function Board(props:Props) {
  const {site,onBack,backLabel,request,session:{onAccessLost}} = props
  const navigation = useBusinessNavigation()
  const path = api+'/sites/'+site.id+'/delivery'
  const [library,setLibrary] = useState<DeliveryLibrary>()
  const [failure,setFailure] = useState(false)
  const [attempt,retry] = useState(0)
  const [identities,show] = useState(false)
  const [search,setSearch] = useState('')
  const [chosen,select] = useState<Selection>()
  const [notice,setNotice] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => {controller.abort();setFailure(true)},20000)
    async function load() {
      try {
        const reply = await request({method:'GET',path},controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status)) return onAccessLost()
        if (reply.status !== 200 || !valid(reply.body,site.id)) setFailure(true)
        else setLibrary(reply.body)
      } catch { if (!controller.signal.aborted) setFailure(true) }
      finally { clearTimeout(timeout) }
    }
    void load()
    return () => {clearTimeout(timeout);controller.abort()}
  },[attempt,path,request,site.id,onAccessLost])
  function reload() {
    setNotice(''); select(undefined); setFailure(false); setLibrary(undefined); retry(i => i+1)
  }
  function tab(next:boolean) {
    show(next); setSearch(''); setNotice('')
  }
  const matches = (...values:string[]) => values.some(v=>v.toLowerCase().includes(search.trim().toLowerCase()))
  const products = library?.products.filter(row => matches(row.name,row.slug,String(row.id),
    ...row.draft.forms.flatMap(f=>[f.name.zh,f.name.en,f.key ?? '']),
    library.choices.find(c=>c.id === row.draft.substanceId)?.cas ?? '')) ?? []
  const records = library?.substances.filter(row => matches(row.draft.name.zh,row.draft.name.en,row.draft.cas,
    row.draft.edition,String(row.id))) ?? []
  const register = identities && library?.editIdentity && <button type="button" className={navigation ? h.primary : s.primary}
    onClick={() => select({substance:undefined})}><SymbolIcon name="add"/>登记物质</button>
  return <>
    {navigation && <ProductHeader actions={register}/>}
    <section className={s.studio+' '+a.shell+(navigation ? ' '+h.embedded : '')} aria-label="物质、形态与包装">
    <div className={navigation ? h.inner : a.inner}>
      {!navigation && <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　产品与服务</small><h1>物质、形态与包装</h1></div>
        <div className={s.row}>
          <button type="button" onClick={onBack}>{backLabel}</button>
          {register}
        </div>
      </div>}
      {notice && <Notice tone="success">{notice}</Notice>}
      {failure ? <Notice tone="warning">未能读取档案。<button type="button" onClick={reload}>重新读取</button></Notice> :
        !library ? <p role="status" aria-busy="true">正在读取本站产品与物质档案…</p> :
        <div className={c.layout}>
          <section className={a.panel}>
            <div className={a.body}>
              <h2>交付资料</h2>
              <div className={c.nav}>
                <button type="button" aria-pressed={!identities} onClick={() => tab(false)}><SymbolIcon name="inventory_2"/>交付形态</button>
                <button type="button" aria-pressed={identities} onClick={() => tab(true)}><SymbolIcon name="science"/>物质档案</button>
              </div>
              <select className={c.select} aria-label="交付资料" value={identities ? 'substance' : 'product'}
                onChange={event => tab(event.target.value === 'substance')}>
                <option value="product">交付形态</option><option value="substance">物质档案</option>
              </select>
            </div>
          </section>
          <section className={a.panel}>
            <div className={a.head}>
              <div className={c.search}><span className={h.searchIcon}><SymbolIcon name="search"/></span>
                <input type="search" aria-label="搜索名称、标识或 CAS" placeholder="搜索名称、标识或 CAS"
                  value={search} onChange={event => setSearch(event.target.value)}/></div>
              <small>{identities ? '已核准身份可供本站产品共用' : '基础档案、牌号和指标仍在产品档案维护'}</small>
            </div>
            <div className={c.labels}><span>{identities ? '物质' : '产品'}</span>
              <span>{identities ? '依据版次' : '形态数'}</span><span>状态</span><span>操作</span></div>
            {identities ? records.map(row => <div className={c.item} key={row.id}>
              <div className={c.identity}><div><strong>{row.draft.name.zh}</strong>#{row.id}　{row.draft.cas || '未登记 CAS'}</div></div>
              <span>{row.draft.edition}</span>
              <span>{row.live ? row.live.version === row.version ? '已核准' : '另有草稿' : row.history.length ? '已撤回' : '待核准'}</span>
              <button type="button" onClick={() => select({substance:row})}>查看档案</button>
            </div>) : products.map(row => <div className={c.item} key={row.id}>
              <div className={c.identity}><div><strong>{row.name}</strong>#{row.id}　{row.slug}</div></div>
              <span>{row.draft.forms.length} 个形态</span><span>{row.pending ? row.published ? '另有草稿' : '草稿' : '已发布'}</span>
              <button type="button" onClick={() => select({product:row})}>{row.canEdit ? '维护形态' : '查看形态'}</button>
            </div>)}
            {!(identities ? records : products).length && <div className={a.body}>
              {search ? '没有匹配的档案。' : identities ? '暂无可管理的物质档案。' : '请先在产品档案登记本站产品。'}
            </div>}
          </section>
        </div>}
      {chosen && library && <Editor {...props} path={path} chosen={chosen} library={library} close={() => select(undefined)}
        reload={reload} done={(data,message) => {setLibrary(data);setNotice(message);select(undefined);setSearch('')}}/>}
    </div>
    </section>
  </>
}

function Editor(props:Props & {path:string;chosen:Selection;library:DeliveryLibrary;close:()=>void;reload:()=>void
  done:(library:DeliveryLibrary,message:string)=>void}) {
  const {site,chosen,library,close,path,done} = props
  const product = 'product' in chosen ? chosen.product : undefined
  const entry = 'substance' in chosen ? chosen.substance : undefined
  const [identity,updateIdentity] = useState(() => entry?.draft ?? newSubstance())
  const [delivery,updateDelivery] = useState<DeliveryDraft>(() => product?.draft ?? {forms:[],substanceId:null})
  const [restore,setRestore] = useState(0)
  const [pending,setPending] = useState<DeliveryCommand>()
  const [confirm,decide] = useState<DeliveryCommand>()
  const [exit,leave] = useState(false)
  const [message,setMessage] = useState('')
  const [stale,setStale] = useState(false)
  const {run,busy,denied} = useOperation(props)
  const dirty = product ? !same(product.draft,delivery) : !same(entry?.draft ?? newSubstance(),identity)
  const locked = !!pending || busy || stale
  useLeaveWarning(!denied && (dirty || !!pending))
  useProductEditing(!denied && (dirty || !!pending))
  if (denied) return <NoAccess/>
  const title = product ? product.name+' · #'+product.id : entry ? entry.draft.name.zh+' · #'+entry.id : '登记物质'
  const canEdit = product ? product.canEdit : library.editIdentity
  const canPublish = product ? product.canPublish : entry && entry.live?.version !== entry.version && library.publishIdentity
  const history = product ? product.versions : library.restoreIdentity ? entry?.history.map(h=>({id:h.version,label:h.title})) ?? [] : []
  const stamp = () => ({requestId:requestKey(),siteRevision:library.siteRevision})
  const substance = () => ({...stamp(),target:'substance' as const,id:entry?.id ?? null,version:entry?.version ?? 0})
  const target = (row:ProductDelivery) => ({...stamp(),target:'product' as const,id:row.id,revision:row.revision,
    identityVersion:library.choices.find(r => r.id === delivery.substanceId)?.version ?? null})
  const removed = product?.draft.forms.filter(row => !delivery.forms.some(f=>f.key === row.key)) ?? []
  function cancel() {
    if (busy) return
    if (dirty || pending || stale) leave(true)
    else close()
  }
  async function send(cmd:DeliveryCommand) {
    if (busy || stale) return
    decide(undefined); setPending(cmd); setMessage('')
    const reply = await run({method:'POST',path,body:cmd},true,20000)
    if (!reply) return
    const {status,body} = reply
    if (status !== 200 && status !== 201 || !isObject(body) || body.siteId !== site.id || body.target !== cmd.target ||
        body.action !== cmd.action || !isRevision(body.id) || !isRevision(body.version) || cmd.id !== null && cmd.id !== body.id) {
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
        setPending(undefined)
        if (status === 409 || status === 404) setStale(true)
      }
      setMessage(issuesOf(body)?.map(i => i.message).join(' ') || failure(status ? reply : undefined))
      return
    }
    const fresh = await run({method:'GET',path},false,20000)
    if (!fresh) return
    if (fresh.status !== 200 || !valid(fresh.body,site.id)) {
      setMessage('已收到操作回执，请重新读取。'); return
    }
    const current = cmd.target === 'product' ? fresh.body.products.find(r=>r.id === body.id)?.version :
      fresh.body.substances.find(r=>r.id === body.id)?.version
    if (current !== body.version) {setStale(true);setMessage('当前版本与操作回执不一致，请重新读取。');return}
    done(fresh.body,'#'+body.id+' · '+labels[cmd.action]+'已完成'+
      (cmd.action === 'restore' || cmd.action === 'save' ? '，公开版未变。' : '。'))
  }
  function save() {
    const cmd:DeliveryCommand = product ? {...target(product),action:'save',draft:delivery} :
      {...substance(),action:'save',draft:identity}
    if (removed.length) decide(cmd)
    else void send(cmd)
  }
  return <Dialog title={title} size="wide" close={cancel} busy={busy}>
    {product ? <>
      <FormFields {...props} title={title} draft={delivery} change={updateDelivery} disabled={locked || !canEdit}/>
      {product.fullReview && <Notice>首次发布或另有产品改动，请到产品档案核对整版。</Notice>}
      <a href={productWorkspaceHref(site.id, site.readLocale, product.id)} target="_blank" rel="noopener noreferrer">打开产品档案</a>
    </> : <>
      <SubstanceFields draft={identity} change={updateIdentity} disabled={locked || !canEdit} english={site.locales.includes('en')}/>
      {entry?.live && <p>当前核准版 · {entry.live.value.name.zh} · {entry.live.value.edition} · {entry.live.value.cas || '无 CAS'}</p>}
    </>}
    {!!history.length && <div className={s.row}>
      <select aria-label="历史版本" disabled={locked || dirty} value={restore} onChange={event => setRestore(Number(event.target.value))}>
        <option value={0}>选择历史版本</option>
        {history.map(v=><option key={v.id} value={v.id}>#{v.id}　{v.label}</option>)}
      </select>
      <button type="button" disabled={!restore || locked || dirty} onClick={() => decide({
        ...(product ? target(product) : substance()),action:'restore',versionId:restore})}>恢复为草稿</button>
    </div>}
    {message && <Notice tone="warning">{message}</Notice>}
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={cancel}>返回列表</button>
      {stale ? <button type="button" onClick={() => leave(true)}>重新读取</button> :
        pending ? <button type="button" disabled={busy} onClick={() => void send(pending)}>原请求重试</button> : <>
          {canEdit && <button type="button" className={s.primary} disabled={locked || !dirty} onClick={save}>保存草稿</button>}
          {canPublish && <button type="button" className={s.primary} disabled={locked || dirty} onClick={() => decide({
            ...(product ? target(product) : substance()),action:'publish',confirmed:true})}>核准发布</button>}
          {entry?.live && library.withdrawIdentity && <button type="button" className={s.danger} disabled={locked || dirty}
            onClick={() => decide({...substance(),action:'withdraw',confirmed:true})}>撤回物质身份</button>}
        </>}
    </div>
    {confirm && <Dialog title={labels[confirm.action]} close={() => decide(undefined)}>
      <p>{confirm.action === 'restore' ? '将所选历史版本恢复到草稿，公开版不变。' :
        confirm.action === 'save' ? '草稿将移除 '+removed.map(r=>r.name.zh).join('、')+'。发布后会停用这些形态的资料与应用入口。' :
        product ? '发布本次形态与包装更改。旧版本的供应依据不再生效，需按新版重新核实。' :
        '本站引用这一物质的产品将同步更新身份显示，形态、文件和供应依据各自独立。'}</p>
      <div className={s.row}><button type="button" onClick={() => decide(undefined)}>继续核对</button>
        <button type="button" className={s.primary} onClick={() => void send(confirm)}>{labels[confirm.action]}</button></div>
    </Dialog>}
    {exit && <Dialog title="放弃输入并重新读取" close={() => leave(false)}>
      <p>未保存的更改会丢失。已提交的操作以重新读取的版本为准。</p>
      <div className={s.row}><button type="button" onClick={() => leave(false)}>继续核对</button>
        <button type="button" className={s.danger} onClick={props.reload}>放弃并重新读取</button></div>
    </Dialog>}
  </Dialog>
}
