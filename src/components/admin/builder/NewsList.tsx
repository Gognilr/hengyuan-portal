'use client'

import React, { useState } from 'react'
import {
  newsDay, newsTranslationLabels, type NewsCategory, type NewsEntry, type NewsLibrary,
  type NewsQueue, type NewsQueueEntry, type NewsView,
} from '../../../lib/builder/news-contract'
import { stamp } from './WorkbenchHome'
import { SymbolIcon } from '../AdminBrand'
import { DataTable } from '../ui/DataTable'
import { FilterBar } from '../ui/FilterBar'
import { StatusBadge } from '../ui/StatusBadge'
import type { SiteContext } from './contracts'
import { NewsPreviewDialog } from './NewsEditor'
import { statusOf } from './news-reader'
import { Dialog } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import n from './news-list.module.css'

export type NewsListView = Extract<NewsView,'news'|'translations'|'newsTasks'> | NewsCategory
type Props = {
  site:SiteContext; library:NewsLibrary; view:NewsListView; locked:boolean
  open:(entry:NewsEntry,destination:'edit'|'translate'|'review',path?:string) => void
  withdraw:(entry:NewsEntry) => void
  reload:() => void
}
type QueueProps = {
  queue:NewsQueue; focusId?:string; locked:boolean
  open:(row:NewsQueueEntry) => void
  claim:(row:NewsQueueEntry) => void
  defer:(row:NewsQueueEntry,until:string,reason:string) => void
  reload:() => void
}
export const newsTabs = {
  news:'全部文章',company_news:'公司新闻',industry_news:'行业动态',translations:'翻译与校对',newsTasks:'新闻待办',
}
const pageSize = 20
const states = ['草稿','已发布','待核对','已退回','已撤回','已到期']
const translations = {missing:'英文待补',changed:'原文变更',pending:'英文待校',checked:'中 / 英 完整'}

function Version({row}:{row:NewsEntry}) {
  const status = statusOf(row)
  const pending = status==='草稿' || status==='待核对' || status==='已退回'
  const needsEnglish = row.translationState && row.translationState !== 'checked'
  const plan = row.schedule
  return <div className={n.version}>
    <StatusBadge tone={pending && !needsEnglish ? 'warning' : 'neutral'}>v{row.revision} {status}</StatusBadge>
    {plan && <StatusBadge tone="verified"><SymbolIcon name="schedule"/>
      <time dateTime={plan.runAt} title={'北京时间 · 锁定版本 v'+plan.baseRevision}>
        定时 {stamp(plan.runAt)}{plan.baseRevision !== row.revision && ' · v'+plan.baseRevision}
      </time>
    </StatusBadge>}
  </div>
}

export function NewsList({site,library,view,open,locked,withdraw,reload}:Props) {
  const [query,setQuery] = useState('')
  const [language,setLanguage] = useState('')
  const [state,setState] = useState('')
  const [draftOnly,setDraftOnly] = useState(false)
  const [order,setOrder] = useState('date')
  const [page,setPage] = useState(1)
  const [preview,setPreview] = useState<NewsEntry>()
  const [more,setMore] = useState<NewsEntry>()
  const translation = view === 'translations'
  const term = query.trim().toLowerCase()
  const rows = library.entries.filter(row => {
    if (view !== 'news' && !translation && row.draft.category !== view) return false
    if (translation && (!row.translate || !row.translationState)) return false
    if (state && (translation ? row.translationState : statusOf(row)) !== state) return false
    if (draftOnly && (!row.pending || row.withdrawn)) return false
    const languages = [row.draft,row.translation].filter((text,i)=>text && (!language || language === (i ? 'en' : 'zh')))
    return languages.some(text=>text && [text.title,text.summary,text.source].some(value=>
      value.trim() && value.toLowerCase().includes(term))) || !term && !language
  }).sort((a,b)=>(order==='date' ? b.draft.publishedAt.localeCompare(a.draft.publishedAt) :
    order==='title' ? a.draft.title.localeCompare(b.draft.title,'zh-CN') : 0) || Number(b.id)-Number(a.id))
  const last = Math.max(1,Math.ceil(rows.length/pageSize))
  const current = Math.min(page,last)
  const visible = rows.slice((current-1)*pageSize,current*pageSize)
  return <section className={n.list} aria-label={newsTabs[view]}>
    <FilterBar label="筛选新闻">
      <div className={n.query}><SymbolIcon name="search"/>
        <input type="search" placeholder="搜索文章标题、摘要或来源" aria-label="搜索文章标题、摘要或来源" value={query}
          onChange={e => {setQuery(e.target.value);setPage(1)}}/>
      </div>
      {library.bilingual && <select value={language} aria-label="文章语言" onChange={e=>{setLanguage(e.target.value);setPage(1)}}>
        <option value="">全部语言</option><option value="zh">中文</option><option value="en">英文</option>
      </select>}
      <select value={state} aria-label={translation ? '译校状态' : '文章状态'} onChange={e=>{setState(e.target.value);setPage(1)}}>
        <option value="">全部状态</option>
        {translation ? Object.entries(newsTranslationLabels).map(([key,name])=><option key={key} value={key}>{name}</option>)
          : states.map(value=><option key={value}>{value}</option>)}
      </select>
      <label><input type="checkbox" checked={draftOnly}
        onChange={e=>{setDraftOnly(e.target.checked);setPage(1)}}/>仅看草稿</label>
      <select className={n.sort} value={order} aria-label="文章排序" onChange={e=>{setOrder(e.target.value);setPage(1)}}>
        <option value="date">排序　刊发日期</option><option value="title">排序　文章标题</option>
        <option value="id">排序　最新创建</option>
      </select>
    </FilterBar>
    <div className={n.table}>
      <DataTable label={newsTabs[view]} columns={['文章标题','栏目分类','双语状态','版本与排期','刊发日期','操作']}
        empty={!rows.length ? (term || language || state || draftOnly ? '没有符合筛选条件的稿件。' :
          translation ? '本站暂无可译校的稿件。' : '暂无可查看的稿件。') : undefined}>
        {visible.map(row => {
          const {draft,translationState} = row
          const pending = translationState && translationState !== 'checked'
          const editable = !row.withdrawn && !row.submitted.length
          const canTranslate = row.translate && editable
          const canWithdraw = row.withdraw && !!row.published.length && !row.withdrawn
          const canReview = row.publish && !row.withdrawn && (row.pending || !row.published.length)
          const title = draft.title || '未命名稿件'
          return <tr key={row.id} data-news-row={row.id}>
            <td><button type="button" className={n.title} title={title} disabled={locked}
              onClick={()=>open(row,'edit')}>{title}</button></td>
            <td>{newsTabs[draft.category]}<small>{draft.body?.kind==='poster' ? '海报模式' : '图文稿'}</small></td>
            <td><StatusBadge tone={pending ? 'warning' : 'neutral'}>
              {translationState ? translations[translationState] : '仅中文'}
            </StatusBadge></td>
            <td><Version row={row}/></td>
            <td>{draft.publishedAt || '未定'}</td>
            <td><div className={n.actions}>
              {translation && canTranslate ?
                <button type="button" disabled={locked} onClick={()=>open(row,'translate',row.returned?.path)}>
                  {pending ? '去译校' : '查看译文'}</button> :
                <button type="button" disabled={locked} onClick={()=>open(row,'edit',row.returned?.path)}>
                  {row.edit && editable ? '编辑' : '查看'}</button>}
              <button type="button" disabled={locked} onClick={()=>setPreview(row)}>预览</button>
              {canReview ? <button type="button" disabled={locked} onClick={()=>open(row,'review')}>核对发布</button>
                : canWithdraw && <button type="button" disabled={locked} onClick={()=>withdraw(row)}>撤回</button>}
              <button type="button" disabled={locked} aria-haspopup="dialog" aria-label={'更多操作 · '+title}
                onClick={()=>setMore(row)}><SymbolIcon name="more_horiz"/></button>
            </div></td>
          </tr>
        })}
      </DataTable>
    </div>
    <footer className={n.foot}>
      <span>共 {rows.length} 篇文章</span>
      <button type="button" disabled={locked} aria-label="刷新列表" onClick={reload}><SymbolIcon name="refresh"/></button>
      <button type="button" disabled={current===1} aria-label="上一页" onClick={()=>setPage(current-1)}><SymbolIcon name="chevron_left"/></button>
      <strong aria-current="page">{current}</strong>
      <button type="button" disabled={current===last} aria-label="下一页" onClick={()=>setPage(current+1)}><SymbolIcon name="chevron_right"/></button>
    </footer>
    {preview && <NewsPreviewDialog site={site} text={preview.draft} locale="zh" date={preview.draft.publishedAt}
      eventDate={preview.draft.eventDate} body={preview.draft.body} covers={library.covers}
      cover={preview.coverUrl} close={()=>setPreview(undefined)}/>}
    {more && <Dialog title="稿件操作" close={()=>setMore(undefined)}>
      <strong>{more.draft.title || '未命名稿件'} · #{more.id} · v{more.revision}</strong>
      <button type="button" disabled={locked} onClick={()=>{setMore(undefined);open(more,'edit')}}>查看原稿</button>
      {more.translate && !more.withdrawn && <button type="button" disabled={locked}
        onClick={()=>{setMore(undefined);open(more,'translate')}}>翻译与校对</button>}
      {more.publish && !more.withdrawn && !!more.published.length && !more.pending &&
        <button type="button" disabled={locked} onClick={()=>{setMore(undefined);open(more,'review')}}>核对发布</button>}
      {more.withdraw && more.pending && !!more.published.length && !more.withdrawn && <button type="button" disabled={locked}
        className={s.danger} onClick={()=>{setMore(undefined);withdraw(more)}}>撤回整稿</button>}
    </Dialog>}
  </section>
}

export function NewsTasks({queue,focusId,open,locked,claim,defer,reload}:QueueProps) {
  const [selected,select] = useState<NewsQueueEntry>()
  const [until,setUntil] = useState('')
  const [reason,setReason] = useState('')
  const tasks = queue.entries
  return <section className={a.panel + ' ' + n.queue} aria-label="我的待办">
    <div className={n.head}><h2>新闻待办</h2><button type="button" disabled={locked} onClick={reload}><SymbolIcon name="refresh"/>刷新列表</button></div>
    {focusId && !tasks.some(row => row.id === focusId) && <p role="status">该任务已更新或改派，请按最新列表处理。</p>}
    {tasks.map(row => {
      const task = row.task
      return <article className={n.task} key={row.id} data-news-row={row.id} data-highlight={row.id === focusId}>
        <SymbolIcon name="description"/>
        <div><h3>{task.title || '未命名新闻'} · #{row.id}</h3>
          <small>{task.locale && (task.locale === 'en' ? '英文 · ' : '中文 · ')}{task.label}</small>
          {task.mine && <small>{[task.until && '延期至 ' + task.until,task.reason].filter(Boolean).join(' · ')}</small>}
        </div>
        {task.mine ? <div className={s.row}>
          <button type="button" className={s.action} disabled={locked}
            onClick={() => {select(row);setUntil('');setReason('')}}>延期</button>
          <button type="button" className={s.action} disabled={locked} onClick={() => open(row)}>
            {task.label.startsWith('退回') ? '定位问题' : task.kind === 'review' ? '去核对' : task.kind === 'translate' ? '去译校' : '继续编辑'}
          </button>
        </div> : <button type="button" className={s.action} disabled={locked} onClick={() => claim(row)}>领取</button>}
      </article>
    })}
    {!tasks.length && <p role="status">暂无待处理的新闻任务。</p>}
    {selected && tasks.some(task => task.id === selected.id && task.revision === selected.revision && task.task.mine) &&
      <Dialog title="延期说明" close={() => select(undefined)}>
      <form className={s.stack} onSubmit={e => {
        e.preventDefault()
        if (!locked && until && reason.trim()) { defer(selected,until,reason.trim());select(undefined) }
      }}>
        <strong>{selected.task.title || '未命名新闻'} · #{selected.id} · {selected.task.label}</strong>
        <label>延期至<input type="date" required min={newsDay(Date.now()+86400000)} max={newsDay(Date.now()+90*86400000)}
          value={until} onChange={e => setUntil(e.target.value)}/></label>
        <label>延期原因<textarea required maxLength={500} value={reason} onChange={e => setReason(e.target.value)}/></label>
        <div className={s.row}>
          <button type="button" onClick={() => select(undefined)}>取消</button>
          <button className={s.primary} type="submit" disabled={locked || !reason.trim()}>确认延期</button>
        </div>
      </form>
    </Dialog>}
  </section>
}
