'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type {
  MarketCheck, MarketCommand, MarketDraft, MarketEntry, MarketLibrary, MarketOperation, MarketReceipt, MarketView,
} from '../../../lib/builder/market-contract'
import type { BuilderAccess, Issue, SiteContext } from './contracts'
import { useBusinessNavigation } from './BusinessNavigation'
import { ProductHeader, useProductEditing } from './ProductHeader'
import h from './product-header.module.css'
import { MarketEditor } from './MarketEditor'
import { editMarketDraft, startMarketDraft, type MarketInput } from './MarketFields'
import { MarketList, marketKinds, marketStatus, marketViews, VisitorLink } from './MarketList'
import { MarketReview } from './MarketReview'
import { same } from './merge'
import { useReleaseRequest } from './ReleaseRequest'
import { api, failure, isObject, isRevision, issuesOf, numericId } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import n from './news-desk.module.css'

type Props = BuilderAccess & {site:SiteContext;kind:MarketView;onBack:()=>void;backLabel:string;focusId?:number}
type Editing = {entry?:MarketEntry;draft:MarketInput}
type Change = {action:'save';draft:MarketDraft} | {action:MarketOperation;revisionSet:MarketCheck['revisionSet']} | {action:'cancel'}
const results = {save:'草稿已保存',submit:'已提交核对',publish:'已核准发布，请核对访客页',withdraw:'已撤回，请核对访客页',cancel:'已取消排期'}
const string = (value:unknown):value is string => typeof value === 'string'
const time = (value:unknown) => string(value) && Number.isFinite(Date.parse(value))
const textList = (value:unknown) => Array.isArray(value) && value.every(string)
const optional = (value:unknown) => value === undefined || string(value)

function readDraft(input:unknown):input is MarketDraft {
  if (!isObject(input) || !string(input.kind) || !Object.hasOwn(marketKinds,input.kind)) return false
  if (input.kind === 'quote') return (input.product === 0 || isRevision(input.product)) &&
    [input.productRevision,input.formKey,input.gradeCode,input.gradeName,input.unitCode,input.unit,input.quoteKind,
      input.taxBasis,input.deliveryPlace,input.deliveryTerm,input.quotedAt,input.validUntil,input.sourceRef,input.note].every(string) &&
    (input.currency === 'CNY' || input.currency === 'USD') && typeof input.historyPublic === 'boolean' &&
    typeof input.price === 'number' && Number.isFinite(input.price)
  return [input.title,input.code,input.slug,input.summary,input.content,input.publishedAt,input.deadline,input.until,
    input.attachmentsUntil,input.originCode,input.correction].every(string) &&
    (input.archive === 'hide' || input.archive === 'title') &&
    (input.noticeStage === undefined || input.noticeStage === 'bidding' || input.noticeStage === 'closed') &&
    (input.originId === null || isRevision(input.originId)) && (input.correctionOf === null || isRevision(input.correctionOf)) &&
    (input.reportCategory === 'periodic' || input.reportCategory === 'governance' || input.reportCategory === 'hrc_filing' ||
      input.reportCategory === 'esg') && Array.isArray(input.attachments) && input.attachments.every(file =>
      isObject(file) && isRevision(file.mediaId) && (file.mediaRevision === 0 || isRevision(file.mediaRevision)) &&
      [file.title,file.revision,file.issuedAt].every(string))
}
function readLibrary(body:unknown,siteId:string):body is MarketLibrary {
  if (!isObject(body) || body.kind !== 'market' || body.siteId !== siteId || !isRevision(body.siteRevision) ||
      body.ruilaiDesign !== undefined && body.ruilaiDesign !== true ||
      !Array.isArray(body.create) || !body.create.every(key => string(key) && Object.hasOwn(marketKinds,key)) ||
      !Array.isArray(body.products) || !body.products.every(row => isObject(row) && isRevision(row.id) &&
        string(row.name) && string(row.revision) &&
        Array.isArray(row.forms) && row.forms.every(form => isObject(form) && string(form.key) && string(form.name)) &&
        Array.isArray(row.grades) && row.grades.every(grade => isObject(grade) && string(grade.code) && string(grade.name))) ||
      !Array.isArray(body.files) || !body.files.every(file => isObject(file) && isRevision(file.id) && isRevision(file.revision) && string(file.name)) ||
      !Array.isArray(body.entries)) return false
  const ids = new Set<string>()
  for (const row of body.entries) {
    if (!isObject(row) || !string(row.id) || !row.id || ids.has(row.id) || !isRevision(row.revision) ||
        row.nativeId !== null && !isRevision(row.nativeId) || !readDraft(row.draft) ||
        row.live !== null && (!readDraft(row.live) || row.live.kind !== row.draft.kind) ||
        !string(row.status) || !Object.hasOwn(marketStatus,row.status) ||
        row.needsSave !== undefined && typeof row.needsSave !== 'boolean' ||
        ![row.canEdit,row.canPublish,row.canWithdraw,row.canCancel].every(value => typeof value === 'boolean') ||
        !optional(row.message) || !optional(row.visitorPath) || !textList(row.comparable) ||
        !Array.isArray(row.history) || !row.history.every(item => isObject(item) && isRevision(item.revision) &&
          time(item.time) && string(item.action))) return false
    ids.add(row.id)
  }
  return true
}
function readCheck(body:unknown,siteId:string,command:Extract<MarketCommand,{action:'check'}>):body is MarketCheck {
  return isObject(body) && Array.isArray(body.fields) && !!body.fields.length && body.fields.every(field =>
    isObject(field) && [field.path,field.label,field.before,field.after].every(string)) &&
    textList(body.impacts) && string(body.visitorPath) && time(body.expiresAt) &&
    (body.runAt === undefined || time(body.runAt)) && isObject(body.revisionSet) &&
    body.revisionSet['site/' + siteId] === command.siteRevision && body.revisionSet['market/' + command.id] === command.baseRevision &&
    Object.keys(body.revisionSet).some(key => key.startsWith('confirmation/')) && Object.values(body.revisionSet).every(isRevision)
}
function readReceipt(body:unknown,change:Change,entry?:MarketEntry):body is MarketReceipt {
  return isObject(body) && string(body.id) && !!body.id && (!entry || body.id === entry.id) &&
    isRevision(body.revision) && numericId(body.eventId) && optional(body.visitorPath) &&
    (body.scheduled === undefined || typeof body.scheduled === 'boolean') &&
    (body.scheduled ? change.action === 'publish' && body.revision === entry?.revision :
      body.revision === (entry?.revision ?? 0) + 1)
}

export function MarketManagement(props:Props) {
  const {site,kind,session} = props
  if (!numericId(site.id) || !site.permissions[kind]) return <NoAccess/>
  return <Desk {...props} key={JSON.stringify([session.scopeKey,site.id,site.revision,kind])}/>
}

function Desk(props:Props) {
  const {site,kind,backLabel,onBack} = props
  const navigation = useBusinessNavigation()
  const embedded = kind === 'prices' && !!navigation
  const path = api + '/sites/' + site.id + '/market'
  const {run,busy,denied} = useOperation(props)
  const release = useReleaseRequest(props)
  const [library,setLibrary] = useState<MarketLibrary>()
  const [editor,edit] = useState<Editing>()
  const [review,setReview] = useState<MarketOperation>()
  const [leave,ask] = useState<'back'|'reload'>()
  const [feedback,notify] = useState<{text:string;path?:string}>()
  const [error,report] = useState('')
  const [issues,setIssues] = useState<Issue[]>([])
  const [stale,markStale] = useState(false)
  const caller = useRef<HTMLElement | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const view = marketViews[kind]
  const entry = editor?.entry
  const dirty = !!editor && !same(editor.draft,entry ? editMarketDraft(entry.draft) : startMarketDraft(editor.draft.kind))
  const locked = busy || release.locked || stale
  const hold = busy || release.busy
  const position = review ?? (editor ? 'edit/' + (entry?.id || editor.draft.kind) : 'list')
  const title = review ? '发布中心' : editor ? (entry ? '' : '新建') + marketKinds[editor.draft.kind] : view.title
  const fromIssue = !!props.focusId && entry?.nativeId === props.focusId
  const back = review ? '返回编辑' : editor && !fromIssue ? '返回列表' : backLabel
  useLeaveWarning(dirty && !denied && !release.denied)
  useProductEditing(embedded && !denied && !release.denied && (dirty || release.locked))
  function clear() {
    notify(undefined);report('');setIssues([]);release.clear()
  }
  async function load(receipt?:MarketReceipt,action?:Change['action']) {
    clear()
    const reply = await run({method:'GET',path},false,30000)
    if (!reply) return
    if (reply.status !== 200 || !readLibrary(reply.body,site.id)) {
      markStale(true)
      report(receipt ? '已收到操作回执，未能读取对应版本，请重新读取，勿重复提交。' : '未能读取本站记录，请重新读取。')
      return
    }
    const next = reply.body
    const focusId = !receipt && !library ? props.focusId : undefined
    const row = next.entries.find(item => view.kinds.includes(item.draft.kind) &&
      (focusId ? item.nativeId === focusId : item.id === receipt?.id))
    if (focusId && !row) report('原记录已变化或不可用，请返回重新检查。')
    if (receipt && (!row || row.revision !== receipt.revision && !(receipt.scheduled && row.revision > receipt.revision))) {
      markStale(true);report('已收到操作回执，但对应记录已变化。请重新读取并核对操作记录。');return
    }
    setLibrary(next);setReview(undefined);markStale(false)
    edit(row ? {entry:row,draft:editMarketDraft(row.draft)} : undefined)
    if (receipt && action && row) {
      const result = receipt.scheduled ? '已登记计划，当前状态为' + marketStatus[row.status] : results[action]
      notify({text:result + ' · v' + receipt.revision + ' · 操作记录 ' + receipt.eventId,
        path:!receipt.scheduled && (action === 'publish' || action === 'withdraw') ? receipt.visitorPath : undefined})
    }
  }
  useEffect(() => {void load()},[])
  useLayoutEffect(() => {
    if (!library) return
    if (!editor && caller.current) {
      const target = caller.current
      caller.current = null
      if (target.isConnected && !target.matches(':disabled')) {target.focus();return}
    }
    heading.current?.focus()
  },[position,!!library])
  if (denied || release.denied) return <NoAccess/>
  function open(value:Editing) {
    if (locked || !view.kinds.includes(value.draft.kind)) return
    if (!editor && document.activeElement instanceof HTMLElement) caller.current = document.activeElement
    clear();edit(value)
    if (value.entry?.status === 'submitted' && value.entry.canPublish && !value.entry.needsSave) setReview('publish')
  }
  function exit(mode:'back'|'reload',confirmed=false) {
    if (hold) return
    if (!confirmed && (dirty || release.locked)) {ask(mode);return}
    ask(undefined);clear()
    if (release.locked) onBack()
    else if (mode === 'reload' || stale && editor) void load()
    else if (review) setReview(undefined)
    else if (editor && !fromIssue) edit(undefined)
    else onBack()
  }
  const base = {siteRevision:library?.siteRevision ?? 0,id:entry?.id ?? null,baseRevision:entry?.revision ?? 0}
  async function check() {
    if (!entry || !review || dirty || locked) return
    clear()
    const command:MarketCommand = {...base,action:'check',operation:review}
    const reply = await run({method:'POST',path,body:command},false,30000)
    if (!reply) return
    if (reply.status === 200 && readCheck(reply.body,site.id,command)) return reply.body
    report(failure(reply));setIssues(issuesOf(reply.body) ?? [])
    if (reply.status === 409 && isObject(reply.body) && reply.body.code === 'STALE') markStale(true)
  }
  function write(change:Change) {
    if (locked || !library || !editor || change.action !== 'save' && (!entry || dirty)) return
    clear()
    void release.submit(path,{...base,...change},body => {
      if (!readReceipt(body,change,entry)) return false
      void load(body,change.action)
      return true
    })
  }
  const actions = library && !editor && <>
          <button type="button" disabled={hold} onClick={() => exit('reload')} aria-label="刷新列表" className={embedded ? h.action : undefined}><SymbolIcon name="refresh"/></button>
          {view.kinds.filter(key => library.create.includes(key)).map((key,index) =>
            <button type="button" key={key} disabled={locked} className={index === 0 ? (embedded ? h.primary : s.primary) : undefined}
              onClick={() => open({draft:startMarketDraft(key)})}><SymbolIcon name="add"/>新建{marketKinds[key]}</button>)}
        </>
  return <>
    {embedded && <ProductHeader actions={actions}/>}
    <section className={s.studio+' '+a.shell+' '+n.desk+(embedded ? ' '+h.embedded : '')} aria-label={title}>
    <div className={embedded ? h.inner : n.inner}>
      {embedded ? editor && <div className={s.split}>
        <h2 tabIndex={-1} ref={heading}>{title}</h2>
        <button type="button" disabled={hold} onClick={() => exit('back')}>{release.locked ? backLabel : back}</button>
      </div> : <header className={n.heading}>
        <div>
          <div className={n.crumb}>
            <button type="button" disabled={hold} onClick={() => exit('back')}>{release.locked ? backLabel : back}</button>
            <span>/</span><b>{site.name}</b><span>/</span>{review ? '审核发布' : kind === 'prices' ? '产品与服务' : '内容管理'}
          </div>
          <h1 tabIndex={-1} ref={heading}>{title}</h1>
        </div>
        {actions && <div className={s.row}>{actions}</div>}
      </header>}
      {hold && <Notice>{release.busy ? '正在处理操作…' : review ? '正在核对本站记录…' : '正在读取本站记录…'}</Notice>}
      {feedback && <Notice tone="success">{feedback.text} <VisitorLink slug={site.slug} path={feedback.path}/></Notice>}
      {error && <Notice tone="warning">{error}</Notice>}
      <IssueList issues={issues}/>
      {release.status}
      {stale && <div className={s.row}><button type="button" disabled={hold} onClick={() => exit('reload')}>重新读取</button></div>}
      {library && <div hidden={!!editor}>
        <MarketList {...{library,kind,locked}} initialProductId={embedded ? navigation.productId : undefined} open={row => open({entry:row,draft:editMarketDraft(row.draft)})}/>
      </div>}
      {library && editor && (entry && review ?
        <MarketReview key={review} {...{site,library,entry,locked,check}} operation={review}
          back={() => exit('back')} submit={revisionSet => write({action:review,revisionSet})}/> :
        <MarketEditor {...{site,library,entry,locked,dirty}} draft={editor.draft}
          change={draft => {clear();edit({...editor,draft})}} back={() => exit('back')}
          renew={source => open({draft:startMarketDraft('quote',source)})}
          review={operation => {clear();setReview(operation)}}
          cancel={() => write({action:'cancel'})} save={draft => write({action:'save',draft})}/>)}
      {leave && <Dialog title={release.locked ? '返回' + backLabel : leave === 'reload' ? '重新读取' : back} close={() => ask(undefined)}>
        {dirty && <p>离开后将放弃未保存的输入。</p>}
        {release.locked && <p>尚未确认操作结果。请先记下原请求编号，回到本站后核对操作记录，勿重复提交。</p>}
        <div className={s.row}>
          <button type="button" onClick={() => ask(undefined)}>继续核对</button>
          <button type="button" className={s.danger} onClick={() => exit(leave,true)}>
            {release.locked ? '确认返回' + backLabel : leave === 'reload' ? '放弃并重新读取' : '放弃并返回'}
          </button>
        </div>
      </Dialog>}
    </div>
    </section>
  </>
}
