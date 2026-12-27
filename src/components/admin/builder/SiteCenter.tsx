'use client'

import React, { useId, useRef, useState } from 'react'
import {
  ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, Building2, ChevronDown, ChevronLeft, ChevronRight,
  Ellipsis, ExternalLink, Eye, FilePenLine, Languages, LayoutGrid, List, Menu, Plus, Search, SlidersHorizontal, Star,
} from 'lucide-react'
import { language } from './contracts'
import { PageThumbnail } from './PageThumbnail'
import { enterpriseLabel } from './starter'
import type { WorkbenchQuery, WorkbenchSite, WorkbenchView } from './workbench-view'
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

function Header({ account, roleLabel, home, profile, manage, platform, records }: WorkbenchView) {
  const openPlatform = platform ?? (manage && (() => manage()))
  return <header className={s.header}>
    <button type="button" className={s.brand} onClick={home} aria-label="千屿工作室，返回工作台">
      <img src="/qianyu/B-lockup-light.svg" alt="千屿" /><strong>工作室</strong>
    </button>
    <nav className={s.nav} aria-label="工作室导航">
      <button type="button" onClick={home} aria-current="location">网站总览</button>
      {openPlatform && <button type="button" onClick={openPlatform}>平台管理</button>}
    </nav>
    <div className={s.profile}>
      <button type="button" className={s.user} onClick={profile} aria-label={account + '，' + roleLabel + '，账号菜单'}>
        <b className={s.avatar}>{Array.from(account.trim())[0]}</b>
        <span><strong>{account}</strong><small>{roleLabel}</small></span>
        <ChevronDown size={14} />
      </button>
      <details className={s.mobileMenu}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.currentTarget.open = false
            e.currentTarget.querySelector('summary')?.focus()
          }
        }}>
        <summary aria-label="工作室导航"><Menu size={20} /></summary>
        <nav aria-label="工作室导航">
          <button type="button" onClick={home}>返回工作台</button>
          {records && <button type="button" onClick={records}>我的草稿和记录</button>}
          {openPlatform && <button type="button" onClick={openPlatform}>平台管理</button>}
          {manage && <button type="button" onClick={() => manage(true)}>新增企业</button>}
        </nav>
      </details>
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
  const preview = view.preview(site)
  const paused = site.state === 'paused'
  const visible = site.state === 'active' && site.published
  const name = site.shortName?.trim() || site.name
  const owner = site.enterpriseName || (name !== site.name ? site.name : '')
  const status = paused ? '已暂停' : visible ? '已开放' : '筹备中'
  const description = paused ? '暂停访问' : visible ? (site.listed ? '已加入目录' : '未加入目录') : '尚未公开'
  return <article className={s.grid + ' ' + s.item} aria-label={name}>
    <div className={s.site}>
      {site.thumbnail || site.studio && site.published
        ? <PageThumbnail site={site} key={site.thumbnail ? site.thumbnail.candidateId + site.thumbnail.expiresAt : site.id} />
        : site.cover && site.cover !== missingCover && <figure>
        <img key={site.cover} src={site.cover} loading="lazy" alt="" onError={() => setMissingCover(site.cover)} />
      </figure>}
      <div className={s.identity}>
        <div className={s.title}>
          <h3 title={site.name}>{name}</h3>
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
      <div className={s.sub}>{description}</div>
    </div>
    <div className={s.saved}>
      <b>{site.revision !== undefined && 'v' + site.revision}
        {site.hasDrafts ? <span className={s.amber}>有草稿</span> : site.published && <span>已发布</span>}
      </b>
      <SavedTime value={site.updatedAt} />
    </div>
    <div className={s.actions}>
      {preview && <button type="button" className={s.eye} onClick={preview.run} aria-label={preview.label + '，' + name}
        title={preview.label}><Eye size={17} /></button>}
      {primary && <button type="button" className={s.open} onClick={primary.run}>
        {primary.label}<ArrowUpRight size={15} />
      </button>}
    </div>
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

export function SiteCenter(props: WorkbenchView) {
  const { create, manage, directory, data, loading, error, home, reset, retry, resumeCreation } = props
  const [cards, setCards] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const ready = !loading && !error
  function goTo(page: number) {
    panel.current?.focus({ preventScroll: true })
    panel.current?.scrollIntoView({ block: 'start', inline: 'nearest' })
    props.update({ page })
  }
  return <section className={s.center} aria-label="多站中心">
    <div className={s.screen}>
      <Header {...props} />
      <div className={s.main}>
        <div className={s.heading}>
          <div>
            <div className={s.crumb}><button type="button" onClick={home}>工作台<ChevronRight size={16} /></button>网站管理</div>
            <h1>多站中心</h1>
          </div>
          <div className={s.operations}>
            {manage && <button type="button" className={s.button + ' ' + s.enterprise} onClick={() => manage(true)}>
              <Building2 size={17} />新增企业</button>}
            {create && <button type="button" className={s.button + ' ' + s.primary} onClick={create}>
              {!resumeCreation && <Plus size={17} />}{resumeCreation ? '继续上次建站' : '新建网站'}</button>}
            {!create && !manage && <button type="button" className={s.button} onClick={home}><ArrowLeft size={17} />返回</button>}
          </div>
        </div>
        {props.receipts}
        <section className={s.panel} aria-label="管理列表" ref={panel} tabIndex={-1}>
          <div className={s.top}>
            <div className={s.tabs}>
              <b>管理列表{ready && <span>{data.total}</span>}</b>
              {directory && <button type="button" onClick={directory}>公开目录预览<ExternalLink size={14} /></button>}
            </div>
            <div className={s.total}>
              {ready && <span>{manage ? data.enterprises.length + ' 家企业　·　' + data.total + ' 个网站' : '仅本人可管理 · ' + data.total + ' 站'}</span>}
              <div className={s.view} role="group" aria-label="切换视图">
                <button type="button" aria-label="网格视图" aria-pressed={cards} onClick={() => setCards(true)}><LayoutGrid size={17} /></button>
                <button type="button" aria-label="列表视图" aria-pressed={!cards} onClick={() => setCards(false)}><List size={18} /></button>
              </div>
            </div>
          </div>
          <Filters view={props} cards={cards} />
          {!cards && <div className={s.grid + ' ' + s.labels}>
            <span>网站与企业</span><span>语言与权限</span><span>公开访问</span><Order {...props} /><span>操作</span>
          </div>}
          {loading ? <div role="status" className={s.message}>正在核对访问范围…</div> :
            error ? <div role="alert" className={s.message}>{error}<button type="button" className={s.button} onClick={retry}>重试</button></div> :
              !data.total ? <div role="status" className={s.message}>{create ? '还没有可管理的网站。' : <>
                尚未分配可管理的网站，请联系平台管理员。
                <a href="/admin?native=1#account-access">查看申请办法</a>
              </>}</div> :
                !data.matched ? <div role="status" className={s.message}>没有匹配的网站
                  <button type="button" className={s.button} onClick={reset}>清除筛选</button>
                </div> : <>
                  <div className={s.entries} data-cards={cards}>
                    {data.sites.map(site => <div className={s.entry} key={site.id}><SiteItem site={site} view={props} /></div>)}
                  </div>
                  <Pagination data={data} query={props.query} goTo={goTo} />
                </>}
        </section>
      </div>
    </div>
  </section>
}
