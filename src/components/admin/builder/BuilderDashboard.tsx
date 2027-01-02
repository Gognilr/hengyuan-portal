'use client'

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { deskQueues, taskKeys, type TaskKey } from '../../../lib/builder/workbench-contract'
import type { BuilderAccess, Locale } from './contracts'
import { DirectorySettings } from './DirectorySettings'
import { PlatformSettings, SiteFlow } from './PlatformFlow'
import { MonitorSummary } from './MonitorSummary'
import { AccessChanged, type SiteBook } from './reader'
import { creationStorageKey, pendingCreation, resumableCreation } from './starter'
import { api, isObject, requestKey } from './transport'
import { Dialog, Notice, useConfirmation, useOperation } from './ui'
import { Header, SiteCenter, SiteFrame } from './SiteCenter'
import { EditionDesk, type EditionSection } from './EditionDesk'
import type { EditionNavigation } from './EditionJobs'
import { WorkspaceShell } from '../ui/WorkspaceShell'
import { AccountStudio } from './StudioHeader'
import { AccountAccess } from '../AccountAccess'
import { SiteWorkspace } from './SiteWorkspace'
import { ContentDesk } from './ContentDesk'
import { isContentSection, visibleContentGroups, type ContentSection } from './content-modules'
import { WorkRecords } from './WorkRecords'
import { actionsFor, type LandingAction, type OpenIntake, type OpenNative, type OpenWork } from './workbench-actions'
import { searchSites } from './workbench-reader'
import type { SiteAction, WorkbenchPage, WorkbenchQuery, WorkbenchSite, WorkbenchView } from './workbench-view'
import s from './studio.module.css'

export type DashboardProps = BuilderAccess & {
  activity?: { siteId: string; active: string; productId?: string; book?: SiteBook; children: React.ReactNode }
  initial?: WorkbenchQuery
  selectedId?: string
  startAction?: LandingAction
  startContent?: string
  startProduct?: string
  startLocale?: Locale
  startOverview?: boolean
  startPeople?: boolean
  onPage: (siteId: string, pageId: string, locale: Locale, action: 'edit' | 'preview') => void
  remember: (query: WorkbenchQuery) => void
  rememberContent: (siteId: string | undefined) => void
  renderContent: (site: WorkbenchSite, section: ContentSection, initialProductId: string | undefined, initialLocale: Locale | undefined,
    onEditingChange: (editing: boolean) => void) => React.ReactNode
  onOpen: OpenWork
  onNative?: OpenNative
  onCopy?: (siteId: string) => void
  onIntake?: OpenIntake
  onCreate?: () => void
  editions?: EditionNavigation
  startEditions?: { section:EditionSection; jobId?:string }
  onCreateFor?: (enterpriseId: string) => void
  startPlatform?: boolean
  startDomains?: boolean
  onExample?: () => void
  tools?: React.ReactNode
  receipts?: React.ReactNode
  panels?: WorkbenchView['panels']
}
const empty: WorkbenchPage = { sites: [], enterprises: [], matched: 0, total: 0, page: 1 }
const inboxKeys = new Set([...deskQueues, 'complaint', 'report', 'forms'])
const sectionNames: Record<ContentSection, string> = {
  products: '产品与服务档案', productCategories: '目录分类', jobs: '岗位与招聘信息',
}
const initial: WorkbenchQuery = { size: 5, page: 1, search: '', draft: false, favorite: false,
  locale: '', state: '', enterprise: '', sort: 'updated' }
export { initial as initialWorkbench }

function Counts({ data }: { data: Pick<WorkbenchPage, 'pageCount' | 'productCount'> }) {
  if (data.pageCount == null && data.productCount == null) return null
  return <div className={s.row}>
    {data.pageCount != null && <span>页面 {data.pageCount}</span>}
    {data.productCount != null && <span>产品 {data.productCount}</span>}
  </div>
}

export function BuilderDashboard(props: DashboardProps) {
  const { session, request, onOpen, onIntake, onCreate, onExample, onNative, onCopy } = props
  const [query, setQuery] = useState(props.initial ?? initial)
  const [selected, setSelected] = useState(props.selectedId)
  const [result, setResult] = useState<{ query: WorkbenchQuery; data: WorkbenchPage }>()
  const [error, setError] = useState<string>()
  const [people, setPeople] = useState(!!props.startPeople)
  const [library,setLibrary] = useState(props.startEditions)
  const [platform, setPlatform] = useState<number | undefined>(props.startPlatform ? 0 : undefined)
  const [flow, setFlow] = useState<{id:string; step?:number} | undefined>(
    props.startDomains && props.selectedId ? { id:props.selectedId, step:1 } : undefined)
  const [content, setContent] = useState<{ id: string; section?: ContentSection; productId?: string; locale?: Locale; inModule?: boolean } | undefined>(
    props.activity ? { id: props.activity.siteId, inModule: true } :
    props.startContent && !props.startDomains && !props.startPlatform ? { id: props.startContent } : undefined)
  const { ask, confirmation } = useConfirmation()
  const contentEditing = useRef(false)
  const onContentEditing = useCallback((editing: boolean) => { contentEditing.current = editing }, [])
  const [modal, setModal] = useState<'profile' | 'records' | WorkbenchSite | { inbox: WorkbenchSite }>()
  const [resume, setResume] = useState(false)
  const [tasks, setTasks] = useState(session.tasks ?? { hidden: [], version: 0 })
  const [preferenceError, setPreferenceError] = useState('')
  const { run, busy } = useOperation({ session, request })
  const previousSearch = useRef(query.search)
  const requestGeneration = useRef(0)
  const anchor = useRef(props.startContent ?? props.selectedId)
  const returning = useRef<string | undefined>(undefined)
  const loading = result?.query !== query && !error
  const page = result?.query === query ? result.data : { ...empty, total: result?.data.total ?? 0 }
  const current = query.size === 3 && page.sites.find(site => site.id === selected)
  const data = page
  const close = () => setModal(undefined)
  const retry = () => { setError(undefined); setQuery(current => ({ ...current, page: result?.data.page ?? current.page })) }

  useEffect(() => {
    if (!onCreate) return
    const storageKey = creationStorageKey(session)
    let pending = false
    try { pending = !!pendingCreation(storageKey) } catch { /* Session storage can be disabled. */ }
    try { if (!pending) pending = !!resumableCreation(storageKey + ':resume') } catch { /* Optional. */ }
    setResume(pending)
  }, [session, onCreate])

  useEffect(() => {
    if (!content?.section && !content?.inModule) return
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!contentEditing.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [content?.section, content?.inModule])

  useLayoutEffect(() => {
    const signal = new AbortController()
    const generation = ++requestGeneration.current
    const wait = previousSearch.current !== query.search ? 220 : 0
    previousSearch.current = query.search
    const timer = setTimeout(() => {
      searchSites(request, query, signal.signal, anchor.current).then(next => {
        if (signal.signal.aborted || generation !== requestGeneration.current) return
        const current = { ...query, page: next.page }
        props.remember(current)
        setResult({ query, data: next })
        const target = next.sites.find(site => site.id === anchor.current)
        anchor.current = undefined
        if (props.startAction && target) {
          const action = props.startAction
          const items = actionsFor(target, onOpen, showContent, onIntake, onNative).actions
          if (action === 'content' && (target.studio || visibleContentGroups(items).length)) return showContent(target)
          if (isContentSection(action) && items.has(action)) return showContent(target, action, props.startProduct, props.startLocale)
          if (target.studio || action === 'complaint' || action === 'report') {
            const item = items.get(action)
            if (item) return item.run()
          }
        }
        if (props.initial && target) returning.current = target.id
        // Enter the sole editor once. A deliberate return must always reach the site overview,
        // including when an account has a pending release or creation to resume.
        if (!props.startOverview && !props.startAction && !props.initial && query === initial && next.total === 1 && !props.receipts && !onCreate && !session.platform?.lifecycle && !flow && platform == null && !content) {
          const site = next.sites[0]
          const { actions, primary } = actionsFor(site, onOpen, showContent, onIntake, onNative)
          const duties = [...actions.keys()].filter(key => key !== 'visit')
          if (primary && site.studio &&
              ['resume', 'edit', 'images', 'settings', 'newsTasks', 'translations', 'news', 'discovery',
                'project', 'proof', 'redesign', 'quality', 'runAudit', 'incident', 'exchange', 'offboard'].includes(primary.key)) primary.run()
          else if (primary && duties.length === 1 && inboxKeys.has(primary.key) &&
            performance.getEntriesByType('navigation').every(item =>
              (item as PerformanceNavigationTiming).type !== 'back_forward')) primary.run()
        }
      }).catch(reason => {
        if (signal.signal.aborted || generation !== requestGeneration.current) return
        setResult(undefined)
        close()
        if (reason instanceof AccessChanged) session.onAccessLost()
        else setError('网站列表读取失败，请重新加载。')
      })
    }, wait)
    return () => { clearTimeout(timer); signal.abort() }
  }, [query, request, session])

  useLayoutEffect(() => {
    const id = returning.current
    if (!id || !result || flow || content) return
    returning.current = undefined
    const row = document.querySelector<HTMLButtonElement>('[data-workbench-site="' + id + '"]')
    row?.focus({ preventScroll: true })
    row?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [result, flow, content])

  function update(change: Partial<WorkbenchQuery>) {
    anchor.current = undefined
    setModal(undefined)
    setError(undefined)
    setQuery(current => ({ ...current, ...change, page: change.page ?? 1 }))
  }
  function switchView(size: 3 | 5) {
    if (size === query.size) return
    const offset = (data.page - 1) * query.size + Math.max(0, page.sites.findIndex(site => site.id === selected))
    update({ size, page: Math.floor(offset / size) + 1 })
  }
  async function savePreference(action: 'tasks' | 'favorite', version: number, fields: object) {
    setPreferenceError('')
    const reply = await run({ path: api + '/workbench/' + action, method: 'PATCH',
      body: { ...fields, requestId: requestKey(), version } }, false, 15000)
    if (!reply) return false
    if (reply.status === 200 && isObject(reply.body) && reply.body.version === version + 1) return true
    setPreferenceError(reply.status === 409 ? '其他窗口已修改设置，请重新读取。' : '未确认保存结果，请重新读取。')
    return false
  }
  async function toggleFavorite(site: WorkbenchSite) {
    if (busy) return
    close()
    const saved = await savePreference('favorite', site.favoriteVersion, { siteId: site.id, favorite: !site.favorite })
    if (saved) retry()
  }
  async function toggleTask(key: TaskKey) {
    const hidden = tasks.hidden.includes(key) ? tasks.hidden.filter(k => k !== key) : [...tasks.hidden, key]
    if (await savePreference('tasks', tasks.version, { hidden })) setTasks({ hidden, version: tasks.version + 1 })
  }
  const entries = new Map(data.sites.map(site => [site.id, actionsFor(site, onOpen, showContent, onIntake, onNative)]))
  const actions = (site: WorkbenchSite) => entries.get(site.id) ?? actionsFor(site, onOpen, showContent, onIntake, onNative)
  const contentAction = (site: WorkbenchSite): SiteAction | undefined =>
    site.studio || visibleContentGroups(actions(site).actions).length
      ? { key: 'content', label: '管理内容', run: () => showContent(site) } : undefined
  const contentSites = data.sites.filter(contentAction)
  const activeContent = (content?.inModule ? data.sites : contentSites).find(site => site.id === content?.id)
  const queues = (site: WorkbenchSite) => [...actions(site).actions.values()]
    .filter(item => inboxKeys.has(item.key))
  function inbox(site: WorkbenchSite): SiteAction | undefined {
    const list = queues(site)
    return list.length > 1 ? { key: 'inbox', label: '本站收件', run: () => setModal({ inbox: site }) } : list[0]
  }
  function available(site: WorkbenchSite) {
    const { actions: items } = actions(site)
    const tasks: { key: TaskKey; item: SiteAction }[] = []
    for (const key of taskKeys) {
      if (key === 'edit' && site.management?.superAdmin) continue
      const item = key === 'inbox' ? inbox(site) : items.get(key) ?? (key === 'edit' ? items.get('pages') :
        key === 'posts' ? items.get('translations') ?? items.get('news') : undefined)
      if (item) tasks.push({ key, item })
    }
    return tasks
  }
  function shortcuts(site: WorkbenchSite): SiteAction[] {
    const personal = available(site).filter(t => !tasks.hidden.includes(t.key)).map(({ key, item }) => ({ ...item, key }))
    if (!site.management?.superAdmin) return personal
    // Keep the two main actions ahead of personal shortcuts, including when
    // the account hid the edit shortcut before becoming an administrator.
    const { actions: items } = actions(site)
    const edit = items.get('edit') ?? items.get('pages')
    const publish = items.get('first') ?? items.get('releases')
    return [...(edit ? [edit] : []), ...(publish ? [publish] : []), ...personal]
  }
  const showRecords = session.canRecord ? () => setModal('records') : undefined
  const visible = !loading && !error ? data.sites : []
  const summary = visible.some(site => site.studio && (site.permissions.quality || site.permissions.incident)) &&
    <MonitorSummary sites={page.sites} session={session} request={request} open={onOpen} />
  const grants = session.platform
  const hasPlatform = grants?.lifecycle || grants?.accounts || grants?.editions || grants?.fleet ||
    grants?.assistant || grants?.recovery || grants?.environment
  const site = visible.find(row => row.id === flow?.id && row.management?.read)
  const confirmLeave = () => ask('离开当前编辑界面？未保存的修改将丢失。')
  async function guard(run: () => void) {
    if (!contentEditing.current) return run()
    if (!await confirmLeave()) return
    // The destination can be another dashboard section with its own leave check.
    // Suppress the duplicate prompt only during this synchronous navigation.
    contentEditing.current = false
    try { run() } finally { contentEditing.current = true }
  }
  function locationFor(siteId?: string, action?: 'content' | 'domains' | 'people') {
    setPeople(action === 'people')
    setLibrary(undefined)
    const url = new URL(window.location.href)
    for (const key of ['studioSite', 'studioAction', 'studioProduct', 'studioLocale', 'overview', 'people', 'newSite']) {
      url.searchParams.delete(key)
    }
    if (siteId && action && action !== 'people') {
      url.searchParams.set('studioSite', siteId)
      url.searchParams.set('studioAction', action)
    } else if (action === 'people') url.searchParams.set('people', '1')
    else url.searchParams.set('overview', '1')
    window.history.replaceState(window.history.state, '', url)
  }
  function clearContent() {
    setContent(undefined)
    props.rememberContent(undefined)
  }
  function openEditions(section:EditionSection) {
    void guard(() => {
      clearContent()
      close()
      locationFor()
      setPlatform(undefined)
      setFlow(undefined)
      setLibrary({section})
    })
  }
  async function showContent(site: WorkbenchSite, section?: ContentSection, productId?: string, locale?: Locale) {
    if (!content?.inModule && content?.id === site.id && content.section === section && content.productId === productId && content.locale === locale) return
    if (contentEditing.current && !await confirmLeave()) return
    locationFor(site.id, 'content')
    close(); setFlow(undefined); setPlatform(undefined); setSelected(site.id)
    setContent({ id: site.id, section, productId, locale })
    props.rememberContent(site.id)
  }
  async function showPlatform(section = 0) {
    if (contentEditing.current && !await confirmLeave()) return
    clearContent()
    locationFor()
    close(); setFlow(undefined); setPlatform(section)
  }
  async function showSite(id: string, step?: number) {
    if (contentEditing.current && !await confirmLeave()) return
    clearContent()
    locationFor(id, step && step < 4 ? 'domains' : undefined)
    close(); setSelected(id); setPlatform(undefined); setFlow({ id, step })
    if (!visible.some(row => row.id === id)) {
      update({ ...initial, size:query.size }); anchor.current = id
    }
  }
  async function list() {
    if (contentEditing.current && !await confirmLeave()) return
    clearContent()
    locationFor()
    close(); setPlatform(undefined); setFlow(undefined)
    if (flow) returning.current = flow.id
    if (content) returning.current = content.id
  }
  const view: WorkbenchView = {
    account: session.account, roleLabel: session.roleLabel ?? '', query, data, loading, error,
    update, retry, reset: () => update({ ...initial, size: query.size }),
    home: list, center: () => switchView(5), cards: () => switchView(3),
    content: contentAction,
    create: onCreate, resumeCreation: resume, example: onExample,
    platform: hasPlatform ? () => showPlatform(2) : undefined,
    people: async () => {
      if (people || (contentEditing.current && !await confirmLeave())) return
      clearContent()
      close(); setPlatform(undefined); setFlow(undefined)
      locationFor(undefined, 'people')
    },
    peopleActive: people,
    editions: props.editions && (() => { if (!library) openEditions('blocks') }),
    resume: site => actions(site).actions.get('resume'),
    profile: () => setModal('profile'), records: showRecords, panels: { W05:summary, ...props.panels },
    taskSiteId: current ? current.id : undefined,
    openTasks: (site,focusId) => {
      if (!site.news?.tasks.length || (focusId && !site.news.tasks.some(task => task.id === focusId))) return
      onOpen(site.id, focusId ? { kind:'newsTasks',focusId } : 'newsTasks')
    },
    directory: session.platform?.directory ? () => window.open('/', '_blank', 'noopener,noreferrer') : undefined,
    primary: site => {
      const item = /公众号|抖音|视频号|企业微信|二维码|社交账号|官方账号/.test(query.search) ? 'accounts'
        : /连接与数据交换|接业务系统|数据交换|同步异常|字段映射/.test(query.search) ? 'exchange'
        : /站点移交|迁站|交付|导出|退役|关站/.test(query.search) ? 'offboard'
        : /故障|应急|告警|值守/.test(query.search) ? 'incident'
        : /运行与审计|审计|变更轨迹/.test(query.search) ? 'runAudit'
        : /体验|关键路径|可访问性|无障碍|性能/.test(query.search) ? 'quality'
        : /运营分析|问题与修复|断链|零结果|收录|搜索|旧链接|内容健康|访问表现|受理与时效|SEO/i.test(query.search) ? 'discovery'
        : /投诉|建议/.test(query.search) ? 'complaint'
        : /招采|采购|招投标|招标|中标|撤结果/.test(query.search) ? (!site.studio && site.native.posts ? 'posts' : 'procurement')
        : /公示|披露|投资者关系/.test(query.search) ? (site.studio ? 'disclosures' : site.native.posts ? 'posts' : 'procurement')
        : /价格|报价|续报|停报/.test(query.search) ? 'prices'
        : /写新闻/.test(query.search) ? 'posts'
        : /翻译|校对|译校|补英文/.test(query.search) ? 'translations'
        : /待办|待核/.test(query.search) ? 'newsTasks'
        : /资讯|展示|调整新闻区/.test(query.search) ? 'newsDisplay'
        : /新闻|公告|稿件|推荐/.test(query.search) ? (site.native.posts ? 'posts' : 'news')
        : /分类|筛选|整理目录/.test(query.search) ? 'productCategories'
        : /产品|服务档案|增加服务/.test(query.search) ? 'products'
        : /友链|友情链接|页脚链接/.test(query.search) ? 'links'
        : /相册|视频|影像|海报|字幕|文字稿/.test(query.search) ? 'footage'
        : /图片|图库|素材|换图/.test(query.search) ? 'images'
        : /互链|资料许可|跨站|共享|撤销/.test(query.search) ? 'sharing'
        : /企业资料|文化|方针|沿革|里程碑/.test(query.search) ? 'profiles'
        : /成员|单位|业务分工/.test(query.search) ? 'units'
        : /期刊|总号|年度号|期次/.test(query.search) ? 'journal'
        : /基地|导览|点位|文字路线/.test(query.search) ? 'tour'
        : /供方|供应商/.test(query.search) ? 'supplier'
        : /应聘|投递|简历/.test(query.search) ? 'career'
        : /岗位|职位|招聘/.test(query.search) ? (site.native.jobs ? 'jobs' : 'career')
        : /供应|供货|可供|生产状态|生产记录/.test(query.search) ? 'supply'
        : /用途|牌号|技术指标|样品|加工|粒度|批次|方法|导表核差/.test(query.search) ? 'technical'
        : /形态|包装|物质|CAS/i.test(query.search) ? 'delivery'
        : /应用|选型/.test(query.search) ? 'application'
        : /联系|电话|工作时间|部门|常见问题|答复|问答|faq/i.test(query.search) ? 'contacts'
        : /商务|咨询|询盘|询价/.test(query.search) ? 'inquiry'
        : /其他表单|表单收件|报名/.test(query.search) ? 'form'
        : /表单|渠道|隐私|收件去向|停收|保留规则|到期清理/.test(query.search) ?
          (site.intake?.routes ? 'routes' : 'definitions')
        : /资料|文件|原件|下载|撤回|pdf/i.test(query.search) ? 'documents'
        : /域名|解析|SSL|HTTPS|TLS|证书托管|证书续期/i.test(query.search) ? 'domains'
        : /资质|荣誉|证书|续证|到期/.test(query.search) ? 'qualifications' : ''
      if (item === 'domains' && site.management?.read) return {
        key:'domains', label:'域名与证书', run:() => showSite(site.id, /SSL|HTTPS|TLS|证书/i.test(query.search) ? 2 : 1),
      }
      return actions(site).actions.get(item) ?? actions(site).primary
    }, preview: site => actions(site).preview,
    publication: site => actions(site).publication, more: setModal, favoriteBusy: busy, toggleFavorite,
    shortcuts,
    receipts: props.receipts && <div className={s.studio}>{props.receipts}</div>,
  }
  const preferenceWarning = preferenceError && <Notice tone="warning">{preferenceError}
    <button type="button" onClick={() => window.location.reload()}>重新读取</button></Notice>
  const section = activeContent && content?.section && actions(activeContent).actions.has(content.section) ? content.section : undefined
  const activity = content?.inModule ? props.activity : undefined
  const active = section ?? activity?.active
  const business = activeContent && active ? {
    active, productId: content?.productId ?? activity?.productId,
    book: activity?.book, guard, onEditingChange: onContentEditing,
    openProduct: (kind: 'technical' | 'prices', productId: string) => onOpen(activeContent.id, { kind, productId }),
    children: section ? <React.Fragment key={activeContent.id + ':' + section}>
      {props.renderContent(activeContent, section, content?.productId, content?.locale, onContentEditing)}
    </React.Fragment> : activity?.children,
  } : undefined
  return <>
    {confirmation}
    {!modal && preferenceWarning && <div className={s.studio}>{preferenceWarning}</div>}
    {library && props.editions ? <WorkspaceShell header={<Header view={view} active="editions" />}>
      <EditionDesk session={session} request={request} {...props.editions} initial={library.section}
        initialJobId={library.jobId} create={onCreate} resumeCreation={resume} />
    </WorkspaceShell> : people ? <AccountStudio header={<Header view={view} active />}>
      <AccountAccess />
    </AccountStudio> : platform !== undefined && hasPlatform ? <SiteFrame view={view} active>
      <PlatformSettings session={session} request={request} tools={<>
        {props.editions && grants?.editions && <button type="button" onClick={() => openEditions('catalog')}>模块、主题与模板发行</button>}
        {props.editions && grants?.fleet && <button type="button" onClick={() => openEditions('jobs')}>资源与批量作业</button>}
        {props.tools}
      </>} section={platform} setSection={showPlatform}
        openNative={onNative} showSite={showSite} onRefresh={retry} onCreate={resume ? undefined : props.onCreateFor}
        viewSites={enterprise => { list(); update({...initial, size:query.size, enterprise}) }} />
    </SiteFrame> : flow && site ? <SiteFlow session={session} request={request} step={flow.step}
      view={view} site={site} key={site.id} open={onOpen} go={showSite} platform={showPlatform}
      actions={actions(site).actions} inbox={inbox(site)} refresh={retry} /> :
      activity && loading ? <p role="status">正在读取站点权限…</p> :
      activeContent && (activeContent.studio || activity) ? <SiteWorkspace key={activeContent.id} business={business} session={session} request={request}
        site={activeContent} view={view} actions={actions(activeContent).actions} go={showSite}
        onPage={props.onPage} onIntake={onIntake} inbox={inbox(activeContent)} /> :
      activeContent ? <SiteFrame view={view}>
        <ContentDesk site={activeContent} sites={contentSites} actions={actions(activeContent).actions}
          select={row => showContent(row)} back={list}
          manage={section ? undefined : actions(activeContent).actions.get('settings')?.run ??
            (activeContent.management?.read ? () => showSite(activeContent.id, 0) : undefined)}
          section={section && sectionNames[section]} closeSection={() => showContent(activeContent)}>
          {business?.children}
        </ContentDesk>
      </SiteFrame> :
      <SiteCenter {...view} />}
    {modal && <div className={s.studio}>
      {modal === 'profile' ? <Dialog title={session.account} close={close}>
        <p>{session.roleLabel}</p>
        {!loading && !error && <><strong>授权范围 · {data.total} 个网站</strong><Counts data={data} /></>}
        <div className={s.row}>
          {showRecords && <button type="button" onClick={showRecords}>我的草稿和记录</button>}
        </div>
        <div className={s.row} onClick={event => {
          const link = event.target
          if (!onNative || !(link instanceof HTMLAnchorElement) || !link.search.includes('native=1') ||
              event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
          event.preventDefault()
          onNative(link.pathname + link.search + link.hash, selected ?? data.sites[0]?.id)
        }}><a href="/admin/account">个人资料</a>
          {!hasPlatform && <a href="/admin?native=1">原后台</a>}<a href="/admin/logout">退出登录</a></div>
      </Dialog> : modal === 'records' ? <WorkRecords session={session} request={request} open={onOpen} close={close} /> :
        'inbox' in modal ? <Dialog title={modal.inbox.name + ' · 业务收件'} close={close}>
          <div className={s.row}>{queues(modal.inbox).map(action =>
            <button type="button" key={action.key} onClick={action.run}>{action.label}</button>)}</div>
        </Dialog> :
        <Dialog title={modal.name} close={close} busy={busy}>
          <p>{modal.themeLabel} · {modal.permissionLabel}</p>
          <Counts data={modal} />
          {modal.slug && <small>/sites/{modal.slug}</small>}
          <div className={s.row}>
            {modal.management?.read && <button type="button" onClick={() => showSite(modal.id)}>管理网站</button>}
            {!modal.overviewOnly && <button type="button" disabled={busy} onClick={() => void toggleFavorite(modal)}>
              {modal.favorite ? '取消收藏' : '收藏网站'}</button>}
            {[...actions(modal).actions.values()].map(action =>
              <button type="button" key={action.key} onClick={action.run}>{action.label}</button>)}
            {modal.studio && modal.permissions.copy && session.platform?.create && onCopy &&
              <button type="button" disabled={busy || resume} onClick={() => onCopy(modal.id)}>复制网站结构</button>}
            {modal.studio && session.platform?.directory && modal.permissions.configure && modal.published &&
              <DirectorySettings session={session} request={request} site={modal} refresh={() => { close(); retry() }} />}
          </div>
          {modal.draftListed !== undefined && <p>目录草稿 · {modal.draftListed ? '拟列入' : '拟移出'}，尚未生效</p>}
          {modal.directoryGroupChange && <p>目录分组 · 当前为 {modal.directoryGroupChange.current ?? '未分组'}，
            草稿为 {modal.directoryGroupChange.draft ?? '未分组'}</p>}
          {!!available(modal).length && <fieldset className={s.panel} disabled={busy}>
            <legend>我的常用操作</legend>
            <small>仅调整本人工作台的快捷方式，适用于有相应权限的网站。</small>
            <div className={s.row}>{available(modal).map(({ key, item }) => <label key={key} className={s.check}>
              <input type="checkbox" checked={!tasks.hidden.includes(key)} onChange={() => void toggleTask(key)} />{item.label}
            </label>)}</div>
          </fieldset>}
          {preferenceWarning}
        </Dialog>}
    </div>}
  </>
}
