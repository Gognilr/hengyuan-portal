'use client'

import React, { useEffect, useState } from 'react'
import { LockKeyhole, Search } from 'lucide-react'
import type { TechnicalCommand, TechnicalLibrary, TechnicalProduct } from '../../../lib/builder/technical-contract'
import { technicalDraft, technicalIssue } from '../../../lib/site/materials/technical-validation'
import type { TechnicalDraft, TechnicalSheet } from '../../../lib/site/materials/technical-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { productWorkspaceHref } from './content-modules'
import { MethodFields, SampleFields } from './TechnicalFields'
import { TechnicalMatrix } from './TechnicalMatrix'
import { TechnicalReview } from './TechnicalReview'
import { SheetReferences, SheetScope, SheetSelection } from './TechnicalSheetFields'
import { same } from './merge'
import { accessLost, api, failure, isObject, isRevision, issuesOf, numericId, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import a from './management.module.css'
import c from './certificate.module.css'
import d from './catalogue-display.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {site:SiteContext;onBack:()=>void;backLabel:string;focusId?:number}
const tabs = {scope:'用途、牌号与样品',matrix:'技术指标与对比',methods:'检测方法与条件'}
const actions = {save:'保存草稿',publish:'核准发布',restore:'恢复为草稿'}
const text = (v:unknown) => isObject(v) && typeof v.zh === 'string' && typeof v.en === 'string'
const targets = (v:unknown) => Array.isArray(v) && v.every(row => isObject(row) && isRevision(row.id) &&
  typeof row.name === 'string' && typeof row.available === 'boolean')

function valid(value:unknown,siteId:string):value is TechnicalLibrary {
  return isObject(value) && value.kind === 'technical' && value.siteId === siteId && isRevision(value.siteRevision) &&
    Array.isArray(value.products) && value.products.every(p => isObject(p) && isRevision(p.id) &&
      typeof p.name === 'string' && typeof p.slug === 'string' && typeof p.revision === 'string' &&
      (isRevision(p.version) || p.version === 0) && [p.canEdit,p.canPublish,p.fullReview,p.pending,p.published]
        .every(flag => typeof flag === 'boolean') && technicalDraft(p.draft) &&
      (p.referenceDraft === undefined || technicalDraft(p.referenceDraft)) && (p.live === null || technicalDraft(p.live)) &&
      targets(p.documents) && targets(p.recommendations) && Array.isArray(p.impacts) && p.impacts.every(v => typeof v === 'string') &&
      Array.isArray(p.indicators) && p.indicators.every(row => isObject(row) && typeof row.id === 'string' &&
        text(row.name) && typeof row.legacy === 'boolean' && typeof row.unit==='string' && typeof row.method==='string' &&
        Array.isArray(row.originals) && row.originals.every(cell=>isObject(cell) &&
          (cell.gradeCode===undefined || typeof cell.gradeCode==='string') &&
          (cell.value===null || typeof cell.value==='string' || typeof cell.value==='number' && Number.isFinite(cell.value)))) &&
      Array.isArray(p.grades) && p.grades.every(row => isObject(row) && typeof row.gradeCode === 'string' && text(row.gradeTag)) &&
      Array.isArray(p.applications) && p.applications.every(row => isObject(row) && typeof row.id === 'string' && text(row.label)) &&
      Array.isArray(p.versions) && p.versions.every(row => isObject(row) && isRevision(row.id) && typeof row.label === 'string'))
}

export function TechnicalManagement(props:Props) {
  if (!numericId(props.site.id) || !props.site.permissions.technical) return <NoAccess/>
  return <Board {...props} key={JSON.stringify([props.session.scopeKey,props.site.id,props.site.revision])}/>
}

function Board(props:Props) {
  const {site,onBack,backLabel,request,session:{onAccessLost}} = props
  const path = api+'/sites/'+site.id+'/technical'
  const [library,setLibrary] = useState<TechnicalLibrary>()
  const [failed,fail] = useState(false)
  const [attempt,retry] = useState(0)
  const [search,query] = useState('')
  const [chosen,select] = useState<TechnicalProduct>()
  const [notice,notify] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => {controller.abort();fail(true)},20000)
    async function load() {
      try {
        const reply = await request({method:'GET',path},controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status)) return onAccessLost()
        if (reply.status !== 200 || !valid(reply.body,site.id)) fail(true)
        else {
          setLibrary(reply.body)
          if (props.focusId && !attempt) select(reply.body.products.find(row => row.id === props.focusId))
        }
      } catch { if (!controller.signal.aborted) fail(true) }
      finally { clearTimeout(timeout) }
    }
    void load()
    return () => {clearTimeout(timeout);controller.abort()}
  },[attempt,path,request,site.id,onAccessLost,props.focusId])
  function reload() {
    notify('');select(undefined);fail(false);setLibrary(undefined);retry(i => i+1)
  }
  const term = search.trim().toLowerCase()
  const products = library?.products.filter(p => !term || [p.name,p.slug,String(p.id),
    ...p.applications.flatMap(row => [row.label.zh,row.label.en]),
    ...p.grades.map(row => row.gradeCode),...p.draft.sheets.flatMap(row => [row.title.zh,row.title.en]),
    ...p.draft.samples.flatMap(row => [row.name.zh,row.name.en,row.batch]),
  ].some(v => v.toLowerCase().includes(term))) ?? []
  return <section className={s.studio+' '+a.shell} aria-label="用途、牌号与技术指标">
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　产品与服务</small><h1>用途、牌号与技术指标</h1></div>
        <button type="button" onClick={onBack}>{backLabel}</button>
      </div>
      {notice && <Notice tone="success">{notice}</Notice>}
      {library && props.focusId && !library.products.some(row => row.id === props.focusId) &&
        <Notice tone="warning">原技术档案已变化或不可用，请返回重新检查。</Notice>}
      {failed ? <Notice tone="warning">未能读取技术档案。<button type="button" onClick={reload}>重新读取</button></Notice> :
        !library ? <p role="status" aria-busy="true">正在读取本站技术档案…</p> :
        <section className={a.panel}>
          <div className={a.head}>
            <div className={c.search}><Search size={17} aria-hidden/>
              <input type="search" aria-label="搜索产品、用途、牌号、样品或批次" placeholder="搜索产品、用途、牌号、样品或批次"
                value={search} onChange={event => query(event.target.value)}/></div>
            <small>用途和牌号来自本站产品档案。样品、技术表和检测方法分别维护。</small>
          </div>
          <div className={c.labels}><span>产品</span><span>技术表与样品</span><span>状态</span><span>操作</span></div>
          {products.map(row => <div key={row.id} className={c.item}>
            <div className={c.identity}><div><strong>{row.name}</strong>#{row.id}　{row.slug}</div></div>
            <span>{row.draft.sheets.length} 张表 · {row.draft.samples.length} 份样品</span>
            <span>{row.pending ? row.published ? '另有草稿' : '草稿' : row.published ? '已发布' : '未发布'}</span>
            <button type="button" onClick={() => select(row)}>{row.canEdit ? '维护技术档案' : '查看技术档案'}</button>
          </div>)}
          {!products.length && <div className={a.body}>{term ? '没有匹配的档案。' : '暂无可管理的本站产品档案。'}</div>}
        </section>}
      {chosen && library && <Editor {...props} path={path} basis={library.siteRevision} product={chosen}
        close={() => select(undefined)} reload={reload} done={(data,message) => {
          setLibrary(data);notify(message);select(undefined)
        }}/>}
    </div>
  </section>
}

function Sources({product,draft,site}: {product:TechnicalProduct;draft:TechnicalDraft;site:SiteContext}) {
  return <aside className={d.panel}>
    <div className={d.head}>
      <h3>产品档案</h3>
      <a href={productWorkspaceHref(site.id, site.readLocale, product.id)} target="_blank" rel="noopener noreferrer">打开档案</a>
    </div>
    <div className={d.fields}>
      <div><small>当前选中</small><strong>{product.name} · #{product.id}</strong></div>
      <div><small>用途</small>{product.applications.map(item => item.label.zh).join('、') || '未登记'}</div>
      <div><small>牌号</small>{product.grades.map(item => item.gradeCode).join('、') || '未登记'}</div>
      {!!product.indicators.length && <details className={s.group}>
        <summary>原规格索引 · {product.indicators.length} 项</summary>
        <ul>{product.indicators.map((item,i) => <li key={i}>
          {item.name.zh}　{item.id}{item.legacy && ' · 旧列序或对应关系未证，仅供查阅'}
          <div>{item.unit || '未标单位'} · {item.method || '未列方法'}</div>
          {item.originals.map((cell,index)=><div key={index}>
            <bdi>{cell.gradeCode || '原第 '+(index+1)+' 列'}</bdi> · {cell.value ?? '未提供'}
          </div>)}
        </li>)}</ul>
      </details>}
      <div className={s.row}><LockKeyhole size={15}/>档案来源只读</div>
      <TechnicalReview {...{product,draft}}/>
    </div>
  </aside>
}

function Editor(props:Props & {path:string; basis:number; product:TechnicalProduct; close:()=>void; reload:()=>void
  done:(value:TechnicalLibrary,message:string)=>void}) {
  const {site,session,request,path,product,basis,close,done} = props
  const [draft,change] = useState(product.draft)
  const [tab,show] = useState<keyof typeof tabs>(draft.sheets.length ? 'matrix' : 'scope')
  const [sheetId,select] = useState('')
  const [restore,setRestore] = useState(0)
  const [confirm,decide] = useState<TechnicalCommand>()
  const [pending,setPending] = useState<TechnicalCommand>()
  const [message,setMessage] = useState('')
  const [stale,setStale] = useState(false)
  const [exit,leave] = useState(false)
  const {run,busy,denied} = useOperation(props)
  const dirty = !same(product.draft,draft)
  const locked = !!pending || busy || stale
  useLeaveWarning(!denied && (dirty || !!pending))
  if (denied) return <NoAccess/>
  const disabled = locked || !product.canEdit
  const editable = {product,draft,change,disabled,english:site.locales.includes('en')}
  const sheet = draft.sheets.find(item => item.id === sheetId) ?? draft.sheets[0]
  const update = (patch:Partial<TechnicalSheet>) =>
    change({...draft,sheets:draft.sheets.map(item => item === sheet ? {...item,...patch} : item)})
  const fields = {...editable,sheet,update}
  const stamp = () => ({requestId:requestKey(),siteRevision:basis,id:product.id,revision:product.revision})
  const canPublish = product.canPublish && product.pending && !product.fullReview
  const problem = dirty || canPublish ? technicalIssue(draft,product,!dirty,product.live ?? undefined) : undefined
  const reference = !draft.sheets.length && !draft.methods.length && product.referenceDraft
  function cancel() {
    if (busy) return
    if (dirty || pending || stale) leave(true)
    else close()
  }
  async function send(cmd:TechnicalCommand) {
    if (busy || stale) return
    decide(undefined);setPending(cmd);setMessage('')
    const reply = await run({method:'POST',path,body:cmd},true,20000)
    if (!reply) return
    const {status,body} = reply
    if ((status !== 200 && status !== 201) || !isObject(body) || body.siteId !== site.id ||
      body.id !== cmd.id || body.action !== cmd.action || !isRevision(body.version)) {
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
        setPending(undefined)
        if (status === 409 || status === 404) setStale(true)
      }
      setMessage(issuesOf(body)?.map(issue => issue.message).join(' ') || failure(status ? reply : undefined))
      return
    }
    const fresh = await run({method:'GET',path},false,20000)
    if (!fresh) return
    if (fresh.status !== 200 || !valid(fresh.body,site.id) ||
        fresh.body.products.find(item => item.id === product.id)?.version !== body.version) {
      setStale(true);setMessage('已收到操作回执，尚未读到对应版本，请重新读取。');return
    }
    done(fresh.body,product.name+' · '+actions[cmd.action]+'已完成'+(cmd.action === 'publish' ? '。' : '，公开版未变。'))
  }
  return <Dialog size="wide" title={product.name+' · 技术档案'} close={cancel} busy={busy}>
    <div className={a.tabs} role="group" aria-label="技术档案">
      {(Object.keys(tabs) as (keyof typeof tabs)[]).map(key =>
        <button type="button" key={key} aria-pressed={tab === key} onClick={() => show(key)}>{tabs[key]}</button>)}
    </div>
    {reference && !disabled && <Notice>仅供核对 R14 设计依据。请核实出处和实际版次后再启用。
      {draft.samples.length ? '保留已有样品。' : '同时载入原目录的样品与粒度标识。'}
      <button type="button" onClick={() => {
        const sheets = reference.sheets.map(row => ({...row,active:false}))
        change({...draft,methods:reference.methods,sheets,samples:draft.samples.length ? draft.samples : reference.samples})
        select(sheets[0]?.id ?? '');show('scope')
      }}>载入碳材定稿用途表</button>
    </Notice>}
    <div className={d.grid}>
      <section className={d.panel}>
        <div className={d.head}><h3>{tabs[tab]}</h3><small>{dirty ? '尚未保存' : product.pending ? '当前草稿' : '当前版本'}</small></div>
        <div className={d.fields}>
          {tab !== 'methods' && <SheetSelection {...editable} current={sheet} select={id => {
            select(id)
            if (!draft.sheets.some(row => row.id === id)) show('scope')
          }}/>}
          {tab === 'scope' ? <>
            {sheet && <SheetScope {...fields} key={sheet.id}/>}
            <SampleFields {...editable} {...{site,session,request,basis}}/>
          </> : tab === 'methods' ? <MethodFields {...editable}/> : sheet && <>
            <TechnicalMatrix {...fields} key={sheet.id}/>
            <SheetReferences {...fields}/>
          </>}
        </div>
      </section>
      <Sources {...{product,draft,site}}/>
    </div>
    {product.fullReview && <Notice>首次发布或另有产品改动，请到产品档案核对整版。</Notice>}
    {!!product.versions.length && <div className={s.row}>
      <select aria-label="历史版本" disabled={dirty || locked} value={restore} onChange={event => setRestore(Number(event.target.value))}>
        <option value={0}>选择历史版本</option>
        {product.versions.map(row => <option key={row.id} value={row.id}>#{row.id}　{row.label}</option>)}
      </select>
      <button type="button" disabled={!restore || locked || dirty}
        onClick={() => decide({...stamp(),action:'restore',versionId:restore})}>恢复为草稿</button>
    </div>}
    {problem && <Notice tone="warning">{problem}</Notice>}
    {message && <Notice tone="warning">{message}</Notice>}
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={cancel}>返回列表</button>
      {stale ? <button type="button" onClick={() => leave(true)}>重新读取</button> : pending ?
        <button type="button" disabled={busy} onClick={() => void send(pending)}>原请求重试</button> : <>
          {product.canEdit && <button type="button" className={s.primary} disabled={!dirty || !!problem || locked}
            onClick={() => decide({...stamp(),action:'save',draft})}>保存草稿</button>}
          {canPublish && <button type="button" className={s.primary} disabled={dirty || !!problem || locked}
            onClick={() => decide({...stamp(),action:'publish',confirmed:true})}>核准发布</button>}
        </>}
    </div>
    {confirm && <Dialog title={actions[confirm.action]} close={() => decide(undefined)}>
      {confirm.action === 'restore' ? <p>将版本 #{confirm.versionId} 的技术资料恢复为新草稿，公开版不变。请核对方法、样品与引用后再发布。</p> : <>
        <p>{confirm.action === 'publish' ? '确认发布当前技术资料。请核对每项原值、方法、版本和适用范围。' : '核对后仅保存草稿，公开版不变。'}</p>
        <TechnicalReview {...{product,draft}} base={confirm.action === 'publish' ? product.live : product.draft}/>
      </>}
      <div className={s.row}>
        <button type="button" onClick={() => decide(undefined)}>继续核对</button>
        <button type="button" className={s.primary} onClick={() => void send(confirm)}>{actions[confirm.action]}</button>
      </div>
    </Dialog>}
    {exit && <Dialog title="放弃输入并重新读取" close={() => leave(false)}>
      <p>未保存的更改会丢失，已提交的操作以重新读取的版本为准。</p>
      <div className={s.row}><button type="button" onClick={() => leave(false)}>继续核对</button>
        <button type="button" className={s.danger} onClick={props.reload}>放弃并重新读取</button></div>
    </Dialog>}
  </Dialog>
}
