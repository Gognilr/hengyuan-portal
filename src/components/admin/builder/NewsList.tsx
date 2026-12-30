'use client'

import React, { useState } from 'react'
import { FileText, Languages, ListChecks, Newspaper, Search, Settings2 } from 'lucide-react'
import {
  newsCategories, newsDay, newsTranslationLabels, type NewsEntry, type NewsLibrary,
  type NewsQueue, type NewsQueueEntry, type NewsView,
} from '../../../lib/builder/news-contract'
import { statusOf, translationOf } from './news-reader'
import { Dialog } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import n from './news-desk.module.css'

export type NewsListView = Extract<NewsView,'news'|'translations'|'newsTasks'>
type Menu = {view:NewsListView;locked:boolean;navigate:(view:NewsView) => void}
type Props = Menu & {
  library:NewsLibrary
  planButton?:React.ReactNode
  open:(entry:NewsEntry,destination:'edit'|'translate'|'review',path?:string) => void
}
type QueueProps = Omit<Menu,'view'> & {
  queue:NewsQueue; focusId?:string
  open:(row:NewsQueueEntry) => void
  claim:(row:NewsQueueEntry) => void
  defer:(row:NewsQueueEntry,until:string,reason:string) => void
}
const sections = {news:'新闻与公告',translations:'翻译与校对',newsTasks:'我的待办'}
function NewsMenu({view,locked,navigate,translate,count,canHandle,children}:Menu & {
  translate:boolean;count:number;canHandle:boolean;children?:React.ReactNode
}) {
  const views:NewsListView[] = ['news']
  if (translate) views.push('translations')
  if (canHandle) views.push('newsTasks')
  return <nav className={a.panel + ' ' + n.nav} aria-label="新闻与公告">
      <h2>内容管理</h2>
      <div className={n.modes}>
        {views.map(key => {
          const Icon = key === 'news' ? Newspaper : key === 'translations' ? Languages : ListChecks
          return <button type="button" key={key} aria-pressed={view === key} disabled={locked}
            onClick={() => navigate(key)}><Icon size={18}/>{sections[key]}
            {key === 'newsTasks' && count > 0 && <strong>{count}</strong>}
          </button>
        })}
      </div>
      <select aria-label="内容管理" value={view} disabled={locked} onChange={e => navigate(e.target.value as NewsListView)}>
        {views.map(key => <option key={key} value={key}>{sections[key]}{key === 'newsTasks' && count ? ' · ' + count : ''}</option>)}
      </select>
      {children && <div className={n.phoneTools}>{children}</div>}
  </nav>
}
export function NewsList({library,view,open,navigate,locked,planButton}:Props) {
  const [query,setQuery] = useState('')
  const [category,setCategory] = useState('')
  const [state,setState] = useState('')
  const [draftOnly,setDraftOnly] = useState(false)
  const translation = view === 'translations'
  const term = query.trim().toLowerCase()
  const rows = library.entries.filter(row => (!category || row.draft.category === category) &&
    (translation ? row.translate && !!row.translationState && (!state || state === row.translationState)
      : !draftOnly || row.pending && !row.withdrawn) &&
    (!term || row.draft.title.toLowerCase().includes(term) || row.translation?.title.toLowerCase().includes(term)))
  const count = library.entries.filter(row => row.task).length
  const canHandle = library.create || library.entries.some(row => row.edit || row.publish || row.translate || row.task)
  const draftFilter = <label className={s.check + ' ' + n.drafts}><input type="checkbox" checked={draftOnly}
    onChange={e => setDraftOnly(e.target.checked)}/>仅看草稿</label>
  return <div className={n.layout}>
    <NewsMenu {...{view,locked,navigate,count,canHandle}} translate={library.bilingual && library.entries.some(row => row.translate)}>
      {!translation && <>{draftFilter}{planButton}</>}
    </NewsMenu>
    <section className={a.panel + ' ' + n.list} aria-label={sections[view]}>
      <div className={n.tools}>
        <div className={n.query}><Search size={17} aria-hidden/>
          <input type="search" placeholder="搜索标题" aria-label="搜索标题" value={query} onChange={e => setQuery(e.target.value)}/>
        </div>
        <select value={category} aria-label="选择栏目" onChange={e => setCategory(e.target.value)}>
          <option value="">全部栏目</option>
          {Object.entries(newsCategories).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
        </select>
        {translation ? <select value={state} aria-label="译校状态" onChange={e => setState(e.target.value)}>
          <option value="">全部状态</option>
          {Object.entries(newsTranslationLabels).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
        </select> : draftFilter}
        {(library.design || library.publishRules) && <button type="button" className={s.action}
          aria-label="展示设置" disabled={locked} onClick={() => navigate('newsDisplay')}>
          <Settings2 size={17}/><span>展示设置</span>
        </button>}
      </div>
      <div className={n.entry + ' ' + n.labels}><span>标题与栏目</span><span>语言</span><span>状态</span><span>操作</span></div>
      {rows.map(row => {
        const pending = row.translationState && row.translationState !== 'checked'
        const review = !!row.submitted.length && row.publish
        const translate = row.translate && !row.withdrawn && !row.submitted.length &&
          (translation || (row.returned ? row.returned.path.startsWith('/en/') : pending))
        const destination = review ? 'review' : translate ? 'translate' : 'edit'
        return <article key={row.id} className={n.entry} data-news-row={row.id}>
          <div className={n.info}>
            <div className={n.art}>{row.coverUrl ? <img src={row.coverUrl} alt="" referrerPolicy="no-referrer"/> :
              <FileText size={23} aria-label="文字版"/>}</div>
            <div><h3><button type="button" disabled={locked} onClick={() => open(row,'edit')}>
              {row.draft.title || '未命名稿件'}
            </button></h3>
              <small>{[newsCategories[row.draft.category],row.draft.publishedAt || '未定刊发日',row.draft.recommended && '推荐'].filter(Boolean).join(' · ')}</small>
            </div>
          </div>
          <span className={n.language} data-warning={!!pending}>
            {pending && <Languages size={15}/>}{translationOf(row)}
          </span>
          <div className={n.status}><span className={n.tag} data-warning={!!(row.returned || row.pending || row.submitted.length)}>
            {statusOf(row)}
          </span></div>
          <div className={n.actions}>
            <button type="button" className={s.action} disabled={locked}
              onClick={() => open(row,destination,row.returned?.path)}>
              {review ? '去核对' : translate ? pending ? '补齐翻译' : '查看译文' :
                row.edit && !row.withdrawn && !row.submitted.length ? '编辑' : '查看'}
            </button>
          </div>
        </article>
      })}
      {!rows.length && <div className={a.body} role="status">
        {term || category || (translation ? state : draftOnly) ? '没有符合筛选条件的稿件。' :
          translation ? '本站暂无可译校的稿件。' : '本站暂无可查看的稿件。'}
      </div>}
      <footer className={n.foot}><small>{translation ? '原文变更后须重新校对。' : '未发布稿件仅在内部预览中显示。'}</small>
        <small>共 {rows.length} 条</small></footer>
    </section>
  </div>
}

export function NewsTasks({queue,focusId,open,locked,claim,defer,navigate}:QueueProps) {
  const [selected,select] = useState<NewsQueueEntry>()
  const [until,setUntil] = useState('')
  const [reason,setReason] = useState('')
  const tasks = queue.entries
  return <div className={n.layout}>
    <NewsMenu view="newsTasks" locked={locked} navigate={navigate} translate={queue.translate} count={tasks.length} canHandle/>
    <section className={a.panel + ' ' + n.queue} aria-label="我的待办">
    <div className={n.head}><h2>我的待办</h2>{tasks.length > 0 && <small>共 {tasks.length} 件</small>}</div>
    {focusId && !tasks.some(row => row.id === focusId) && <p role="status">该任务已更新或改派，请按最新列表处理。</p>}
    {tasks.map(row => {
      const task = row.task
      return <article className={n.task} key={row.id} data-news-row={row.id} data-highlight={row.id === focusId}>
        <FileText size={18} aria-hidden/>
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
  </div>
}
