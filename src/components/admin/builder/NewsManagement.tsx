'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Plus, RefreshCw, Save } from 'lucide-react'
import type {
  NewsCheck, NewsCommand, NewsEntry, NewsLibrary, NewsOperation, NewsQueue, NewsQueueEntry, NewsRules, NewsView,
} from '../../../lib/builder/news-contract'
import type { BuilderAccess, BuilderReply, Issue, SiteContext } from './contracts'
import { NewsDisplay } from './NewsDisplay'
import { editingChanged, NewsEditor, startEditing, type Editing } from './NewsEditor'
import { NewsList, NewsTasks, type NewsListView } from './NewsList'
import { NewsReview } from './NewsReview'
import { same } from './merge'
import { baseOf, labels, readNews, readNewsCheck, readNewsQueue, readNewsReceipt, type NewsWrite } from './news-reader'
import { api, failure, issuesOf, numericId, requestKey } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import n from './news-desk.module.css'

type Props = BuilderAccess & {site:SiteContext;onBack:() => void;initialView:NewsView;focusId?:string}
type Attempt = NewsWrite & {requestId:string}
type Leave = 'back'|'reload'
const headings = {news:'新闻与公告',newsTasks:'我的待办',translations:'翻译与校对'}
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
  const [library,setLibrary] = useState<NewsLibrary>()
  const [queue,setQueue] = useState<NewsQueue>()
  const [view,setView] = useState<NewsListView>(initialView === 'newsTasks' || initialView === 'translations' ? initialView : 'news')
  const [editor,setEditor] = useState<Editing>()
  const [rules,setRules] = useState<NewsRules>()
  const [review,setReview] = useState<NewsOperation>()
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [issues,setIssues] = useState<Issue[]>([])
  const [leave,setLeave] = useState<Leave>()
  const [attempt,setAttempt] = useState<Attempt>()
  const [stale,setStale] = useState(false)
  const [waiting,setWaiting] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const caller = useRef<HTMLElement | null>(null)
  const entry = library?.entries.find(row => row.id === editor?.id)
  const dirty = editor ? editingChanged(editor,entry) : !!rules && !same(rules,library?.rules)
  const locked = busy || waiting || !!attempt || stale
  useLeaveWarning(!denied && (dirty || !!attempt))

  function resetFeedback() { setMessage('');setError('');setIssues([]) }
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
  async function load(first=false,destination:NewsListView=view) {
    resetFeedback()
    if (destination === 'newsTasks') {
      setView(destination);setLibrary(undefined);setEditor(undefined);setReview(undefined);setRules(undefined)
      const tasks = await getQueue()
      if (tasks) {setQueue(tasks);setAttempt(undefined);setStale(false)}
      return
    }
    const next = await getLibrary()
    if (!next) return
    setView(destination);setQueue(undefined)
    setLibrary(next);setStale(false);setAttempt(undefined);setReview(undefined)
    setEditor(undefined);setRules(undefined)
    if (!first) return
    if (initialView === 'writeNews' && next.create) setEditor(startEditing())
    else if (initialView === 'newsDisplay' && (next.design || next.publishRules)) setRules(next.rules)
    else if (focusId && initialView !== 'newsTasks') {
      const selected = next.entries.find(row => row.id === focusId)
      if (selected) setEditor(startEditing(selected,initialView === 'translations' && selected.translate ? 'en' : 'zh'))
    }
  }
  useEffect(() => { void load(true) },[])
  const list = !editor && !rules && !review
  const position = review ?? (editor ? 'entry/' + (editor.id ?? '') + '/' + editor.locale : rules ? 'display' : view)
  useLayoutEffect(() => {
    if (!library && !queue) return
    if (list && caller.current) {
      const target = caller.current
      caller.current = null
      if (target.isConnected && !target.matches(':disabled')) { target.focus();return }
    }
    if (list && view === 'newsTasks' && numericId(focusId)) {
      const target = body.current?.querySelector<HTMLElement>('[data-news-row="' + focusId + '"] button')
      if (target) { target.focus();return }
    }
    if (!editor?.path || review) heading.current?.focus()
  },[position,!!library,!!queue])
  useEffect(() => {
    if (!list || view !== 'newsTasks' || !queue || locked) return
    const times = queue.entries.flatMap(row => row.task.until ? [Date.parse(row.task.until + 'T00:00:00+08:00')] : [])
    const due = Math.min(...times)
    if (!Number.isFinite(due)) return
    const timer = setTimeout(() => {void load()},Math.max(1000,Math.min(2147483647,due-Date.now())))
    return () => clearTimeout(timer)
  },[list,view,queue,locked])
  if (denied) return <NoAccess/>
  function remember() {
    if (list && document.activeElement instanceof HTMLElement) caller.current = document.activeElement
    resetFeedback()
  }
  function navigate(destination:NewsView) {
    if (locked) return
    if (destination === 'newsTasks' || !library && (destination === 'news' || destination === 'translations')) {
      void load(false,destination)
      return
    }
    if (!library) return
    if (destination === 'writeNews') {
      if (library.create) {remember();setEditor(startEditing())}
    } else if (destination === 'newsDisplay') {
      if (library.design || library.publishRules) {remember();setRules(library.rules)}
    } else { resetFeedback();setView(destination) }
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
    resetFeedback()
    if (review) setReview(undefined)
    else if (editor && view === 'newsTasks') void load()
    else if (editor) setEditor(undefined)
    else if (rules) setRules(undefined)
    else onBack()
  }
  function ask(action:Leave) {
    if (busy || waiting) return
    if (dirty || attempt) setLeave(action)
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
  async function write(command:NewsWrite) {
    if (busy || waiting || stale || !(library || queue)) return
    const body:Attempt = attempt ?? {...command,requestId:requestKey()}
    setWaiting(true);setAttempt(body);resetFeedback()
    try {
      const reply = await run({method:'POST',path,body},false,30000)
      if (!reply) return
      if (reply.status !== 200 || !readNewsReceipt(reply.body,body)) {
        if (reply.status >= 400 && reply.status < 500 && ![408,429].includes(reply.status)) {
          setAttempt(undefined)
          if (reply.status === 409 && (body.action === 'claim' || body.action === 'defer')) {
            await load()
            setError('任务已更新或改派，请按最新列表处理。')
            return
          }
        }
        report(reply,body.action === 'publish' && !!entry?.submitted.length && entry.publish)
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
      if (!next || receipt.revision !== (receipt.postId ? saved?.revision : next.rulesRevision)) {
        setError('已收到操作回执，但未能核对同一版本。请重新读取，勿重复操作。')
        setStale(true)
        return
      }
      setLibrary(next);setReview(undefined)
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
    else setEditor({...editor,path:issue.path})
  }
  const display = rules && !editor
  const title = review ? '发布中心' : editor ? editor.locale === 'en' ? '翻译与校对' :
    entry ? '新闻原稿' : '新建新闻' : display ? '新闻与专题' : headings[view]
  const backLabel = review ? '返回编辑' : editor && rules ? '返回展示设置' : list ? '工作台' : '返回列表'
  return <section className={s.studio + ' ' + a.shell + ' ' + n.desk} aria-label={title}>
    <div className={n.inner} ref={body}>
      <header className={n.heading}>
        <div><div className={n.crumb}>
          <button type="button" disabled={busy || waiting} onClick={() => ask('back')}>{backLabel}</button>
          <span>/</span><b>{site.name}</b><span>/</span>{review ? '审核发布' : display ? '首页' : '内容管理'}
        </div>
          <h1 tabIndex={-1} ref={heading}>{title}</h1>
        </div>
        {(library || queue) && list && <div className={s.row}>
          <button type="button" disabled={locked} onClick={() => ask('reload')} aria-label="刷新列表"><RefreshCw size={17}/></button>
          {library?.create && view === 'news' && <button type="button" disabled={locked} className={s.primary}
            onClick={() => navigate('writeNews')}><Plus size={17}/>新建新闻</button>}
        </div>}
        {library && rules && display && !review && <div className={s.row}>
          <button type="button" disabled={busy || waiting} onClick={() => ask('back')}>内容列表</button>
          {library.design && <button type="button" disabled={locked || !dirty && !!library.rulesRevision} className={s.primary}
            onClick={() => void write({...baseOf(library,undefined,true),action:'rules',rules})}><Save size={16}/>保存设置</button>}
        </div>}
      </header>
      {(busy || waiting) && <Notice>{attempt ? '正在处理' + labels[attempt.action] + '…' : '正在读取本站新闻…'}</Notice>}
      {message && <Notice tone="success">{message}</Notice>}
      {error && <Notice tone="warning">{error}</Notice>}
      <IssueList issues={issues} onLocate={editor && !locked ? locate : undefined}/>
      {(!busy && !waiting && (attempt || stale)) && <div className={s.row}>
        {attempt && !stale && <button type="button" onClick={() => void write(attempt)}>按原请求重试</button>}
        <button type="button" onClick={() => ask('reload')}>重新读取</button>
      </div>}
      {library && view !== 'newsTasks' && <div hidden={!list}>
        <NewsList library={library} view={view} locked={locked} navigate={navigate} open={open}/>
      </div>}
      {queue && view === 'newsTasks' && list &&
        <NewsTasks queue={queue} focusId={focusId} locked={locked} navigate={navigate} open={openTask}
          claim={row => void write({siteRevision:queue.siteRevision,postId:row.id,baseRevision:row.revision,action:'claim'})}
          defer={(row,until,reason) => void write({siteRevision:queue.siteRevision,postId:row.id,baseRevision:row.revision,
            action:'defer',until,reason})}/>}
      {library && (review ? <NewsReview key={review} {...{site,library,entry,locked,check,write}} operation={review}
        language={editor?.locale} back={() => ask('back')} change={operation => {resetFeedback();setReview(operation)}}/> :
        editor ? <NewsEditor {...{library,site,entry,locked,write,backLabel}} value={editor} back={() => ask('back')}
          change={next => {resetFeedback();setEditor(next)}} review={mode => {resetFeedback();setReview(mode)}}/> :
        rules && <NewsDisplay library={library} value={rules} locked={locked} dirty={dirty}
          change={next => {resetFeedback();setRules(next)}} open={row => void open(row,'edit')}
          publish={() => {resetFeedback();setReview('publishRules')}}/>)}
      {leave && <Dialog title={leave === 'reload' ? '重新读取' : backLabel} close={() => setLeave(undefined)}>
        {dirty && <p>离开后将放弃尚未保存的输入。</p>}
        {attempt && <p>上次操作结果尚未确认，重新读取后请核对原记录。</p>}
        <div className={s.row}>
          <button type="button" onClick={() => setLeave(undefined)}>取消</button>
          <button type="button" className={s.danger} onClick={() => {
            setLeave(undefined)
            if (leave === 'reload' || stale || attempt) void load()
            else goBack()
          }}>确认{leave === 'reload' || stale || attempt ? '重新读取' : '放弃并返回'}</button>
        </div>
      </Dialog>}
    </div>
  </section>
}
