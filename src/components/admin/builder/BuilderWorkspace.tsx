'use client'

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { BlockPreview, SitePlanPreview } from '../../site/preview'
import '../../site/portal.css'
import { BuilderDashboard, initialWorkbench } from './BuilderDashboard'
import { ContentCatalogue } from './ContentCatalogue'
import { JobManagement } from './JobManagement'
import { StudioFrame, useStudioLeave } from './StudioHeader'
import { ProjectDesk } from './ProjectDesk'
import { projectRead, validProject } from './project-view'
import type { ProjectView } from '../../../lib/builder/project-contract'
import { proofId } from '../../../lib/builder/proof-contract'
import { ProofDesk } from './ProofDesk'
import { RedesignDesk } from './RedesignDesk'
import type { LandingAction } from './workbench-actions'
import { clearWorkbenchReturn } from './workbench-return'
import { workPosition } from './work-position'
import { deskTitles, type IntakeView, type WorkbenchQuery, type WorkbenchSite, type WorkPosition } from '../../../lib/builder/workbench-contract'
import { IntakeDesk } from './IntakeDesk'
import { IntakeManagement } from './IntakeManagement'
import { DiscoveryDesk } from './DiscoveryDesk'
import { discoveryTitles, type DiscoveryPoint } from './discovery-view'
import type { DiscoveryTarget } from '../../../lib/discovery/contract'
import type { DeskQueue } from '../../../lib/intake/desk-contract'
import { ProtectedDesk } from './ProtectedDesk'
import type { ProtectedQueue } from '../../../lib/intake/protected-contract'
import { EditionDesk, type EditionSection } from './EditionDesk'
import { CreateSiteWizard } from './CreateSiteWizard'
import { AssistantConfig } from './AssistantConfig'
import { OfflineAssistant } from './OfflineAssistant'
import type { UndoRecord } from './assistant-contract'
import { DraftPreview, type PreviewProps } from './DraftPreview'
import { NavigationPreview } from './NavigationPreview'
import { ImageLibrary } from './ImageLibrary'
import { PageStudio, type Destination } from './PageStudio'
import { clearDraftRedo } from './draft-redo'
import { clearPublicationJournal, type PublicationJournal } from './publication-journal'
import { PublicationInbox } from './PublicationRecovery'
import { PublishPanel, ReleaseHeading, RestorePanel } from './PublishPanel'
import { ReleaseDeskPanel, type ReleaseSection } from './ReleaseDesk'
import { scopeLabels, validReleaseDesk } from './release-view'
import type { ReleaseDesk, ReleaseField } from '../../../lib/builder/publication-contract'
import { SiteSettings } from './SiteSettings'
import { ThemeTrial } from './ThemeTrial'
import { SiteManagement } from './SiteManagement'
import { ExchangeDesk } from './ExchangeDesk'
import { ExitDesk } from './ExitDesk'
import { transferPath, validExchange, validExit } from './transfer-view'
import type { ExchangeReceipt, ExchangeView } from '../../../lib/builder/exchange-contract'
import type { ExitReceipt, ExitView } from '../../../lib/builder/exit-contract'
import { ContinuityDesk } from './ContinuityDesk'
import { MonitorDesk } from './MonitorDesk'
import { monitorPath, validMonitor } from './monitor-view'
import { monitorSections, type MonitorReceipt, type MonitorView, type MonitorSection } from '../../../lib/builder/monitor-contract'
import { continuityPath, validContinuity, type ContinuitySection } from './continuity-view'
import type { ContinuityReceipt, ContinuityView } from '../../../lib/builder/continuity-contract'
import { DomainDesk } from './DomainDesk'
import { domainPath, validDomainView, type DomainReceipt } from './domain-view'
import type { DomainView } from '../../../lib/builder/domain-contract'
import { ChannelManagement } from './ChannelManagement'
import { FootageManagement } from './FootageManagement'
import { EnterpriseManagement } from './EnterpriseManagement'
import { SharingManagement } from './SharingManagement'
import { SpecialManagement } from './SpecialManagement'
import { DeliveryManagement } from './DeliveryManagement'
import { TechnicalManagement } from './TechnicalManagement'
import { SupplyManagement } from './SupplyManagement'
import { MarketManagement } from './MarketManagement'
import { NewsManagement } from './NewsManagement'
import type { NewsView } from '../../../lib/builder/news-contract'
import { DocumentManagement } from './DocumentManagement'
import { CertificateManagement } from './CertificateManagement'
import { validChannelReview } from './channel-view'
import type { ChannelReview } from '../../../lib/builder/channels-contract'
import type { SiteReview } from '../../../lib/builder/settings-contract'
import {
  canCheckRelease, canOpenReleases, canReadHistory, canRestoreHistory, type BuilderAccess, type CreationReceipt, type HistoryVersion, type Issue, type Locale, type PageSnapshot,
  type PageSummary, type PublishScope, type SelectedTarget, type SiteContext,
} from './contracts'
import type { SiteLanguages } from './site-translation'
import { AccessChanged, bootstrap, readHistory, readManagement, readSettings, readSite, readSiteLanguages, readSnapshot, resumeCreation, type HistoryTarget, type Identity, type SiteBook } from './reader'
import { defaultIntent, planFor } from './starter'
import { accessLost, api, numericId, requestKey } from './transport'
import { Dialog, Notice, Viewport, type IssueDestination } from './ui'
import s from './studio.module.css'
import n from './navigation-review.module.css'

export type BuilderWorkspaceProps = Identity & {
  assistEnabled?: boolean; startCreate?: boolean; startOverview?: boolean
  landing?: { siteId: string; action: LandingAction; productId?: string; locale?: Locale }
}
type NewsRoute = { kind: NewsView; focusId?: string; focusPath?:string; scheduleId?:string }
type Route =
  | { kind: 'edit'; focusPath?: string; position?: WorkPosition; expected?:PreviewProps['expected']; newPage?: boolean }
  | { kind: 'assist'; blockKey?: string; undoRequestId?: string }
  | { kind: 'appearance' | 'navigation' | 'translation' | 'settings'; focusPath?: string }
  | { kind: 'domains' | 'domainOps'; receipt?: DomainReceipt; host?: string; tls?: boolean }
  | { kind: 'continuity'; section: ContinuitySection; receipt?: ContinuityReceipt }
  | { kind: 'monitor'; section: MonitorSection; receipt?: MonitorReceipt }
  | { kind: 'exchange'; receipt?: ExchangeReceipt; connectionId?:string; batchId?:string }
  | { kind: 'offboard'; receipt?: ExitReceipt }
  | { kind: 'navigationPreview' }
  | { kind: 'trial'; blockKey?: string }
  | { kind: 'preview'; expected?:PreviewProps['expected']; blockKey?:string; editionJobId?:string }
  | { kind: 'images' }
  | { kind: 'project'; startHandover?:boolean }
  | { kind: 'proof' | 'redesign'; initialId?:string }
  | { kind: 'footage' | 'documents' | 'qualifications' | 'profiles' | 'units' | 'sharing' | 'delivery' | 'technical' | 'supply'; focusId?:number }
  | { kind: 'prices' | 'procurement' | 'disclosures'; focusId?:number }
  | { kind: 'journal' | 'tour' | 'application'; focusId?:string }
  | NewsRoute
  | { kind: 'links' | 'accounts'; fromBrand?: boolean; focusId?:string }
  | { kind: 'publish'; scope: PublishScope; candidateId?:string; fromLibrary?:'journal'|'tour'|'application'; changeId?:string; fromDesk?:boolean }
  | { kind: ReleaseSection; changeId?:string; scheduleId?:string }
  | { kind: 'history'; filter?: HistoryTarget }
type Location = { siteId: string; pageId?: string; locale: Locale; route: Route; from?: Location }
function linkedProofSite(hash: string) {
  const [prefix,siteId,recordId,extra] = hash.split('/')
  return prefix === '#proof' && numericId(siteId) && proofId(recordId) && extra === undefined ? siteId : undefined
}
function forgetProofLink() {
  if (window.location.hash.startsWith('#proof/')) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  }
}
function isNewsView(kind: Route['kind']): kind is NewsView {
  return kind === 'news' || kind === 'writeNews' || kind === 'translations' ||
    kind === 'newsTasks' || kind === 'newsDisplay'
}
function isNewsRoute(route: Route): route is NewsRoute {
  return isNewsView(route.kind)
}
function canPreviewNavigation({site,pages,navigation}: SiteBook) {
  return !!navigation && site.published && site.state === 'active' && site.permissions.configure && site.permissions.preview &&
    pages.some(page => page.role === 'home' && page.slug === 'home' && site.locales.some(locale =>
      (locale === 'zh' || site.liveEnglish) && page.permissions?.previewLocales.includes(locale) &&
      page.permissions.readLocales.includes(locale)))
}
const siteField = (path?: string) => path === '/site/name' || path === '/site/shortName'
type Scene =
  | { kind: 'loading' | 'denied' }
  | { kind: 'failed'; retry: () => void }
  | { kind: 'proofUnavailable'; access: BuilderAccess }
  | { kind: 'dashboard'; access: BuilderAccess; sites: SiteContext[]; initial?: WorkbenchQuery
      startAction?: LandingAction; startProduct?: string; startLocale?: Locale; startPlatform?: boolean; startDomains?: boolean;
      returnPoint: Awaited<ReturnType<typeof bootstrap>>['returnPoint'] }
  | { kind: 'intake'; access: BuilderAccess; site: WorkbenchSite; view: IntakeView | ProtectedQueue
      focus?: { placement:string; locale:Locale } }
  | { kind:'discovery'; access:BuilderAccess; site:WorkbenchSite; point?:DiscoveryPoint }
  | { kind: 'wizard'; access: BuilderAccess; enterpriseId?: string; copySiteId?: string; fromConfig?: boolean }
  | { kind: 'editions'; access: BuilderAccess; section: EditionSection; jobId?:string }
  | { kind: 'example'; access: BuilderAccess }
  | { kind: 'assistConfig'; access: BuilderAccess }
  | { kind: 'site'; access: BuilderAccess; book: SiteBook; current?: PageSummary; location: Location
      snapshot?: PageSnapshot; sourceTitle?: string; versions?: HistoryVersion[]; languages?: SiteLanguages; settings?: SiteReview; domains?: DomainView
      channels?: ChannelReview; desk?: ReleaseDesk; project?: ProjectView; continuity?: ContinuityView; monitor?: MonitorView
      exchange?: ExchangeView; offboard?: ExitView
      resumeNotice?: string; writer?: ReturnType<typeof workPosition> }

/** Only the server-projected identity is passed through the RSC boundary. The
 * transport is built here, and the session binding never goes into a URL,
 * component key, data attribute, persistent storage or error message. */
export function BuilderWorkspace(props: BuilderWorkspaceProps) {
  return <Workspace key={JSON.stringify([props.actorId, props.role, props.assistEnabled, props.startCreate, props.startOverview, props.landing])} {...props} />
}

function Workspace({ actorId, role, assistEnabled: assistSwitch = false, startCreate = false, startOverview = false, landing }: BuilderWorkspaceProps) {
  const [assistActive, setAssistActive] = useState(false)
  const assistEnabled = assistSwitch && assistActive
  const [screen, setScreen] = useState<Scene>({ kind: 'loading' })
  const root = useRef<HTMLDivElement>(null)
  const generation = useRef<AbortController | undefined>(undefined)
  const activeScope = useRef<string | undefined>(undefined)
  const journal = useRef<PublicationJournal | undefined>(undefined)
  const returnTo = useRef<WorkbenchQuery | undefined>(undefined)
  const returnPoint = useRef<Awaited<ReturnType<typeof bootstrap>>['returnPoint'] | undefined>(undefined)
  const discovery = useRef<{site:WorkbenchSite;point:DiscoveryPoint} | undefined>(undefined)
  const selectedSite = useRef<string | undefined>(undefined)
  const contentSite = useRef<string | undefined>(undefined)
  const entry = useRef(landing)
  const cursor = useRef<ReturnType<typeof workPosition> | undefined>(undefined)
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const moveFocus = useRef(false)
  const load = useCallback(() => {
    generation.current?.abort()
    const next = new AbortController()
    generation.current = next
    setScreen({ kind: 'loading' })
    return next.signal
  }, [])
  const deny = useCallback(() => {
    generation.current?.abort()
    clearTimeout(expiry.current)
    cursor.current?.close()
    cursor.current = undefined
    returnTo.current = undefined
    returnPoint.current = undefined
    discovery.current = undefined
    selectedSite.current = undefined
    contentSite.current = undefined
    entry.current = undefined
    activeScope.current = undefined
    journal.current?.close()
    journal.current = undefined
    clearPublicationJournal()
    clearDraftRedo()
    clearWorkbenchReturn()
    setAssistActive(false)
    setScreen({ kind: 'denied' })
  }, [])
  const finishPosition = useCallback(async () => {
    const previous = cursor.current
    if (!previous) return
    await previous.flush()
    previous.close()
    if (cursor.current === previous) cursor.current = undefined
  }, [])
  const home = useCallback(async function refresh(created?: CreationReceipt | 'platform' | 'domains' | 'wizard' | 'tryAssist', copySiteId?: string, enterpriseId?: string) {
    const signal = load()
    discovery.current = undefined
    try {
      await finishPosition()
      if (signal.aborted) return
      activeScope.current = undefined
      clearTimeout(expiry.current)
      const requestedAt = Date.now()
      const hash = !created && window.location.hash.startsWith('#proof/') ? window.location.hash : ''
      const linkedSite = linkedProofSite(hash)
      const start = await bootstrap({ actorId, role }, signal, journal.current, typeof created === 'object' ? created.siteId : linkedSite)
      if (signal.aborted) {
        if (start.publications !== journal.current) start.publications?.close()
        return
      }
      journal.current = start.publications
      returnPoint.current = start.returnPoint
      setAssistActive(start.assistAvailable)
      const scopeKey = requestKey()
      activeScope.current = scopeKey
      if (start.expiresIn != null) {
        const end = requestedAt + start.expiresIn
        const expire = () => {
          if (activeScope.current !== scopeKey) return
          if (Date.now() >= end) return deny()
          expiry.current = setTimeout(expire, Math.min(end - Date.now(), 2_147_483_647))
        }
        expire()
        if (signal.aborted) return
      }
      const management = start.platform.lifecycle && (created === 'wizard' || created === 'tryAssist')
        ? await readManagement(start.request, signal) : undefined
      if (signal.aborted) return
      const access: BuilderAccess = {
        request: start.request,
        session: {
          role: start.role, account: start.account, scopeKey, platform: start.platform, management,
          tasks: start.tasks, roleLabel: start.roleLabel, canRecord: start.canRecord,
          requestNamespace: actorId, publications: start.publications, draftRedo: start.draftRedo,
          onAccessLost: () => { if (activeScope.current === scopeKey) deny() },
        },
      }
      if (hash) {
        if (window.location.hash !== hash) return void refresh()
        entry.current = undefined
        returnTo.current = initialWorkbench
        const site = start.sites.find(item => item.id === linkedSite && item.permissions.proof)
        if (!site) return setScreen({ kind:'proofUnavailable', access })
        selectedSite.current = site.id
        return setScreen({ kind:'site', access, book:{site,pages:[]},
          location:{siteId:site.id,locale:'zh',route:{kind:'proof'}} })
      }
      if ((created === 'wizard' || created === 'tryAssist') && start.platform.create) {
        return setScreen({ kind: 'wizard', access, copySiteId, enterpriseId, fromConfig: created === 'tryAssist' && start.platform.assistant })
      }
      if (typeof created === 'object') {
        // Founding a site changes the actor's grants inside the transaction.
        // Enter its editor only through a fresh, server-issued session scope.
        if (!start.sites.some(site => site.id === created.siteId && site.permissions.edit)) return deny()
        return open(access, { siteId: created.siteId, pageId: created.pageIds.home, locale: 'zh', route: { kind: 'edit' } })
      }
      const hint = await start.returnPoint.take(signal)
      if (signal.aborted) return
      const target = entry.current
      entry.current = undefined
      if (target) selectedSite.current = target.siteId
      else if (hint && !returnTo.current) {
        returnTo.current = hint.query
        selectedSite.current = hint.siteId
      }
      setScreen({ kind: 'dashboard', access, sites: start.sites, initial: returnTo.current,
        startAction: target?.action, startProduct: target?.productId, startLocale: target?.locale,
        startPlatform: created === 'platform', startDomains: created === 'domains', returnPoint: start.returnPoint })
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof AccessChanged) deny()
      else setScreen({ kind: 'failed', retry: () => void refresh(created, copySiteId, enterpriseId) })
    }
  }, [actorId, role, load, deny, finishPosition])
  useEffect(() => {
    function onLogout(event: Event) {
      const node = event.target
      const target = node instanceof HTMLFormElement ? node.action :
        node instanceof Element ? node.closest<HTMLAnchorElement>('a[href]')?.href : undefined
      if (!target) return
      const url = new URL(target, document.baseURI)
      if (url.origin === window.location.origin && /^\/(?:admin|api\/users)\/logout\/?$/.test(url.pathname)) deny()
    }
    function onRestore(event: PageTransitionEvent) { if (event.persisted) void home() }
    document.addEventListener('click', onLogout, true)
    document.addEventListener('submit', onLogout, true)
    window.addEventListener('pageshow', onRestore)
    const returning = performance.getEntriesByType?.('navigation').some(item =>
      (item as PerformanceNavigationTiming).type === 'back_forward')
    if (returning) entry.current = undefined
    void home(startCreate && !returning ? 'wizard' : undefined)
    return () => {
      document.removeEventListener('click', onLogout, true)
      document.removeEventListener('submit', onLogout, true)
      window.removeEventListener('pageshow', onRestore)
      generation.current?.abort(); activeScope.current = undefined
      clearTimeout(expiry.current)
      cursor.current?.close(); cursor.current = undefined
      journal.current?.close(); journal.current = undefined
    }
  }, [home, deny, startCreate])
  useEffect(() => {
    if (screen.kind !== 'dashboard' && screen.kind !== 'proofUnavailable') return
    function followLink() {
      if (window.location.hash.startsWith('#proof/')) void home()
    }
    window.addEventListener('hashchange', followLink)
    return () => window.removeEventListener('hashchange', followLink)
  }, [home, screen.kind])
  const currentAccess = 'access' in screen ? screen.access : undefined
  useEffect(() => {
    if (!currentAccess) return
    let pending: AbortController | undefined
    function check() {
      if (!currentAccess || document.hidden) return
      pending?.abort()
      const read = new AbortController()
      pending = read
      void currentAccess.request({ method: 'GET', path: api + '/workbench' }, read.signal).then(reply => {
        if (!read.signal.aborted && accessLost(reply.status)) currentAccess.session.onAccessLost()
      }).catch(() => { /* A transient network failure must not discard an open draft. */ })
    }
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('qianyu-account-access')
    if (channel) channel.onmessage = check
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      pending?.abort()
      channel?.close()
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [currentAccess])
  useLayoutEffect(() => {
    if (screen.kind === 'loading') return
    // Preserve focus on field-level issues and native dialogs.
    if (moveFocus.current && !root.current?.contains(document.activeElement)) root.current?.focus()
    moveFocus.current = true
  }, [screen])

  async function open(access: BuilderAccess, location: Location) {
    if (access.session.scopeKey !== activeScope.current) return
    const { siteId, pageId, locale, route } = location
    const signal = load()
    try {
      await finishPosition()
      if (signal.aborted) return
      const book = await readSite(access.request, siteId, locale, signal)
      if (signal.aborted) return
      const { site, pages } = book
      const grant = site.permissions
      const candidates = pages.filter(p => route.kind === 'preview' ? p.permissions?.previewLocales.includes(locale) :
        route.kind === 'history' ? canReadHistory(site,'page',p) : p.permissions?.readable)
      const first = (list: PageSummary[]) => list.find(p => p.role === 'home' && p.slug === 'home') ?? list[0]
      const current = pageId ? candidates.find(p => p.id === pageId) :
        (route.kind === 'edit' && first(candidates.filter(p => p.permissions?.edit))) || first(candidates)
      if ((route.kind === 'edit' && route.newPage && (!grant.createPage || locale !== 'zh' || site.state === 'paused')) ||
          (route.kind === 'preview' && (!grant.preview || !current)) ||
          (route.kind === 'trial' && (!grant.preview || !grant.edit || !current?.permissions?.previewLocales.includes(locale))) ||
          (route.kind === 'images' && !grant.edit && !grant.upload) ||
          ((route.kind === 'project' || route.kind === 'proof' || route.kind === 'redesign') && !grant[route.kind]) ||
          ((route.kind === 'footage' || route.kind === 'documents' || route.kind === 'qualifications' ||
            route.kind === 'profiles' || route.kind === 'units' || route.kind === 'sharing' ||
            route.kind === 'journal' || route.kind === 'tour' || route.kind === 'application' ||
            route.kind === 'delivery' || route.kind === 'technical' || route.kind === 'supply' ||
            route.kind === 'prices' || route.kind === 'procurement' || route.kind === 'disclosures') && !grant[route.kind]) ||
          ((route.kind === 'appearance' || route.kind === 'navigation' || route.kind === 'settings' || route.kind === 'translation') && !grant.configure) ||
          ((route.kind === 'domains' || route.kind === 'domainOps') && !grant.configure) ||
          (route.kind === 'domainOps' && !access.session.platform?.lifecycle) ||
          (route.kind === 'continuity' && (!grant.configure || !access.session.platform?.[route.section])) ||
          (route.kind === 'monitor' && !grant[route.section]) ||
          ((route.kind === 'exchange' || route.kind === 'offboard') && !grant[route.kind]) ||
          (route.kind === 'navigationPreview' && !canPreviewNavigation(book)) ||
          (route.kind === 'publish' && !canCheckRelease(site,route.scope,pages,current?.id))) return deny()
      const scene: Scene = { kind: 'site', access, location, current, book }
      if (isNewsRoute(route)) {
        const news = site.news
        if (!news || !site.modules.includes('news') || (route.kind === 'writeNews' && !news.create) ||
            (route.kind === 'translations' && !news.translate) || (route.kind === 'newsDisplay' && !news.design)) return deny()
        // A task may have been reassigned between opening D and clicking it.
        // Only carry an object id still present in this fresh personal queue.
        if (route.kind === 'newsTasks' && route.focusId && !news.tasks.some(task => task.id === route.focusId)) {
          scene.location = { ...location, route: { kind: 'newsTasks' } }
        }
      } else if (route.kind === 'edit' && current?.role === 'feature' && current.slug.startsWith('applications/')) {
        if (!grant.application) return deny()
        scene.location = { ...location, route:{kind:'application',focusId:current.id} }
      } else if (route.kind === 'edit' || route.kind === 'assist') {
        if (!current || (route.kind === 'assist' && !current.permissions?.edit)) return deny()
        const snapshot = await readSnapshot(access.request)({ siteId, pageId: current.id, locale }, signal)
        if (signal.aborted) return
        if (snapshot === 'denied') return deny()
        if (snapshot.revision !== current.revision) throw new Error('Changed during read')
        scene.snapshot = snapshot
        if (route.kind === 'assist' && (!snapshot.assistAvailable || route.undoRequestId !== snapshot.assistUndo)) {
          scene.location = { ...location, route: { kind: 'edit', focusPath: locale === 'en' ? '/title' : '/blocks/projects/variant' } }
          scene.resumeNotice = '助手或当前草稿已变化，请核对最新内容。仍可手工编辑。'
        }
        if (route.kind === 'edit' && route.position) {
          const { position } = route
          if (position.pageId !== current.id || position.locale !== locale || !current.permissions?.edit) return deny()
          if (position.blockKey) {
            if (snapshot.fields.layout.some(block => block.blockKey === position.blockKey)) {
              scene.location = { ...location, route: { ...route, focusPath: '/blocks/' + position.blockKey + '/title' } }
            } else scene.resumeNotice = '上次编辑的区块已移除或当前无法编辑，已回到原页面。'
          }
          if (!scene.resumeNotice && position.revision !== snapshot.revision) {
            scene.resumeNotice = '上次编辑的是 v' + position.revision + '，已打开当前版本 v' + snapshot.revision + '。'
          }
        }
        if (scene.location.route.kind === 'edit' && current.permissions?.edit && snapshot.positionVersion !== undefined) {
          scene.writer = workPosition(access, snapshot)
          cursor.current = scene.writer
        }
        if (scene.location.route.kind === 'assist' && locale === 'en') {
          const original = await readSnapshot(access.request)({ siteId, pageId: current.id, locale: 'zh' }, signal)
          if (signal.aborted) return
          if (original === 'denied') return deny()
          if (original.revision !== snapshot.revision) throw new Error('Changed during read')
          scene.sourceTitle = original.fields.title
        }
      } else if (route.kind === 'links' || route.kind === 'accounts') {
        if (!grant[route.kind]) return deny()
        const reply = await access.request({ method:'GET',path:api + '/sites/' + siteId + '/channels/' + route.kind },signal)
        if (signal.aborted) return
        if (accessLost(reply.status)) return deny()
        if (reply.status !== 200 || !validChannelReview(reply.body,siteId,route.kind)) throw new Error('Invalid channel review')
        scene.channels = reply.body
      } else if (route.kind === 'releases' || route.kind === 'releaseRules' || route.kind === 'releaseAudit') {
        if (route.kind === 'releases' ? !canOpenReleases(site) : !grant[route.kind]) return deny()
        const reply = await access.request({method:'GET',path:api + '/sites/' + siteId + '/changes'},signal)
        if (signal.aborted) return
        if (accessLost(reply.status)) return deny()
        if (reply.status !== 200 || !validReleaseDesk(reply.body,site)) throw new Error('Invalid release desk')
        scene.desk = reply.body
      } else if (route.kind === 'project') {
        const reply = await access.request(projectRead(siteId),signal)
        if (signal.aborted) return
        if (accessLost(reply.status)) return deny()
        if (reply.status !== 200 || !validProject(reply.body,siteId)) throw new Error('Invalid project')
        scene.project = reply.body
      } else if (route.kind === 'domains' || route.kind === 'domainOps') {
        const reply = await access.request({ method: 'GET', path: domainPath(siteId) }, signal)
        if (signal.aborted) return
        if (accessLost(reply.status)) return deny()
        if (reply.status !== 200 || !validDomainView(reply.body, siteId) ||
            reply.body.revision !== site.revision) throw new Error('Invalid domain view')
        if (route.kind === 'domainOps' && !reply.body.operate) return deny()
        scene.domains = reply.body
        scene.settings = await readSettings(access.request, site, signal)
      } else if (route.kind === 'exchange' || route.kind === 'offboard') {
        const reply = await access.request({ method:'GET', path:transferPath(siteId,route.kind) },signal)
        if (signal.aborted) return
        if (accessLost(reply.status)) return deny()
        if (reply.status !== 200) throw new Error('Transfer unavailable')
        if (route.kind === 'exchange') {
          if (!validExchange(reply.body,site)) throw new Error('Invalid exchange view')
          scene.exchange = reply.body
        } else {
          if (!validExit(reply.body,site)) throw new Error('Invalid exit view')
          scene.offboard = reply.body
        }
      } else if (route.kind === 'monitor') {
        const reply = await access.request({method:'GET', path:monitorPath(siteId)},signal)
        if (signal.aborted) return
        if (accessLost(reply.status)) return deny()
        const view = reply.body
        if (reply.status !== 200 || !validMonitor(view,siteId) || view.revision !== site.revision) throw new Error('Invalid monitor view')
        if (!view.access[route.section] || monitorSections.some(key => view.access[key] !== !!grant[key])) return deny()
        scene.monitor = view
      } else if (route.kind === 'continuity') {
        const reply = await access.request({ method:'GET', path:continuityPath(siteId) }, signal)
        if (signal.aborted) return
        if (accessLost(reply.status)) return deny()
        if (reply.status !== 200 || !validContinuity(reply.body, siteId)) throw new Error('Invalid continuity view')
        if (!reply.body[route.section] || (reply.body.recovery && !access.session.platform?.recovery) ||
            (reply.body.environment && !access.session.platform?.environment)) return deny()
        scene.continuity = reply.body
      } else if (route.kind === 'settings') {
        scene.settings = await readSettings(access.request, site, signal)
      } else if (route.kind === 'translation' && site.locales.includes('en')) {
        scene.languages = await readSiteLanguages(access.request, site.id, signal, { book, locale })
      } else if (route.kind === 'history') {
        if (!grant.history) return deny()
        const target: HistoryTarget = route.filter ?? (current
          ? { scope: 'page', objectId: current.id }
          : { scope: canReadHistory(site,'appearance') ? 'appearance' : 'navigation', objectId: siteId })
        if (target.scope === 'page' ? !candidates.some(p => p.id === target.objectId) :
            target.objectId !== siteId || !canReadHistory(site,target.scope)) return deny()
        scene.location = { ...location, route: { kind: 'history', filter: target } }
        scene.versions = await readHistory(access.request, siteId, target, signal)
      }
      if (!signal.aborted) {
        selectedSite.current = siteId
        setScreen(scene)
      }
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof AccessChanged) deny()
      else setScreen({ kind: 'failed', retry: () => void open(access, location) })
    }
  }

  function content() {
    if (screen.kind === 'loading') return <div className={s.studio}><div className={s.panel}
      role="status" aria-busy="true">正在读取有权管理的内容…</div></div>
    if (screen.kind === 'failed') return <div className={s.studio}><div className={s.panel}>
      <Notice tone="danger">读取未完成，或内容在读取时发生变化。请重试。旧版站点仍由原后台管理。</Notice>
      <div className={s.row}><button type="button" onClick={screen.retry}>重新读取</button>
        <button type="button" onClick={() => { forgetProofLink(); void home() }}>返回工作台</button></div>
    </div></div>
    if (screen.kind === 'proofUnavailable') return <div className={s.studio}><div className={s.panel}>
      <Notice tone="warning">无法打开这次试阅。请核对登录账号、邀请范围和有效期，或联系项目负责人。</Notice>
      <button type="button" onClick={() => { forgetProofLink(); void home() }}>返回工作台</button>
    </div></div>
    if (screen.kind === 'denied' || !('access' in screen)) return <div className={s.studio}><div className={s.panel}>
      <Notice tone="warning">账号或可管理范围发生变化。已关闭编辑，请重新核对登录状态。</Notice>
      <button type="button" onClick={() => void home()}>重新读取授权站点</button>
      <a href="/admin/login">重新登录</a>
    </div></div>
    const { access } = screen
    const origin = discovery.current
    const from = screen.kind === 'site' ? screen.location.from : undefined
    const originLabel = from?.route.kind === 'project' ? '项目概览与交付' : from?.route.kind === 'settings' ? '站点设置' :
      from?.route.kind === 'releases' ? '发布中心' : origin?.point.section && discoveryTitles[origin.point.section]
    const backLabel = originLabel ?? (contentSite.current ? '内容管理' : '网站')
    const dashboard = () => {
      if (activeScope.current !== access.session.scopeKey) return
      if (from) return void open(access,from)
      if (!origin) return void home()
      const signal = load()
      void finishPosition().then(() => {
        if (signal.aborted || activeScope.current !== access.session.scopeKey) return
        discovery.current = undefined
        setScreen({kind:'discovery',access,...origin})
      })
    }
    const launch = (siteId: string, route: Route, pageId?: string, locale: Locale = 'zh') =>
      void open(access, { siteId, route, pageId, locale })
    const create = access.session.platform?.create
    const configAccess = role === 'super_admin' && access.session.platform?.assistant
    const assist = {
      ...access, dashboard,
      renderPlan: (input: Parameters<typeof SitePlanPreview>[0]) => <SitePlanPreview {...input} />,
      renderBlock: (input: Parameters<typeof BlockPreview>[0]) => <BlockPreview {...input} />,
      created: (result: CreationReceipt) => void home(result),
    }
    if (screen.kind === 'assistConfig' && configAccess) return <AssistantConfig access={access}
      enabled={assistSwitch} onChange={setAssistActive} onBack={dashboard}
      onTry={create ? () => void home('tryAssist') : undefined} />
    if (screen.kind === 'editions') return <EditionDesk {...access} initial={screen.section} initialJobId={screen.jobId}
      onBack={dashboard} onPreview={(editionJobId,siteId,pageId,language,blockKey) =>
        launch(siteId,{kind:'preview',editionJobId,blockKey},pageId,language)}
      onReview={(siteId, kind) => launch(siteId, kind === 'module'
        ? { kind:'settings', focusPath:'/site/catalogMode' } : { kind:'releases' })} />
    if (screen.kind === 'discovery') {
      const {site} = screen
      const openSource = (target:DiscoveryTarget|DeskQueue,point:DiscoveryPoint) => {
        if (!site.discovery || access.session.scopeKey !== activeScope.current) return
        const {locale} = point
        if (typeof target === 'string') {
          if (!site.intake?.[target]) return
          discovery.current = {site,point}
          return setScreen({kind:'intake',access,site,view:target})
        }
        const {kind,id,path} = target
        if (kind === 'routes') {
          if (!site.intake?.routes || String(id) !== site.id || !path.startsWith('/routes/')) return
          discovery.current = {site,point}
          return setScreen({kind:'intake',access,site,view:kind,focus:{placement:path.slice(8),locale}})
        }
        if (kind === 'products' || kind === 'redirect') return
        discovery.current = {site,point}
        if (kind === 'edit') return launch(site.id,{kind,focusPath:path},String(id),locale)
        if (kind === 'navigation' || kind === 'settings') {
          const focusPath = kind === 'navigation' && /\/[0-9]+$/.test(path) ? path + '/targetKind' : path
          return launch(site.id,{kind,focusPath},undefined,locale)
        }
        if (kind === 'links') return launch(site.id,{kind,focusId:path.split('/').at(-1)},undefined,locale)
        if (kind === 'news') return launch(site.id,{kind:locale === 'en' ? 'translations' : 'news',
          focusId:String(id),focusPath:'/' + locale + path},undefined,locale)
        if (kind === 'technical') return launch(site.id,{kind,focusId:id},undefined,locale)
        launch(site.id,{kind:path === '/disclosure' ? 'disclosures' : 'procurement',focusId:id},undefined,locale)
      }
      return <DiscoveryDesk {...access} site={site} initial={screen.point} onBack={dashboard}
        backLabel={backLabel} openSource={openSource}/>
    }
    if (screen.kind === 'intake') {
      const { site, view } = screen
      if (view === 'complaint' || view === 'report') {
        return <ProtectedDesk {...access} site={site} queue={view} onBack={dashboard} backLabel={backLabel} />
      }
      if (view !== 'routes' && view !== 'contacts') {
        return <StudioFrame navigation={{account:access.session.account,roleLabel:access.session.roleLabel,
          overview:dashboard,area:'content',currentTaskLabel:deskTitles[view]}}>
          <IntakeDesk {...access} site={site} queue={view} onBack={dashboard} backLabel={backLabel} />
        </StudioFrame>
      }
      return <IntakeManagement {...access} site={site} view={view} onBack={dashboard} backLabel={backLabel} focus={screen.focus}
        onProfile={() => launch(site.id, { kind: 'settings', focusPath: '/site/contact' })}
        onPage={(id, lang) => launch(site.id, { kind: 'edit', focusPath: '/intakePlacement' }, id, lang)} />
    }
    if (screen.kind === 'dashboard') return <BuilderDashboard {...access} initial={screen.initial}
      startOverview={startOverview} selectedId={selectedSite.current} startAction={screen.startAction}
      startContent={contentSite.current} startProduct={screen.startProduct} startLocale={screen.startLocale}
      remember={query => { returnTo.current = query }}
      rememberContent={id => { contentSite.current = id; if (id) selectedSite.current = id }}
      renderContent={(site, section, productId, preferredLocale, onEditingChange) => {
        const initialLocale = preferredLocale && site.locales.includes(preferredLocale)
          ? preferredLocale : site.readLocale ?? site.locales[0]
        return section === 'jobs' ?
          <JobManagement {...access} site={site} onEditingChange={onEditingChange} /> :
          <ContentCatalogue siteId={site.id} mode={section} request={access.request} locales={site.locales}
            initialLocale={initialLocale} initialProductId={productId} onAccessLost={access.session.onAccessLost}
            onEditingChange={onEditingChange} />
      }}
      onNative={async (path, siteId) => {
        const query = returnTo.current
        const signal = generation.current?.signal
        if (activeScope.current !== access.session.scopeKey || !signal || signal.aborted) return
        selectedSite.current = siteId
        const active = () => activeScope.current === access.session.scopeKey &&
          !signal.aborted && returnTo.current === query && selectedSite.current === siteId
        if (query) await screen.returnPoint.save({ siteId, query }, active)
        if (active()) window.location.assign(path)
      }}
      onCopy={create ? siteId => {
        if (activeScope.current !== access.session.scopeKey) return
        selectedSite.current = siteId
        void home('wizard', siteId)
      } : undefined}
      onIntake={(site, view) => {
        const allowed = view === 'complaint' ? site.native.inbox : view === 'report' ? site.native.reports : site.intake?.[view]
        if (activeScope.current !== access.session.scopeKey || !allowed) return
        selectedSite.current = site.id
        setScreen({ kind: 'intake', access, site, view })
      }}
      startPlatform={screen.startPlatform} startDomains={screen.startDomains}
      onCreateFor={create ? enterpriseId => void home('wizard', undefined, enterpriseId) : undefined}
      onEditions={access.session.platform?.editions
        ? () => setScreen({ kind:'editions', access, section:'catalog' }) : undefined}
      tools={<>
        {access.session.platform?.editions && <button type="button"
          onClick={() => setScreen({ kind:'editions', access, section:'catalog' })}>模块、主题与模板发行</button>}
        {access.session.platform?.fleet && <button type="button"
          onClick={() => setScreen({ kind:'editions', access, section:'jobs' })}>资源与批量作业</button>}
        {configAccess && <button type="button" onClick={() => setScreen({ kind: 'assistConfig', access })}>
          模型与接口
        </button>}
      </>}
      receipts={!!access.session.publications?.list().length && <PublicationInbox {...access} sites={screen.sites} refresh={dashboard}
        open={entry => launch(entry.siteId, { kind: 'publish', scope: entry.scope, changeId:entry.changeId },
          entry.scope === 'page' ? entry.objects[0].id : undefined)} />}
      onCreate={create ? () => void home('wizard') : undefined}
      onExample={create ? () => setScreen({ kind: 'example', access }) : undefined}
      onOpen={(siteId, action, locale, position, thumbnail) => {
        if (typeof action === 'object' && action.kind === 'discovery') {
          if (activeScope.current !== access.session.scopeKey || !action.site.discovery || action.site.id !== siteId) return
          selectedSite.current = siteId
          return setScreen({kind:'discovery',access,site:action.site})
        }
        if (typeof action === 'object') return launch(siteId, action)
        if (action === 'newPage') return launch(siteId, { kind: 'edit', newPage: true })
        if (action === 'edit') return launch(siteId, { kind: 'edit', position,
          expected:thumbnail && thumbnail.locale === locale && (!position || position.pageId === thumbnail.pageId)
            ? {candidateId:thumbnail.candidateId,revisionSet:thumbnail.revisionSet} : undefined,
        }, position?.pageId, locale)
        if (action === 'preview' && thumbnail) return launch(siteId, { kind:'preview',
          expected:{candidateId:thumbnail.candidateId,revisionSet:thumbnail.revisionSet},
          blockKey:position?.pageId === thumbnail.pageId && position.locale === locale ? position.blockKey : undefined,
        },thumbnail.pageId,thumbnail.locale)
        if (action === 'page' || action === 'first' || action === 'publishAppearance') {
          return launch(siteId, { kind: 'publish', scope: action === 'publishAppearance' ? 'appearance' : action,
            candidateId:thumbnail?.candidateId }, position?.pageId, locale)
        }
        if (isNewsView(action)) {
          const route: NewsRoute = { kind: action }
          return launch(siteId, route, undefined, locale)
        }
        if (action === 'prices' || action === 'procurement' || action === 'disclosures') {
          return launch(siteId, { kind: action }, undefined, locale)
        }
        if (action === 'project' || action === 'proof' || action === 'redesign') {
          return launch(siteId, { kind: action }, undefined, locale)
        }
        if (action === 'domains' || action === 'domainOps' || action === 'exchange' || action === 'offboard') {
          return launch(siteId, { kind: action }, undefined, locale)
        }
        launch(siteId, { kind: action }, undefined, locale)
      }} />
    if (screen.kind === 'example') {
      const plan = planFor({ ...defaultIntent, name: '示例网站', slug: 'example', starter: 'services' })
      return <div className={s.studio}><Dialog title="项目服务网站示例" size="wide" close={dashboard}>
        <Notice>只展示页面结构，不会创建网站或将示例内容写入草稿。</Notice>
        <Viewport width={1280} actual={false} label="首页示例"><SitePlanPreview plan={plan} /></Viewport>
        <div className={s.row}><button type="button" onClick={dashboard}>返回</button>
          <button type="button" className={s.primary} onClick={() => void home('wizard')}>创建我的网站</button></div>
      </Dialog></div>
    }
    const { account, roleLabel, scopeKey } = access.session
    const overview = () => {
      if (activeScope.current !== scopeKey) return
      contentSite.current = undefined
      void home()
    }
    const profile = async () => {
      if (activeScope.current !== scopeKey) return
      const signal = load()
      const active = () => !signal.aborted && activeScope.current === scopeKey
      await finishPosition()
      const query = returnTo.current
      if (active() && query) await returnPoint.current?.save({ siteId: selectedSite.current, query }, active)
      if (active()) window.location.assign('/admin?native=1#account-access')
    }
    if (screen.kind === 'wizard') return <StudioFrame navigation={{
      account, roleLabel, overview, profile, area: 'overview',
      platform: access.session.platform?.lifecycle ? () => void home('platform') : undefined,
    }}>
      <CreateSiteWizard {...access}
        initialAssistant={screen.fromConfig && assistEnabled ? 'create' : undefined}
        onExit={screen.fromConfig && configAccess ? () => setScreen({ kind: 'assistConfig', access }) : dashboard}
        enterpriseId={screen.enterpriseId} copySiteId={screen.copySiteId} resumeRequest={resumeCreation({ actorId, role })}
        assistEnabled={assistEnabled && !!create && role === 'super_admin'}
        onCreated={assist.created} renderPlan={assist.renderPlan} />
    </StudioFrame>
    if (screen.kind !== 'site') return null
    const { book, current, location: { route, locale }, snapshot, versions } = screen
    const { site, pages } = book
    const enter = (next: Route, pageId = current?.id, language: Locale = 'zh') => launch(site.id, next, pageId, language)
    const edit = (id = current?.id, lang = locale, focusPath?: string) => enter({ kind: 'edit', focusPath }, id, lang)
    const back = () => current?.permissions?.readable ? edit() : dashboard()
    const framed = (children: React.ReactNode) => {
      const review = route.kind === 'publish' || route.kind === 'history' || route.kind === 'releases'
      if (!review && route.kind !== 'appearance' && route.kind !== 'navigation' && route.kind !== 'edit' &&
          route.kind !== 'images' && route.kind !== 'settings') return children
      const grant = site.permissions
      const lang = site.readLocale ?? locale
      const design = route.kind !== 'navigation' && grant.configure
        ? () => enter({ kind: 'navigation' }, current?.id, locale)
        : route.kind !== 'edit' && (route.kind !== 'releases' || grant.edit) &&
          pages.some(page => page.permissions?.readLocales.includes(lang))
          ? () => launch(site.id, { kind: 'edit' }, undefined, lang) : undefined
      const content = () => {
        if (activeScope.current !== scopeKey) return
        contentSite.current = site.id
        void home()
      }
      return <StudioFrame inDialog={route.kind === 'navigation'} navigation={{
        account, roleLabel, overview, profile, design, content,
        area: review ? 'releases' : route.kind === 'images' ? 'content' : route.kind === 'settings' ? 'platform' : 'design',
        releases: route.kind !== 'releases' && canOpenReleases(site) ? () => launch(site.id, { kind: 'releases' }, undefined, lang) : undefined,
        settings: grant.configure && route.kind !== 'settings' ? () => enter({ kind: 'settings' }) : undefined,
      }}>{children}</StudioFrame>
    }
    const linked = (kind:'project'|'proof'|'redesign'|'settings'|'releases'|'edit'|'domains'|'offboard') => () => {
      if (from?.route.kind === kind) return dashboard()
      void open(access, {siteId:site.id,route:{kind},locale:site.readLocale ?? 'zh',from:screen.location})
    }
    if (route.kind === 'proof') return <ProofDesk {...access} site={site} initialId={route.initialId}
      backLabel={backLabel} onBack={dashboard} />
    if (route.kind === 'redesign') return <RedesignDesk {...access} site={site} initialId={route.initialId}
      backLabel={backLabel} onBack={dashboard} />
    if (route.kind === 'project' && screen.project) return <ProjectDesk {...access} site={site} initial={screen.project}
      onOffboard={site.permissions.offboard ? linked('offboard') : undefined}
      backLabel={backLabel} onBack={dashboard} onReload={() => void open(access,screen.location)} startHandover={route.startHandover}
      onPending={target => {
        const p = site.permissions
        const next:Route = target.kind === 'releases' && target.scheduleId && !p.first && !p.publish && !p.singlePage && site.news
          ? {kind:'news',scheduleId:target.scheduleId} : target
        void open(access,{siteId:site.id,locale:site.readLocale ?? 'zh',route:next,
          from:{...screen.location,route:{kind:'project',startHandover:true}}})
      }}
      destinations={{
        settings:site.permissions.configure ? linked('settings') : undefined,
        proof:site.permissions.proof ? linked('proof') : undefined,
        redesign:site.permissions.redesign ? linked('redesign') : undefined,
        release:canOpenReleases(site) ? linked('releases') : undefined,
        pages:pages.some(page => page.permissions?.readLocales.includes(site.readLocale ?? 'zh')) ? linked('edit') : undefined,
      }} />
    if (isNewsRoute(route)) {
      const manage = site.permissions.configure
      return <NewsManagement {...access} site={site} onBack={dashboard} initialView={route.kind}
        navigation={{ account, roleLabel, overview, profile,
          design: manage ? () => enter({ kind: 'navigation' }, current?.id, locale) : undefined,
          settings: manage ? () => enter({ kind: 'settings' }) : undefined,
          releases: manage && canOpenReleases(site) ? () => enter({ kind: 'releases' }, undefined, locale) : undefined,
        }}
        focusId={route.focusId} focusPath={route.focusPath} scheduleId={route.scheduleId} returnLabel={originLabel} />
    }
    if (route.kind === 'profiles' || route.kind === 'units') {
      return <EnterpriseManagement {...access} site={site} kind={route.kind} onBack={dashboard} backLabel={backLabel} />
    }
    if (route.kind === 'prices' || route.kind === 'procurement' || route.kind === 'disclosures') {
      return <MarketManagement {...access} site={site} kind={route.kind} onBack={dashboard}
        backLabel={backLabel} focusId={route.focusId} />
    }
    if (route.kind === 'journal' || route.kind === 'tour' || route.kind === 'application') {
      return <SpecialManagement {...access} site={site} kind={route.kind} onBack={dashboard}
        focusId={route.focusId} initialLocale={locale}
        publish={(id,lang,first) => enter({kind:'publish',scope:first ? 'first' : 'page',fromLibrary:route.kind},id,lang)} />
    }
    if (route.kind === 'footage' || route.kind === 'documents' || route.kind === 'qualifications' ||
        route.kind === 'sharing' || route.kind === 'delivery' || route.kind === 'technical' || route.kind === 'supply') {
      const Library = { footage:FootageManagement, documents:DocumentManagement,
        qualifications:CertificateManagement, sharing:SharingManagement,
        delivery:DeliveryManagement, technical:TechnicalManagement, supply:SupplyManagement }[route.kind]
      return <Library {...access} site={site} onBack={dashboard} backLabel={backLabel} focusId={route.focusId} />
    }
    if ((route.kind === 'links' || route.kind === 'accounts') && screen.channels) {
      return <ChannelManagement {...access} site={site} initial={screen.channels} focusId={route.focusId}
        onBack={route.fromBrand ? () => enter({ kind:'appearance',focusPath:'/site/brandIdentity' }) : dashboard}
        backLabel={route.fromBrand ? '品牌与页眉页脚' : backLabel} onReload={() => enter(route)} />
    }
    if (route.kind === 'images') return framed(<ImageLibrary {...access} site={site} locale={locale}
      position="manage" pageTitle="图片与使用位置" figure={false} close={dashboard} backLabel={backLabel} apply={() => {}}
      openLibrary={kind => launch(site.id, { kind }, undefined, locale)}
      onLocale={lang => launch(site.id,{kind:'images'},undefined,lang)}
      locate={(id,lang,key,slot) => edit(id,lang,'/blocks/' + key + '/' + slot)} />)
    const history = (filter: HistoryTarget) => enter({ kind: 'history', filter })
    const navigation = (id = current?.id) => enter({ kind: 'navigation', focusPath: '/site/navigation' }, id)
    const publishNavigation = canCheckRelease(site,'navigation') && book.navigation
      ? (candidateId?: string) => enter({ kind: 'publish', scope: 'navigation', candidateId }) : undefined
    const releases = (kind:ReleaseSection = 'releases') => launch(site.id,{kind},undefined,site.readLocale)
    const copyright = (lang:Locale = 'zh') => enter({kind:'settings',focusPath:'/site/footer/copyright'},current?.id,lang)
    const locate = (field:ReleaseField) => {
      const lang = field.locale === 'en' ? 'en' : 'zh'
      if (!site.locales.includes(lang)) return
      const prefix = '/' + field.kind + '/' + field.id + '/' + field.locale
      const path = field.path.slice(prefix.length)
      if (!field.path.startsWith(prefix + '/')) return
      if (field.kind === 'page') {
        const page = pages.find(p => p.id === field.id)
        if (page?.permissions?.edit && page.permissions.readLocales.includes(lang)) {
          if (path.startsWith('/special/')) {
            const kind = page.slug === 'tour' ? 'tour' : page.slug === 'journal' || page.slug.startsWith('journal/') ? 'journal' :
              page.slug.startsWith('applications/') ? 'application' : undefined
            if (kind && site.permissions[kind]) return enter({kind,focusId:page.id},page.id,lang)
          }
          edit(page.id,lang,path.replace(/^\/layout\//,'/blocks/'))
        }
      } else if (site.permissions.configure && field.id === site.id) {
        if (path.startsWith('/footer/copyright')) return copyright(lang)
        if (path.startsWith('/navigation')) return enter({kind:'navigation',focusPath:path.replace(/\/(zh|en)$/,'')},current?.id,lang)
        if (path.startsWith('/filing')) return enter({kind:'settings',focusPath:'/site/filing'})
        if (lang === 'en' && siteField('/site' + path)) return enter({kind:'translation',focusPath:'/site' + path},current?.id,lang)
        if (/^\/(theme|shell|brand|colorMode)/.test(path)) return enter({kind:'appearance',focusPath:'/site' + path})
        enter({kind:'settings',focusPath:'/site' + path},current?.id,lang)
      }
    }
    if (screen.desk && (route.kind === 'releases' || route.kind === 'releaseRules' || route.kind === 'releaseAudit')) {
      const desk = <ReleaseDeskPanel {...access} site={site} pages={pages} section={route.kind} desk={screen.desk} back={dashboard}
        backLabel={originLabel} openRedesign={site.permissions.redesign ? linked('redesign') : undefined}
        initialChangeId={route.changeId} initialScheduleId={route.scheduleId}
        openNews={(kind,focusId) => enter({kind,focusId})}
        open={(scope,pageId,changeId) => launch(site.id,{kind:'publish',scope,changeId,fromDesk:true},pageId,locale)}
        reload={kind => from ? void open(access,{...screen.location,route:kind === route.kind ? route : {kind}}) : releases(kind)}
        locate={locate} />
      return route.kind === 'releases' ? framed(desk) : desk
    }
    function navigate(to: Destination) {
      if (to.kind === 'dashboard') dashboard()
      else if (to.kind === 'page') edit(to.id, to.locale, to.focusPath)
      else if (to.kind === 'assist' && assistSwitch) enter({ kind: 'assist', blockKey: to.blockKey,
        undoRequestId: to.undoRequestId }, to.id, to.locale)
      else if (to.kind === 'publish') enter({ kind: 'publish', scope: to.scope,candidateId:to.candidateId }, to.id, locale)
      else if (to.kind === 'navigation') enter({ kind: siteField(to.focusPath) ? 'translation' : 'navigation',
        focusPath:to.focusPath }, current?.id, to.locale ?? locale)
      else if (to.kind === 'appearance') enter({ kind:'appearance', focusPath:'/site/theme' },current?.id,locale)
      else if (to.kind === 'trial') enter({ kind:'trial', blockKey:to.blockKey }, current?.id, locale)
      else if (to.kind === 'settings') enter({ kind: 'settings' })
    }
    if (route.kind === 'trial' && current) return <ThemeTrial {...access} site={site} pages={pages}
      initialLocale={locale} onBack={() => edit(current.id,locale,route.blockKey ? '/blocks/' + route.blockKey + '/title' : undefined)} />
    if (route.kind === 'assist' && assistSwitch && snapshot?.assistAvailable && current) {
      const reversible: UndoRecord | undefined = snapshot.assistUndo ? {
        requestId: snapshot.assistUndo, siteId: site.id, pageId: current.id, revision: snapshot.revision,
        mode: locale === 'en' ? 'translate' : 'revise',
      } : undefined
      const resume = () => edit(current.id, locale, route.blockKey && locale === 'zh'
        ? '/blocks/' + route.blockKey + '/variant' : '/title')
      return <OfflineAssistant {...assist}
        goal={{ kind: 'page', site, current, snapshot, sourceTitle: screen.sourceTitle, blockKey: route.blockKey, undo: reversible }}
        manual={resume} back={resume}
        openPage={resume}
        undo={record => enter({ kind: 'assist', blockKey: route.blockKey, undoRequestId: record.requestId }, current.id, locale)} />
    }
    if (route.kind === 'navigationPreview') return <NavigationPreview {...access} site={site}
      home={pages.find(page => page.role === 'home')} initialLocale={locale}
      onBack={() => navigation()} onPublish={publishNavigation} />
    if (route.kind === 'preview' && current) return <div className={s.studio}>
      <DraftPreview {...access} site={site} page={current} initialLocale={locale}
        onClose={route.editionJobId ? () => {
          if (activeScope.current === access.session.scopeKey && access.session.platform?.fleet)
            setScreen({kind:'editions',access,section:'jobs',jobId:route.editionJobId})
        } : dashboard}
        expected={route.expected} blockKey={route.blockKey} returnLabel={route.editionJobId ? '返回逐站结果' : '返回工作台'}
        onLocate={(lang,path) => {
          if (path.startsWith('/site/')) {
            if (site.permissions.configure) enter({
              kind:siteField(path) ? lang === 'zh' ? 'settings' : 'translation' : 'navigation',
              focusPath:path,
            },current.id,lang)
          } else if (current.permissions?.readLocales.includes(lang)) edit(current.id,lang,path)
        }} />
    </div>
    if (route.kind === 'history' && versions && route.filter) return framed(<HistoryList {...access} book={book}
      versions={versions} filter={route.filter} change={history}
      done={filter => filter.scope === 'page' ? pages.find(p => p.id === filter.objectId)?.permissions?.readLocales.includes('zh')
        ? edit(filter.objectId,'zh') : dashboard() : filter.scope === 'footer' ? copyright() :
        filter.scope === 'navigation' ? navigation() : site.permissions.configure ? enter({ kind: 'appearance' }) : dashboard()}
      onReleases={canOpenReleases(site) ? () => releases() : undefined}
      back={dashboard} />)
    if (route.kind === 'publish') {
      const selected = route.scope === 'first' ? pages : route.scope === 'page' && current ? [current] : []
      const {fromLibrary} = route
      const revise = (id = current?.id, lang = locale, field?:string) => {
        const page = selected.find(row => row.id === id)
        const kind = page?.slug === 'tour' ? 'tour' : page?.slug === 'journal' || page?.slug.startsWith('journal/') ? 'journal'
          : page?.slug.startsWith('applications/') ? 'application' : undefined
        if (kind && page?.role === 'feature' && site.permissions[kind] &&
            (!field || /^\/(title|tourStops|issue|journal|archivePostIds|relatedDocuments|image|application|relatedProducts|slug|pageHero)/.test(field))) {
          return enter({kind,focusId:id},id,lang)
        }
        return edit(id,lang,field)
      }
      const targets: SelectedTarget[] = []
      if (route.scope !== 'page') targets.push({
        kind: 'site', id: site.id, siteId: site.id, revision: site.revision, name: site.name,
        changes: route.scope === 'appearance' ? ['仅外观，其他字段有冲突时阻断'] :
          route.scope === 'footer' ? ['仅页脚版权声明，保留备案、联系方式及外观'] :
          route.scope === 'navigation' ? ['仅导航结构、去向和各语言文字'] : ['站点资料', '导航', '从筹备转为正常访问'],
      })
      for (const page of selected) targets.push({
        kind: 'page', id: page.id, siteId: site.id, revision: page.revision,
        name: page.title || '/' + page.slug, slug: page.slug,
        changes: ['/' + page.slug, page.draft ? '当前草稿' : '当前版本', page.inNavigation ? '已加入导航' : '未加入导航'],
      })
      function describeIssue(issue: Issue): IssueDestination {
        const { path } = issue
        const manager = site.permissions.configure
        const translation = issue.code === 'UNVERIFIED_TRANSLATION'
        const english = translation || issue.code === 'MISSING_TRANSLATION' || issue.code === 'UNAVAILABLE_TRANSLATION' ||
          path.endsWith('/en') || issue.message.startsWith('en · ')
        const lang = english ? '英文' : '中文'
        const match = /^\/pages\/([0-9]+)(\/.*)?$/.exec(path)
        // Title review uses a document id; normal layout checks use the
        // server's ordered selection. They must not be interchanged.
        const page = match ? translation ? selected.find(p => p.id === match[1]) : selected[Number(match[1])] : undefined
        if (page) {
          const field = match?.[2] ?? ''
          const block = /^\/layout\/([0-9]+)(?:\/items\/([0-9]+))?/.exec(field)
          const hint = [page.title || '/' + page.slug, lang,
            block && '区块 ' + (Number(block[1]) + 1),
            block?.[2] && '手工链接 ' + (Number(block[2]) + 1)].filter(Boolean).join(' · ')
          if (english && !site.locales.includes('en')) return { hint: hint + ' · 请先核对启用语言' }
          if (!page.permissions?.edit) return { hint: hint + ' · 请联系内容编辑' }
          return { hint, action: '定位到' + lang + (field === '/title' ? '标题' : '页面'),
            open: () => translation ? edit(page.id,'en',field) : revise(page.id, english ? 'en' : 'zh', field) }
        }
        const nav = /^\/(?:site\/)?navigation(?:\/([0-9]+)(?:\/children\/([0-9]+))?)?\b/.exec(path)
        if (nav) {
          const hint = [lang, nav[1] ? '一级入口 ' + (Number(nav[1]) + 1) : '站内导航',
            nav[2] && '二级入口 ' + (Number(nav[2]) + 1)].filter(Boolean).join(' · ')
          if (!manager) return { hint: hint + ' · 请联系站点管理员' }
          if (english && !site.locales.includes('en')) return { hint: hint + ' · 请先核对启用语言' }
          if (!book.navigation) return { hint: hint + ' · 无法安全转换现有导航，已保留原稿' }
          return { hint, action: '核对' + lang + '导航', open: () =>
            enter({ kind: 'navigation', focusPath: path.replace(/\/(zh|en)$/,'') }, current?.id, english ? 'en' : 'zh') }
        }
        if (/^\/site\/(?:name|shortName|slug|listed)$/.test(path)) {
          // V1 site writes require a Builder transaction. Do not direct
          // administrators to the ordinary Payload form as a write fallback.
          const field = path.endsWith('/name') ? '站点名称' : path.endsWith('/shortName') ? '站点简称' :
            path.endsWith('/slug') ? '站点标识' : '目录设置'
          if (manager && !english && (path === '/site/name' || path === '/site/shortName')) {
            return { hint: '中文 · ' + field, action: '核对网站基本信息', open: () => enter({ kind: 'settings' }) }
          }
          if (manager && site.locales.includes('en') && (path === '/site/name' || path === '/site/shortName')) {
            return { hint: lang + ' · ' + field, action: '核对' + lang + field,
              open: () => enter({ kind: 'translation', focusPath: path }, current?.id, english ? 'en' : 'zh') }
          }
          return { hint: lang + ' · ' + field + (manager ? ' · 工作室暂不支持修改此项' : ' · 请联系站点管理员') }
        }
        if (/^\/(?:site\/)?footer\/copyright\b/.test(path)) {
          return manager && (!english || site.locales.includes('en')) ?
            {hint:lang + ' · 页脚版权',action:'核对版权',open:() => copyright(english ? 'en' : 'zh')} :
            {hint:'请联系站点管理员核对页脚版权和启用语言'}
        }
        if (path === '/site/filing') {
          return manager ? { hint: '备案与版权', action: '核对备案', open: () => enter({ kind: 'settings', focusPath: path }) } :
            { hint: '备案与版权 · 请联系站点管理员核对' }
        }
        if (/^\/(?:site\/)?(?:theme|brandIdentity|brandPrimary|brandAccent|colorMode|shell)\b/.test(path)) {
          return manager && book.appearance ? { hint: '站点外观', action: '核对外观', open: () => enter({ kind: 'appearance', focusPath: path }) } :
            { hint: '站点外观 · 请联系站点管理员核对' }
        }
        return { hint: path }
      }
      const affected: SiteContext = route.scope !== 'first' && site.liveEnglish && !site.locales.includes('en')
        ? { ...site, locales: ['zh','en'] } : site
      const filter:HistoryTarget|undefined = route.scope === 'first' || !canReadHistory(site,route.scope,current)
        ? undefined : {scope:route.scope,objectId:route.scope === 'page' ? current!.id : site.id}
      return framed(<PublishPanel {...access} scope={route.scope} targets={targets} dirty={false} site={affected} describeIssue={describeIssue} onRefresh={dashboard}
        changeId={route.changeId} onReleases={() => releases()} onHistory={filter ? () => history(filter) : undefined}
        onField={locate}
        pages={selected} candidateId={route.candidateId} onEdit={(pageId,lang) => revise(pageId,lang)}
        onClose={route.fromDesk ? () => releases() : fromLibrary ? () => enter({kind:fromLibrary,focusId:current?.id},current?.id,locale) :
          route.scope === 'footer' ? () => copyright() :
          route.scope === 'navigation' ? () => navigation() :
          route.scope === 'appearance' && site.permissions.configure ? () => enter({ kind: 'appearance' }) : back} onPublished={dashboard} />)
    }
    if ((route.kind === 'domains' || route.kind === 'domainOps') && screen.domains && screen.settings) {
      return <DomainDesk {...access} site={site} settings={screen.settings} view={screen.domains}
        platform={route.kind === 'domainOps'} receipt={route.receipt} host={route.host} tls={route.tls}
        onBack={dashboard} backLabel={from?.route.kind === 'domains' ? '本站域名与证书' :
          from?.route.kind === 'domainOps' ? '返回证书托管与巡检' : backLabel}
        openTls={(siteId, host, fromHost) => {
          if (from?.siteId === siteId && from.route.kind === 'domainOps') {
            return void open(access, { ...from, route:{ kind:'domainOps', tls:true, host } })
          }
          void open(access, { siteId, locale:'zh', route:{ kind:'domainOps', tls:true, host },
            from:from?.route.kind === 'domainOps' ? from : {
              ...screen.location, route:{ kind:route.kind, host:fromHost, tls:route.kind === 'domainOps' },
            } })
        }}
        reload={(host,receipt,tls) => void open(access, { ...screen.location, route:{ kind:route.kind, host, receipt, tls } })} />
    }
    if (route.kind === 'exchange' && screen.exchange) return <ExchangeDesk {...access} site={site}
      view={screen.exchange} receipt={route.receipt} connectionId={route.connectionId} batchId={route.batchId}
      onBack={dashboard} backLabel={backLabel}
      reload={(connectionId,batchId,receipt) => void open(access,{...screen.location,route:{kind:'exchange',connectionId,batchId,receipt}})} />
    if (route.kind === 'offboard' && screen.offboard) return <ExitDesk {...access} site={site}
      view={screen.offboard} receipt={route.receipt} onBack={dashboard} backLabel={backLabel}
      reload={receipt => void open(access,{...screen.location,route:{kind:'offboard',receipt}})} />
    if (route.kind === 'monitor' && screen.monitor) return <MonitorDesk {...access} site={site}
      view={screen.monitor} section={route.section} receipt={route.receipt} onBack={dashboard} backLabel={backLabel}
      reload={(section,receipt) => void open(access,{...screen.location,route:{kind:'monitor',section,receipt}})} />
    if (route.kind === 'continuity' && screen.continuity) return <ContinuityDesk {...access} site={site}
      view={screen.continuity} section={route.section} receipt={route.receipt} onBack={dashboard} backLabel={backLabel}
      reload={(section,receipt) => void open(access, { ...screen.location, route:{kind:'continuity', section, receipt} })} />
    if (route.kind === 'settings' && screen.settings) return framed(<SiteManagement {...access} site={site} initial={screen.settings}
      onTransfer={kind => void open(access,{siteId:site.id,route:{kind},locale:'zh',from:screen.location})}
      onMonitor={section => void open(access,{siteId:site.id,route:{kind:'monitor',section},
        locale:site.readLocale ?? 'zh',from:screen.location})}
      onContinuity={section => void open(access, {siteId:site.id, route:{kind:'continuity', section},
        locale:site.readLocale ?? 'zh', from:screen.location})}
      onDomains={() => { selectedSite.current = site.id; void home('domains') }}
      onProject={site.permissions.project && !from ? linked('project') : undefined}
      startContact={route.focusPath === '/site/contact'} returnLabel={originLabel}
      focusPath={route.focusPath} initialLocale={locale}
      startCopyright={route.focusPath === '/site/footer/copyright' ? locale : undefined}
      onReleaseFooter={canCheckRelease(site,'footer') ? () => enter({kind:'publish',scope:'footer'}) : undefined}
      onRestoreFooter={canReadHistory(site,'footer') ? () => history({scope:'footer',objectId:site.id}) : undefined}
      startFiling={route.focusPath === '/site/filing'} onBack={dashboard} onReload={() => enter(route)}
      onTranslate={() => enter({ kind: 'translation' }, current?.id, 'en')} />)
    if (route.kind === 'appearance' || route.kind === 'navigation' || route.kind === 'translation') return framed(<SiteSettings {...access} {...book} mode={route.kind} focusPath={route.focusPath}
      initialLocale={locale} languages={screen.languages} returnLabel={originLabel}
      currentPageId={current?.id} onPage={edit} onDashboard={dashboard}
      onReload={id => enter({ kind:'navigation' }, id ?? current?.id)}
      onTranslate={site.locales.includes('en') ? () => enter({ kind:'translation' }, current?.id, 'en') : undefined}
      onPublishNavigation={publishNavigation ? () => publishNavigation() : undefined}
      onPreviewNavigation={canPreviewNavigation(book) ? () => enter({ kind:'navigationPreview' }, current?.id, locale) : undefined}
      onRestoreNavigation={canReadHistory(site,'navigation') ? () => history({ scope:'navigation', objectId:site.id }) : undefined}
      onFiling={() => enter({ kind: 'settings', focusPath: '/site/filing' })}
      onChannels={kind => enter({ kind,fromBrand:true })}
      onProfile={() => enter({ kind: 'settings' })}
      onImages={site.permissions.upload || site.permissions.edit ? () => enter({ kind: 'images' }) : undefined}
      onBack={back} onPublishAppearance={canCheckRelease(site,'appearance')
        ? () => enter({ kind: 'publish', scope: 'appearance' }) : undefined}
      onRestoreAppearance={canReadHistory(site,'appearance') ? () => history({ scope: 'appearance', objectId: site.id }) : undefined} />)
    if (route.kind === 'edit' && snapshot) return framed(<PageStudio {...access} page={snapshot} site={site} pages={pages}
      startNewPage={route.newPage} returnLabel={originLabel}
      rememberPosition={screen.writer?.remember} resumeNotice={screen.resumeNotice} expected={route.expected}
      readLatest={readSnapshot(access.request)} onNavigate={navigate} focusPath={route.focusPath} imagePickerEnabled
      appearanceEnabled={!!book.appearance} navigationEnabled={site.permissions.configure} assistEnabled={assistSwitch}
      appearance={book.appearance} />)
    return null
  }
  return <div ref={root} className={s.host} tabIndex={-1} aria-label="网站工作室" role="region">{content()}</div>
}

const leaveHistory = (go: () => void) => go()
const versionTime = new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,
})

function HistoryList(props: BuilderAccess & {
  book: SiteBook; versions: HistoryVersion[]; filter: HistoryTarget; onReleases?: () => void
  change: (value: HistoryTarget) => void; back: () => void; done: (value: HistoryTarget) => void
}) {
  const [selected,setSelected] = useState<string>()
  const [expanded,setExpanded] = useState(false)
  const [locked,setLocked] = useState(false)
  useStudioLeave(locked ? false : leaveHistory)
  const { book: { site, pages }, versions, filter, back, change, done } = props
  const version = versions.find(item => item.versionId === selected) ?? versions[0]
  const page = filter.scope === 'page' ? pages.find(item => item.id === filter.objectId) :
    pages.find(item => item.role === 'home' && item.slug === 'home')
  const writable = !!version && canRestoreHistory(site,version,page)
  const affected:SiteContext = site.liveEnglish && !site.locales.includes('en') ? { ...site,locales:['zh','en'] } : site
  const menu = writable && filter.scope === 'navigation'
  const title = filter.scope === 'page' && page?.role === 'home' ? '首页' : scopeLabels[filter.scope]
  return <section className={s.studio + ' ' + n.page} aria-label="历史与恢复">
    <div className={n.main}>
    <ReleaseHeading site={site} title="历史与恢复">
      {writable && props.onReleases && <button type="button" disabled={locked} onClick={props.onReleases}>
        <Send size={16} aria-hidden />发布中心</button>}
    </ReleaseHeading>
    <div className={n.history}>
      <section className={n.timeline}>
        <header><h2>{title}版本</h2><small>最近更新</small></header>
        <div className={n.trail} data-expanded={expanded}>
          {versions.map(item => <button type="button" key={item.versionId} disabled={locked}
            aria-current={item.versionId === version?.versionId ? 'true' : undefined}
            onClick={() => setSelected(item.versionId)}>
            <span className={n.versionRow}><b>版本 {item.versionId}</b>
              <small>{item.unavailable.length || !canRestoreHistory(site,item,page) ? '仅可查看' : item.fields.length + ' 项差异'}</small>
            </span>
            <span>{item.title}</span>
            <small title={item.author + '　' + item.createdAt}>{item.author}　{Number.isFinite(Date.parse(item.createdAt))
              ? <time dateTime={item.createdAt}>{versionTime.format(Date.parse(item.createdAt))}</time> : item.createdAt}</small>
          </button>)}
        </div>
        {versions.length > 2 && <button type="button" className={n.more} data-count={versions.length > 4 ? 'many' : 'few'}
          aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '收起版本' : '更多版本'}</button>}
      </section>
      <div className={n.detail}>
      <div className={n.selector}>
        <label>比较对象
          <select disabled={locked} value={filter.scope === 'page' ? filter.objectId : filter.scope}
          onChange={e => change(e.target.value === 'appearance' || e.target.value === 'navigation' || e.target.value === 'footer'
            ? {scope:e.target.value,objectId:site.id} : {scope:'page',objectId:e.target.value})}>
          {canReadHistory(site,'appearance') && <option value="appearance">站点外观</option>}
          {canReadHistory(site,'navigation') && <><option value="navigation">站点导航</option><option value="footer">页脚版权</option></>}
          {pages.filter(item => canReadHistory(site,'page',item)).map(page =>
            <option key={page.id} value={page.id}>{page.title || '/' + page.slug} · 页面</option>)}
          </select>
        </label>
        <button type="button" className={s.action} disabled={locked} onClick={menu ? () => done(filter) : back}>
          {menu ? '页面与导航' : '工作台'}</button>
      </div>
      {version ? <RestorePanel session={props.session} request={props.request} site={affected} dirty={false}
        page={page} version={version} onLocked={setLocked} onClose={writable ? () => done(filter) : back}
        onRestored={() => done(filter)} /> :
        <div className={s.panel}>暂无可对比的{scopeLabels[filter.scope]}版本。</div>}
      </div>
    </div>
    </div>
  </section>
}
