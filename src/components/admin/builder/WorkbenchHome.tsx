'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowRight, ArrowUpRight, Building2, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown,
  Ellipsis, Eye, History, Inbox, Languages, LayoutGrid, List, ListChecks, ListFilter, Package, PanelsTopLeft,
  Plus, Search, Send, ShieldCheck, SlidersHorizontal, SquarePen, Star, Upload, X,
} from 'lucide-react'
import { language } from './contracts'
import { PageThumbnail } from './PageThumbnail'
import { Dialog } from './ui'
import { taskSiteName, type SiteAction, type WorkbenchQuery, type WorkbenchSite, type WorkbenchView } from './workbench-view'
import studio from './studio.module.css'
import s from './workbench-home.module.css'

const sorts = { updated: '最近更新', recent: '最近编辑', name: '网站名称' }
const tabs = ['全部', '已收藏', '有草稿']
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

function Filters({ view, close }: { view: WorkbenchView; close: () => void }) {
  const { query, data, update } = view
  const [enterprise, setEnterprise] = useState(query.enterprise)
  const [locale, setLocale] = useState(query.locale)
  const [state, setState] = useState(query.state)
  return <div className={studio.studio + ' ' + s.filters}>
    <Dialog title="筛选网站" close={close}>
      <form className={studio.stack} onSubmit={event => {
        event.preventDefault()
        update({ enterprise, locale, state })
        close()
      }}>
        {!!data.enterprises.length && <label>企业
          <select value={enterprise} onChange={event => setEnterprise(event.target.value)}>
            <option value="">全部企业</option>
            {data.enterprises.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>}
        <label>语言<select value={locale} onChange={event => setLocale(event.target.value as WorkbenchQuery['locale'])}>
          <option value="">全部语言</option><option value="zh">中文</option><option value="en">英文</option>
        </select></label>
        <label>公开状态<select value={state} onChange={event => setState(event.target.value as WorkbenchQuery['state'])}>
          <option value="">全部状态</option><option value="staging">筹备中</option>
          <option value="active">已开放</option><option value="paused">已暂停</option>
        </select></label>
        <div className={studio.row}>
          <button type="button" onClick={() => { view.reset(); close() }}>清除筛选</button>
          <button type="submit" className={studio.primary}>应用筛选</button>
        </div>
      </form>
    </Dialog>
  </div>
}

function Heading({ view, filter, single }: { view: WorkbenchView; filter: () => void; single?: WorkbenchSite }) {
  const { data, query, update, loading, error } = view
  const search = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const searchId = useId()
  const filtered = !!(query.enterprise || query.locale || query.state)
  const tools = !single && (data.total > 1 || filtered || !!query.search || query.favorite || query.draft)
  useEffect(() => {
    if (!tools) return
    function shortcut(event: KeyboardEvent) {
      if (event.key !== '/' || event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
          document.querySelector('dialog[open]') || (event.target instanceof Element &&
          event.target.closest('input,textarea,select,[contenteditable="true"]'))) return
      event.preventDefault()
      setExpanded(true)
      search.current?.focus()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [tools])
  useEffect(() => { if (expanded) search.current?.focus() }, [expanded])
  function collapse() {
    setExpanded(false)
    if (query.search) update({ search: '' })
    trigger.current?.focus()
  }
  const opened = expanded || !!query.search
  return <div className={s.heading}>
    <div className={s.key}>
      <h1>{single?.name ?? '我的网站'}</h1>
      {!single && !loading && !error && <b className={s.number} aria-label={'共 ' + data.total + ' 个网站'}>{data.total}</b>}
    </div>
    {tools && <>
      <nav className={s.tabs} aria-label="网站范围">
        {tabs.map((title, index) => <button type="button" key={title}
          aria-pressed={index === 1 ? query.favorite : index === 2 ? query.draft : !query.favorite && !query.draft}
          onClick={() => update({ favorite: index === 1, draft: index === 2 })}>{title}</button>)}
      </nav>
      <div className={s.search} data-open={opened} role="search">
        <Search size={17} />
        <input type="search" id={searchId} ref={search} value={query.search} placeholder="搜索网站名称或路径"
          maxLength={160} autoComplete="off"
          aria-label="搜索网站名称或路径" aria-keyshortcuts="/"
          onChange={event => update({ search: event.target.value })}
          onKeyDown={event => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
            event.preventDefault()
            collapse()
          }} />
        {!query.search && <kbd>/</kbd>}
        <button type="button" className={s.dismiss} onClick={collapse} aria-label="收起搜索"><X size={16} /></button>
      </div>
      <div className={s.tools}>
        <button type="button" className={s.find} aria-label="搜索网站" ref={trigger} aria-controls={searchId}
          aria-expanded={opened} onClick={() => opened ? collapse() : setExpanded(true)}><Search size={17} /></button>
        <button type="button" className={s.filter} aria-haspopup="dialog" aria-pressed={filtered}
          disabled={loading || !!error} onClick={filter}><SlidersHorizontal size={16} />筛选</button>
      </div>
      <label className={s.sort}>
        <ListFilter size={16} />{sorts[query.sort]}<ChevronDown size={14} />
        <select aria-label="网站排序" value={query.sort}
          onChange={event => update({ sort: event.target.value as WorkbenchQuery['sort'] })}>
          {Object.entries(sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <nav className={s.views} aria-label="网站视图">
        <button type="button" aria-label="卡片视图" aria-pressed onClick={view.home}><LayoutGrid size={17} /></button>
        <button type="button" aria-label="多站中心列表" aria-pressed={false} onClick={view.center}><List size={19} /></button>
      </nav>
    </>}
  </div>
}

const shortcuts = {
  posts: SquarePen, products: Package, images: Upload, edit: PanelsTopLeft,
}
function CommonTasks({ view, site, actions, mobile = false }: {
  view: WorkbenchView; site: WorkbenchSite; actions: SiteAction[]; mobile?: boolean
}) {
  const inbox = actions.find(item => item.key === 'inbox')
  const tasks = actions.filter(item => Object.hasOwn(shortcuts, item.key))
  if (!inbox && !tasks.length) return null
  const name = taskSiteName(site, view.data.sites)
  return <section className={s.fast} data-mobile={mobile} aria-label={name + '常用操作'}>
    <div className={s.scope}>
      <Building2 size={18} />
      {view.data.total > 1
        ? <button type="button" onClick={view.center} aria-label={'切换网站，当前为' + name}>
          <strong>{name}</strong><ChevronsUpDown size={15} />
        </button> : <strong>{name}</strong>}
      <span>常用操作</span>
    </div>
    {!!tasks.length && <div className={s.shortcuts}>
      {tasks.map(action => {
        const Icon = shortcuts[action.key as keyof typeof shortcuts]
        return <button type="button" key={action.key} onClick={action.run}>
          <span className={s.ico} data-task={action.key}><Icon size={19} strokeWidth={1.9} /></span>
          {action.label}
        </button>
      })}
    </div>}
    {inbox && <button type="button" className={s.mailbox} onClick={inbox.run}>
      <Inbox size={18} />{inbox.label}<ChevronRight size={15} />
    </button>}
  </section>
}

function SiteCover({ site, compact = false }: { site: WorkbenchSite; compact?: boolean }) {
  const [failed, setFailed] = useState(false)
  if (site.thumbnail || (site.studio && site.published)) {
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

function SiteCard({ site, view, current, actions }: {
  site: WorkbenchSite; view: WorkbenchView; current: boolean; actions: SiteAction[]
}) {
  const main = view.primary(site)
  const preview = view.preview(site)
  const position = current && main?.key === 'resume' ? site.position : undefined
  const time = stamp(position?.time || site.updatedAt)
  const name = site.shortName || site.name
  const drafts = site.readLocale ? site.hasDrafts : site.news?.drafts
  return <article className={s.sitecard} data-current={current} aria-label={site.name}>
    <div className={s.info}>
      <div className={s.identity}>
        <div className={s.name}>
          <h2><button type="button" onClick={() => view.more(site)} title={site.name} aria-haspopup="dialog">{name}</button></h2>
          {current && <b className={s.tag}>当前</b>}
          <button type="button" className={s.star} aria-pressed={site.favorite} disabled={view.favoriteBusy}
            aria-label={'收藏' + site.name} title={site.favorite ? '取消收藏' : '收藏'}
            onClick={() => view.toggleFavorite(site)}>
            <Star size={15} fill={site.favorite ? 'currentColor' : 'none'} />
          </button>
        </div>
        {site.slug && <div className={s.slug}>/sites/{site.slug}</div>}
      </div>
      {site.studio && drafts !== undefined && <span className={s.light} data-draft={drafts}>
        {drafts ? '有草稿' : '无新变更'}
      </span>}
      <button className={s.more} type="button" data-workbench-site={site.id} aria-label={site.name + '更多操作'} aria-haspopup="dialog"
        onClick={() => view.more(site)}><Ellipsis size={18} /></button>
    </div>
    <SiteCover key={site.cover} site={site} />
    <div className={s.links}>
      <div className={s.detail}>
        {position ? <div className={s.resume}><PanelsTopLeft size={15} />{position.title}</div>
          : <div className={s.lang}><Languages size={15} />
            {site.locales.map(locale => locale === 'en' ? 'EN' : '中文').join(' / ') || site.permissionLabel}
          </div>}
        {time && <span className={s.time}>{position
          ? language(position.locale) + (position.draft ? '草稿' : '') + ' · 上次编辑 ' + time
          : time + ' 更新'}</span>}
      </div>
      <div className={s.open}>
        {preview && preview.key !== main?.key && <button type="button" className={s.eye} onClick={preview.run}
          aria-label={preview.label + ' ' + site.name}><Eye size={17} /></button>}
        {main && <button type="button" className={s.enter} onClick={main.run}>
          {main.label}<ArrowUpRight size={16} strokeWidth={2} />
        </button>}
      </div>
    </div>
    {current && <CommonTasks view={view} site={site} actions={actions} mobile />}
  </article>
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
      {view.data.total > 1 ? <button type="button" className={s.muted} onClick={view.center}>
        {name}<ChevronDown size={14} /></button> : <span className={s.muted}>{name}</span>}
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

function Empty({ view }: { view: WorkbenchView }) {
  const { create, manage, directory, example, resumeCreation } = view
  return <section className={s.empty}>
    {create ? <>
      <h2>{resumeCreation ? '继续上次建站' : '还没有网站'}</h2>
      <p>{resumeCreation ? '上次建站尚未核实，请先查询原任务。' : '先建一个仅团队可见的草稿。没有图片和域名也可以开始。'}</p>
      <button type="button" className={s.primary} onClick={create}>{resumeCreation ? '继续上次建站' : '创建第一个网站'}</button>
      {example && <button type="button" className={s.action} onClick={example}>查看示例</button>}
    </> : <>
      <p>尚未分配可管理的网站，请联系平台管理员。</p>
      <a className={s.action} href="/admin?native=1#account-access">申请访问权限<ArrowRight size={17} /></a>
    </>}
    {view.platform ? <button type="button" className={s.action} onClick={view.platform}>平台管理</button> :
      manage && <button type="button" className={s.action} onClick={() => manage()}>企业与站点管理</button>}
    {directory && <button type="button" className={s.action} onClick={directory}>公开目录</button>}
  </section>
}

export function WorkbenchHome(view: WorkbenchView) {
  const { data, query, account, roleLabel, loading, error, home, center, records, create, panels, openTasks } = view
  const [filters, setFilters] = useState(false)
  const [queues, setQueues] = useState(false)
  const ready = !loading && !error
  const current = ready ? data.sites[0] : undefined
  const actions = current ? view.shortcuts(current) : []
  const publication = current ? view.publication(current) : undefined
  const inbox = current ? view.inbox(current) : undefined
  const single = data.total === 1 && !query.search && !query.enterprise && !query.state && !query.locale &&
    !query.favorite && !query.draft ? current : undefined
  const showCenter = data.total > 1 || !!(view.manage || view.platform || view.directory || create)
  const taskSites = ready && !panels?.W03 ? data.sites.filter(site => site.studio && site.news?.tasks.length) : []
  const hasTasks = openTasks && taskSites.length > 0 && (!view.taskSiteId || taskSites.some(site => site.id === view.taskSiteId))
  const allTasks = () => taskSites.length === 1 ? openTasks?.(taskSites[0]) : setQueues(true)
  const personal = panels?.W03 ?? (hasTasks && openTasks && <PersonalTasks key={view.taskSiteId ?? ''}
    view={view} sites={taskSites} open={openTasks} all={allTasks} />)
  const pages = Math.ceil(data.matched / query.size)
  return <>
    <div className={s.home}>
      <header className={s.top}>
        <button type="button" className={s.brand} onClick={home}>
          <img className={s.mark} src="/qianyu/B-lockup-light.svg" alt="千屿" /><strong>工作室</strong>
        </button>
        <nav aria-label="工作室导航">
          <button type="button" aria-current="page" onClick={home}>网站总览</button>
          {hasTasks ? <button type="button" onClick={allTasks}>{single ? '我的待办' : '跨站待办'}</button>
            : showCenter && <button type="button" onClick={center}>多站中心</button>}
          {inbox && <button type="button" onClick={inbox.run}>业务收件</button>}
          {publication && <button type="button" onClick={publication.run}>审核发布</button>}
          {records && <button type="button" className={s.recordLink} onClick={records}>操作记录</button>}
        </nav>
        <div className={s.profile}>
          {!!data.total && create && <button type="button" onClick={create}><Plus size={15} />
            {view.resumeCreation ? '继续上次建站' : '新建网站'}</button>}
          <button type="button" className={s.user} onClick={view.profile} aria-haspopup="dialog"
            aria-label={account + '，' + roleLabel + '，当前身份'}>
            <b className={s.avatar}>{Array.from(account.trim())[0]}</b>
            <span><strong>{account}</strong><small>{roleLabel}</small></span>
            <ChevronDown size={14} />
          </button>
        </div>
      </header>
      <div className={s.main}>
        <Heading view={view} filter={() => setFilters(true)} single={single} />
        {loading ? <p role="status" className={s.notice}>正在读取可管理的网站…</p> :
          error ? <div role="alert" className={s.notice}>{error}
            <button type="button" className={s.action} onClick={view.retry}>重试</button></div> :
          !data.total ? <Empty view={view} /> :
          !current ? <div className={s.empty} role="status">没有符合条件的网站
            <button type="button" className={s.action} onClick={view.reset}>清除筛选</button></div> : <>
            <div className={s.overview} data-single={!!single}>
              <section className={s.gallery} aria-label="网站卡片" data-single={!!single}>
                {data.sites.map(site => <SiteCard key={site.id} site={site} view={view}
                  current={current.id === site.id} actions={actions} />)}
              </section>
              {single && <CommonTasks view={view} site={current} actions={actions} />}
            </div>
            {pages > 1 && <nav className={s.pager} aria-label="网站分页">
              <span role="status">共 {data.matched} 站 · 第 {data.page} / {pages} 页</span>
              <button type="button" disabled={data.page <= 1} onClick={() => view.update({ page: data.page - 1 })}>
                <ChevronLeft size={16} />上一页</button>
              <button type="button" disabled={data.page >= pages} onClick={() => view.update({ page: data.page + 1 })}>
                下一页<ChevronRight size={16} /></button>
            </nav>}
            {!single && <CommonTasks view={view} site={current} actions={actions} />}
            {panels?.W05}
            <div className={s.lower}>
              {personal || <RecentWork view={view} />}
              {publication && <Release site={current} action={publication} view={view} />}
            </div>
            {personal && <RecentWork view={view} />}
            {panels?.W06}{panels?.W07}
          </>}
        {ready && view.receipts}
      </div>
      <footer className={s.footer}>
        <button type="button" aria-current="page" onClick={home}><LayoutGrid size={20} />网站</button>
        {hasTasks ? <button type="button" onClick={allTasks}><ListChecks size={20} />待办</button>
          : showCenter && <button type="button" onClick={center}><Building2 size={20} />找网站</button>}
        {inbox && <button type="button" onClick={inbox.run}><Inbox size={20} />收件</button>}
        {publication && <button type="button" onClick={publication.run}><Send size={20} />发布</button>}
        {records && <button type="button" onClick={records}><History size={20} />记录</button>}
      </footer>
    </div>
    {filters && ready && <Filters view={view} close={() => setFilters(false)} />}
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
