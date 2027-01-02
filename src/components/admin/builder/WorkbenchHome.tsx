'use client'

import React, { useState } from 'react'
import { language } from './contracts'
import { SymbolIcon } from '../AdminBrand'
import overview from './overview.module.css'
import { PageThumbnail } from './PageThumbnail'
import { Dialog } from './ui'
import { taskSiteName, type SiteAction, type WorkbenchSite, type WorkbenchView } from './workbench-view'
import studio from './studio.module.css'
import s from './workbench-home.module.css'

const localTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function stamp(value: string) {
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return ''
  const parts = Object.fromEntries(localTime.formatToParts(time).map(p => [p.type, p.value]))
  return parts.month + '-' + parts.day + ' ' + parts.hour + ':' + parts.minute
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
          {selected ? taskSiteName(selected, sites) : scopeName}<SymbolIcon name="expand_more" />
          <select aria-label="待办网站" value={selected?.id ?? ''} onChange={e => setScope(e.target.value)}>
            <option value="">{scopeName}</option>
            {sites.map(site => <option key={site.id} value={site.id}>{taskSiteName(site, sites)}</option>)}
          </select>
        </label>}
      <button type="button" className={s.action} onClick={selected ? () => open(selected) : all}>
        查看全部<SymbolIcon name="arrow_forward" />
      </button>
    </div>
    {tasks.slice(0,4).map(({ site,task }) => {
      const translating = task.kind === 'translate'
      const reviewing = task.kind === 'review'
      const icon = translating ? 'translate' : reviewing ? 'verified_user' : 'edit'
      const action = translating ? '补齐翻译' : reviewing ? '去核对' : '去处理'
      const name = taskSiteName(site, sites)
      const title = (task.title || '未命名新闻') + ' · #' + task.id
      const status = (task.locale ? language(task.locale) + ' · ' : '') + task.label
      return <article className={s.line} key={site.id + '/' + task.id}>
        <span className={s.ico} data-task={translating ? 'translations' : reviewing ? 'edit' : 'posts'}><SymbolIcon name={icon} /></span>
        <div className={s.taskInfo}>
          <h3>{title}</h3>
          <span>{name} · {status}</span>
          {task.time && <time dateTime={task.time}>{stamp(task.time)}</time>}
        </div>
        <button type="button" className={s.todo} onClick={() => open(site,task.id)}
          aria-label={[name,title,status,action].join(' · ')}>{action}<SymbolIcon name="chevron_right" /></button>
      </article>
    })}
  </section>
}

function RecentWork({ view }: { view: WorkbenchView }) {
  const { data, records } = view
  const entries = data.sites.flatMap(site => site.position ? [{ site, position: site.position }] : [])
    .sort((a, b) => Date.parse(b.position.time) - Date.parse(a.position.time))
  if (!entries.length && !records) return null
  return <section className={overview.records} aria-label="最近编辑记录">
    <div className={overview.recordHead}>
      <h2>最近编辑记录</h2>
      {records && <button type="button" onClick={records}>查看全部<SymbolIcon name="arrow_forward" /></button>}
    </div>
    {!entries.length && <p>当前列表暂无个人编辑记录。</p>}
    {entries.map(({ site, position }) => {
      const resume = view.resume?.(site)
      return <article key={site.id}>
        <span>{taskSiteName(site, data.sites)} · {position.title} (v{position.revision})</span>
        <time dateTime={position.time}>{stamp(position.time)}</time>
        {resume && <button type="button" onClick={resume.run}>继续编辑<SymbolIcon name="arrow_forward" /></button>}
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
      <SymbolIcon name="translate" />{site.locales.map(language).join(' / ')}
      {page && <time dateTime={page.time}>上次编辑 {stamp(page.time)}</time>}
    </div>
    <div className={s.releaseEnd}>
      <span><SymbolIcon name="verified_user" />{page ? '仅当前页面' : queue ? '仅当前网站' : '首次发布'}</span>
      <button type="button" className={s.todo} onClick={action.run}>{action.label}<SymbolIcon name="arrow_forward" /></button>
    </div>
  </section>
}

export function WorkbenchHome(view: WorkbenchView) {
  const { data, panels, openTasks } = view
  const [queues, setQueues] = useState(false)
  const current = data.sites[0]
  const publication = data.total === 1 && current && view.publication(current)
  const taskSites = !panels?.W03 ? data.sites.filter(site => site.studio && site.news?.tasks.length) : []
  const hasTasks = openTasks && taskSites.length > 0 && (!view.taskSiteId || taskSites.some(site => site.id === view.taskSiteId))
  const allTasks = () => taskSites.length === 1 ? openTasks?.(taskSites[0]) : setQueues(true)
  const personal = panels?.W03 ?? (hasTasks && openTasks && <PersonalTasks key={view.taskSiteId ?? ''}
    view={view} sites={taskSites} open={openTasks} all={allTasks} />)
  return <>
    <RecentWork view={view} />
    {(personal || publication || panels?.W05 || panels?.W06 || panels?.W07) &&
      <div className={s.home + ' ' + s.activity}>
        {panels?.W05}
        <div className={s.lower}>
          {personal}
          {publication && <Release site={current} action={publication} view={view} />}
        </div>
        {panels?.W06}{panels?.W07}
      </div>}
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
