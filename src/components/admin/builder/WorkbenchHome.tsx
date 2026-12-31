'use client'

import React, { useState } from 'react'
import {
  ArrowRight, ChevronDown, ChevronRight, Languages, PanelsTopLeft, ShieldCheck, SquarePen,
} from 'lucide-react'
import { language } from './contracts'
import { PageThumbnail } from './PageThumbnail'
import { Dialog } from './ui'
import { taskSiteName, type SiteAction, type WorkbenchSite, type WorkbenchView } from './workbench-view'
import studio from './studio.module.css'
import s from './workbench-home.module.css'

const localTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function stamp(value: string) {
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return ''
  const [date, clock] = localTime.format(time).split(' ')
  const today = Date.now()
  if (date === localTime.format(today).split(' ')[0]) return clock
  if (date === localTime.format(today - 86400000).split(' ')[0]) return '昨天 ' + clock
  return date + ' ' + clock
}

function SiteCover({ site, compact = false }: { site: WorkbenchSite; compact?: boolean }) {
  const [failed, setFailed] = useState(false)
  if (site.thumbnail || ((site.studio || site.overviewOnly) && site.published)) {
    if (compact && site.position?.draft && site.position.pageId !== site.thumbnail?.pageId) return null
    return <PageThumbnail key={site.thumbnail ? site.thumbnail.candidateId + site.thumbnail.expiresAt : site.id}
      site={site} className={s.cover} />
  }
  if (!site.cover || failed) return compact ? null : <div className={s.summary}>
    <b>{site.themeLabel}</b>
    {site.pageCount != null && <span>{site.pageCount} 个页面</span>}
    {site.productCount != null && <span>{site.productCount} 个产品</span>}
  </div>
  const image = <img alt={site.name + '网站封面'} src={site.cover} decoding="async"
    referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  return compact ? image : <figure className={s.cover}>{image}</figure>
}

function PersonalTasks({ view, sites, open, all }: {
  view: WorkbenchView; sites: WorkbenchSite[]; open: NonNullable<WorkbenchView['openTasks']>; all: () => void
}) {
  const [scope, setScope] = useState(view.taskSiteId ?? '')
  const selected = sites.find(site => site.id === scope)
  const { data } = view
  const scopeName = data.matched > view.query.size ? '本页网站' :
    data.matched < data.total ? '筛选结果' : '全部网站'
  const tasks = (selected ? [selected] : sites).flatMap(site => (site.news?.tasks ?? []).map(task => ({ site, task })))
    .sort((a,b) => (b.task.time ? Date.parse(b.task.time) : 0) - (a.task.time ? Date.parse(a.task.time) : 0))
  return <section className={s.tasks} aria-label="我的待办">
    <div className={s.title}>
      <h2>{data.total === 1 ? '我的待办' : '跨站待办'}</h2>
      <b className={s.number} aria-label={'共 ' + tasks.length + ' 条待办'}>{tasks.length}</b>
      {data.total === 1 ? <span className={s.muted}>本站</span> :
        <label className={s.muted + ' ' + s.taskScope}>
          {selected ? taskSiteName(selected, sites) : scopeName}<ChevronDown size={14} />
          <select aria-label="待办网站" value={selected?.id ?? ''} onChange={e => setScope(e.target.value)}>
            <option value="">{scopeName}</option>
            {sites.map(site => <option key={site.id} value={site.id}>{taskSiteName(site, sites)}</option>)}
          </select>
        </label>}
      <button type="button" className={s.action} onClick={selected ? () => open(selected) : all}>
        查看全部<ArrowRight size={17} />
      </button>
    </div>
    {tasks.slice(0,4).map(({ site,task }) => {
      const translating = task.kind === 'translate'
      const reviewing = task.kind === 'review'
      const Icon = translating ? Languages : reviewing ? ShieldCheck : SquarePen
      const action = translating ? '补齐翻译' : reviewing ? '去核对' : '去处理'
      const name = taskSiteName(site, sites)
      const title = (task.title || '未命名新闻') + ' · #' + task.id
      const status = (task.locale ? language(task.locale) + ' · ' : '') + task.label
      return <article className={s.line} key={site.id + '/' + task.id}>
        <span className={s.ico} data-task={translating ? 'translations' : reviewing ? 'edit' : 'posts'}><Icon size={17} /></span>
        <div className={s.taskInfo}>
          <h3>{title}</h3>
          <span>{name} · {status}</span>
          {task.time && <time dateTime={task.time}>{stamp(task.time)}</time>}
        </div>
        <button type="button" className={s.todo} onClick={() => open(site,task.id)}
          aria-label={[name,title,status,action].join(' · ')}>{action}<ChevronRight size={16} /></button>
      </article>
    })}
  </section>
}

function RecentWork({ view }: { view: WorkbenchView }) {
  const { data, records } = view
  const entries = data.sites.flatMap(site => site.position ? [{ site, position: site.position }] : [])
    .sort((a, b) => Date.parse(b.position.time) - Date.parse(a.position.time))
  if (!entries.length && !records) return null
  const scope = data.total === 1 ? '本站' : data.matched > view.query.size ? '本页网站' :
    data.matched < data.total ? '筛选结果' : '全部网站'
  return <section className={s.tasks}>
    <div className={s.title}>
      <h2>我的草稿和记录</h2>
      <span className={s.muted}>{scope}</span>
      {records && <button type="button" className={s.action} onClick={records}>查看全部<ArrowRight size={17} /></button>}
    </div>
    {!entries.length && <p>{scope}暂无个人编辑记录。</p>}
    {entries.map(({ site, position }) => {
      const main = view.primary(site)
      return <article className={s.line} key={site.id}>
        <span className={s.ico} data-task={position.draft ? 'edit' : 'posts'}><PanelsTopLeft size={17} /></span>
        <div className={s.details}>
          <h3>{position.title} · {language(position.locale)}{position.draft && '草稿'}</h3>
          <span>{taskSiteName(site, view.data.sites)}</span>
          <time dateTime={position.time}>{stamp(position.time)}</time>
        </div>
        {main?.key === 'resume' && <button type="button" className={s.todo} onClick={main.run}>{main.label}<ChevronRight size={15} /></button>}
      </article>
    })}
  </section>
}

function Release({ site, action, view }: { site: WorkbenchSite; action: SiteAction; view: WorkbenchView }) {
  const page = action.key === 'page' ? site.position : undefined
  const queue = action.key === 'releases'
  const name = site.shortName || site.name
  return <section className={s.release}>
    <div className={s.title}>
      <h2>发布核对</h2>
      <span className={s.muted}>{name}</span>
    </div>
    <div className={s.preview}>
      <SiteCover key={site.id + ':' + site.cover} site={site} compact />
      <div>
        <h3>{page?.title ?? site.name}</h3>
        <span>{page ? language(page.locale) + ' · 上次编辑 v' + page.revision : queue ? '本站变更单' : '首次发布'}</span>
      </div>
    </div>
    <div className={s.verify}>
      <Languages size={16} />{site.locales.map(language).join(' / ')}
      {page && <time dateTime={page.time}>上次编辑 {stamp(page.time)}</time>}
    </div>
    <div className={s.releaseEnd}>
      <span><ShieldCheck size={16} />{page ? '仅当前页面' : queue ? '仅当前网站' : '首次发布'}</span>
      <button type="button" className={s.primary} onClick={action.run}>{action.label}<ArrowRight size={17} /></button>
    </div>
  </section>
}

export function WorkbenchHome(view: WorkbenchView) {
  const { data, panels, openTasks } = view
  const [queues, setQueues] = useState(false)
  const current = data.sites[0]
  const publication = current && view.publication(current)
  const taskSites = !panels?.W03 ? data.sites.filter(site => site.studio && site.news?.tasks.length) : []
  const hasTasks = openTasks && taskSites.length > 0 && (!view.taskSiteId || taskSites.some(site => site.id === view.taskSiteId))
  const allTasks = () => taskSites.length === 1 ? openTasks?.(taskSites[0]) : setQueues(true)
  const personal = panels?.W03 ?? (hasTasks && openTasks && <PersonalTasks key={view.taskSiteId ?? ''}
    view={view} sites={taskSites} open={openTasks} all={allTasks} />)
  return <>
    <div className={s.home + ' ' + s.activity}>
            {panels?.W05}
            <div className={s.lower}>
              {personal || <RecentWork view={view} />}
              {publication && <Release site={current} action={publication} view={view} />}
            </div>
            {personal && <RecentWork view={view} />}
            {panels?.W06}{panels?.W07}
    </div>
    {queues && hasTasks && openTasks && <div className={studio.studio + ' ' + s.filters}>
      <Dialog title="跨站待办" close={() => setQueues(false)}>
        <ul className={studio.summaryRows}>{taskSites.map(site => <li key={site.id}>
          <div><strong>{taskSiteName(site, taskSites)}</strong><small>新闻待办 {site.news?.tasks.length}</small></div>
          <button type="button" onClick={() => openTasks(site)}>查看全部</button>
        </li>)}</ul>
      </Dialog>
    </div>}
  </>
}
