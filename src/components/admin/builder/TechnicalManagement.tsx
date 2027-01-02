'use client'

import React, { useEffect, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { DataTable } from '../ui/DataTable'
import { FilterBar } from '../ui/FilterBar'
import { StatusBadge } from '../ui/StatusBadge'
import { useBusinessNavigation } from './BusinessNavigation'
import { ProductHeader, useProductEditing } from './ProductHeader'
import { TechnicalImport } from './TechnicalImport'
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
import t from './technical.module.css'
import h from './product-header.module.css'
import d from './catalogue-display.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {site:SiteContext;onBack:()=>void;backLabel:string;focusId?:number}
const tabs = {scope:'用途与样品',matrix:'技术指标矩阵',methods:'检测方法与条件'}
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
  const navigation = useBusinessNavigation()
  const focus = props.focusId ?? (numericId(navigation?.productId) ? Number(navigation?.productId) : undefined)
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
          const products = reply.body.products
          select(focus ? products.find(row => row.id === focus) :
            products.find(row => row.draft.sheets.length) ?? products[0])
        }
      } catch { if (!controller.signal.aborted) fail(true) }
      finally { clearTimeout(timeout) }
    }
    void load()
    return () => {clearTimeout(timeout);controller.abort()}
  },[attempt,path,request,site.id,onAccessLost,focus])
  function reload() {
    notify('');select(undefined);fail(false);setLibrary(undefined);retry(i => i+1)
  }
  const term = search.trim().toLowerCase()
  const products = library?.products.filter(p => !term || [p.name,p.slug,String(p.id),
    ...p.applications.flatMap(row => [row.label.zh,row.label.en]),
    ...p.grades.map(row => row.gradeCode),...p.draft.sheets.flatMap(row => [row.title.zh,row.title.en]),
    ...p.draft.samples.flatMap(row => [row.name.zh,row.name.en,row.batch]),
  ].some(v => v.toLowerCase().includes(term))) ?? []
  return <section aria-label="用途、牌号与技术指标">
    <ProductHeader actions={!navigation && <button type="button" className={h.action} onClick={onBack}>{backLabel}</button>}/>
    <div className={s.studio+' '+h.embedded+' '+t.board}>
      {notice && <Notice tone="success">{notice}</Notice>}
      {library && focus && !library.products.some(row => row.id === focus) &&
        <Notice tone="warning">原技术档案已变化或不可用，请返回重新检查。</Notice>}
      {failed ? <Notice tone="warning">未能读取技术档案。<button type="button" onClick={reload}>重新读取</button></Notice> :
        !library ? <p role="status" aria-busy="true">正在读取本站技术档案…</p> :
        chosen ? <Editor {...props} key={chosen.id+'-'+chosen.version} path={path} basis={library.siteRevision}
          product={chosen} products={library.products} selectProduct={id => {
            notify('');select(library.products.find(row => row.id === id))
          }} reload={reload} done={(data,message) => {
            setLibrary(data);notify(message);select(data.products.find(row => row.id === chosen.id))
          }}/> :
        <section className={t.list}>
          <FilterBar label="筛选技术档案">
            <SymbolIcon name="search"/>
            <input type="search" aria-label="搜索产品、用途、牌号、样品或批次" placeholder="搜索产品、用途、牌号、样品或批次"
              value={search} onChange={event => query(event.target.value)}/>
            <small>用途和牌号来自本站产品档案。样品、技术表和检测方法分别维护。</small>
          </FilterBar>
          <DataTable label="技术档案列表" columns={['产品','技术表与样品','状态','操作']}
            empty={products.length ? undefined : term ? '没有匹配的档案。' : '暂无可管理的本站产品档案。'}>
            {products.map(row => <tr key={row.id}>
              <td><strong>{row.name}</strong><small>#{row.id}　{row.slug}</small></td>
              <td>{row.draft.sheets.length} 张表 · {row.draft.samples.length} 份样品</td>
              <td>{row.pending ? row.published ? '另有草稿' : '草稿' : row.published ? '已发布' : '未发布'}</td>
              <td><button type="button" onClick={() => select(row)}>{row.canEdit ? '维护技术档案' : '查看技术档案'}</button></td>
            </tr>)}
          </DataTable>
        </section>}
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
      <div className={s.row}><SymbolIcon name="lock"/>档案来源只读</div>
      <TechnicalReview {...{product,draft}}/>
    </div>
  </aside>
}

function Editor(props:Props & {path:string; basis:number; product:TechnicalProduct; products:TechnicalProduct[]
  selectProduct:(id?:number)=>void; reload:()=>void
  done:(value:TechnicalLibrary,message:string)=>void}) {
  const {site,session,request,path,product,products,basis,selectProduct,done} = props
  const [draft,change] = useState(product.draft)
  const [tab,show] = useState<keyof typeof tabs>(draft.sheets.length ? 'matrix' : 'scope')
  const [sheetId,select] = useState('')
  const [restore,setRestore] = useState(0)
  const [confirm,decide] = useState<TechnicalCommand>()
  const [pending,setPending] = useState<TechnicalCommand>()
  const [message,setMessage] = useState('')
  const [stale,setStale] = useState(false)
  const [exit,leave] = useState<number|'list'|'reload'>()
  const [different,filter] = useState(false)
  const [importing,showImport] = useState(false)
  const [backup,setBackup] = useState<{before:TechnicalSheet;after:TechnicalSheet}>()
  const {run,busy,denied} = useOperation(props)
  const dirty = !same(product.draft,draft)
  const locked = !!pending || busy || stale
  useLeaveWarning(!denied && (dirty || !!pending))
  useProductEditing(!denied && (dirty || !!pending || busy))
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
  function navigate(next:number|'list'|'reload',confirmed=false) {
    if (busy) return
    if (!confirmed && (dirty || pending || stale)) return leave(next)
    if (next === 'reload') props.reload()
    else selectProduct(next === 'list' ? undefined : next)
  }
  function save() {
    if (dirty && !disabled && !problem && !importing) decide({...stamp(),action:'save',draft})
  }
  function shortcut(event:React.KeyboardEvent) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 ||
        event.target instanceof Element && event.target.closest('dialog')) return
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) navigate('list')
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (!event.repeat) save()
    }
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
  return <div className={t.editor} onKeyDown={shortcut}>
    <div className={t.selectors}>
      <select aria-label="产品技术档案" value={product.id} disabled={busy} onChange={e => navigate(Number(e.target.value))}>
        {products.map(row => <option key={row.id} value={row.id}>{row.name} · {row.slug}{row.version ? ' v'+row.version : ''}</option>)}
      </select>
      {tab !== 'methods' && <SheetSelection {...editable} current={sheet} select={id => {
        select(id);filter(false)
        if (!draft.sheets.some(row => row.id === id)) show('scope')
      }}/>}
      <StatusBadge tone={dirty || product.pending ? 'warning' : 'neutral'}>
        {dirty ? '尚未保存' : product.pending ? '当前草稿' : product.published ? '已发布' : '未发布'}
      </StatusBadge>
      <button type="button" className={t.back} disabled={busy} onClick={() => navigate('list')}>返回列表</button>
    </div>
    <div className={t.toolbar}>
      <div className={t.segments} role="group" aria-label="技术档案">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map(key =>
          <button type="button" key={key} aria-pressed={tab === key} onClick={() => show(key)}>{tabs[key]}</button>)}
      </div>
      {tab === 'matrix' && sheet && sheet.columns.length > 1 && <label className={t.check}>
        <input type="checkbox" checked={different} onChange={event => filter(event.target.checked)}/>仅看列值差异
      </label>}
      <div className={t.actions}>
        {tab === 'matrix' && sheet && product.canEdit && <button type="button"
          disabled={locked || !sheet.rows.length || !sheet.version.trim()} onClick={() => showImport(true)}>
          <SymbolIcon name="upload"/>导入 TSV 预检
        </button>}
        {stale ? <button type="button" onClick={() => navigate('reload')}>重新读取</button> : pending ?
          <button type="button" disabled={busy} onClick={() => void send(pending)}>原请求重试</button> : <>
            {canPublish && <button type="button" disabled={dirty || !!problem || locked || importing}
              onClick={() => decide({...stamp(),action:'publish',confirmed:true})}><SymbolIcon name="check_circle"/>核准发布</button>}
            {product.canEdit && <button type="button" className={s.primary} disabled={!dirty || !!problem || locked || importing}
              onClick={save}>保存草稿</button>}
          </>}
      </div>
    </div>
    {problem && <Notice tone="warning">{problem}</Notice>}
    {message && <Notice tone="warning">{message}</Notice>}
    {reference && !disabled && <Notice>仅供核对 R14 设计依据。请核实出处和实际版次后再启用。
      {draft.samples.length ? '保留已有样品。' : '同时载入原目录的样品与粒度标识。'}
      <button type="button" onClick={() => {
        const sheets = reference.sheets.map(row => ({...row,active:false}))
        change({...draft,methods:reference.methods,sheets,samples:draft.samples.length ? draft.samples : reference.samples})
        select(sheets[0]?.id ?? '');show('scope')
      }}>载入碳材定稿用途表</button>
    </Notice>}
    {tab === 'matrix' && sheet ? <>
      <TechnicalMatrix {...fields} key={sheet.id} different={different} showAll={() => filter(false)}
        beforeImport={backup?.before.id === sheet.id ? backup.before : undefined}
        undo={backup && sheet.rows === backup.after.rows ? () => {
          update({rows:backup.before.rows});setBackup(undefined);filter(false)
        } : undefined}/>
      <details className={t.more}>
        <summary>推荐与资料引用 · {draft.references.filter(ref => ref.sheetId === sheet.id).length} 处</summary>
        <SheetReferences {...fields}/>
      </details>
    </> : <section className={t.panel}>
      <h2>{tabs[tab]}</h2>
      {tab === 'methods' ? <MethodFields {...editable}/> : <>
        {sheet && <SheetScope {...fields} key={sheet.id}/>}
        <SampleFields {...editable} {...{site,session,request,basis}}/>
      </>}
    </section>}
    <details className={t.more}>
      <summary>产品档案与影响位置</summary>
      <Sources {...{product,draft,site}}/>
    </details>
    {product.fullReview && <Notice>首次发布或另有产品改动，请到产品档案核对整版。</Notice>}
    {!!product.versions.length && <div className={s.row}>
      <select aria-label="历史版本" disabled={dirty || locked} value={restore} onChange={event => setRestore(Number(event.target.value))}>
        <option value={0}>选择历史版本</option>
        {product.versions.map(row => <option key={row.id} value={row.id}>#{row.id}　{row.label}</option>)}
      </select>
      <button type="button" disabled={!restore || locked || dirty}
        onClick={() => decide({...stamp(),action:'restore',versionId:restore})}>恢复为草稿</button>
    </div>}
    {importing && sheet && !disabled && <TechnicalImport sheet={sheet} methods={draft.methods} close={() => showImport(false)}
      apply={next => {
        setBackup({before:sheet,after:next});update({rows:next.rows});showImport(false);filter(false)
      }}/>}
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
    {exit && <Dialog title={exit === 'reload' ? '放弃输入并重新读取' : '离开当前技术档案'} close={() => leave(undefined)}>
      <p>未保存的更改会丢失，已提交的操作以重新读取的版本为准。</p>
      <div className={s.row}><button type="button" onClick={() => leave(undefined)}>继续核对</button>
        <button type="button" className={s.danger} onClick={() => navigate(exit,true)}>
          {exit === 'reload' ? '放弃并重新读取' : '放弃并离开'}
        </button></div>
    </Dialog>}
  </div>
}
