'use client'

import React, { useLayoutEffect, useState } from 'react'
import type { RedesignField, RedesignList, RedesignRecord, RedesignSummary } from '../../../lib/builder/redesign-contract'
import type { BuilderAccess, SiteRow } from './contracts'
import { useReleaseRequest } from './ReleaseRequest'
import { fieldName } from './release-view'
import { api, failure, isObject, isRevision, issuesOf, numericId } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import c from './candidate-comparison.module.css'
import n from './navigation-review.module.css'

type Props = BuilderAccess & {site:SiteRow;onBack:()=>void;backLabel?:string;initialId?:string}
type Ref = Pick<RedesignSummary,'recordId'|'version'>
type Changes = Record<string,string|null>
const state = {open:'改版中',cancelled:'已取消',published:'已切换'}
const when = (time:string)=>new Date(time).toLocaleString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'})
const display = (field:RedesignField,value?:string) => value===undefined?'已移除':
  field.choices?.find(item=>item.value===value)?.label || value || '未填写'
const validRef = (value:unknown):value is RedesignSummary => isObject(value) &&
  typeof value.recordId==='string' && isRevision(value.version) && typeof value.name==='string' &&
  typeof value.state==='string' && Object.hasOwn(state,value.state) && typeof value.changedAt==='string'

function isList(data:unknown):data is RedesignList {
  return isObject(data) && Array.isArray(data.records) && data.records.every(validRef) &&
    Array.isArray(data.choices) && data.choices.every(item=>isObject(item) && typeof item.key==='string' &&
      typeof item.label==='string') && Array.isArray(data.schedule) && data.schedule.every(item=>isObject(item) &&
      typeof item.label==='string' && typeof item.time==='string')
}
function isDetail(data:unknown,ref:Ref):data is RedesignRecord {
  return isObject(data) && data.recordId===ref.recordId && data.version===ref.version &&
    Array.isArray(data.targets) && data.targets.every(target=>isObject(target) &&
      Array.isArray(target.fields) && target.fields.every(field=>isObject(field) && typeof field.key==='string' &&
        typeof field.label==='string' && typeof field.value==='string' &&
        (field.choices===undefined||Array.isArray(field.choices))) && Array.isArray(target.dependencies)) &&
    Array.isArray(data.blockers) && typeof data.snapshot==='string' &&
    (data.checks===undefined || Array.isArray(data.checks) && data.checks.every(row=>isObject(row) &&
      Array.isArray(row.fields) && Array.isArray(row.warnings) && typeof row.proof==='string' &&
      typeof row.canConfirm==='boolean' && typeof row.expiresAt==='string')) &&
    (data.receipts===undefined || Array.isArray(data.receipts) && data.receipts.every(row=>isObject(row) &&
      numericId(row.eventId) && isRevision(row.revision) && typeof row.visitorPath==='string' &&
      row.visitorPath.startsWith('/sites/'))) && validRef(data)
}
function rowRef(item:Ref) {
  return {recordId:item.recordId,version:item.version}
}

export function RedesignDesk(props:Props) {
  return <Desk key={props.session.scopeKey+'/'+props.site.id+'/'+(props.initialId ?? '')} {...props} />
}

function Desk(props:Props) {
  const {site,onBack,backLabel} = props
  const read = useOperation(props)
  const write = useReleaseRequest(props)
  const [list,setList] = useState<RedesignList>()
  const [item,setItem] = useState<RedesignRecord>()
  const [name,setName] = useState('')
  const [selection,setSelection] = useState<string[]>([])
  const [changes,setChanges] = useState<Changes>({})
  const [choices,setChoices] = useState<Record<string,string>>({})
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [confirm,setConfirm] = useState<{action:'switch'|'cancel';target:RedesignSummary}>()
  const [discard,setDiscard] = useState<()=>void>()
  const base = api+'/sites/'+site.id+'/redesign/'
  const locked = read.busy || write.locked
  const editing = !!Object.keys(changes).length
  const deciding = !!Object.keys(choices).length
  const dirty = editing || deciding || !!name || !!selection.length
  useLeaveWarning(dirty)
  function clear() {
    setChoices({}); setChanges({}); setSelection([]); setName('')
  }
  function leave(next:()=>void) {
    if (dirty) setDiscard(()=>next)
    else next()
  }
  async function load(ref?:Ref,check=false,initialId?:string) {
    setError('')
    const reply = await read.run({method:'POST',path:base+'read',
      body:ref?{action:check?'check':'open',...rowRef(ref)}:{action:'list'}},false,30000)
    if (!reply) return
    const {body,status} = reply
    if (status!==200) {
      setError(issuesOf(body)?.map(issue=>issue.message).join(' ') || failure(reply))
      if (check) setItem(old=>old && {...old,checks:undefined})
      return
    }
    if (ref && isDetail(body,ref)) setItem(body)
    else if (!ref && isList(body)) {
      setList(body); setItem(undefined)
      if (initialId) {
        const selected = body.records.find(row=>row.recordId===initialId)
        if (selected) { await load(selected); return }
        setError('原改版记录已不可用，请核对当前列表。')
      }
    }
    else { setError('改版记录不完整，请重新读取。'); return }
    clear()
    write.clear()
  }
  useLayoutEffect(()=>{ void load(undefined,false,props.initialId) },[])
  if (read.denied || write.denied) return <NoAccess/>
  function send(action:string,target?:Ref,extra:Record<string,unknown>={}) {
    if (locked) return
    setConfirm(undefined); setError(''); setMessage('')
    void write.submit(base+'write',{action,...(target && rowRef(target)),...extra},body=>{
      if (body.siteId!==site.id || !numericId(body.eventId) || typeof body.message!=='string' ||
          typeof body.recordId!=='string' || !isRevision(body.version) || body.version!==(target?.version ?? 0)+1 ||
          target && body.recordId!==target.recordId) return false
      setMessage(body.message+' 事件 '+body.eventId)
      setItem(undefined); setList(undefined); clear()
      void load({recordId:body.recordId,version:body.version})
      return true
    })
  }
  const checks = item?.checks
  const canSwitch = !!checks?.length && checks.every(check=>check.canConfirm)
  const canEdit = !!item?.targets.length && item.targets.every(target=>target.editable)
  const conflicts = item?.targets.flatMap(target=>target.fields.filter(field=>field.conflict)) ?? []
  function decide(action:string,target?:string,path?:string) {
    if (item && checks?.length) send(action,item,{target,path,snapshot:item.snapshot,
      proofs:Object.fromEntries(checks.map(check=>[check.key,check.proof]))})
  }
  function fieldEditor(field:RedesignField) {
    const current = field.current ?? ''
    const value = Object.hasOwn(changes,field.key) ? changes[field.key] ?? current : field.proposed ?? current
    const change = (next:string|null)=>setChanges(old=>({...old,[field.key]:next}))
    return <div key={field.key} className={s.stack}>
      <div className={c.record+' '+n.field}>
        <b>{field.label}<small>基线 · {display(field,field.value)}</small></b>
        <span>{display(field,field.current)}</span>
        {canEdit ? field.choices
          ? <select aria-label={field.label+' · 改版稿'} disabled={locked || deciding} value={value} onChange={e=>change(e.target.value)}>
            {field.choices.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select>
          : <input aria-label={field.label+' · 改版稿'} disabled={locked || deciding} maxLength={field.limit}
              value={value} onChange={e=>change(e.target.value)}/>
          : <strong>{display(field,value)}</strong>}
      </div>
      {(field.daily!==undefined || field.conflict || field.proposed!==undefined) && <div className={s.row}>
        {field.daily!==undefined && <small>日常新稿单独保留 · {display(field,field.daily)}</small>}
        {field.proposed!==undefined && canEdit && <button type="button" disabled={locked||deciding}
          onClick={()=>change(null)}>撤去这项改版</button>}
        {field.conflict && <label>冲突处理
          <select disabled={!canEdit || locked || editing} value={choices[field.key] ?? field.resolution ?? ''}
            onChange={e=>setChoices({...choices,[field.key]:e.target.value})}>
            <option value="" disabled>请选择</option>
            <option value="current">保留当前公开版</option>
            {field.current!==undefined && <option value="proposed">采用改版稿</option>}
          </select></label>}
      </div>}
    </div>
  }
  return <section className={s.studio} aria-label="改版与发布计划">
    <div className={s.topbar}>
      <strong className={s.grow}>改版与发布计划 · {site.name}</strong>
      <button type="button" disabled={locked} onClick={()=>leave(onBack)}>返回{backLabel ?? '工作台'}</button>
      {item && <button type="button" disabled={locked} onClick={()=>leave(()=>void load())}>改版记录</button>}
      <button type="button" disabled={locked} onClick={()=>leave(()=>void load(item))}>重新读取</button>
    </div>
    {write.status}
    {error && <Notice tone="warning">{error}</Notice>}
    {message && <Notice tone="success">{message}</Notice>}
    {read.busy && <Notice>正在读取版本和关联内容…</Notice>}
    {!item && list && <div className={n.release}>
      <section className={c.compare}>
        <div className={c.heading}><div><h2>改版记录</h2><span className={c.count}>{list.records.length} 项</span></div></div>
        {list.records.map(row=><div key={row.recordId} className={c.record+' '+n.field}>
          <b>{row.name}<small>第 {row.version} 版 · {when(row.changedAt)}</small></b>
          <span>{state[row.state]}</span>
          <div className={s.row}>
            <button type="button" disabled={locked} onClick={()=>leave(()=>void load(row))}>查看</button>
            {row.state==='open' && <button type="button" disabled={locked||dirty}
              onClick={()=>setConfirm({action:'cancel',target:row})}>取消切换</button>}
          </div>
        </div>)}
        {!list.records.length && <p className={c.pending}>还没有改版记录。</p>}
      </section>
      <div className={s.stack}>
        {!!list.choices.length && <aside className={n.scope+' '+s.stack}>
          <h2>发起改版</h2>
          <label>改版名称<input maxLength={60} disabled={locked} value={name} onChange={e=>setName(e.target.value)}/></label>
          <fieldset disabled={locked} className={s.stack}><legend>从当前公开版选取范围</legend>
            {list.choices.map(choice=><label key={choice.key}>
              <input type="checkbox" checked={selection.includes(choice.key)}
                disabled={selection.length>=25&&!selection.includes(choice.key)}
                onChange={e=>setSelection(e.target.checked?[...selection,choice.key]:selection.filter(key=>key!==choice.key))}/>
              {choice.label}</label>)}
          </fieldset>
          <button type="button" className={s.primary} disabled={locked || !selection.length || !name.trim()}
            onClick={()=>send('create',undefined,{name:name.trim(),targets:selection})}>建立改版稿</button>
        </aside>}
        <aside className={n.scope+' '+s.stack}>
          <h2>发布与到期</h2>
          {list.schedule.length?list.schedule.map((plan,i)=><div key={i}>{plan.label} · {when(plan.time)}</div>):
            <small>暂无可查看的发布与到期安排。</small>}
        </aside>
      </div>
    </div>}
    {item && item.state==='open' && <div className={n.release}>
      <div className={s.stack}>
        {checks ? checks.map(row=><section className={c.compare} key={row.key}>
          <div className={c.heading}><div><h2>{row.label}</h2><span className={c.count}>{row.fields.length} 处修改</span></div></div>
          <div className={c.matrix}>
            <div className={c.record+' '+n.field}><b>字段</b><span>当前公开</span><strong>切换后</strong></div>
            {row.fields.map(field=><div key={field.path}>
              <div className={c.record+' '+n.field}><b>{field.path===row.returnedPath && '退回修改 · '}{fieldName(field)}</b><span>{field.before}</span><strong>{field.after}</strong></div>
              {row.canReview && <button type="button" disabled={locked} onClick={()=>decide('return',row.key,field.path)}>退回此字段</button>}
            </div>)}
          </div>
          {row.warnings.map((text,i)=><Notice key={i} tone="warning">{text}</Notice>)}
          {row.message && <Notice>{row.message}</Notice>}
          <div className={c.footer}>
            <span>本次核对有效至 {when(row.expiresAt)}</span>
            {row.canSubmit && <button type="button" disabled={locked} onClick={()=>decide('submit',row.key)}>提交核对</button>}
            {row.canReview && <button type="button" disabled={locked} onClick={()=>decide('approve',row.key)}>核对通过</button>}
          </div>
        </section>) : item.targets.map(target=><section className={c.compare} key={target.key}>
          <div className={c.heading}><div><h2>{target.label}</h2>
            <span className={c.count}>建稿时 v{target.revision} · 公开于 {when(target.publicAt)}</span></div></div>
          <div className={c.matrix}>
            <div className={c.record+' '+n.field}><b>字段</b><span>当前公开</span><strong>独立改版稿</strong></div>
            {target.fields.map(fieldEditor)}
          </div>
        </section>)}
      </div>
      <div className={s.stack}>
        <aside className={n.scope+' '+s.stack}>
          <h2>{item.name} · 第 {item.version} 版</h2>
          {item.targets.map(target=><div key={target.key}>
            <b>{target.label}</b>
            {target.pending && <p>日常稿中的其他改动不会随本次切换公开。</p>}
            {target.dependencies.map((text,i)=><p key={i}>{text}</p>)}
          </div>)}
          <small>新闻和公告沿用当前公开内容。其他网站不受影响。</small>
        </aside>
        <aside className={n.scope+' '+s.stack}>
          <h2>发布前核对</h2>
          {item.renewAuthor && <Notice tone="warning">原制稿授权已变化，请由当前负责人核对后重新保存。</Notice>}
          {item.blockers.map((blocker,i)=><Notice tone="warning" key={i}>{blocker}</Notice>)}
          {!checks && canEdit && <>
            <button type="button" disabled={locked||deciding||!editing&&!item.renewAuthor}
              onClick={()=>send('edit',item,{changes,snapshot:item.snapshot})}>保存改版稿</button>
            {!!conflicts.length && <button type="button" disabled={locked||!deciding||editing}
              onClick={()=>send('resolve',item,{changes:choices,snapshot:item.snapshot})}>保存冲突选择</button>}
          </>}
          {checks && <button type="button" disabled={locked} onClick={()=>void load(item)}>返回改版稿</button>}
          <button type="button" disabled={locked||dirty} onClick={()=>void load(item,true)}>检查合并结果</button>
          {checks && <button className={s.primary} type="button" disabled={locked||!canSwitch}
            onClick={()=>setConfirm({action:'switch',target:item})}>确认切换</button>}
          <button type="button" disabled={locked||dirty} onClick={()=>setConfirm({action:'cancel',target:item})}>取消切换</button>
        </aside>
      </div>
    </div>}
    {item && item.state!=='open' && <div className={s.panel}>
      <h2>{item.name} · {state[item.state]}</h2>
      {item.receipts?.map(row=><div key={row.eventId} className={s.row}>
        <span>{row.label} · v{row.revision} · 事件 {row.eventId}</span>
        <a href={row.visitorPath} target="_blank" rel="noopener noreferrer">按访客入口核对</a>
      </div>)}
    </div>}
    {confirm && <Dialog title={confirm.action==='cancel'?'取消本次切换？':'切换已核对的改版内容？'}
      close={()=>setConfirm(undefined)} busy={locked}>
      <p>{site.name} · {confirm.target.name} · 第 {confirm.target.version} 版</p>
      <p>{confirm.action==='cancel'?'改版记录会保留，公开版和日常稿不变。':'只公开刚才核对的变更。切换后请从访客入口逐项查看。'}</p>
      <div className={s.row}>
        <button type="button" onClick={()=>setConfirm(undefined)}>返回</button>
        <button className={s.primary} type="button" disabled={locked} onClick={()=>confirm.action==='cancel'?
          send('cancel',confirm.target):decide('switch')}>{confirm.action==='cancel'?'确认取消':'确认切换'}</button>
      </div>
    </Dialog>}
    {discard && <Dialog title="放弃未保存的修改？" close={()=>setDiscard(undefined)}>
      <div className={s.row}>
        <button type="button" onClick={()=>setDiscard(undefined)}>继续编辑</button>
        <button type="button" onClick={()=>{setDiscard(undefined);clear();discard()}}>放弃修改</button>
      </div>
    </Dialog>}
  </section>
}
