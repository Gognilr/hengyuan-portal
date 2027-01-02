'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { deskQueues, deskTitles } from '../../../lib/builder/workbench-contract'
import { stateLabels, type DeskItem, type DeskQueue } from '../../../lib/intake/desk-contract'
import { SymbolIcon } from '../AdminBrand'
import { DataTable } from '../ui/DataTable'
import { MasterDetail } from '../ui/MasterDetail'
import { PageHeader } from '../ui/PageHeader'
import { StatusBadge } from '../ui/StatusBadge'
import { WorkspaceShell } from '../ui/WorkspaceShell'
import type { BuilderAccess, Locale } from './contracts'
import { useIngress, stamp as certificateDate } from './IngressControls'
import { validDeskPage } from './IntakeDesk'
import { AccessChanged, readSite, type SiteBook } from './reader'
import { BusinessNavigation, businessTitle, type BusinessView } from './BusinessNavigation'
import { BusinessGuards, SiteHeader } from './StudioHeader'
import { accessLost, api } from './transport'
import { stamp } from './WorkbenchHome'
import type { OpenIntake } from './workbench-actions'
import type { SiteAction, WorkbenchSite, WorkbenchView } from './workbench-view'
import s from './site-workspace.module.css'

type Props = BuilderAccess & {
  site: WorkbenchSite
  view: WorkbenchView
  actions: Map<string, SiteAction>
  go: (id: string, step: number) => void
  inbox?: SiteAction
  business?: Pick<BusinessView, 'active' | 'productId' | 'onEditingChange'> & {
    children: React.ReactNode
    book?: SiteBook
    guard: (go: () => void) => void
    openProduct: (key: 'technical' | 'prices', id: string) => void
  }
} & ({
  onIntake?: OpenIntake
  onPage: (siteId: string, pageId: string, locale: Locale, action: 'edit' | 'preview') => void
  step?: undefined
  children?: never
} | {
  step: number
  children: React.ReactNode
})

type Pending = { queue: DeskQueue; item: DeskItem }
const icons: Record<DeskQueue, string> = { inquiry: 'mail', supplier: 'inventory', career: 'badge', form: 'description' }

export async function pendingQueue({ request, site }: Pick<Props, 'request' | 'site'>, queue: DeskQueue, signal: AbortSignal) {
  const rows = new Map<number, Pending>()
  // A claim can move a case from open to mine between reads. Count its latest state once.
  for (const filter of ['open', 'mine']) {
    const seen = new Set<number>()
    for (let page = 1; ; page++) {
      const { status, body } = await request({ method: 'POST',
        path: api + '/sites/' + site.id + '/intake-desk/' + queue + '/list',
        body: { page, filter, receipt: '' } }, signal)
      if (accessLost(status)) throw new AccessChanged()
      if (status !== 200 || !validDeskPage(body, site.id, queue)) throw new Error('Invalid intake list')
      const previous = seen.size
      for (const item of body.rows) {
        seen.add(item.id)
        if (typeof item.actionable !== 'boolean') throw new Error('Missing intake permissions')
        if (item.actionable) rows.set(item.id, { queue, item })
        else rows.delete(item.id)
      }
      if (!body.more) break
      if (previous === seen.size) throw new Error('No progress loading intake list')
    }
  }
  return [...rows.values()]
}

function useSiteData(props: Props) {
  const { session, request, site } = props
  const currentBook = props.business?.book
  const [book, setBook] = useState<SiteBook | null>()
  const [pending, setPending] = useState<Pending[] | null>()
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    const timeout = setTimeout(() => {
      controller.abort()
      setBook(current => current ?? null)
      setPending(current => current ?? null)
    }, 20000)
    function failed(error: unknown, reset: () => void) {
      if (signal.aborted) return
      if (error instanceof AccessChanged) session.onAccessLost()
      else reset()
    }
    setBook(currentBook)
    setPending(undefined)
    // Module access is independent of page read access. The server filters the page list.
    const pages = site.studio && !currentBook
      ? readSite(request, site.id, site.readLocale ?? 'zh', signal)
        .then(result => { if (!signal.aborted) setBook(result) })
        .catch(error => failed(error, () => setBook(null)))
      : undefined
    // Old cases remain actionable after a public form is closed.
    // Only ordinary queues are listed here. Protected queues never contribute counts.
    const queues = deskQueues.filter(queue => site.intake?.[queue] && props.actions.has(queue))
    const inbox = Promise.all(queues.map(queue => pendingQueue(props, queue, signal)))
      .then(result => {
        if (!signal.aborted) setPending(result.flat().sort((a, b) => b.item.createdAt.localeCompare(a.item.createdAt)))
      }).catch(error => failed(error, () => setPending(null)))
    void Promise.all([pages, inbox]).finally(() => clearTimeout(timeout))
    return () => { clearTimeout(timeout); controller.abort() }
  }, [site, request, session, reload, currentBook])
  const retry = useCallback(() => setReload(n => n + 1), [])
  return { book: currentBook ?? book, pending, retry }
}

type SiteData = ReturnType<typeof useSiteData>
function Sidebar({ site, view, actions, step, go, book, pending, inbox, business, navigate }: Props & SiteData & { navigate: (go: () => void) => void }) {
  const [expanded, setExpanded] = useState(false)
  const [mobile, setMobile] = useState(false)
  const enabled = new Set(book?.site.modules)
  const selected = business && businessTitle(business.active)
  const ordinary = deskQueues.map(key => actions.get(key)).find(Boolean)
  const product = ['products', 'productCategories', 'delivery', 'technical', 'supply', 'prices']
    .map(key => actions.get(key)).find(Boolean)
  const documents = enabled.has('downloads') ? actions.get('documents') : undefined
  const qualifications = enabled.has('certificates') ? actions.get('qualifications') : undefined
  function item(icon: string, title: string, run?: () => void, active = title === selected, count?: number) {
    if (!run) return null
    return <button type="button" onClick={() => navigate(run)} aria-current={active ? 'page' : undefined}>
      <SymbolIcon name={icon} />{title}{!!count && <span className={s.count}>{count}</span>}
    </button>
  }
  const work = (key: string, icon: string, title: string) => item(icon, title, actions.get(key)?.run)
  return <>
    <button type="button" className={s.mobile} aria-expanded={mobile} onClick={() => setMobile(!mobile)}>
      <SymbolIcon name="menu" />站点导航
    </button>
    <nav className={s.nav} aria-label="站点导航" data-open={mobile}>
      <section><h2>概览</h2>
        {item('space_dashboard', '工作台', view.content(site)?.run, !business && step === undefined)}
      </section>
      <section><h2>页面与外观</h2>
        {item('web', '页面与导航', (actions.get('navigation') ?? actions.get('edit'))?.run)}
        {work('appearance', 'palette', '外观与品牌')}
        {work('translation', 'translate', '站点双语')}
      </section>
      <section><h2>内容与产品</h2>
        {enabled.has('products') && item('deployed_code', '产品与服务', product?.run)}
        {enabled.has('news') && work('news', 'newspaper', '新闻与公告')}
        {enabled.has('procurement') && item('gavel', '招采与公示', (actions.get('procurement') ?? actions.get('disclosures'))?.run)}
        {item('domain', '企业资料与单位', (actions.get('profiles') ?? actions.get('units'))?.run)}
        {work('journal', 'folder', '期刊')}
        {enabled.has('investorRelations') && work('irReports', 'monitoring', '投资者报告')}
      </section>
      <section><h2>资产与收件</h2>
        {item('image', '图片与视频', (actions.get('images') ?? actions.get('footage'))?.run)}
        {item('folder_open', '资料与资质', (documents ?? qualifications)?.run)}
        {item('mail', '询盘与收件', (ordinary ?? inbox)?.run, selected === '询盘与收件', pending?.length)}
        {enabled.has('careers') && work('jobs', 'badge', '招聘岗位')}
      </section>
      <section><h2>审核与设置</h2>
        {item('approval', '审核与发布', (actions.get('releases') ?? view.publication(site))?.run)}
        {item('settings', '站点设置与备案', site.management?.read ? () => go(site.id, 0) : actions.get('settings')?.run, step === 0)}
        {work('redirects', 'alt_route', '重定向规则')}
        {site.management?.read && item('language', '域名与证书', () => go(site.id, 1), !!step && step < 4)}
      </section>
    </nav>
    <div className={s.tools}>
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <SymbolIcon name="tune" />高级运维工具<SymbolIcon name={expanded ? 'expand_less' : 'chevron_right'} />
      </button>
      {expanded && <div>
        {site.management?.read && item('monitor_heart', '运行维护', () => go(site.id, 4), step === 4)}
        {item('manage_accounts', '人员与权限', view.people)}
        {item('more_horiz', '更多操作', () => view.more(site))}
      </div>}
    </div>
  </>
}

function Overview({ site, actions, view, go, session, request, onPage, onIntake, inbox, book, pending, retry }:
  Extract<Props, { step?: undefined }> & SiteData) {
  const edge = useIngress({ request, session }, site.id, !!site.management?.read)
  const domain = edge.data?.bindings.find(row => row.route === 'primary')
  const count = session.publications?.list().filter(entry => entry.siteId === site.id).length ?? 0
  const [all, setAll] = useState(false)
  const locale = site.readLocale
  const pages = book?.pages.filter(page => page.permissions?.readable !== false).sort((a, b) =>
    Number(b.id === site.position?.pageId) - Number(a.id === site.position?.pageId) || Number(b.draft) - Number(a.draft))
  const tasks = site.news?.tasks ?? []
  const quick = [
    ['newPage', 'note_add', '新建普通页'], ['posts', 'edit', '写新闻'],
    ['images', 'add_photo_alternate', site.permissions.upload ? '上传图片' : '查看图片'],
    ['documents', 'folder_open', '资料与文件'], ['appearance', 'palette', '外观与品牌'],
    ['edit', 'web', site.permissions.edit ? '编辑页面' : '查看页面'],
  ].filter(([key]) => actions.has(key) &&
    (key !== 'posts' || book?.site.modules.includes('news')) &&
    (key !== 'documents' || book?.site.modules.includes('downloads'))).slice(0, 4)
  const secure = ['complaint', 'report'].flatMap(key => actions.get(key) ?? [])
  return <>
    <PageHeader title="单站工作台" />
    {count > 0 && <div className={s.warning} role="alert">
      未确认发布回执 {count} 笔<button type="button" onClick={view.home}>前往总览核对</button>
    </div>}
    <div className={s.run}>
      <div><i aria-hidden="true" />{domain ? domain.host : '/sites/' + site.slug}
        {' · '}{domain ? (domain.status?.live ? '主域名已开放' : '主域名待核对') :
          site.state === 'paused' ? '已暂停' : site.published ? '已发布' : '筹备中'}
        {domain?.status?.expiresAt && ' · SSL 证书有效至 ' + certificateDate(domain.status.expiresAt)}
        {site.revision !== undefined && ' · 网站版本 v' + site.revision}
        {edge.problem && ' · ' + edge.problem}
      </div>
      {site.management?.read && <button type="button" onClick={() => go(site.id, 1)}>管理域名与证书<SymbolIcon name="arrow_forward" /></button>}
    </div>
    <MasterDetail>
      <div className={s.stack}>
        <section className={s.card}>
          <div className={s.title}><h2>本站草稿与最近页面</h2>
            {!!pages && pages.length > 3 && <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? '收起' : '查看全部'}<SymbolIcon name={all ? 'expand_less' : 'expand_more'} /></button>}
          </div>
          <DataTable label="本站页面" columns={['页面名称与路径', '修订与状态', '更新时间', '操作']}
            empty={!locale ? '暂无可读页面' : book === null ? <button type="button" onClick={retry}>暂时无法读取页面，重试</button> :
              !pages ? '正在读取页面…' : !pages.length ? '暂无页面' : undefined}>
            {locale && pages?.slice(0, all ? undefined : 3).map(page => {
              const position = site.position?.pageId === page.id && site.position.locale === locale ? site.position : undefined
              return <tr key={page.id}>
                <td>{page.title} · /{page.role !== 'home' && page.slug}</td>
                <td><StatusBadge tone={page.draft ? 'warning' : 'neutral'}>v{page.revision} · {page.draft ? '有草稿' :
                  page.withdrawn ? '已撤下' : page.publicLocales?.includes(locale) ? '已发布' : '无草稿'}</StatusBadge></td>
                <td>{position ? stamp(position.time) : '—'}</td>
                <td><div className={s.links}>
                  <button type="button" onClick={() => onPage(site.id, page.id, locale, 'edit')}>
                    {(page.permissions?.edit ?? site.permissions.edit) ? '编辑' : '查看'}</button>
                  {site.permissions.preview && (page.permissions?.previewLocales.includes(locale) ?? true) &&
                    <button type="button" onClick={() => onPage(site.id, page.id, locale, 'preview')}>预览</button>}
                  {page.draft && page.permissions?.publish && actions.has('releases') &&
                    <button type="button" onClick={actions.get('releases')?.run}>核对发布</button>}
                </div></td>
              </tr>
            })}
          </DataTable>
        </section>
        <section className={s.card}>
          <div className={s.title}><h2>本站待办收件（单站隔离）</h2>
            {inbox && <button type="button" onClick={inbox.run}>进入收件箱<SymbolIcon name="arrow_forward" /></button>}
          </div>
          {pending === null ? <div className={s.row}><button type="button" onClick={retry}>收件读取失败，重试</button></div> :
            !pending ? <p>正在读取收件…</p> : !pending.length ? <p>暂无常规待办收件</p> : pending.slice(0, 3).map(({ queue, item }) =>
              <div key={queue + item.id} className={s.row}>
                <SymbolIcon name={icons[queue]} /><span>{item.receipt} · {deskTitles[queue]} · {item.subject}</span>
                <StatusBadge tone="warning">{stateLabels[item.state]}</StatusBadge>
                <button type="button" onClick={() => onIntake?.(site, queue, { id: item.id, mine: item.mine })}>处理</button>
              </div>)}
          {secure.length > 0 && <div className={s.row}>
            <SymbolIcon name="lock" /><span>专项保密通道 · 仅授权经办可见</span>
            {secure.map(action => <button type="button" key={action.key} onClick={action.run}>{action.label}</button>)}
          </div>}
        </section>
      </div>
      <div className={s.stack}>
        {quick.length > 0 && <section className={s.card}>
          <div className={s.title}><h2>高频操作</h2></div>
          <div className={s.quick}>{quick.map(([key, icon, label]) =>
            <button type="button" key={key} onClick={actions.get(key)?.run}><SymbolIcon name={icon} />{label}</button>)}</div>
        </section>}
        <section className={s.card}>
          <div className={s.title}><h2>排期与合规预警</h2></div>
          {tasks.slice(0, 3).map(task => <div key={task.id} className={s.row}><SymbolIcon name="schedule" />
            <button type="button" onClick={() => view.openTasks?.(site, task.id)}>
              {task.label}{task.time && ' · ' + stamp(task.time)}</button></div>)}
          {domain?.status?.error && <div className={s.row}><SymbolIcon name="warning" />{domain.status.error}</div>}
          {!tasks.length && !domain?.status?.error && <p>暂无可见排期或网关预警</p>}
          {book?.site.modules.includes('certificates') && actions.has('qualifications') && <div className={s.row}><SymbolIcon name="verified_user" />
            <button type="button" onClick={actions.get('qualifications')?.run}>核对资质与有效期</button></div>}
        </section>
      </div>
    </MasterDetail>
  </>
}

export function SiteWorkspace(props: Props) {
  const { site, view, step, actions, go, business } = props
  const data = useSiteData(props)
  const title = business && businessTitle(business.active) || (step === undefined ? '工作台'
    : step === 0 ? '站点设置与备案' : step === 4 ? '运行维护' : '域名与证书')
  const sites = view.data.sites.filter(row => row.id === site.id || (step === undefined ? row.studio : row.management?.read))
  return <BusinessGuards>{leave => {
    const navigate = (run: () => void) => business ? leave(() => business.guard(run)) : run()
    const open = (key: string, id?: string) => {
      const action = actions.get(key)
      if (!action) return
      if (business && id && (key === 'technical' || key === 'prices')) {
        navigate(() => business.openProduct(key, id))
      } else navigate(action.run)
    }
    const rows = data.pending
    const pending = rows ? Object.fromEntries(deskQueues.filter(q => actions.has(q))
      .map(q => [q, rows.filter(entry => entry.queue === q).length])) : undefined
    return <WorkspaceShell header={<SiteHeader site={site} view={view} title={title} actions={actions} sites={sites}
      navigate={navigate} select={row => step === undefined ? view.content(row)?.run() : go(row.id, step)} />}
      sidebar={<Sidebar {...props} {...data} navigate={navigate} />}>
      {business ? <BusinessNavigation.Provider value={{ active: business.active, actions, open, pending,
        refreshPending: data.retry, productId: business.productId, onEditingChange: business.onEditingChange }}>
        {business.children}
      </BusinessNavigation.Provider> : props.step === undefined ? <Overview {...props} {...data} /> : props.children}
    </WorkspaceShell>
  }}</BusinessGuards>
}
