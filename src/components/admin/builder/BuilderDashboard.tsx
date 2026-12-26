'use client'

import React, { useEffect, useState } from 'react'
import { ArrowRight, Building2, Check, ChevronLeft, ChevronRight, Layers, Plus, Search } from 'lucide-react'
import { DirectorySettings } from './DirectorySettings'
import type { BuilderTransport, DirectorySite, Locale, Session, SiteRow } from './contracts'
import { language } from './contracts'
import { creationStorageKey, pendingCreation, resumableCreation } from './starter'
import { Notice } from './ui'
import s from './studio.module.css'

export type DashboardAction = 'edit' | 'preview' | 'history' | 'copy' | 'content' | 'appearance' | 'navigation' | 'publishAppearance'
export type DashboardProps = {
  session: Session
  directoryRequest?: BuilderTransport
  directorySites?: DirectorySite[]
  /** The full, already authorized projection. Never use the old first-50 query. */
  sites: SiteRow[]
  state: 'loading' | 'ready' | 'failed' | 'denied'
  onRetry: () => void
  onOpen: (siteId: string, action: DashboardAction) => void
  onCreate?: () => void
  onManage?: () => void
  onExample?: () => void
  onContent?: (siteId: string) => void
  onCopy?: (siteId: string) => void
  onHistory?: (siteId: string) => void
  tools?: React.ReactNode
  receipts?: React.ReactNode
}
const statuses = { staging: '筹备中', active: '启用', paused: '暂停' }
const pageSize = 12

export function BuilderDashboard(props: DashboardProps) {
  return <Dashboard key={props.session.scopeKey + ':' + props.session.role} {...props} />
}

function Dashboard({ session, directoryRequest, directorySites = [], sites, state, onRetry, onOpen, onCreate, onManage, onExample, onContent, onCopy, onHistory, tools, receipts }: DashboardProps) {
  const [tab, setTab] = useState<'home' | 'list'>('home')
  const [query, setQuery] = useState('')
  const [locale, setLocale] = useState('')
  const [status, setStatus] = useState('')
  const [draft, setDraft] = useState(false)
  const [compact, setCompact] = useState(false)
  const [page, setPage] = useState(1)
  const create = session.platform?.create
  const directory = session.platform?.directory
  const manage = state === 'ready' && session.platform?.lifecycle && session.management && onManage
  const [resume, setResume] = useState(false)
  useEffect(() => {
    if (create) {
      const storageKey = creationStorageKey(session)
      let pending = false
      try { pending = !!pendingCreation(storageKey) } catch { /* Session storage may be disabled. */ }
      try { if (session.requestNamespace && !pending) pending = !!resumableCreation(storageKey + ':resume') } catch { /* Optional. */ }
      setResume(pending)
    }
  }, [create, session])
  const all = state === 'ready' ? sites : []
  const recent = [...all].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  const current = recent.find(site => site.permissions.edit)
  const pending = recent.filter(site => site.hasDrafts || !!site.issueCount)
  const results = recent.filter(site =>
    (site.name + ' ' + site.slug).toLowerCase().includes(query.toLowerCase().trim()) &&
    (!locale || site.locales.includes(locale as Locale)) && (!status || site.state === status) &&
    (!draft || site.hasDrafts))
  const total = Math.max(1, Math.ceil(results.length / pageSize))
  const active = Math.min(total, page)
  const empty = state === 'denied' || (!create && !all.length)
  function reset() { setQuery(''); setLocale(''); setStatus(''); setDraft(false); setPage(1) }

  function rows(entries: SiteRow[]) {
    return <ul className={s.siteList} data-compact={compact}>
      {entries.map(site => <li key={site.id}>
        <div>
          <h3>{site.name}</h3><small>/sites/{site.slug}</small>
          <small>{site.locales.map(language).join(' / ')} · {site.permissionLabel}</small>
        </div>
        <div>
          <span className={s.status} data-state={site.state}>站点设置：{statuses[site.state]}</span>
          <small>当前公开访问：{site.published ? '开放' : '未开放'}</small>
          <small>当前公开目录：{site.published && site.listed ? '已列入' : '未列入'}</small>
          {directory && typeof site.draftListed === 'boolean' && site.draftListed !== site.listed &&
            <small>目录草稿：{site.draftListed ? '拟列入' : '拟移出'}（未生效）</small>}
          {directory && site.directoryGroupChange &&
            <small>目录分组：已发布设置 {site.directoryGroupChange.current ?? '未分组'}；草稿设置 {site.directoryGroupChange.draft ?? '未分组'}（未生效）</small>}
          <small>{site.hasDrafts ? '有未发布修改' : '无待发修改'}
            {!!site.issueCount && ' · ' + site.issueCount + ' 项待处理'}</small>
        </div>
        <div><small>最近保存</small><time dateTime={site.updatedAt}>{formatDate(site.updatedAt)}</time></div>
        <div className={s.row}>
          {site.readLocale && <button type="button" className={s.action}
            onClick={() => onOpen(site.id, 'edit')}>进入工作室 <ArrowRight size={16} /></button>}
          {site.permissions.preview && <button type="button" onClick={() => onOpen(site.id, 'preview')}>预览</button>}
          {site.permissions.configure && !site.permissions.edit && <>
            <button type="button" onClick={() => onOpen(site.id, 'appearance')}>主题与品牌</button>
            <button type="button" onClick={() => onOpen(site.id, 'navigation')}>站名与导航</button>
          </>}
          {site.permissions.publish && !site.permissions.configure && site.published &&
            <button type="button" onClick={() => onOpen(site.id, 'publishAppearance')}>发布外观</button>}
          {site.permissions.history && onHistory && <button type="button" onClick={() => onHistory(site.id)}>查看版本</button>}
          {directory && directoryRequest && site.published && <DirectorySettings session={session}
            request={directoryRequest} site={site} refresh={onRetry} />}
          {create && site.permissions.copy && onCopy && <button type="button" onClick={() => onCopy(site.id)}>复制结构</button>}
          {onContent && <button type="button" onClick={() => onContent(site.id)}>业务与内容</button>}
        </div>
      </li>)}
    </ul>
  }

  return <section className={s.studio} aria-label="网站管理工作台">
    <div className={s.management}>
      <aside className={s.rail}>
        <div className={s.identity}><Layers size={22} aria-hidden="true" />网站工作室</div>
        <nav aria-label="平台">
          <button type="button" aria-current={tab === 'home' ? 'page' : undefined}
            onClick={() => setTab('home')}>工作台</button>
          <button type="button" aria-current={tab === 'list' ? 'page' : undefined}
            onClick={() => setTab('list')}>站点中心</button>
          {manage && <button type="button" onClick={manage}>企业与站点管理</button>}
        </nav>
        {tools}
      </aside>
      <div className={s.body}>
        <div className={s.topbar}>
          <strong>{tab === 'home' ? '我的工作台' : '可管理的网站'}</strong>
          <span>全部授权站</span><span>中文</span>
          <span className={s.grow}>{state === 'ready' && all.length ? all.filter(site => site.hasDrafts).length + ' 站有草稿' : null}</span>
          <span>{session.account}</span>
        </div>
        <div className={s.content}>
          {state === 'loading' ? <div role="status" aria-busy>正在获取可管理的网站…</div> :
            state === 'failed' ? <Notice tone="danger">站点加载失败。<button type="button" onClick={onRetry}>重试</button></Notice> :
              empty ? (manage ? <div className={s.empty}>
                <h1>平台管理</h1><button type="button" className={s.primary} onClick={manage}>管理企业与站点</button>
              </div> : directory && directorySites.length ? null : <Notice>尚未分配可管理的网站，请联系平台管理员。</Notice>) :
                !all.length ? <div className={s.empty}>
                  <Building2 size={42} aria-hidden="true" />
                  <h1>{resume ? '继续上次建站' : directorySites.length ? '新建网站' : '从第一个网站开始'}</h1>
                  <p>{resume ? '上次建站尚未核实，请先查询原任务。' : '先建一个仅团队可见的草稿。没有图片和域名也可以开始。'}</p>
                  <div className={s.row}>
                    <button type="button" className={s.primary} disabled={!onCreate} onClick={onCreate}>
                      {resume ? '继续上次建站' : directorySites.length ? '创建网站' : '创建第一个网站'}
                    </button>
                    {onExample && <button type="button" onClick={onExample}>查看示例</button>}
                  </div>
                  {!onCreate && <small>建站服务尚未启用。</small>}
                </div> : <>
                  <div className={s.split}>
                    <h1>{tab === 'home' ? '工作台' : '站点中心'}</h1>
                    {create && onCreate && <button type="button" className={s.primary} onClick={onCreate}>
                      {!resume && <Plus size={18} />}{resume ? '继续上次建站' : '新建网站'}
                    </button>}
                  </div>
                  {receipts}
                  {tab === 'home' ? <>
                    {current && <section className={s.focusRow}>
                      <div><small>继续编辑</small><h2>{current.name}</h2>
                        <p>{current.locales.map(language).join(' / ')} · 最近保存 {formatDate(current.updatedAt)}</p></div>
                      <button type="button" className={s.primary} onClick={() => onOpen(current.id, 'edit')}>继续编辑 <ArrowRight size={16} /></button>
                    </section>}
                    <section className={s.panel}><h2>待处理</h2>
                      {pending.length ? rows(pending.slice(0, 4)) : <p><Check size={16} /> 暂无待发草稿或待处理问题。</p>}
                    </section>
                    <section className={s.panel}>
                      <div className={s.split}><h2>最近编辑</h2>
                        <button type="button" className={s.action} onClick={() => setTab('list')}>查看全部 {all.length} 站</button></div>
                      {rows(recent.slice(0, 5))}
                    </section>
                  </> : <section className={s.panel}>
                    <div className={s.row} role="search" aria-label="筛选网站">
                      <label className={s.search}><Search size={18} /><input aria-label="名称或路径" value={query}
                        placeholder="名称或路径" type="search" onChange={e => { setQuery(e.target.value); setPage(1) }} /></label>
                      <select aria-label="筛选语言" value={locale} onChange={e => { setLocale(e.target.value); setPage(1) }}>
                        <option value="">全部语言</option><option value="zh">中文</option><option value="en">英文</option>
                      </select>
                      <select aria-label="筛选站点设置状态" value={status} onChange={e => { setStatus(e.target.value); setPage(1) }}>
                        <option value="">全部状态</option>
                        {Object.entries(statuses).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
                      </select>
                      <label className={s.check}><input type="checkbox" checked={draft}
                        onChange={e => { setDraft(e.target.checked); setPage(1) }} />只看未发变更</label>
                      <button type="button" aria-pressed={compact} onClick={() => setCompact(!compact)}>紧凑列表</button>
                    </div>
                    {results.length ? rows(results.slice((active - 1) * pageSize, active * pageSize)) :
                      <div className={s.empty}><h3>没有符合条件的网站</h3><button type="button" onClick={reset}>清除筛选</button></div>}
                    <footer className={s.split}>
                      <span role="status">共 {results.length} 站 · 第 {active} / {total} 页</span>
                      <div className={s.row}>
                        <button type="button" disabled={active <= 1} onClick={() => setPage(active - 1)}><ChevronLeft size={16} />上一页</button>
                        <button type="button" disabled={active >= total} onClick={() => setPage(active + 1)}>下一页<ChevronRight size={16} /></button>
                      </div>
                    </footer>
                  </section>}
                </>}
          {state === 'ready' && directory && directoryRequest && directorySites.length > 0 &&
            <section className={s.panel}><h2>公开目录</h2>
              <ul className={s.siteList}>{directorySites.map(site => <li key={site.id}>
                <div><h3>{site.name}</h3><small>/sites/{site.slug}</small></div>
                <small>{site.listed ? '已列入' : '未列入'}</small>
                <DirectorySettings session={session} request={directoryRequest} site={site} refresh={onRetry} />
              </li>)}</ul>
            </section>}
        </div>
      </div>
    </div>
  </section>
}

function formatDate(value: string) {
  return Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : '暂无记录'
}
