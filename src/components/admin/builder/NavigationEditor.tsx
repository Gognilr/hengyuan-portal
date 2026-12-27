'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, Building2, ChevronDown, ChevronRight, Ellipsis, FileText, Globe, GripVertical,
  History, House, Languages, Layers, Link2, LockKeyhole, Menu, Newspaper, Plus, Save, SquarePen, Trash2, Type,
} from 'lucide-react'
import { destinationKey, type NavigationChoice } from '../../../lib/builder/navigation-contract'
import { encodeRouteSlug, readableAliasSlug } from '../../../lib/site/routes'
import { language, type Locale, type PageSummary, type SiteContext } from './contracts'
import { moveEntry, newEntry, positions, rowProblem, siblings, type MenuEntry } from './navigation-draft'
import { useNavigationDraft } from './use-navigation-draft'
import { OrdinaryPageDialog, type OrdinaryAction } from './OrdinaryPageDialog'
import type { Appearance, SiteSettingsProps } from './SiteSettings'
import { Dialog, IssueList, NoAccess, Notice } from './ui'
import s from './studio.module.css'
import p from './draft-preview.module.css'
import n from './navigation.module.css'

type Action = 'save' | 'remove' | 'links' | 'add' | 'more' | 'cancel' | 'leave'
const kinds = { page:'页面', module:'业务模块', site:'互链网站', external:'已核链接', anchor:'页内位置' }
const pagePath = (page: PageSummary) => page.role === 'home' ? '/' : '/' + encodeRouteSlug(page.slug)
const pageTitle = (page: PageSummary) => page.titleZh ?? page.title
const accessStatus = (site:SiteContext,page:PageSummary) => page.withdrawn ? '已下架' :
  !page.publishedSlug ? '未公开' : site.state !== 'active' || !site.published ? '站点未开放' :
  !page.publicLocales?.includes('zh') ? '暂不可达' : '已公开'
const references = (row: MenuEntry, pages: PageSummary[]) =>
  pages.find(page => row.destination.pageId === Number(page.id))?.references
const navPath = (path: string) => path.replace(/^\/(?:changes\/)?navigation\b/,'/site/navigation')
const pageIcon = (path: string) => path === '/' ? House : path === '/about' ? Building2 : path === '/culture' ? Type :
  path === '/industries' ? Layers : path === '/global' ? Globe : path.startsWith('/news') ? Newspaper : FileText

function DestinationOptions({ choices }: { choices:NavigationChoice[] }) {
  return <>{(Object.keys(kinds) as NavigationChoice['targetKind'][]).map(kind => {
    const group = choices.filter(choice => choice.targetKind === kind)
    return group.length > 0 && <optgroup label={kinds[kind]} key={kind}>{group.map(item =>
      <option key={destinationKey(item)} value={destinationKey(item)}>
        {item.title} · {item.href}{!item.published && ' · 未公开'}
      </option>)}</optgroup>
  })}</>
}

function MenuStrip({ rows,selected,site,appearance }: {
  rows:MenuEntry[]; selected?:MenuEntry; site:SiteContext; appearance?:Appearance
}) {
  const [locale,setLocale] = useState<Locale>('zh')
  const mark = appearance?.brandReview?.options.find(item => item.ref === appearance.brandIdentity?.header)
  const root = selected?.parent ?? selected?.key
  const top = siblings(rows).filter(item => !item.hidden)
  const children = root && top.some(item => item.key === root) ? siblings(rows,root).filter(item => !item.hidden) : []
  const label = (row:MenuEntry) => locale === 'zh' ? row.label || '未命名' : row.labelEn || '待补英文'
  return <>
    <div className={n.line}><h3>菜单预览</h3>
      <label className={n.lang}><Languages size={16} />
        <select aria-label="菜单预览语言" value={locale} onChange={e => setLocale(e.target.value as Locale)}>
          {site.locales.map(lang => <option key={lang} value={lang}>{language(lang)}</option>)}
        </select>
      </label>
    </div>
    <div className={n.preview} aria-label={language(locale) + '菜单示意'}>
      <div className={n.line}>
        {mark && <img src={mark.src} alt={mark.combined ? site.name : ''} data-paper={mark.background} />}
        {!mark?.combined && <b>{appearance?.brandReview?.shortName || site.name}</b>}
        <Menu size={16} />
      </div>
      <div className={n.top}>
        {top.length ? top.map(row => row.key === root ? <b key={row.key}>{label(row)}{!!children.length && <ChevronDown size={14} />}</b> :
          <span key={row.key}>{label(row)}</span>) : <span>暂无可见入口</span>}
      </div>
      {!!children.length && <div className={n.sub}>{children.map(row =>
        <span key={row.key}>{label(row)}</span>)}</div>}
    </div>
  </>
}

export function NavigationEditor(props: SiteSettingsProps) {
  const { session,onBack,onPage,onDashboard,onProfile,onTranslate,onRestoreNavigation,onPublishNavigation,onPreviewNavigation } = props
  const draft = useNavigationDraft(props)
  const { book:{ site,pages,navigation,navigationWarning,navigationChoices,appearance }, base,rows,update,
    choices,invalid,bilingual,shared,translated,dirty,locked,stale,pending,busy,denied,notice,issues } = draft
  const screen = useRef<HTMLDialogElement>(null)
  const editPane = useRef<HTMLElement>(null)
  const [tab,setTab] = useState<'pages'|'menu'>(props.focusPath?.includes('navigation') ? 'menu' : 'pages')
  const [pageId,setPageId] = useState(props.currentPageId)
  const [key,setKey] = useState<string>()
  const [focus,setFocus] = useState(props.focusPath && navPath(props.focusPath))
  const [action,setAction] = useState<Action>()
  const [ordinary,setOrdinary] = useState<OrdinaryAction>()
  const [addTo,setAddTo] = useState<string>()
  const [newTarget,setNewTarget] = useState('')
  const [announcement,announce] = useState('')
  const [fieldLocale,setFieldLocale] = useState(props.initialLocale ?? 'zh')
  const menu = tab === 'menu'
  const tree = positions(rows)
  const roots = siblings(rows)
  const focused = tree.find(item => focus === item.path || focus?.startsWith(item.path + '/') &&
    !focus.startsWith(item.path + '/children/'))
  const chosen = focused ?? tree.find(item => item.row.key === key) ?? tree[0]
  const selectedPage = pages.find(page => page.id === pageId) ?? pages[0]
  const page = menu ? pages.find(page => Number(page.id) === chosen?.row.destination.pageId) : selectedPage
  const ordinaryPage = ordinary === 'new' ? selectedPage : page
  const links = page && tree.filter(item => item.row.destination.pageId === Number(page.id))
  const row = menu ? chosen?.row : links?.[0]?.row
  const group = siblings(rows,row?.parent)
  const index = row ? group.indexOf(row) : -1
  const children = row ? siblings(rows,row.key) : []
  const missing = tree.filter(({ row }) => bilingual && !row.labelEn.trim())
  const unavailable = !navigation || !navigationChoices
  const unavailableText = navigationWarning || '无法完整读取原菜单或获准目标。已保留原稿，暂不能修改或发布导航。'
  const blocked = busy || dirty || !!pending || stale
  const standard = page?.role === 'standard' && readableAliasSlug(page.slug) && site.state !== 'paused'
  const create = site.permissions.createPage && site.state !== 'paused' && !!selectedPage
  const selectedChoice = row && choices.find(choice => destinationKey(choice) === destinationKey(row.destination))
  const removed = base.filter(old => !rows.some(item => item.id === old.id))
  const exit = useRef<() => void>(onBack)
  const list = pages.map(page => {
    const entries = tree.filter(({ row }) => row.destination.pageId === Number(page.id))
    return { page, link:entries.find(entry => !entry.hidden) ?? entries[0] }
  })
    .sort((a,b) => a.link && b.link ? tree.indexOf(a.link) - tree.indexOf(b.link) : a.link ? -1 : b.link ? 1 : 0)

  useLayoutEffect(() => {
    const el = screen.current
    if (!el) return
    el.showModal()
    return () => el.close()
  },[])
  useLayoutEffect(() => {
    if (!focus || action || !menu) return
    if (focused) setKey(focused.row.key)
    const controls = editPane.current?.querySelectorAll<HTMLElement>('[data-nav-field]')
    const destination = /\/(?:pageId|moduleKey|targetSiteId|linkId|anchorKey|href|targetKind)$/.test(focus)
    const path = destination ? focus.replace(/\/[^/]+$/,'/targetKind') : focus
    const target = controls && Array.from(controls).find(el => el.dataset.navField === path && (destination || el.lang === fieldLocale))
    ;(target ?? editPane.current)?.focus()
    setFocus(undefined)
  },[focus,focused,fieldLocale,menu,action])

  function leave(next: () => void) {
    if (busy) return
    if (!dirty && !pending) return next()
    exit.current = next
    setAction('leave')
  }
  function locate(path: string, locale:Locale = 'zh') {
    setAction(undefined)
    setTab('menu')
    setFieldLocale(locale)
    setFocus(navPath(path))
  }
  function select(item: MenuEntry) {
    setTab('menu')
    setKey(item.key)
    setAction(undefined)
  }
  function change(patch:Partial<MenuEntry>) {
    if (row) update(rows.map(item => item.key === row.key ? { ...item,...patch } : item))
  }
  function move(item: MenuEntry, step:-1|1) {
    if (locked) return
    const next = moveEntry(rows,item,step)
    if (next === rows) return
    update(next)
    select(item)
    announce(item.label + ' 已移到 ' + positions(next).find(entry => entry.row === item)?.position)
  }
  function add(parent?: string, choice?: NavigationChoice) {
    setNewTarget(choice ? destinationKey(choice) : '')
    setAddTo(parent)
    setAction('add')
  }
  function insert() {
    const choice = choices.find(item => destinationKey(item) === newTarget)
    if (locked || !choice || siblings(rows,addTo).length >= (addTo ? 8 : 12)) return
    const item = newEntry(choice,addTo)
    const next = [...rows,item]
    update(next)
    select(item)
    locate(positions(next).find(entry => entry.row === item)!.path + '/label')
  }
  function togglePage() {
    if (!page || locked) return
    if (links?.length === 1 && !links[0].row.parent) return change({ hidden:!links[0].row.hidden })
    if (links?.length) return select(links[0].row)
    const target = choices.find(item => item.pageId === Number(page.id))
    if (target) add(undefined,target)
  }
  function openOrdinary(mode:OrdinaryAction) {
    setAction(undefined)
    setOrdinary(mode)
  }
  const close = () => setAction(undefined)
  const targetLabel = (item: MenuEntry) => item.destination.href || '原地址不可用'
  const actions = <div className={n.tools}>
    {onPreviewNavigation && <button type="button" disabled={blocked || unavailable} onClick={onPreviewNavigation}>设备预览</button>}
    {onPublishNavigation && <button type="button" disabled={blocked || unavailable} onClick={onPublishNavigation}>仅检查导航发布</button>}
    {onRestoreNavigation && <button type="button" disabled={blocked} onClick={onRestoreNavigation}><History size={15} />导航历史</button>}
    {onTranslate && <button type="button" disabled={blocked} onClick={onTranslate}>站名翻译</button>}
  </div>
  const pageActions = page && <>
    {page.permissions?.readLocales.includes('zh') && onPage && <button type="button" className={p.button} disabled={blocked}
      onClick={() => onPage(page.id,'zh')}><SquarePen size={17} />{page.permissions?.edit ? '编辑页面内容' : '查看页面内容'}</button>}
    {bilingual && page.permissions?.readLocales.includes('en') && onPage &&
      <button type="button" disabled={blocked} onClick={() => onPage(page.id,'en','/title')}>英文标题与内容</button>}
    {standard && page.permissions?.edit && page.permissions.readLocales.includes('zh') && onPage &&
      <button type="button" disabled={blocked} onClick={() => onPage(page.id,'zh','/slug')}>修改访问路径</button>}
    {standard && create && <button type="button" disabled={blocked} onClick={() => openOrdinary('copy')}>复制到新页</button>}
    {standard && site.published && page.publishedSlug === page.slug && !page.draft && page.permissions?.withdraw &&
      <button type="button" disabled={blocked} onClick={() => openOrdinary('withdraw')}>下架普通页</button>}
  </>
  if (denied) return <NoAccess />
  return <>
    <dialog className={p.screen + ' ' + n.editor} ref={screen} aria-label="页面与导航"
      onCancel={e => { e.preventDefault(); leave(onBack) }}>
      <header className={p.header}>
        <button type="button" className={p.brand} aria-label={'千屿工作室，返回' + (props.returnLabel ?? '工作台')} onClick={() => leave(onDashboard ?? onBack)}>
          <img src="/qianyu/B-lockup-light.svg" alt="千屿" /><strong>工作室</strong>
        </button>
        <div className={p.sections}>
          <button type="button" onClick={() => leave(onDashboard ?? onBack)}>{props.returnLabel ?? '网站总览'}</button>
          <strong>页面设计</strong>{site.permissions.edit && <span>业务与内容</span>}
          {onPublishNavigation && <button type="button" disabled={blocked || unavailable} onClick={onPublishNavigation}>审核发布</button>}
          {onProfile && <button type="button" onClick={() => leave(onProfile)}>网站设置</button>}
        </div>
        <div className={p.account}><b>{Array.from(session.account.trim())[0]}</b>
          <div><strong>{session.account}</strong><small>{session.roleLabel}</small></div>
        </div>
      </header>
      <main className={p.main}>
        <div className={p.heading}>
          <div>
            <div className={p.crumb}>
              <span><button type="button" onClick={() => leave(onDashboard ?? onBack)}>{props.returnLabel ?? '工作台'}</button><ChevronRight size={13} /></span>
              <b>{site.name}</b><ChevronRight size={13} />网站结构
            </div>
            <h1>页面与导航</h1>
          </div>
          <div className={p.actions}>
            {create && <button className={p.button + ' ' + n.wide} type="button" disabled={blocked} onClick={() => openOrdinary('new')}>
              <Plus size={17} />新建页面</button>}
            <button className={p.primary} type="button" disabled={busy || stale || (!pending && (!dirty || !!invalid || locked))}
              onClick={() => setAction('save')}><Save size={17} />
              {busy ? '处理中…' : pending?.revision ? '重新读取' : pending ? '重试原请求' : '保存草稿'}</button>
          </div>
        </div>
        <span className={n.sr} role="status">{announcement}</span>
        {unavailable && <p role="alert" className={n.warning}>{unavailableText}</p>}
        {notice && <p role="status" className={notice.success ? n.success : n.warning}>{notice.text}</p>}
        {stale && props.onReload && <button type="button" onClick={() => leave(() => props.onReload?.(page?.id))}>放弃本地输入并重新载入</button>}
        <IssueList issues={issues} describe={issue => ({ hint:issue.path, action:'定位入口',
          open:() => locate(issue.path,issue.message.startsWith('en · ') ? 'en' : 'zh') })} />
        {invalid && <button type="button" className={n.warning} onClick={() => select(invalid)}>
          {invalid.label || '未命名'} · {rowProblem(invalid,base,choices)}，去修改</button>}
        <div className={n.grid}>
          <section className={p.panel + ' ' + n.list} aria-label="网站结构">
            <div className={p.paneHead}>
              <div className={p.languages} role="group" aria-label="网站结构视图">
                <button type="button" aria-pressed={!menu} onClick={() => setTab('pages')}>网站页面</button>
                <button type="button" aria-pressed={menu} onClick={() => { setTab('menu'); if (row) setKey(row.key) }}>导航菜单</button>
              </div>
              <button type="button" className={n.check} disabled={unavailable} onClick={() => setAction('links')}><Link2 size={16} />检查链接</button>
            </div>
            <div className={n.columns} data-pages={!menu}>
              <b>{menu ? '菜单名称' : '页面名称'}</b><b className={n.wide}>英文名称</b><b>菜单状态</b>
              {!menu && <b>访问状态</b>}
            </div>
            {menu ? tree.map(({ row:item,position,hidden }) => <TreeRow key={item.key}
              title={item.label || '未命名'} en={bilingual ? item.labelEn || '待补英文' : '—'}
              href={targetLabel(item)} active={item.key === row?.key} nested={!!item.parent}
              status={item.hidden ? '已隐藏' : hidden ? '上级隐藏' : item.parent ? '二级可见' : '可见'}
              muted={hidden} position={position} choose={() => setKey(item.key)}
              more={() => { setKey(item.key); setAction('more') }} move={step => move(item,step)} />) :
              list.map(({ page:item,link }) => <TreeRow key={item.id} title={pageTitle(item) || '未命名'}
                en={bilingual ? item.titleEn || '待补英文' : '—'} href={pagePath(item)}
                active={item.id === selectedPage?.id} nested={!!link?.row.parent} fixed={item.role === 'home'}
                status={unavailable ? '待核对' : !link ? '未加入' : link.hidden ? '已隐藏' : link.row.parent ? '二级可见' : '可见'}
                access={accessStatus(site,item)} muted={!link || link.hidden} choose={() => setPageId(item.id)}
                more={() => { setPageId(item.id); setAction('more') }} />)}
            <div className={n.bottom}>
              <span>{menu ? '共 ' + tree.length + ' 个入口' : '共 ' + pages.length + ' 个页面'} · v{site.revision}</span>
              {menu && <button type="button" disabled={locked || !choices.length || roots.length >= 12}
                onClick={() => add()}><Plus size={15} />添加一级入口</button>}
              {create && !menu && <button type="button" className={n.mobile} disabled={blocked}
                onClick={() => openOrdinary('new')}><Plus size={15} />新建页面</button>}
              {onRestoreNavigation && <button type="button" disabled={blocked} onClick={onRestoreNavigation}><History size={15} />排序记录</button>}
            </div>
            {menu && missing.length > 0 && <button type="button" className={n.warning}
              onClick={() => locate(missing[0].path + '/label','en')}>待补英文 {missing.length} 项，核对首项</button>}
          </section>
          <section className={p.panel} ref={editPane} tabIndex={-1} aria-label="当前项目">
            <div className={p.paneHead}><h3>{(menu ? row?.label : page && pageTitle(page)) || (menu ? '导航菜单' : '网站页面')}</h3>
              <span className={p.tag}>{dirty ? '修改中' : menu ? '菜单草稿' : page?.draft ? '有草稿' : '页面信息'}</span>
            </div>
            <div className={n.form}>
              {menu && row && chosen ? <>
                <label>上级菜单
                  <select value={row.parent ?? ''} disabled={locked || !!children.length} onChange={e => {
                    const parent = e.target.value || undefined
                    update([...rows.filter(item => item.key !== row.key),{ ...row,parent }])
                  }}>
                    <option value="" disabled={!!row.parent && (roots.length >= 12 || [row.note,row.noteEn,
                      base.find(old => old.key === row.key)?.noteEn ?? ''].some(v => Array.from(v.trim()).length > 24))}>一级菜单</option>
                    {roots.filter(item => item.key !== row.key).map(item => <option key={item.key} value={item.key}
                      disabled={item.key !== row.parent && siblings(rows,item.key).length >= 8}>{item.label}</option>)}
                  </select>
                </label>
                {!!children.length && <small>请先移走二级入口，再调整上级。</small>}
                {row.parent && [row.note,row.noteEn,base.find(old => old.key === row.key)?.noteEn ?? ''].some(v => Array.from(v.trim()).length > 24) &&
                  <small>改成一级菜单前，请把中英文说明缩短到 24 字以内并保存。</small>}
                <div className={n.half}>
                  <label>中文标题<input value={row.label} maxLength={24} lang="zh" data-nav-field={chosen.path + '/label'}
                    disabled={locked} onChange={e => change({ label:e.target.value })} /></label>
                  {bilingual && <label>英文标题<input value={row.labelEn} maxLength={24} lang="en" placeholder="待补英文"
                    data-nav-field={chosen.path + '/label'} disabled={locked} onChange={e => change({ labelEn:e.target.value })} /></label>}
                </div>
                <label>菜单去向
                  <select value={destinationKey(row.destination)} disabled={locked} data-nav-field={chosen.path + '/targetKind'} lang="zh"
                    onChange={e => {
                      const destination = choices.find(choice => destinationKey(choice) === e.target.value)
                      if (destination) change({ destination })
                    }}>
                    {!selectedChoice && <option disabled value={destinationKey(row.destination)}>原去向不可用 · {targetLabel(row)}</option>}
                    <DestinationOptions choices={choices} />
                  </select>
                  {selectedChoice && !selectedChoice.published && <small>尚未公开。请先发布此目标，再单独发布导航。</small>}
                </label>
                <div className={n.line}><b>显示在主导航</b>
                  <button type="button" className={n.toggle} role="switch" aria-label="显示在主导航" aria-checked={!row.hidden}
                    disabled={locked} onClick={() => change({ hidden:!row.hidden })} />
                </div>
                {!row.hidden && chosen.hidden && <small>上级入口已隐藏，此项也不会显示。</small>}
                <div className={n.half}>
                  <label>中文{row.parent ? '说明' : '角标'}<input value={row.note} lang="zh" data-nav-field={chosen.path + (row.parent ? '/description' : '/badge')}
                    maxLength={row.parent ? 240 : 24} disabled={locked} onChange={e => change({ note:e.target.value })} /></label>
                  {bilingual && <label>英文{row.parent ? '说明' : '角标'}<input value={row.noteEn} lang="en" data-nav-field={chosen.path + (row.parent ? '/description' : '/badge')}
                    maxLength={row.parent ? 240 : 24} disabled={locked} onChange={e => change({ noteEn:e.target.value })} /></label>}
                </div>
                <div className={n.tools}>
                  <button type="button" disabled={locked || index <= 0} onClick={() => move(row,-1)}><ArrowUp size={16} />上移</button>
                  <button type="button" disabled={locked || index >= group.length - 1} onClick={() => move(row,1)}><ArrowDown size={16} />下移</button>
                  {!row.parent && <button type="button" disabled={locked || !choices.length || children.length >= 8}
                    onClick={() => add(row.key)}><Plus size={16} />添加二级入口</button>}
                  <button type="button" disabled={locked || !!children.length} onClick={() => setAction('remove')}><Trash2 size={16} />移除</button>
                </div>
                <small>排序可用 Alt 和上下方向键。隐藏或移除菜单仍可通过原址访问已公开页面。</small>
              </> : !menu && page ? <>
                <label>上级菜单<input readOnly value={row?.parent ? roots.find(item => item.key === row.parent)?.label ?? '' :
                  row ? '一级菜单' : unavailable ? '暂不可核对' : '未加入菜单'} /></label>
                <div className={n.half}>
                  <label>中文标题<input value={pageTitle(page)} readOnly /></label>
                  {bilingual && <label>英文标题<input value={page.titleEn ?? ''} placeholder="待补英文" readOnly /></label>}
                </div>
                <label>访问路径<input readOnly value={'/sites/' + site.slug + pagePath(page)} /></label>
                <div className={n.line}><b>显示在主导航</b>
                  {links && (links.length > 1 || links[0]?.row.parent) ?
                    <button type="button" onClick={togglePage}>{links.filter(item => !item.hidden).length} 处可见，编辑菜单</button> :
                    <button type="button" className={n.toggle} role="switch" aria-label="显示在主导航" aria-checked={!!row && !row.hidden}
                      disabled={locked || (!row && (!choices.some(item => item.pageId === Number(page.id)) || roots.length >= 12))}
                      onClick={togglePage} />}
                </div>
                <small>{page.publishedSlug && accessStatus(site,page) === '已公开' ?
                  '公开地址 ' + (page.role === 'home' ? '/' : '/' + encodeRouteSlug(page.publishedSlug)) : accessStatus(site,page)}。菜单隐藏不影响页面访问。</small>
                {site.liveEnglish && page.publishedSlug && <small>英文访问　{page.publicLocales?.includes('en') ? '可访问' : '暂不可达'}</small>}
                {page.publishedSlug && page.publishedSlug !== page.slug && <small>单页发布后，原公开地址将跳转至新地址。</small>}
                {!!page.oldPaths?.length && <small>旧址跳转　{page.oldPaths.join('、')}</small>}
              </> : <small>{unavailable ? unavailableText : menu ? '尚无菜单入口，可添加一级入口。' : '暂无页面。'}</small>}
              {!unavailable && <><div className={n.divider} /><MenuStrip rows={rows} selected={row} site={site} appearance={appearance} /></>}
              {!!page?.references?.length && <div className={n.ref}><Link2 size={16} /><span>{page.references.join('、')}</span></div>}
              <div className={n.tools}>{pageActions}</div>
            </div>
          </section>
        </div>
        <footer className={n.bottom}>
          <button type="button" disabled={busy} onClick={() => leave(onBack)}>返回编辑</button>
          {dirty && !pending && !stale && <button type="button" disabled={busy} onClick={() => setAction('cancel')}>取消编辑</button>}
          {actions}
        </footer>
        {site.state === 'staging' && <small>网站筹备中。请在首次发布时核对全部页面和菜单。</small>}
      </main>
    </dialog>
    {(action || ordinary) && <div className={s.studio}>
      {ordinary && ordinaryPage && <OrdinaryPageDialog {...{ session,request:props.request,site,page:ordinaryPage }} mode={ordinary}
        close={() => setOrdinary(undefined)} done={id => ordinary === 'withdraw' ? props.onReload?.(id) : onPage?.(id,'zh')} />}
      {action === 'add' && <Dialog title={addTo ? '添加二级入口' : '添加一级入口'} close={close}>
        <label>选择去向<select value={newTarget} onChange={e => setNewTarget(e.target.value)}>
          <option value="">请选择获准目标</option><DestinationOptions choices={choices} /></select></label>
        <div className={s.row}><button type="button" onClick={close}>取消</button>
          <button type="button" className={s.primary} disabled={!newTarget || locked} onClick={insert}>添加到菜单草稿</button></div>
      </Dialog>}
      {action === 'more' && <Dialog title={menu ? '菜单操作' : '页面操作'} close={close}>
        <div className={s.row}>
          <button type="button" onClick={() => { close(); editPane.current?.focus() }}>查看详情</button>
          {!menu && row && <button type="button" onClick={() => select(row)}>编辑菜单</button>}
          {menu && row && <button type="button" disabled={locked || !!children.length} onClick={() => setAction('remove')}>移除菜单入口</button>}
          {pageActions}
        </div>
      </Dialog>}
      {action === 'links' && <Dialog title="核对菜单链接" close={close}>
        <p>按当前读取的获准目标核对。单独发布导航前，服务器会重新检查公开去向。</p>
        {tree.map(({ row:item,position,path,hidden }) => {
          const destination = choices.find(choice => destinationKey(choice) === destinationKey(item.destination))
          return <div className={s.row} key={item.key}>
            <b>{position} · {item.label}</b><span>{targetLabel(item)} · {hidden ? '已隐藏' : '可见'}</span>
            <span>{!destination ? '去向不可用' : destination.published ? '已公开' : '未公开'}{bilingual && !item.labelEn && ' · 缺英文'}</span>
            <button type="button" onClick={() => locate(path + '/label')}>定位</button>
          </div>
        })}
        {!tree.length && <p>菜单为空。</p>}
        <button type="button" onClick={close}>返回核对</button>
      </Dialog>}
      {action === 'remove' && row && <Dialog title="移除菜单入口？" close={close}>
        <b>{row.label} · {row.labelEn || (bilingual ? '待补英文' : '中文')}</b>
        <p>原去向　{targetLabel(row)}</p><p>关联引用　{references(row,pages)?.join('、') || '没有已列出的页面引用'}</p>
        <p>只从两级菜单中移除该入口，页面及原地址保持不变。保存后还需单独发布导航。</p>
        <div className={s.row}><button type="button" onClick={close}>取消</button>
          <button type="button" className={s.danger} disabled={locked || !!children.length}
            onClick={() => { update(rows.filter(item => item.key !== row.key)); close() }}>移除入口</button></div>
      </Dialog>}
      {action === 'save' && <Dialog title={pending?.revision ? '重新读取导航草稿？' : !rows.length ? '确认清空导航草稿？' : '保存导航草稿？'} busy={busy} close={close}>
        <p>{site.name} · v{site.revision} · {site.locales.map(language).join('、')} · {tree.length} 个入口</p>
        <p>{shared && '保存共享菜单顺序、去向和中文。'}{translated && (shared ? '读回新版本核对后再保存英文。' : '仅保存英文文字。')}</p>
        {removed.map(old => <p key={old.key}>移除 {old.label} · 原去向 {targetLabel(old)} · {references(old,pages)?.join('、') || '没有已列出的页面引用'}</p>)}
        {!!missing.length && <Notice tone="warning">仍有 {missing.length} 个入口待补英文。</Notice>}
        {!rows.length && <Notice tone="warning">保存后导航草稿将为空。当前公开菜单保持不变。</Notice>}
        <p>只改导航草稿。页面、外观、联系方式和公开菜单均保持不变。</p>
        <div className={s.row}><button type="button" disabled={busy} onClick={close}>继续核对</button>
          <button type="button" className={s.primary} disabled={busy} onClick={async () => {
            const next = await draft.save(row?.key)
            if (next) setKey(next)
            close()
          }}>{busy ? '处理中…' : pending?.revision ? '只重新读取' : pending ? '使用原编号重试' : !rows.length ? '确认清空导航草稿' : '确认保存草稿'}</button>
        </div>
      </Dialog>}
      {(action === 'cancel' || action === 'leave') && <Dialog title="放弃本地输入？" close={close}>
        <p>{pending ? '上次请求的结果仍需核对。离开不会取消服务器操作。' : '未保存的菜单修改将丢失，已保存的草稿和公开菜单不变。'}</p>
        <div className={s.row}><button type="button" onClick={close}>继续编辑</button>
          <button type="button" className={s.danger} onClick={() => {
            if (action === 'leave') exit.current()
            else { update(base); setKey(undefined); close() }
          }}>确认放弃</button></div>
      </Dialog>}
    </div>}
  </>
}

function TreeRow({ title,en,href,status,access,active,nested,fixed,muted,choose,more,move,position }: {
  title:string; en:string; href:string; status:string; active:boolean; nested:boolean; fixed?:boolean; muted:boolean
  choose:()=>void; more:()=>void; move?:(step:-1|1)=>void; position?:string; access?:string
}) {
  const Icon = pageIcon(href)
  return <div className={n.entry} data-active={active} data-pages={!!access}>
    <button type="button" className={n.open} onClick={choose} aria-current={active ? 'true' : undefined}
      aria-keyshortcuts={move ? 'Alt+ArrowUp Alt+ArrowDown' : undefined} onKeyDown={e => {
        if (!move || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
        e.preventDefault()
        move(e.key === 'ArrowUp' ? -1 : 1)
      }}>
      <span className={n.name}>
        <span className={n.grip}>{fixed ? <LockKeyhole size={15} /> : <GripVertical size={15} />}</span>
        {nested && <span className={n.elbow} />}<Icon size={17} />
        <span>{position && <span className={n.sr}>{position} · </span>}<b>{title}</b><small>{href}</small></span>
      </span>
      <span className={n.wide}>{en}</span><span><span className={n.status} data-muted={muted}>{status}</span></span>
      {access && <span><span className={n.status} data-muted={access !== '已公开'}>{access}</span></span>}
    </button>
    <button type="button" className={n.more} aria-label={title + '的更多操作'} onClick={more}><Ellipsis size={18} /></button>
  </div>
}
