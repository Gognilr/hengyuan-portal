'use client'

import React, { useId, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, ArrowUpRight, Building2, ChevronDown, ChevronLeft, ChevronRight,
  Ellipsis, ExternalLink, Eye, FilePenLine, Languages, LayoutGrid, List, Plus, Search, ShieldCheck, SlidersHorizontal, Star,
} from 'lucide-react'
import { language } from './contracts'
import { PageThumbnail } from './PageThumbnail'
import { enterpriseLabel } from './starter'
import type { WorkbenchQuery, WorkbenchSite, WorkbenchView } from './workbench-view'
import { WorkbenchHome } from './WorkbenchHome'
import { ContentCard } from './ContentDesk'
import s from './site-center.module.css'

const timeZone = 'Asia/Shanghai'
const date = new Intl.DateTimeFormat('zh-CN', { timeZone, dateStyle: 'short' })
const clock = new Intl.DateTimeFormat('zh-CN', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const weekday = new Intl.DateTimeFormat('zh-CN', { timeZone, weekday: 'short' })

function SavedTime({ value }: { value: string }) {
  const saved = Date.parse(value)
  if (!Number.isFinite(saved)) return null
  const now = Date.now()
  const day = date.format(saved)
  const time = clock.format(saved)
  const label = day === date.format(now) ? time
    : day === date.format(now - 86400000) ? '昨天 ' + time
    : saved < now && now - saved < 6 * 86400000 ? weekday.format(saved) + ' ' + time : day
  return <time className={s.sub} dateTime={value} title={day + ' ' + time}>{label}</time>
}

function Header({ account, roleLabel, home, profile, platform, active }: WorkbenchView & { active?: boolean }) {
  return <header className={s.header + ' ' + s.concise}>
    <button type="button" className={s.brand} onClick={home} aria-label="千屿工作室，返回工作台">
      <img src="/qianyu/B-lockup-dark.svg" alt="千屿" /><strong>工作室</strong>
    </button>
    <nav className={s.nav} aria-label="工作室导航">
      <button type="button" onClick={home} aria-current={active ? undefined : 'page'}>网站</button>
      {platform && <button type="button" onClick={platform} aria-current={active ? 'page' : undefined}>平台设置</button>}
    </nav>
    <div className={s.profile}>
      <button type="button" className={s.user} onClick={profile} aria-label={account + '，' + roleLabel + '，账号菜单'}>
        <b className={s.avatar}>{Array.from(account.trim())[0]}</b>
        <span><strong>{account}</strong><small>{roleLabel}</small></span>
        <ChevronDown size={14} />
      </button>

    </div>
  </header>
}

const orders = { updated: '最近保存', recent: '最近编辑', name: '网站名称' }
function Order({ query, update }: Pick<WorkbenchView, 'query' | 'update'>) {
  return <label className={s.order}>
    {orders[query.sort]}{query.sort === 'name' ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
    <select aria-label="网站排序" value={query.sort} onChange={e => update({ sort: e.target.value as WorkbenchQuery['sort'] })}>
      {Object.entries(orders).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
  </label>
}

function Filters({ view, cards }: { view: WorkbenchView; cards: boolean }) {
  const { query, update, reset, data, error } = view
  const [open, setOpen] = useState(false)
  const id = useId()
  const selected = !!(query.enterprise || query.locale || query.state || query.draft || query.favorite)
  const enterprises = error || view.loading ? [] : data.enterprises
  return <div className={s.tools} role="search" aria-label="筛选网站">
    <div className={s.find}>
      <Search size={17} />
      <input aria-label="搜索网站、企业或路径" type="search" placeholder="搜索网站、企业或路径" maxLength={160}
        value={query.search} autoComplete="off" onChange={e => update({ search: e.target.value })} />
      <button type="button" title="只看有草稿" aria-label="只看有草稿" aria-pressed={query.draft}
        className={s.tabletDraft} onClick={() => update({ draft: !query.draft })}><FilePenLine size={16} /></button>
      <button type="button" title="只看收藏" aria-label="只看收藏" aria-pressed={query.favorite}
        onClick={() => update({ favorite: !query.favorite })}><Star size={16} fill={query.favorite ? 'currentColor' : 'none'} /></button>
    </div>
    <button type="button" className={s.button + ' ' + s.filterToggle} aria-expanded={open} aria-controls={id}
      data-active={selected} onClick={() => setOpen(!open)}><SlidersHorizontal size={17} />筛选</button>
    <div className={s.options} data-open={open} id={id}>
      <div className={s.selectors}>
        {(!!enterprises.length || !!query.enterprise) && <label className={s.select}>
          <Building2 size={16} />
          <select aria-label="所属企业" value={query.enterprise} onChange={e => update({ enterprise: e.target.value })}>
            <option value="">全部企业</option>
            {enterprises.map(item => <option key={item.id} value={item.id}>{enterpriseLabel(item)}</option>)}
          </select><ChevronDown size={14} />
        </label>}
        <label className={s.select}><Languages size={16} />
          <select aria-label="筛选语言" value={query.locale} onChange={e => update({ locale: e.target.value as WorkbenchQuery['locale'] })}>
            <option value="">全部语言</option><option value="zh">中文</option><option value="en">英文</option>
          </select><ChevronDown size={14} />
        </label>
        <label className={s.select}>
          <select aria-label="访问状态" value={query.state} onChange={e => update({ state: e.target.value as WorkbenchQuery['state'] })}>
            <option value="">所有访问状态</option><option value="active">已开放</option>
            <option value="staging">筹备中</option><option value="paused">已暂停</option>
          </select><ChevronDown size={14} />
        </label>
      </div>
      <label className={s.check}>
        <input type="checkbox" checked={query.draft} onChange={e => update({ draft: e.target.checked })} />只看有草稿
      </label>
      <label className={s.check + ' ' + s.phoneFavorite}>
        <input type="checkbox" checked={query.favorite} onChange={e => update({ favorite: e.target.checked })} />只看收藏
      </label>
      <div className={s.extraSort} data-cards={cards}><Order {...view} /></div>
      {(selected || query.search) && (!!data.matched || error) && <button type="button" className={s.reset} onClick={reset}>清除筛选</button>}
    </div>
  </div>
}

function SiteItem({ site, view }: { site: WorkbenchSite; view: WorkbenchView }) {
  const [missingCover, setMissingCover] = useState<string>()
  const primary = view.primary(site)
  const content = view.content(site)
  const preview = view.preview(site)
  const manage = site.management?.read && view.manage
  const paused = site.state === 'paused'
  const visible = site.state === 'active' && site.published
  const name = site.shortName?.trim() || site.name
  const owner = site.enterpriseName || (name !== site.name ? site.name : '')
  const status = paused ? '已暂停' : visible ? '已开放' : '筹备中'
  const description = paused ? '暂停访问' : visible ? (site.listed ? '已加入目录' : '未加入目录') : '尚未公开'
  return <article className={s.grid + ' ' + s.item} aria-label={name}>
    <div className={s.site}>
      {site.thumbnail || (site.studio || site.overviewOnly) && site.published
        ? <PageThumbnail site={site} key={site.thumbnail ? site.thumbnail.candidateId + site.thumbnail.expiresAt : site.id} />
        : site.cover && site.cover !== missingCover && <figure>
        <img key={site.cover} src={site.cover} loading="lazy" alt="" onError={() => setMissingCover(site.cover)} />
      </figure>}
      <div className={s.identity}>
        <div className={s.title}>
          <h3 title={site.name}>{visible && site.slug ? <a className={s.siteLink} href={'/sites/' + encodeURIComponent(site.slug)}
            target="_blank" rel="noopener noreferrer">{name}<ArrowUpRight size={14}/></a> : name}</h3>
          {site.favorite && <button type="button" aria-label={'取消收藏' + name} title="取消收藏"
            disabled={view.favoriteBusy} onClick={() => view.toggleFavorite(site)}><Star size={15} fill="currentColor" /></button>}
        </div>
        {owner && <div className={s.sub}>{owner}</div>}
        {site.slug && <div className={s.path} title={site.themeLabel}>/sites/{site.slug}</div>}
      </div>
    </div>
    <div className={s.lang}>
      {!!site.locales.length && <b>{site.locales.map(language).join(' / ')}</b>}
      {site.permissionLabel && <div className={s.sub}>{site.permissionLabel}</div>}
    </div>
    <div className={s.state}>
      <b data-state={visible ? 'active' : paused ? 'paused' : 'staging'}>{status}</b>
      {manage ? <button type="button" className={s.cert} onClick={() => manage(site, 2)}><ShieldCheck size={15}/> SSL 证书</button> :
        <div className={s.sub}>{description}</div>}
    </div>
    <div className={s.saved}>
      <b>{site.revision !== undefined && 'v' + site.revision}
        {site.hasDrafts ? <span className={s.amber}>有草稿</span> : site.published && <span>已发布</span>}
      </b>
      <SavedTime value={site.updatedAt} />
    </div>
    <div className={s.actions}>
      {preview && preview.key !== "visit" && preview.key !== primary?.key && <button type="button" className={s.eye} onClick={preview.run} aria-label={preview.label + '，' + name}
        title={preview.label}><Eye size={17} /></button>}
      {content ? <button type="button" className={s.open} onClick={content.run}>管理内容<ChevronRight size={15}/></button> :
        manage ? <button type="button" className={s.open} onClick={() => manage(site)}>管理网站<ChevronRight size={15}/></button> :
        primary && <button type="button" className={s.open} onClick={primary.run}>
        {primary.label}<ArrowUpRight size={15} />
      </button>}
    </div>
    {(() => {
      const actions = view.shortcuts(site).filter(action => manage || primary?.key !== action.key)
      const publish = view.publication(site)
      if (!site.management?.superAdmin && publish && (manage || publish.key !== primary?.key)) actions.push(publish)
      return actions.length > 0 && <div className={s.quick} aria-label="常用操作">{actions.map(action =>
        <button key={action.key} type="button" onClick={action.run}>{action.label}</button>)}</div>
    })()}
    <button type="button" className={s.more} data-workbench-site={site.id} onClick={() => view.more(site)}
      aria-label={name + '，更多操作'} aria-haspopup="dialog"><Ellipsis size={18} /></button>
  </article>
}

function Pagination({ data, query, goTo }: Pick<WorkbenchView, 'data' | 'query'> & { goTo: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(data.matched / query.size))
  const start = (data.page - 1) * query.size
  return <footer className={s.footer}>
    <span role="status">{pages > 1 ? (start + 1) + '–' + (start + data.sites.length) + ' / ' + data.matched : '共 ' + data.matched + ' 个网站'}</span>
    <nav aria-label="网站分页">
      <button type="button" aria-label="上一页" disabled={data.page <= 1}
        onClick={() => goTo(data.page - 1)}><ChevronLeft size={16} /></button>
      <b aria-current="page" title={'第 ' + data.page + ' 页，共 ' + pages + ' 页'}>{data.page}
        {pages > 1 && <select aria-label="跳至页码" value={data.page} onChange={e => goTo(Number(e.target.value))}>
          {Array.from({ length: pages }, (_, index) => <option key={index} value={index + 1}>第 {index + 1} 页</option>)}
        </select>}
      </b>
      <button type="button" aria-label="下一页" disabled={data.page >= pages}
        onClick={() => goTo(data.page + 1)}><ChevronRight size={16} /></button>
    </nav>
  </footer>
}

export function SiteFrame({ view, active, children }: {
  view: WorkbenchView; active?: boolean; children: React.ReactNode
}) {
  return <section className={s.center} aria-label={active ? '平台设置' : '网站'}>
    <div className={s.screen}>
      <Header {...view} active={active} />
      <div className={s.main}>{children}</div>
    </div>
  </section>
}

export function SiteCenter(props: WorkbenchView) {
  const { create, directory, data, loading, error, reset, retry, resumeCreation } = props
  const cards = props.query.size === 3
  const panel = useRef<HTMLElement>(null)
  const ready = !loading && !error
  function goTo(page: number) {
    panel.current?.focus({ preventScroll: true })
    panel.current?.scrollIntoView({ block: 'start', inline: 'nearest' })
    props.update({ page })
  }
  return <SiteFrame view={props}>
        <div className={s.heading}>
          <div className={s.lead}>
            <p>恒源多站门户总控台</p>
            <h1>网站内容管理 {ready && <span className={s.count}>{data.matched}</span>}</h1>
          </div>
          <div className={s.operations}>
            {directory && <button type="button" onClick={directory}>公开目录<ExternalLink size={14} /></button>}
            <div className={s.view} role="group" aria-label="切换视图">
              <button type="button" aria-label="多站中心列表" aria-pressed={!cards} onClick={props.center}><List size={18} /></button>
              <button type="button" aria-label="卡片视图" aria-pressed={cards} onClick={props.cards}><LayoutGrid size={17} /></button>
            </div>
            {create && <button type="button" className={s.button + ' ' + s.primary} onClick={create}>
              {!resumeCreation && <Plus size={17} />}{resumeCreation ? '继续上次建站' : '新建网站'}</button>}
          </div>
        </div>
        {props.receipts}
        <section className={s.panel} aria-label={cards ? '网站卡片' : '多站中心'} ref={panel} tabIndex={-1}>
          <Filters view={props} cards={cards} />
          {!cards && <div className={s.grid + ' ' + s.labels}>
            <span>网站与企业</span><span>语言与权限</span><span>公开访问</span><Order {...props} /><span>操作</span>
          </div>}
          {loading ? <div role="status" className={s.message}>正在核对访问范围…</div> :
            error ? <div role="alert" className={s.message}>{error}<button type="button" className={s.button} onClick={retry}>重试</button></div> :
              !data.total ? <div role="status" className={s.message}>{create ? <>
                <strong>还没有网站</strong>
                <button type="button" className={s.button} onClick={create}>{resumeCreation ? '继续上次建站' : '创建第一个网站'}</button>
                {props.example && <button type="button" onClick={props.example}>查看示例</button>}
              </> : <>
                尚未分配可管理的网站，请联系平台管理员。
                <a href="/admin?native=1#account-access">查看申请办法</a>
              </>}</div> :
                !data.matched ? <div role="status" className={s.message}>没有匹配的网站
                  <button type="button" className={s.button} onClick={reset}>清除筛选</button>
                </div> : <>
                  <div className={s.entries} data-cards={cards}>
                    {data.sites.map(site => {
                      const content = props.content(site)
                      const quick = props.query.search || (!content && !site.management?.read)
                        ? props.primary(site) : props.preview(site)
                      return <div className={s.entry} key={site.id}>{cards ?
                        <ContentCard site={site} dashboard={!!content}
                          open={content?.run ?? (site.management?.read && props.manage ? () => props.manage?.(site) : undefined)}
                          quick={quick} more={() => props.more(site)} /> :
                        <SiteItem site={site} view={props} />}</div>
                    })}
                  </div>
                  <Pagination data={data} query={props.query} goTo={goTo} />
                </>}
        </section>
        {ready && !!data.sites.length && <WorkbenchHome {...props} />}
  </SiteFrame>
}
