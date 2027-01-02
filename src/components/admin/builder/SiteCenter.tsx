'use client'

import React, { useRef } from 'react'
import { AdminLogo, SymbolIcon } from '../AdminBrand'
import { language } from './contracts'
import { enterpriseLabel } from './starter'
import type { WorkbenchQuery, WorkbenchSite, WorkbenchView } from './workbench-view'
import { WorkbenchHome } from './WorkbenchHome'
import s from './overview.module.css'

export function Header({ view, active }: { view: WorkbenchView; active?: boolean | 'editions' }) {
  const { account, roleLabel, home, profile, directory, platform, people, editions } = view
  return <header className={s.header}>
    <button type="button" className={s.brand} onClick={home} aria-label="千屿工作室，返回多站总览">
      <AdminLogo /><strong>多站管理平台</strong>
    </button>
    <nav className={s.nav} aria-label="工作室导航">
      <button type="button" onClick={home} aria-current={active ? undefined : 'page'}>多站总览</button>
      {editions && <button type="button" onClick={editions} aria-current={active === 'editions' ? 'page' : undefined}>模板与版本</button>}
      {people && <button type="button" onClick={people} aria-current={active && view.peopleActive ? 'page' : undefined}>人员与权限</button>}
      {platform && <button type="button" onClick={platform} aria-current={active === true && !view.peopleActive ? 'page' : undefined}>平台运维</button>}
    </nav>
    <div className={s.profile}>
      {directory && <button type="button" onClick={directory} className={s.button} aria-label="公开目录">
        <SymbolIcon name="link" /><span>公开目录</span>
      </button>}
      <button type="button" className={s.user} onClick={profile} aria-label={account + '，' + roleLabel + '，账号菜单'}>
        <span className={s.avatar}>{Array.from(account.trim().split('@')[0]).slice(0, 2).join('').toUpperCase()}</span>
        <span>{roleLabel || account}</span><SymbolIcon name="arrow_drop_down" />
      </button>
    </div>
  </header>
}

function Filters({ view }: { view: WorkbenchView }) {
  const { query, update, data } = view
  return <div className={s.filters} role="search" aria-label="筛选网站">
    <label className={s.search}>
      <SymbolIcon name="search" />
      <input aria-label="搜索网站、企业或路径" type="search" placeholder="搜索站点名称、归属企业或路径"
        maxLength={160} autoComplete="off" value={query.search} onChange={e => update({ search: e.target.value })} />
    </label>
    <label className={s.select}>
      <select aria-label="归属企业" value={query.enterprise} onChange={e => update({ enterprise: e.target.value })}>
        <option value="">全部企业</option>
        {data.enterprises.map(item => <option key={item.id} value={item.id}>{enterpriseLabel(item)}</option>)}
      </select><SymbolIcon name="expand_more" />
    </label>
    <label className={s.select}>
      <select aria-label="筛选语言" value={query.locale} onChange={e => update({ locale: e.target.value as WorkbenchQuery['locale'] })}>
        <option value="">全部语言</option><option value="zh">中文</option><option value="en">英文</option>
      </select><SymbolIcon name="expand_more" />
    </label>
    <label className={s.select}>
      <select aria-label="访问状态" value={query.state} onChange={e => update({ state: e.target.value as WorkbenchQuery['state'] })}>
        <option value="">全部状态</option><option value="active">已开放</option>
        <option value="staging">筹备中</option><option value="paused">已暂停</option>
      </select><SymbolIcon name="expand_more" />
    </label>
    <label className={s.check}>
      <input type="checkbox" checked={query.draft} onChange={e => update({ draft: e.target.checked })} />仅看有草稿
    </label>
    <label className={s.check}>
      <input type="checkbox" checked={query.favorite} onChange={e => update({ favorite: e.target.checked })} />仅看收藏
    </label>
    <label className={s.select + ' ' + s.sort}>
      <select aria-label="网站排序" value={query.sort} onChange={e => update({ sort: e.target.value as WorkbenchQuery['sort'] })}>
        <option value="updated">排序：最近保存</option><option value="recent">排序：最近编辑</option>
        <option value="name">排序：网站名称</option>
      </select><SymbolIcon name="expand_more" />
    </label>
  </div>
}

function SiteItem({ site, view }: { site: WorkbenchSite; view: WorkbenchView }) {
  const content = view.content(site)
  const primary = view.primary(site)
  const preview = view.preview(site)
  const entry = content ?? (primary?.key !== 'visit' ? primary : undefined)
  const open = site.state === 'active' && site.published
  const name = site.shortName?.trim() || site.name
  const status = site.state === 'paused' ? '已暂停' : open ? '已开放' : '筹备中'
  const revision = [site.revision !== undefined && 'v' + site.revision,
    site.hasDrafts ? '有草稿' : site.published && '已发布'].filter(Boolean).join(' · ')
  return <article className={s.grid + ' ' + s.item} aria-label={name}>
    <div className={s.identity}>
      <div className={s.title}>
        <h3 title={site.name}>{open && site.slug ? <a href={'/sites/' + encodeURIComponent(site.slug)}
          target="_blank" rel="noopener noreferrer">{name}</a> : name}</h3>
        <span className={s.star}>
          {!site.overviewOnly && <button type="button" aria-pressed={site.favorite} aria-label={(site.favorite ? '取消收藏' : '收藏') + name}
            disabled={view.favoriteBusy} onClick={() => view.toggleFavorite(site)}>
            <SymbolIcon name="star" filled={site.favorite} />
          </button>}
        </span>
      </div>
      {site.slug && <div className={s.path}>/sites/{site.slug}</div>}
    </div>
    <div className={s.owner}>{site.enterpriseName || '—'}</div>
    <div className={s.lang}>
      <span>{site.locales.map(language).join(' / ') || '—'}</span>
      <small>{site.themeLabel}</small>
    </div>
    <div><span className={s.state} data-tone={open ? 'verified' : 'neutral'}>{status}</span></div>
    <div>{revision ? <span className={s.badge} data-draft={site.hasDrafts}>{revision}</span> : '—'}</div>
    <div className={s.actions}>
      {preview && preview.key !== entry?.key && <button type="button" className={s.button} onClick={preview.run}
        aria-label={preview.label + '，' + name} title={preview.label}><SymbolIcon name="visibility" /></button>}
      {entry && <button type="button" className={s.button} onClick={entry.run}>
        {content || entry.key === 'resume' ? '进入工作室' : entry.label}
      </button>}
      <button type="button" className={s.button} data-workbench-site={site.id}
        onClick={() => view.more(site)} aria-label={name + '，更多操作'} aria-haspopup="dialog">
        <SymbolIcon name="more_horiz" />
      </button>
    </div>
  </article>
}

export function SiteFrame({ view, active, children }: {
  view: WorkbenchView; active?: boolean; children: React.ReactNode
}) {
  return <section className={s.center} aria-label={active ? '平台设置' : '网站'}>
    <Header view={view} active={active} />
    <div className={s.main}>{children}</div>
  </section>
}

export function SiteCenter(props: WorkbenchView) {
  const { create, data, loading, error, reset, retry, resumeCreation, query } = props
  const cards = query.size === 3
  const panel = useRef<HTMLElement>(null)
  const ready = !loading && !error
  const pages = Math.ceil(data.matched / query.size)
  const filtered = query.search || query.enterprise || query.locale || query.state || query.favorite || query.draft
  function goTo(page: number) {
    panel.current?.focus({ preventScroll: true })
    panel.current?.scrollIntoView({ block: 'start', inline: 'nearest' })
    props.update({ page })
  }
  return <SiteFrame view={props}>
    <div className={s.heading}>
      <h1>多站总览</h1>
      {ready && <span className={s.count} role="status">{data.matched} 个站点</span>}
      {filtered && <button type="button" className={s.reset} onClick={reset}>清除筛选</button>}
      <div className={s.view} role="group" aria-label="切换视图">
        <button type="button" aria-label="列表视图" aria-pressed={!cards} onClick={props.center}><SymbolIcon name="format_list_bulleted" /></button>
        <button type="button" aria-label="网格视图" aria-pressed={cards} onClick={props.cards}><SymbolIcon name="grid_view" /></button>
      </div>
      {create && <button type="button" className={s.button + ' ' + s.primary} onClick={create}>
        {!resumeCreation && <SymbolIcon name="add" />}{resumeCreation ? '继续上次建站' : '新建网站'}
      </button>}
    </div>
    {props.receipts}
    <section className={s.panel} aria-label="多站中心" ref={panel} tabIndex={-1} aria-busy={loading}>
      <Filters view={props} />
      {!cards && <div className={s.grid + ' ' + s.labels}>
        <span>站点名称与路径</span><span>归属企业</span><span>语言与主题</span>
        <span>访问状态</span><span>修订与草稿</span><span>操作</span>
      </div>}
      {loading ? <div role="status" className={s.message}>正在核对访问范围…</div> :
        error ? <div role="alert" className={s.message}>{error}<button type="button" className={s.button} onClick={retry}>重试</button></div> :
          !data.total ? <div role="status" className={s.message}>{create ? <>
            <strong>还没有网站</strong>
            <button type="button" className={s.button} onClick={create}>{resumeCreation ? '继续上次建站' : '创建第一个网站'}</button>
            {props.example && <button type="button" onClick={props.example}>查看示例</button>}
          </> : <>
            尚未分配可管理的网站，请联系平台管理员。
            <a href="/admin?people=1">查看申请办法</a>
          </>}</div> :
            !data.matched ? <div role="status" className={s.message}>没有匹配的网站</div> : <>
              <div className={s.entries} data-cards={cards}>
                {data.sites.map(site => <SiteItem key={site.id} site={site} view={props} />)}
              </div>
              {pages > 1 && <nav className={s.footer} aria-label="网站分页">
                <button type="button" className={s.button} aria-label="上一页" disabled={data.page <= 1}
                  onClick={() => goTo(data.page - 1)}><SymbolIcon name="chevron_left" /></button>
                <select aria-label="跳至页码" value={data.page} onChange={e => goTo(Number(e.target.value))}>
                  {Array.from({ length: pages }, (_, i) => <option key={i} value={i + 1}>第 {i + 1} 页</option>)}
                </select>
                <span>共 {pages} 页</span>
                <button type="button" className={s.button} aria-label="下一页" disabled={data.page >= pages}
                  onClick={() => goTo(data.page + 1)}><SymbolIcon name="chevron_right" /></button>
              </nav>}
            </>}
    </section>
    {ready && !!data.sites.length && <WorkbenchHome {...props} />}
  </SiteFrame>
}
