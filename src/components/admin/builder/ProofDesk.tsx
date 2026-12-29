'use client'

import React, { useEffect, useState } from 'react'
import { proofId, type ProofDetail, type ProofList, type ProofPage, type ProofRow,
  type ProofSetup } from '../../../lib/builder/proof-contract'
import { language, type BuilderAccess, type SiteRow } from './contracts'
import { ProofNotes } from './ProofNotes'
import { proofDetail, proofHash, proofList, proofSetup, proofTime } from './proof-reader'
import { useReleaseRequest } from './ReleaseRequest'
import { api, failure, isObject, isRevision, issuesOf, numericId } from './transport'
import { Dialog, NoAccess, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type Props = BuilderAccess & { site:SiteRow; onBack:()=>void; backLabel?:string; initialId?:string }
type Query = {action:'list'} | {action:'open';recordId:string} | {action:'prepare';page:ProofPage}
type Change = Record<string,unknown>
const statuses = {active:'试阅中',expired:'已到期',revoked:'已撤销'}
const readTimeout = 20000
const title = (row:ProofRow)=>(row.title || '受邀页面 '+row.pageId)+' · '+language(row.locale)+' v'+row.revision+' · '+row.recordId.slice(0,8)
function initialQuery(siteId:string):Query {
  if (typeof window!=='undefined') {
    const parts = window.location.hash.split('/')
    if (parts.length===3 && parts[0]==='#proof' && parts[1]===siteId && proofId(parts[2])) {
      return {action:'open',recordId:parts[2]}
    }
  }
  return {action:'list'}
}
function changeHash(siteId:string,recordId?:string) {
  if (!recordId && !window.location.hash.startsWith('#proof/')) return
  const location = window.location
  window.history.replaceState(window.history.state,'',location.pathname+location.search+(recordId?proofHash(siteId,recordId):''))
}
function Invitation({setup,locked,send}: {setup:ProofSetup;locked:boolean;send:(input:Change)=>void}) {
  const [reviewerId,setReviewerId] = useState('')
  const [purpose,setPurpose] = useState('')
  const [until,setUntil] = useState('')
  const valid = reviewerId && purpose.trim() && Number.isFinite(Date.parse(until)) && Date.parse(until)>Date.now()
  const {pageId,locale,revision,candidateId} = setup
  return <article className={a.panel}>
    <header className={a.head}><h2>邀请评阅</h2><strong>{setup.title} · {language(locale)} v{revision}</strong></header>
    <div className={a.body}>
      <p>仅开放这一页的已保存版本。其他页面、语言和后续新稿须单独邀请。试阅不授予发布权。</p>
      {!setup.people.length ? <Notice>当前没有具备本页预览权限的本站成员。</Notice> : <>
        <label>评阅人
          <select value={reviewerId} disabled={locked} onChange={e=>setReviewerId(e.target.value)}>
            <option value="">选择本站成员</option>
            {setup.people.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </label>
        <label>试阅截止时间（本机时间）
          <input type="datetime-local" disabled={locked} value={until} onChange={e=>setUntil(e.target.value)}/>
        </label>
        {until && !(Date.parse(until)>Date.now()) && <small>请选择之后的时间。</small>}
        <label>评阅目的
          <textarea rows={3} maxLength={200} disabled={locked} value={purpose} onChange={e=>setPurpose(e.target.value)}/>
        </label>
        <small>对方登录后从“反馈与协作”进入。系统不向外发送链接，可随时在试阅清单撤销。</small>
        <div className={s.row}>
          <button type="button" className={s.primary} disabled={locked || !valid} onClick={()=>send({
            action:'invite',pageId,locale,revision,candidateId,reviewerId,purpose,expiresAt:new Date(until).toISOString(),
          })}>确认开启试阅</button>
        </div>
      </>}
    </div>
  </article>
}

function ProofWorkspace(props:Props) {
  const {site,request,session,onBack,backLabel} = props
  const [query,setQuery] = useState<Query>(()=>initialQuery(site.id))
  const [initialId,setInitialId] = useState(()=>query.action==='list' ? props.initialId : undefined)
  const [data,setData] = useState<ProofList|ProofSetup|ProofDetail>()
  const [problem,setProblem] = useState('')
  const [receipt,setReceipt] = useState('')
  const [confirm,setConfirm] = useState<ProofRow>()
  const [changed,setChanged] = useState(false)
  const operation = useReleaseRequest(props)
  const path = api+'/sites/'+site.id+'/proof'
  const {locked} = operation

  function go(next:Query) {
    changeHash(site.id,next.action==='open'?next.recordId:undefined)
    setData(undefined);setProblem('');setChanged(false);setConfirm(undefined)
    setQuery(next)
  }
  useEffect(()=>{
    function follow() {
      if (locked) return
      setData(undefined);setProblem('');setChanged(false);setConfirm(undefined);setReceipt('')
      setQuery(initialQuery(site.id))
    }
    window.addEventListener('hashchange',follow)
    return ()=>window.removeEventListener('hashchange',follow)
  },[site.id,locked])
  useEffect(()=>{
    const controller = new AbortController()
    const {signal} = controller
    const input = query.action==='prepare' ? {action:query.action,pageId:query.page.pageId,
      locale:query.page.locale,revision:query.page.revision} : query
    const timeout = setTimeout(()=>{controller.abort();setProblem('暂时无法读取，请重新打开。')},readTimeout)
    void request({method:'POST',path:path+'/read',body:input},signal).then(({status,body})=>{
      if (signal.aborted) return
      if (status===401 || status===403) {session.onAccessLost();return}
      if (status===200) {
        if (query.action==='list' && proofList(body,site)) {
          const selected = initialId && body.rows.find(row=>row.recordId===initialId)
          if (selected && selected.canOpen) {
            setInitialId(undefined)
            go({action:'open',recordId:selected.recordId})
          } else setData(body)
          return
        }
        if (query.action==='prepare' && proofSetup(body,site,query.page)) {setData(body);return}
        if (query.action==='open' && proofDetail(body,site,query.recordId)) {setData(body);return}
      }
      setProblem(status===404?'邀请不可用。请核对登录账号、有效期和原版访问范围。':
        issuesOf(body)?.[0]?.message ?? failure({status,body}))
    }).catch(()=>{if (!signal.aborted) setProblem('暂时无法读取，请重新打开。')})
      .finally(()=>clearTimeout(timeout))
    return ()=>{clearTimeout(timeout);controller.abort()}
  },[query,path,site,request,session,initialId])
  const detail = data && 'threads' in data ? data : undefined
  useEffect(()=>{
    if (!detail) return
    const proof = detail
    const deadline = Date.parse(proof.ticketUntil)
    const controller = new AbortController()
    const {signal} = controller
    let checking = false
    function close(message:string) {
      if (signal.aborted) return
      controller.abort()
      setData(undefined);setProblem(message);setConfirm(undefined)
    }
    function expire() {
      close(Date.now()>=Date.parse(proof.expiresAt)?'邀请已到期。':'本次预览已到时，请重新打开原版。')
    }
    function uncertain() {
      if (Date.now()>=deadline) expire()
      else close('无法确认试阅授权，已关闭原版。')
    }
    async function check() {
      if (Date.now()>=deadline) {expire();return}
      if (checking || document.hidden || signal.aborted) return
      checking = true
      // A stalled check cannot keep the frame open until the next poll.
      // No response, including a late success, renews the original ticket.
      const until = Math.min(deadline,Date.now()+readTimeout)
      const guard = setTimeout(uncertain,Math.max(0,until-Date.now()))
      try {
        const {status,body} = await request({method:'POST',path:path+'/read',body:{action:'check',recordId:proof.recordId}},signal)
        if (signal.aborted) return
        if (status===401 || status===403) {uncertain();session.onAccessLost();return}
        if (Date.now()>=until || status!==200 || !isObject(body) || body.recordId!==proof.recordId ||
            body.siteId!==site.id || !isRevision(body.version) || body.version<proof.version) {
          uncertain()
        } else if (body.version>proof.version) setChanged(true)
      } catch {uncertain()}
      finally {clearTimeout(guard);checking = false}
    }
    const timeout = setTimeout(expire,Math.max(0,deadline-Date.now()))
    const timer = setInterval(check,30000)
    document.addEventListener('visibilitychange',check)
    window.addEventListener('pageshow',check)
    return ()=>{
      controller.abort();clearTimeout(timeout);clearInterval(timer)
      document.removeEventListener('visibilitychange',check)
      window.removeEventListener('pageshow',check)
    }
  },[detail,request,session,path,site.id])

  if (operation.denied) return <NoAccess/>
  function send(input:Change,row?:ProofRow) {
    if (locked || (row && row.status!=='active')) return
    setReceipt('');setConfirm(undefined)
    const body = row ? {...input,recordId:row.recordId,version:row.version} : input
    void operation.submit(path+'/write',body,result=>{
      const {recordId,eventId,message,version} = result
      if (result.siteId!==site.id || !proofId(recordId) || row && row.recordId!==recordId ||
          version!==(row?.version ?? 0)+1 || !numericId(eventId) || typeof message!=='string' || !message) return false
      setReceipt(message+'　事件 '+eventId)
      go(input.action==='revoke'?{action:'list'}:{action:'open',recordId})
      return true
    })
  }
  function navigate(next:Query) {
    if (locked) return
    setReceipt('');operation.clear();go(next)
  }
  function revoke(row:ProofRow) {
    return row.manager && row.status==='active' &&
      <button type="button" disabled={locked} onClick={()=>setConfirm(row)}>撤销试阅</button>
  }
  return <section className={s.studio+' '+a.shell} aria-label="反馈与协作">
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}</small><h1>反馈与协作</h1></div>
        <div className={s.row}>
          <button type="button" disabled={locked} onClick={()=>{changeHash(site.id);onBack()}}>返回{backLabel ?? '工作台'}</button>
          {query.action!=='list' && <button type="button" disabled={locked} onClick={()=>navigate({action:'list'})}>试阅清单</button>}
          <button type="button" disabled={locked} onClick={()=>navigate({...query})}>重新读取</button>
        </div>
      </div>
      {operation.status}
      {receipt && <Notice tone="success">{receipt}</Notice>}
      {problem ? <Notice tone="warning">{problem}</Notice> : !data ? <p role="status">正在读取试阅记录…</p> : null}
      {data && 'rows' in data && <div className={a.layout}>
        <article className={a.panel}>
          <header className={a.head}><h2>试阅清单</h2><small>仅限本站 · 北京时间</small></header>
          <div className={a.body}>
            {!data.rows.length && <p>暂无试阅。未邀请时，页面不对评阅人开放。</p>}
            <ul className={s.summaryRows}>{data.rows.map(row=><li key={row.recordId}>
              <div><strong>{title(row)}</strong><small>{row.blocked?'页面或发起权限已失效':statuses[row.status]} · 截止 {proofTime(row.expiresAt)} · {row.pending} 条待决</small>
                {row.recordId===initialId && !row.canOpen && <small>此项来自交付清单。请联系发起人，核对本版邀请范围。</small>}</div>
              <div className={s.row}>
                {row.canOpen && <a href={proofHash(site.id,row.recordId)} aria-disabled={locked}
                  onClick={e=>{e.preventDefault();navigate({action:'open',recordId:row.recordId})}}>查看原版与批注</a>}
                {revoke(row)}
              </div>
            </li>)}</ul>
          </div>
        </article>
        {!!data.pages.length && <aside className={a.panel}>
          <header className={a.head}><h2>邀请评阅</h2></header>
          <div className={a.body}>
            <label>已保存页面
              <select disabled={locked} value="" onChange={e=>{
                const page = data.pages.find(row=>row.pageId+'/'+row.locale===e.target.value)
                if (page) navigate({action:'prepare',page})
              }}>
                <option value="">选择页面、语言和版本</option>
                {data.pages.map(page=><option key={page.pageId+page.locale} value={page.pageId+'/'+page.locale}>
                  {page.title} · {language(page.locale)} v{page.revision}</option>)}
              </select>
            </label>
            <small>试阅默认关闭。换稿后可再次邀请，新旧版本分别保留批注。</small>
          </div>
        </aside>}
      </div>}
      {data && 'people' in data && !('threads' in data) &&
        <Invitation setup={data} locked={locked} send={send}/>}
      {detail && <>
        <div className={s.split}>
          <div><h2>{title(detail)}</h2><p>{detail.purpose}</p>
            <small>截止 {proofTime(detail.expiresAt)}（北京时间） · 试阅意见不作为发布授权</small></div>
          {revoke(detail)}
        </div>
        {changed && <Notice tone="warning">有新反馈，请重新读取后继续处理。</Notice>}
        <ProofNotes proof={detail} locked={locked || changed} send={input=>send(input,detail)}/>
      </>}
      {confirm && <Dialog title="撤销试阅" close={()=>setConfirm(undefined)} busy={locked}>
        <strong>{title(confirm)}</strong>
        <p>撤销后不能再用原邀请查看页面和图片。原版批注保留，不会迁到新稿。</p>
        <div className={s.row}>
          <button type="button" onClick={()=>setConfirm(undefined)}>取消</button>
          <button type="button" className={s.primary} onClick={()=>send({action:'revoke'},confirm)}>确认撤销</button>
        </div>
      </Dialog>}
    </div>
  </section>
}

export function ProofDesk(props:Props) {
  if (!props.site.permissions.proof) return <NoAccess/>
  return <ProofWorkspace key={props.session.scopeKey+'/'+props.site.id} {...props}/>
}
