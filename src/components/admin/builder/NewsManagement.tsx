'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { PageHeader } from '../ui/PageHeader'
import { RecoveryBanner } from '../ui/RecoveryBanner'
import type {
  NewsCheck, NewsCommand, NewsEntry, NewsLibrary, NewsOperation, NewsQueue, NewsQueueEntry, NewsRules, NewsView,
} from '../../../lib/builder/news-contract'
import type { ScheduleItem, ScheduleTarget } from '../../../lib/builder/schedule-contract'
import type { BuilderAccess, BuilderReply, Issue, SiteContext } from './contracts'
import { NewsDisplay } from './NewsDisplay'
import { editingChanged, NewsEditor, startEditing, type Editing } from './NewsEditor'
import { NewsList, NewsTasks, newsTabs, type NewsListView } from './NewsList'
import { NewsReview } from './NewsReview'
import { useReleaseRequest } from './ReleaseRequest'
import { createSchedule, ScheduleDesk, type ScheduleTime } from './ReleaseSchedule'
import { StudioFrame, useStudioLeave } from './StudioHeader'
import { same } from './merge'
import { baseOf, labels, names, readNews, readNewsCheck, readNewsQueue, readNewsReceipt, readNewsVersions, type NewsWrite } from './news-reader'
import { matchesInput, saveFailure, type SaveState } from './news-save'
import { api, failure, isObject, issuesOf, numericId, requestKey } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import editorStyles from './news-desk.module.css'
import n from './news-list.module.css'
import h from './news-media.module.css'

type Props = BuilderAccess & {
  site:SiteContext;onBack:() => void;initialView:NewsView;focusId?:string;focusPath?:string;returnLabel?:string
  scheduleId?:string
  navigation:Omit<React.ComponentProps<typeof StudioFrame>['navigation'],'area'|'currentTaskLabel'|'content'>
}
type Attempt = NewsWrite & {requestId:string}
const changesPublic = (command:NewsWrite) =>
  command.action === 'publish' || command.action === 'publishRules' || command.action === 'withdraw'
type Leave = 'back'|'reload'|{go:() => void}
function NewsLeave({guard}:{guard:Parameters<typeof useStudioLeave>[0]}) {
  useStudioLeave(guard)
  return null
}
const result:Record<NewsWrite['action'],string> = {
  save:'已保存中文草稿',translate:'已保存译文，请按当前原稿校对',proof:'已按当前中文原稿完成校对',
  submit:'已提交核对',publish:'已发布所选语言',withdraw:'已撤回整稿，请核对列表、推荐、搜索和分享',
  restore:'已恢复为草稿',return:'已退回到所选字段',claim:'已领取，请在我的待办中处理',
  defer:'已记录延期说明',rules:'已保存展示规则草稿',publishRules:'已发布展示规则，稿件内容未改变',
}

export function NewsManagement(props:Props) {
  const {site,session,initialView,focusId} = props
  if (!numericId(site.id) || !site.news || !site.modules.includes('news')) return <NoAccess/>
  return <Desk key={JSON.stringify([session.scopeKey,site.id,site.revision,initialView,focusId])} {...props}/>
}

function Desk(props:Props) {
  const {site,initialView,focusId,onBack} = props
  const path = api + '/sites/' + site.id + '/news'
  const {run,busy,denied} = useOperation(props)
  const planning = useReleaseRequest(props)
  const [library,setLibrary] = useState<NewsLibrary>()
  const [queue,setQueue] = useState<NewsQueue>()
  const [view,setView] = useState<NewsListView>(initialView === 'newsTasks' || initialView === 'translations' ? initialView : 'news')
  const [editor,setEditor] = useState<Editing>()
  const [rules,setRules] = useState<NewsRules>()
  const [review,setReview] = useState<NewsOperation>()
  const [withdrawal,setWithdrawal] = useState<{row:NewsEntry;candidate:NewsCheck}>()
  const [message,setMessage] = useState('')
  const [saveState,setSaveState] = useState<SaveState>()
  const [error,setError] = useState('')
  const [issues,setIssues] = useState<Issue[]>([])
  const [leave,setLeave] = useState<Leave>()
  const [attempt,setAttempt] = useState<Attempt>()
  const [lookupState,setLookupState] = useState<'unknown'|'queried'|'retryable'>('unknown')
  const [plans,setPlans] = useState(!!props.scheduleId)
  const [stale,setStale] = useState(false)
  const [waiting,setWaiting] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const saveButton = useRef<HTMLButtonElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const caller = useRef<HTMLElement | null>(null)
  const returningTask = useRef<NewsQueueEntry | undefined>(undefined)
  const entry = library?.entries.find(row => row.id === editor?.id)
  const fromIssue = props.returnLabel && focusId && focusId === editor?.id
  const dirty = editor ? editingChanged(editor,entry) : !!rules && !same(rules,library?.rules)
  const locked = busy || waiting || !!attempt || stale || planning.locked
  const hold = busy || waiting || planning.busy || planning.awaitingLookup ||
    !!attempt && changesPublic(attempt) && lookupState === 'unknown'
  const canPlan = library && (library.publishRules || library.entries.some(row => row.publish))
  const canTranslate = queue?.translate ?? (library?.bilingual && (site.news?.translate || library.entries.some(row => row.translate)))
  const canHandle = queue || library?.create || library?.entries.some(row => row.edit || row.publish || row.translate || row.task)
  useLeaveWarning(!denied && (dirty || !!attempt))

  function resetFeedback() { setMessage('');setSaveState(undefined);setError('');setIssues([]);planning.clear() }
  function report(reply:BuilderReply,allowReturn=false) {
    setIssues(issuesOf(reply.body) ?? [])
    setError(failure(reply.status ? reply : undefined))
    if (reply.status === 409 && !allowReturn) setStale(true)
  }
  async function getLibrary() {
    const reply = await run({method:'GET',path},false,30000)
    if (!reply) return
    if (reply.status === 200 && readNews(reply.body,site.id)) return reply.body
    setError('未能读取本站新闻，请重新读取。')
    setStale(true)
  }
  async function getQueue() {
    const reply = await run({method:'GET',path:path + '/tasks'},false,30000)
    if (!reply) return
    if (reply.status === 200 && readNewsQueue(reply.body,site.id)) return reply.body
    setError('未能读取本站待办，请重新读取。')
    setStale(true)
  }
  async function getVersions() {
    if (!library || !entry?.canRestoreText || locked || dirty) return
    resetFeedback()
    const reply=await run({method:'GET',path:path+'/history/'+entry.id},false,30000)
    if (!reply) return
    if (reply.status!==200) { report(reply);return }
    const versions=readNewsVersions(reply.body,library,entry)
    if (!versions) {
      setError('版本与当前稿件不一致，请重新读取。')
      setStale(true)
    }
    return versions
  }
  async function load(first=false,destination:NewsListView=view) {
    // A failed refresh must leave both the current input and its recovery actions intact.
    if (destination === 'newsTasks') {
      if (destination !== view) {setView(destination);setLibrary(undefined)}
      const tasks = await getQueue()
      if (!tasks) return
      if (editor && view === 'newsTasks') {
        returningTask.current = queue?.entries.find(row => row.id === editor.id)
        caller.current = null
      }
      resetFeedback()
      setLibrary(undefined);setEditor(undefined);setReview(undefined);setRules(undefined)
      setQueue(tasks);setAttempt(undefined);setStale(false)
      return
    }
    const next = await getLibrary()
    if (!next) return
    resetFeedback()
    setView(destination);setQueue(undefined)
    setLibrary(next);setStale(false);setAttempt(undefined);setReview(undefined)
    setEditor(undefined);setRules(undefined)
    if (!first) return
    if (initialView === 'writeNews' && next.create) setEditor(startEditing())
    else if (initialView === 'newsDisplay' && (next.design || next.publishRules)) setRules(next.rules)
    else if (focusId && initialView !== 'newsTasks') {
      const selected = next.entries.find(row => row.id === focusId)
      if (selected && (!props.returnLabel || initialView !== 'translations' || selected.translate)) {
        setEditor(startEditing(selected,initialView === 'translations' && selected.translate ? 'en' : 'zh',props.focusPath))
      } else if (props.returnLabel) setError('原稿或译文已变化，请返回重新检查。')
    }
  }
  useEffect(() => { void load(true) },[])
  const list = !editor && !rules && !review
  const position = review ?? (editor ? 'entry/' + (editor.id ?? '') + '/' + editor.locale : rules ? 'display' : view)
  function taskAction(id:string) {
    return body.current?.querySelector<HTMLButtonElement>('[data-news-row="' + id + '"] button:last-child:enabled')
  }
  useLayoutEffect(() => {
    if ((!library && !queue) || returningTask.current) return
    if (list && caller.current) {
      const target = caller.current
      caller.current = null
      if (target.isConnected && !target.matches(':disabled')) { target.focus();return }
    }
    if (list && view === 'newsTasks' && numericId(focusId)) {
      const target = taskAction(focusId)
      if (target) { target.focus();return }
    }
    if (!editor?.path || review) (heading.current ?? body.current)?.focus({preventScroll:list})
  },[position,!!library,!!queue])
  // The task list remounts on return. Only focus the same action after the queue refresh.
  useLayoutEffect(() => {
    const previous = returningTask.current
    if (!previous || busy || !list || view !== 'newsTasks') return
    returningTask.current = undefined
    const row = queue?.entries.find(item => item.id === previous.id)
    const target = row?.task.mine && row.task.kind === previous.task.kind && row.task.path === previous.task.path && taskAction(row.id)
    if (target) target.focus()
    else (heading.current ?? body.current)?.focus()
  },[busy,list,view,queue])
  useEffect(() => {
    if (!list || view !== 'newsTasks' || !queue || locked) return
    const times = queue.entries.flatMap(row => row.task.until ? [Date.parse(row.task.until + 'T00:00:00+08:00')] : [])
    const due = Math.min(...times)
    if (!Number.isFinite(due)) return
    const timer = setTimeout(() => {void load()},Math.max(1000,Math.min(2147483647,due-Date.now())))
    return () => clearTimeout(timer)
  },[list,view,queue,locked])
  if (denied || planning.denied) return <NoAccess/>
  function remember() {
    if (list && document.activeElement instanceof HTMLElement) caller.current = document.activeElement
    resetFeedback()
  }
  async function navigate(destination:'writeNews'|'newsDisplay') {
    if (locked) return
    remember()
    const next = await getLibrary()
    if (!next) return
    setLibrary(next)
    if (destination === 'writeNews' && next.create) setEditor(startEditing())
    else if (destination === 'newsDisplay' && (next.design || next.publishRules)) setRules(next.rules)
    else setError('当前权限已变更，请重新读取。')
  }
  function select(row:NewsEntry,mode:'edit'|'translate'|'review',field?:string) {
    const en = mode === 'translate' && row.translate
    setEditor(startEditing(row,en ? 'en' : 'zh',field))
    if (mode === 'review' && row.publish) setReview('publish')
  }
  function open(row:NewsEntry,mode:'edit'|'translate'|'review',field?:string) {
    if (locked) return
    remember()
    select(row,mode,field)
  }
  async function inspectPlan(item:ScheduleItem) {
    if (locked || !list || item.siteId !== site.id) return
    setPlans(false);remember()
    const current = await getLibrary()
    if (!current) return
    setLibrary(current)
    if (item.scope === 'newsDisplay' && current.publishRules) {setRules(current.rules);return}
    const post = current.entries.find(row => row.id === item.objectId)
    if (item.scope !== 'news' || !post?.publish) {setError('原稿已变化或不可用，请核对最新列表。');return}
    select(post,'edit')
    if (item.expiresAt && (item.state === 'published' || item.state === 'expired')) {
      setMessage(post.withdrawn ? '已到期，请先恢复为草稿，再重新核对排期。' : '请核对最新中文稿，定时发布时指定新的整稿截止时间。')
    }
  }
  async function openTask(row:NewsQueueEntry) {
    if (locked || !row.task.mine || !queue) return
    remember()
    const tasks = await getQueue()
    if (!tasks) return
    setQueue(tasks)
    const task = tasks.entries.find(item => item.id === row.id)
    if (!task?.task.mine || task.revision !== row.revision || tasks.siteRevision !== queue.siteRevision ||
        task.task.kind !== row.task.kind || task.task.path !== row.task.path) {
      setError('任务已更新或改派，请按最新列表处理。')
      return
    }
    const current = await getLibrary()
    if (!current) return
    const fresh = current.entries.find(item => item.id === row.id)
    if (!fresh?.task?.mine || fresh.revision !== row.revision || current.siteRevision !== tasks.siteRevision ||
        fresh.task.kind !== row.task.kind || fresh.task.path !== row.task.path) {
      await load()
      setError('任务已更新或改派，请按最新列表处理。')
      return
    }
    setLibrary(current)
    select(fresh,fresh.task.kind,fresh.task.path)
  }
  function goBack() {
    if (!review && (editor || rules) && view === 'newsTasks' && !(editor && rules)) { void load();return }
    resetFeedback()
    if (review) setReview(undefined)
    else if (editor && !fromIssue) setEditor(undefined)
    else if (rules) setRules(undefined)
    else onBack()
  }
  function ask(action:Leave) {
    if (hold) return
    if (dirty || attempt || planning.locked) setLeave(action)
    else if (action === 'reload' || stale && !list) void load()
    else goBack()
  }
  async function check(command:Extract<NewsCommand,{action:'check'}>):Promise<NewsCheck|undefined> {
    if (locked) return
    resetFeedback()
    const reply = await run({method:'POST',path,body:command},false,30000)
    if (!reply) return
    if (reply.status === 200 && readNewsCheck(reply.body,site.id,command)) return reply.body
    report(reply,command.operation === 'publish' && !!entry?.submitted.length && entry.publish)
  }
  async function withdraw(row:NewsEntry) {
    if (!list || locked || !library || !row.withdraw || row.withdrawn || !row.published.length) return
    const candidate = await check({...baseOf(library,row),action:'check',operation:'withdraw',locales:row.published})
    if (candidate) setWithdrawal({row,candidate})
  }
  function confirmWithdrawal() {
    if (locked || !withdrawal || !library) return
    const {row,candidate} = withdrawal
    setWithdrawal(undefined)
    if (Date.parse(candidate.expiresAt) <= Date.now()) {
      setError('本次检查已过期，请重新核对撤回范围。')
      return
    }
    void write({...baseOf(library,row),action:'withdraw',locales:row.published,revisionSet:candidate.revisionSet})
  }
  async function schedule(target:ScheduleTarget,time:ScheduleTime) {
    if (locked || dirty || !library || !('action' in target) || target.action !== review ||
        target.postId !== (entry?.id ?? null) || target.siteRevision !== library.siteRevision ||
        (target.action === 'publish' ? !entry?.publish : !library.publishRules)) return
    resetFeedback()
    await createSchedule(planning,site.id,target,time,receipt => {
      setMessage(receipt)
      setReview(undefined)
      void getLibrary().then(next=>{if (next) setLibrary(next)})
    })
  }
  async function write(command:NewsWrite,lookup=false) {
    if (busy || waiting || stale || planning.locked || !(library || queue)) return
    if (lookup ? !attempt || !changesPublic(attempt) : attempt && changesPublic(attempt) && lookupState !== 'retryable') return
    const body:Attempt = attempt ?? {...command,requestId:requestKey()}
    setWaiting(true);setAttempt(body);setLookupState('unknown');resetFeedback()
    const saving = body.action === 'save' || body.action === 'translate'
    if (saving) setSaveState('saving')
    try {
      const reply = await run(lookup ? {method:'GET',path:api + '/requests/' + body.requestId} :
        {method:'POST',path,body},lookup,30000)
      if (!reply) {
        if (saving) setSaveState('unknown')
        return
      }
      if (reply.status !== 200 || lookup && (!isObject(reply.body) || reply.body.state !== 'ready') || !readNewsReceipt(reply.body,body)) {
        if (changesPublic(body) && (lookup || ![400,409,422].includes(reply.status) || !isObject(reply.body) ||
            typeof reply.body.code !== 'string' || reply.body.code === 'KEY_REUSED')) {
          const failed = lookup && reply.status === 200 && isObject(reply.body) && reply.body.state === 'failed' &&
            reply.body.retryable === true
          if (lookup) setLookupState(failed ? 'retryable' : 'queried')
          setError(failed ? '原操作未完成，可用同一编号和内容续办。' : lookup && reply.status === 404 ?
            '未查到原操作，请先核对操作记录，勿重复提交。' : '尚未确认处理结果，请按原操作号查询。')
          return
        }
        if (reply.status >= 400 && reply.status < 500 && ![408,429].includes(reply.status)) {
          setAttempt(undefined)
          if (reply.status === 409 && (body.action === 'claim' || body.action === 'defer')) {
            await load()
            setError('任务已更新或改派，请按最新列表处理。')
            return
          }
        }
        if (saving) {
          const state = saveFailure(reply)
          setSaveState(state)
          report(reply,state === 'failed')
        } else report(reply,body.action === 'publish' && !!entry?.submitted.length && entry.publish)
        return
      }
      const receipt = reply.body
      setAttempt(undefined)
      if (body.action === 'claim' || body.action === 'defer') {
        const tasks = await getQueue()
        if (!tasks) return
        setQueue(tasks)
        const task = tasks.entries.find(row => row.id === receipt.postId)
        if (!task?.task.mine || task.revision !== receipt.revision ||
            body.action === 'defer' && task.task.until !== body.until) {
          setError('待办已变更，请按最新列表处理。')
          return
        }
        setMessage(result[body.action] + ' · #' + task.id)
        return
      }
      const next = await getLibrary()
      const saved = next?.entries.find(row => row.id === receipt.postId)
      if (!next || receipt.revision !== (receipt.postId ? saved?.revision : next.rulesRevision) ||
        saving && (!saved || !matchesInput(body,saved))) {
        if (saving) setSaveState('unverified')
        setError('已收到操作回执，但未能核对相同版本和内容。请重新读取，勿重复操作。')
        setStale(true)
        return
      }
      setLibrary(next);setReview(undefined)
      if (saving) setSaveState('saved')
      if (rules) setRules(next.rules)
      if (saved && editor) setEditor(startEditing(saved,editor.locale === 'en' && saved.translate && !saved.withdrawn ? 'en' : 'zh'))
      setMessage(result[body.action] + ' · v' + receipt.revision + ' · 记录 ' + receipt.eventId)
    } finally {setWaiting(false)}
  }
  function locate(issue:Issue) {
    if (!editor || locked) return
    setReview(undefined)
    const locale = (issue.path.startsWith('/en/') || issue.path === '/terms') && entry?.translate ? 'en' : 'zh'
    if (locale !== editor.locale && !dirty) setEditor(startEditing(entry,locale,issue.path))
    else setEditor({...editor,path:issue.path,focusRequest:(editor.focusRequest ?? 0) + 1})
  }
  const display = rules && !editor
  const title = review ? '发布中心' : editor ? editor.locale === 'en' ? '翻译与校对' :
    entry ? '新闻原稿' : '新建新闻' : display ? '资讯区展示规则' : '新闻与公告'
  const backLabel = review ? '返回编辑' : editor && rules ? '返回展示设置' :
    list || fromIssue ? props.returnLabel ?? '工作台' : '返回列表'
  const currentTaskLabel = review ? '审核发布' : editor?.locale === 'en' ? '翻译与校对' : title
  const menu = (Object.keys(newsTabs) as NewsListView[]).filter(key =>
    key === 'translations' ? canTranslate : key === 'newsTasks' ? canHandle : true)
  const saveRules = () => rules && library?.design && !locked && (dirty || !library.rulesRevision) &&
    void write({...baseOf(library,undefined,true),action:'rules',rules})
  const desk = <section className={s.studio + ' ' + a.shell + ' ' + n.desk + ' ' + editorStyles.desk + ' ' + h.page} aria-label={title}
    onKeyDown={e=>{
      if (e.defaultPrevented || e.nativeEvent.isComposing || e.nativeEvent.keyCode===229 || list ||
          (e.target instanceof Element && e.target.closest('dialog'))) return
      if (e.key==='Escape' && !e.repeat) { e.preventDefault();ask('back') }
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase()==='s') {
        e.preventDefault()
        if (e.repeat || locked || review) return
        if (display) saveRules()
        else saveButton.current?.click()
      }
    }}>
    <div className={n.inner} ref={body} tabIndex={-1} data-list={list}>
      {list ? <PageHeader title={title} actions={<div className={h.tools}>
        {(library ? library.design || library.publishRules : queue && site.news?.design) &&
          <button type="button" disabled={locked} onClick={()=>void navigate('newsDisplay')}>
            <SymbolIcon name="tune"/>资讯区展示规则
          </button>}
        {canPlan && <button type="button" disabled={locked} onClick={()=>setPlans(true)}>
          <SymbolIcon name="calendar_today"/>定时与到期
        </button>}
        {(library?.create ?? (queue && site.news?.create)) &&
          <button type="button" data-primary disabled={locked} className={s.primary} onClick={()=>void navigate('writeNews')}>
            <SymbolIcon name="add"/>写新闻
          </button>}
      </div>}>
        <nav className={h.tabs} aria-label="新闻分类">
          {menu.map(key=><button type="button" key={key} aria-current={view===key ? 'page' : undefined}
            disabled={locked} onClick={()=>void load(false,key)}>{newsTabs[key]}</button>)}
        </nav>
      </PageHeader> : <header className={n.heading}>
        <div className={s.row}>
          <button type="button" disabled={hold} onClick={()=>ask('back')}>
            <SymbolIcon name="arrow_back"/>{planning.locked ? '返回工作台' : backLabel}
          </button>
          <h1 tabIndex={-1} ref={heading}>{title}</h1>
        </div>
        {library && display && !review && library.design &&
          <button type="button" disabled={locked || !dirty && !!library.rulesRevision} className={s.primary}
            onClick={saveRules}><SymbolIcon name="save"/>保存设置</button>}
      </header>}
      {(busy || waiting) && <Notice>{attempt ? '正在处理' + labels[attempt.action] + '…' : '正在读取本站新闻…'}</Notice>}
      {planning.busy && <Notice>正在核对排期…</Notice>}
      {message && <Notice tone="success">{message}</Notice>}
      {error && <Notice tone="warning">{error}</Notice>}
      {planning.status}
      <IssueList issues={issues} onLocate={editor && !locked ? locate : undefined}/>
      {(!busy && !waiting && (attempt || stale)) && <div className={s.row}>
        {attempt && changesPublic(attempt) && <>
          <small>原操作号 <code>{attempt.requestId}</code></small>
          <button type="button" onClick={() => void write(attempt,true)}>查询原操作</button>
          {lookupState === 'retryable' && <button type="button" onClick={() => void write(attempt)}>使用原编号续办</button>}
        </>}
        {attempt && !changesPublic(attempt) && !stale &&
          <RecoveryBanner kind="timeout" requestId={attempt.requestId} retry={()=>void write(attempt)}/>}

        <button type="button" disabled={hold} onClick={() => ask('reload')}>重新读取</button>
      </div>}
      {library && view !== 'newsTasks' && <div hidden={!list}>
        <NewsList key={view} {...{site,library,view,locked,open,withdraw}} reload={()=>ask('reload')}/>
      </div>}
      {queue && view === 'newsTasks' && list &&
        <NewsTasks queue={queue} focusId={focusId} locked={locked} reload={()=>ask('reload')} open={openTask}
          claim={row => void write({siteRevision:queue.siteRevision,postId:row.id,baseRevision:row.revision,action:'claim'})}
          defer={(row,until,reason) => void write({siteRevision:queue.siteRevision,postId:row.id,baseRevision:row.revision,
            action:'defer',until,reason})}/>}
      {plans && library && list && !canPlan && <Notice tone="warning">当前无法查看该排期，请返回项目重新核对。</Notice>}
      {plans && library && list && canPlan && <ScheduleDesk {...props} news={library} initialScheduleId={props.scheduleId} close={() => {setPlans(false);void load()}}
        check={item => (item.scope === 'newsDisplay' ? library.publishRules :
          library.entries.some(row => row.id === item.objectId && row.publish)) ? () => void inspectPlan(item) : undefined}/>}
      {library && (review ? <NewsReview key={review} {...{site,library,entry,locked,check,write,schedule}} operation={review}
        language={editor?.locale} back={() => ask('back')} change={operation => {resetFeedback();setReview(operation)}}/> :
        editor ? <NewsEditor {...{library,site,entry,locked,write,backLabel,getVersions,saveState,saveButton}} value={editor} back={() => ask('back')}
          readLatest={entry && stale ? async () => (await getLibrary())?.entries.find(row => row.id === entry.id) : undefined}
          change={next => {resetFeedback();setEditor(next)}} review={mode => {resetFeedback();setReview(mode)}}/> :
        rules && <NewsDisplay library={library} value={rules} locked={locked} dirty={dirty}
          change={next => {resetFeedback();setRules(next)}} open={row => void open(row,'edit')}
          publish={() => {resetFeedback();setReview('publishRules')}}/>)}
      {withdrawal && <Dialog title="确认撤回整稿" close={()=>setWithdrawal(undefined)} cycleFocus>
        <strong>{site.name} · {withdrawal.row.live?.title || withdrawal.row.draft.title} · v{withdrawal.row.revision}</strong>
        <p>将撤回{names(withdrawal.row.published)}稿件及关联推荐，列表、站内搜索和分享将同步更新。恢复后须重新发布。</p>
        {!!(withdrawal.candidate.before.length || withdrawal.candidate.after.length) && <div>
          <small>当前首页推荐</small><p>{withdrawal.candidate.before.join('、') || '无'}</p>
          <small>撤回后推荐</small><p>{withdrawal.candidate.after.join('、') || '不再展示'}</p>
        </div>}
        <div className={s.row}>
          <button type="button" onClick={()=>setWithdrawal(undefined)}>取消</button>
          <button type="button" disabled={locked} className={s.danger} onClick={confirmWithdrawal}>确认撤回</button>
        </div>
      </Dialog>}
      {leave && <Dialog title={typeof leave === 'object' ? '放弃未保存的修改' : planning.locked ? '返回工作台' : leave === 'reload' ? '重新读取' : backLabel} close={() => setLeave(undefined)}>
        {dirty && <p>离开后将放弃尚未保存的输入。</p>}
        {planning.locked && <p>尚未确认排期结果。请记下原操作号，到“定时与到期”核对记录，勿重复提交。</p>}
        {attempt && <p>上次操作结果尚未确认，重新读取后请核对原记录。</p>}
        <div className={s.row}>
          <button type="button" onClick={() => setLeave(undefined)}>取消</button>
          <button type="button" className={s.danger} onClick={() => {
            setLeave(undefined)
            if (typeof leave === 'object') leave.go()
            else if (planning.locked) onBack()
            else if (leave === 'reload' || stale || attempt) void load()
            else goBack()
          }}>确认{typeof leave === 'object' ? '放弃并离开' : planning.locked ? '返回工作台' : leave === 'reload' || stale || attempt ? '重新读取' : '放弃并返回'}</button>
        </div>
      </Dialog>}
    </div>
  </section>
  return <StudioFrame navigation={{...props.navigation,area:review ? 'releases' : 'content',currentTaskLabel,
    releases:review ? undefined : props.navigation.releases,
    content:review && site.permissions.configure ? goBack : undefined,
  }}>
    <NewsLeave guard={hold || attempt || planning.locked ? false : go => dirty ? setLeave({go}) : go()}/>
    {desk}
  </StudioFrame>
}
