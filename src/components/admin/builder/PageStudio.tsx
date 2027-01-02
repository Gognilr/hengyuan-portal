'use client'

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { StatusBadge } from '../ui/StatusBadge'
import css from './page-studio.module.css'
import { canCheckRelease, language, type BuilderAccess, type EditableBlock, type MediaChoice,
  type Locale, type PageFields, type PageSnapshot, type PageSummary, type ReadPage,
  type SiteContext } from './contracts'
import { BlockActions, BlockInspector, blockName, blockTitle, cloneBlock, fieldTab, InspectorTabs, type InspectorTab, supported } from './BlockInspector'
import { BlockPicker, place, type Position } from './BlockPicker'
import { LiveCanvas, CanvasComparison, type CanvasData } from './LiveCanvas'
import { GroupLayoutPicker } from './GroupLayoutPicker'
import { useCatalogueSource } from './catalogue-source'
import { MotionTrial } from './MotionTrial'
import { availableEffects, resolveBlockMotion } from '../../../lib/motion/options'
import type { Appearance } from './SiteSettings'
import { OrdinaryPageDialog, type OrdinaryAction } from './OrdinaryPageDialog'
import { PageFeatureFields } from './PageFeatureFields'
import { featureKinds, isFeatureKind } from '../../../lib/builder/feature-contract'
import { blockRegistry, planLayout } from '../../../lib/design/registry'
import { DraftQueue } from './draft-queue'
import { carbonPreviewGrant, ruilaiPreviewGrant, DraftPreview, usePagePreview, type PreviewProps } from './DraftPreview'
import { CanvasFrame, type CanvasPosition } from './CanvasFrame'
import { chosenImage, type ImageControlsProps } from './ImageControls'
import { addressKey, placementsOf, slotsOf } from '../../../lib/builder/image-slots'
import { differences, type Selection } from './merge'
import { numericId, requestKey } from './transport'
import { encodeRouteSlug, readableAliasSlug, validOrdinarySlug } from '../../../lib/site/routes'
import { DeviceSize, Dialog, IssueList, NoAccess, Notice, useLeaveWarning } from './ui'
import { useStudioLeave } from './StudioHeader'
import s from './studio.module.css'

export type Destination =
  | { kind: 'dashboard' | 'appearance' | 'settings' }
  | { kind:'trial'; blockKey?:string }
  | { kind: 'navigation'; locale?: Locale; focusPath?: string }
  | { kind: 'page'; id: string; locale: Locale; focusPath?: string }
  | { kind: 'publish'; scope: 'page' | 'first' | 'appearance' | 'navigation'; id: string; candidateId?:string }
  | { kind: 'assist'; id: string; blockKey?: string; locale: Locale; undoRequestId?: string }

export type StudioProps = BuilderAccess & {
  site: SiteContext
  pages: PageSummary[]
  page: PageSnapshot
  imagePickerEnabled?: boolean
  readLatest: ReadPage
  onNavigate: (next: Destination) => void
  returnLabel?: string
  appearance?: Appearance
  startNewPage?: boolean
  navigationEnabled?: boolean
  appearanceEnabled?: boolean
  assistEnabled?: boolean
  focusPath?: string
  resumeNotice?: string
  expected?: PreviewProps['expected']
  rememberPosition?: (revision: number, blockKey?: string, onConfirmed?: () => void) => Promise<boolean>
}
const statuses = {
  clean: '已保存', dirty: '待保存', saving: '保存中…', retry: '待重试', rejected: '保存未完成',
  denied: '权限变更', conflict: '需合并', reading: '读取新版本…',
}
const roleNames = { home: '首页', standard: '普通页', contact: '联系页', feature: '专题页' }
const compactScreen = '(max-width: 1100px)'
const phoneScreen = '(max-width: 680px)'
const devices = [
  { width:1440, label:'桌面', icon:'desktop_windows' },
  { width:768, label:'平板', icon:'tablet_mac' },
  { width:390, label:'手机', icon:'smartphone' },
]
const modeNames: Record<PageFields['leadMode'], string> = {
  auto: '跟随主题', story: '叙事', finder: '目录检索', split: '分栏', gallery: '图廊', none: '无',
}

// A missing location name is reported at the bare slot. A scoped address
// identifies the replacement text for a particular language and device.
function issueField(block: EditableBlock, field: string) {
  const target = field.replace(/^locations\/(left|right)\/media\b/, 'locations.$1.media')
  const location = /^locations\.(left|right)\.media$/.exec(target)
  if (!location) return target.startsWith('motion/') ? 'motion' : target
  const index = block.locations?.findIndex(item => item.key === location[1])
  return index != null && index >= 0 ? 'locations/' + index + '/title' : target
}

// Change records address the block and its rows by stable keys. Never treat a
// numeric key as an array position after the editor has reordered the draft.
function returnedField(block:EditableBlock,field:string) {
  const item = /^items\/([^/]+)\/(label|pageId)$/.exec(field)
  if (item) {
    const index = block.items?.findIndex(row => row.id === item[1])
    return index != null && index >= 0 ? 'items/' + index + '/' + item[2] : 'source'
  }
  const location = /^locations\/(left|right)\/(title|targetPageId)$/.exec(field)
  if (location) {
    const index = block.locations?.findIndex(row => row.key === location[1])
    return index != null && index >= 0 ? 'locations/' + index + '/' + location[2] : 'title'
  }
  if (field.startsWith('motion/')) return 'motion'
  const image = /^imageSlots\/([^/]+)\//.exec(field)
  return image ? image[1].replaceAll(':','/') : field
}

export function PageStudio(props: StudioProps) {
  const { page, site, session, pages } = props
  if (page.siteId !== site.id || !numericId(page.id) ||
    !site.locales.includes(page.locale) || !pages.some(p => p.id === page.id &&
      p.permissions?.readable && p.permissions.readLocales.includes(page.locale)) ||
    pages.some(p => p.siteId !== site.id || !numericId(p.id))) return <NoAccess />
  return <Editor key={JSON.stringify([session.scopeKey, session.role, site.id, page.id, page.locale])} {...props} />
}

function Editor(props: StudioProps) {
  const { page, site, session, pages, request, onNavigate, rememberPosition } = props
  const details = pages.find(p => p.id === page.id)!
  const [queue] = useState(() => new DraftQueue(page, props, props.readLatest, requestKey))
  const state = useSyncExternalStore(queue.subscribe, queue.current, queue.current)
  const { fields, selection, base, phase } = state
  const [viewport, setViewport] = useState(1440)
  const manualWidth = useRef(false)
  const [actual, setActual] = useState(false)
  const [scale,setScale] = useState<number>()
  const [showTree,setShowTree] = useState(true)
  const [showInspector,setShowInspector] = useState(true)
  const [outlines, setOutlines] = useState(true)
  const [sizing, setSizing] = useState(false)
  const [pageList, setPageList] = useState(false)
  const [savePreview, setSavePreview] = useState(false)
  const [tab, setTab] = useState<InspectorTab>('内容')
  const panelId = React.useId()
  const placementId = React.useId()
  const [drawer, setDrawer] = useState<'tree' | 'properties'>()
  const [narrow, setNarrow] = useState(false)
  const [picker, setPicker] = useState<Position>()
  const [pickerReturn, setPickerReturn] = useState<Position>()
  const addButton = useRef<HTMLButtonElement>(null)
  const [trial, setTrial] = useState<{ block:EditableBlock; candidateId:string }>()
  const [imageFocus,setImageFocus] = useState<ImageControlsProps['imageFocus']>()
  const [selectedImages,setSelectedImages] = useState<MediaChoice[]>([])
  const basis = JSON.stringify([base.revision,base.imageBasis])
  const versions = new Map(fields.layout.flatMap(b => placementsOf(b).flatMap(row =>
    row.media ? [[row.media,row.mediaVersion] as const] : [])))
  const images = [...selectedImages,...(base.images ?? [])].filter(image =>
    versions.has(image.id) && versions.get(image.id) === image.revision)
  function rememberImage(image: MediaChoice) {
    setSelectedImages(items => [image,...items.filter(item => item.id !== image.id)].slice(0,72))
  }
  const [preview, setPreview] = useState<{ expected?: PreviewProps['expected'] }>()
  const lastCandidate = useRef<PreviewProps['expected']>(undefined)
  const [returnCandidate, setReturnCandidate] = useState<PreviewProps['expected']>(props.expected)
  const rememberCandidate = useCallback<NonNullable<PreviewProps['onCandidate']>>((locale, expected) => {
    if (locale === page.locale) lastCandidate.current = expected
  }, [page.locale])
  const bookmark = useRef<CanvasPosition | undefined>(undefined)
  const [leaving, setLeaving] = useState<Destination>()
  const intent = useRef<Destination | undefined>(undefined)
  const [placement, setPlacement] = useState('')
  const [ordinary,setOrdinary] = useState<OrdinaryAction | undefined>(() =>
    props.startNewPage && site.permissions.createPage && page.locale === 'zh' && site.state !== 'paused' ? 'new' : undefined)
  const [merge, setMerge] = useState(false)
  const [review, setReview] = useState(false)
  const [announce, setAnnounce] = useState('')
  const [positionWarning, setPositionWarning] = useState(false)
  const [focus, setFocus] = useState<string>()
  const active = focus && focus !== 'replace' && focus !== 'copy' ? fieldTab(focus) : tab
  const root = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const properties = useRef<HTMLDivElement>(null)
  const moving = useRef<string | undefined>(undefined)
  const current = fields.layout.findIndex(b => b.blockKey === selection)
  const selected = fields.layout[current]
  const editable = details.permissions?.edit === true
  const locked = !editable || ['conflict', 'reading', 'denied'].includes(phase)
  const pending = !['clean', 'denied'].includes(phase)
  const allowLayout = base.editableLayout && fields.layout.every(supported)
  const canArrange = editable && allowLayout && base.canArrange === true
  const catalogue = useCatalogueSource(props,base,canArrange && !locked && site.modules.includes('products') &&
    (!!picker || fields.layout.some(b => b.blockType === 'contentList' && b.source === 'products' && (!b.hidden || b === selected) ||
      b.showcase?.kind === 'specComparison' || !b.hidden && (b.showcase?.kind === 'samples' || !!base.carbonDesign && b.blockKey === 'cd-compare'))))
  const manager = site.permissions.configure
  const visible = new Map(pages.map(p => [p.id, p]))
  visible.set(page.id, { ...details, role: fields.pageRole ?? details.role, title: fields.title,
    slug: fields.slug, revision: base.revision, draft: details.draft || base.revision > details.revision,
    untranslated: !fields.title.trim() })
  const live = visible.get(page.id)!
  const canvasData: CanvasData = { displayChoices:base.displayChoices, site, fields, pages:[...visible.values()], role:live.role,groupDesign:base.groupDesign,carbonDesign:base.carbonDesign,ruilaiDesign:base.ruilaiDesign,
    starterKey:base.starterKey,
    appearance:props.appearance, images, locale:page.locale, catalogue:catalogue?.data ?? undefined }
  const canPreview = site.permissions.preview && details.permissions?.previewLocales.includes(page.locale) === true
  const showSaved = canPreview && phase === 'clean' && !preview
  function forVersion(candidate: PreviewProps['expected'], revision: number) {
    return candidate?.revisionSet['page/' + page.id] === revision &&
      candidate.revisionSet['site/' + site.id] === site.revision ? candidate : undefined
  }
  const { preview: savedGrant, reload, stale } = usePagePreview({ session, request, site, page:live },
    page.locale, showSaved, forVersion(returnCandidate, base.revision))
  const grant = React.useMemo(() => {
    if (typeof savedGrant !== 'object') return savedGrant
    if (base.ruilaiDesign) return ruilaiPreviewGrant(savedGrant,selection)
    return base.carbonDesign ? carbonPreviewGrant(savedGrant,selection) : savedGrant
  },[base.carbonDesign,base.ruilaiDesign,savedGrant,selection])
  const canDesignMotion = canArrange && canPreview && site.state !== 'paused' && !locked
  const motionGrant = canDesignMotion && showSaved && typeof grant === 'object' &&
    forVersion(grant,base.revision) ? grant : undefined
  const trialOpen = trial && trial.block === selected && motionGrant?.candidateId === trial.candidateId
  const leaveCleanPage = useCallback((go: () => void) => {
    const saved = queue.current()
    if (saved.phase !== 'clean' || intent.current) return
    if (editable) void rememberPosition?.(saved.base.revision, saved.selection)
    go()
  }, [queue, editable, rememberPosition])
  useStudioLeave(pending || locked || trialOpen || preview || grant === 'denied' ? false : leaveCleanPage)
  useLayoutEffect(() => {
    if (!trial || trialOpen) return
    setTrial(undefined)
    setPlacement('预览已过期或当前区块有变更，试看内容未应用。请重新获取画布预览。')
    if (narrow) setDrawer('properties')
    setFocus('motion')
  }, [trial,trialOpen,narrow])
  useLayoutEffect(() => {
    if (typeof grant === 'object') {
      lastCandidate.current = { candidateId:grant.candidateId, revisionSet:grant.revisionSet }
    }
  }, [grant])
  useLayoutEffect(() => {
    const deactivate = queue.activate()
    return () => { intent.current = undefined; deactivate() }
  }, [queue])
  useLeaveWarning(pending)
  useEffect(() => {
    if (!rememberPosition || !editable || phase !== 'clean') return
    let current = true
    const timer = setTimeout(() => {
      void rememberPosition(base.revision, selection, () => {
        if (current) setPositionWarning(false)
      }).then(saved => { if (current) setPositionWarning(!saved) })
    }, 450)
    return () => { current = false; clearTimeout(timer) }
  }, [rememberPosition, editable, phase, base.revision, selection])
  useEffect(() => { if (locked || !canArrange) setPicker(undefined) }, [locked,canArrange])
  // A breakpoint change can unmount the desktop tree while the picker is open.
  // Keep its actual Add action in the compact tree row until focus moves on;
  // cancelling the picker should not open a second modal.
  const compactAdd = narrow && !drawer && !!pickerReturn && pickerReturn !== 'replace'
  function closePicker() {
    if (narrow && !drawer && picker === 'replace') setDrawer('properties')
    setPickerReturn(picker)
    setPicker(undefined)
  }
  useLayoutEffect(() => {
    if (!pickerReturn) return
    if (picker || locked || !canArrange) {
      setPickerReturn(undefined)
      return
    }
    if (pickerReturn === 'replace') {
      if (document.activeElement !== properties.current?.querySelector('[data-field="replace"]')) setFocus('replace')
    } else if (addButton.current && document.activeElement !== addButton.current) addButton.current.focus()
    if (!compactAdd) setPickerReturn(undefined)
  }, [pickerReturn,compactAdd,picker,locked,canArrange])
  useLayoutEffect(() => {
    const tablet = window.matchMedia(compactScreen)
    const phone = window.matchMedia(phoneScreen)
    function resize() {
      if (!manualWidth.current) setViewport(phone.matches ?
        Math.max(320, Math.min(390, window.innerWidth)) : tablet.matches ? 768 : 1440)
      setNarrow(tablet.matches)
      if (!tablet.matches) setDrawer(undefined)
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  useLayoutEffect(() => {
    if (!focus) return
    setTab(active)
    if (!narrow && !showInspector) {
      setShowInspector(true)
      return
    }
    const image = /^(?:media|locations\.(?:left|right)\.media)\/(?:zh|en|shared)\/(?:common|desk|tablet|phone)$/.test(focus)
    function focusField() {
      const controls = Array.from(properties.current?.querySelectorAll<HTMLElement>('[data-field]') ?? [])
      const destination = controls.find(node => node.dataset.field === focus) ??
        (image ? controls.find(node => node.dataset.field === 'alt') : undefined)
      if (destination) {
        const group = destination.closest('details')
        if (group) group.open = true
        if (focus === 'copy') {
          destination.focus({ preventScroll:true })
          destination.scrollIntoView({ block:'center' })
        } else if (destination.matches(':disabled')) {
          destination.scrollIntoView({ block:'nearest' })
          group?.querySelector('summary')?.focus({ preventScroll:true })
        } else destination.focus()
      } else properties.current?.focus()
      setFocus(undefined)
    }
    if (image || focus === 'alt') {
      // ImageControls switches from shared to localized controls on selection.
      const next = requestAnimationFrame(focusField)
      return () => cancelAnimationFrame(next)
    }
    focusField()
  }, [focus, drawer, narrow, showInspector, active])
  useEffect(() => {
    if (props.focusPath) locate(props.focusPath)
    // The host remounts on a new deep link, page, language or account.
  }, [props.focusPath])
  useLayoutEffect(() => {
    const active = root.current?.querySelector<HTMLElement>('[data-studio-tree] [aria-pressed=true]')
    active?.scrollIntoView({ block:'nearest', inline:'nearest' })
  }, [selection,current,drawer])
  function select(key?: string, inspect = false) {
    setPageList(false)
    setPlacement('')
    queue.select(key)
    if (narrow) setDrawer(inspect ? 'properties' : undefined)
    if (inspect) setFocus(fields.layout.find(row => row.blockKey === key)?.blockType === 'mediaFigure' ? 'alt' : 'title')
  }
  function locate(path: string) {
    // Published issue paths use array positions. Editor links use the durable
    // key, including keys consisting only of digits.
    const part = /^\/(blocks|layout)\/([^/]+)(?:\/(.+))?$/.exec(path)
    const block = part && (part[1] === 'blocks' ? fields.layout.find(b => b.blockKey === part[2])
      : fields.layout[Number(part[2])])
    queue.select(block ? block.blockKey : undefined)
    if (block) {
      const nodes = canvas.current?.querySelectorAll<HTMLElement>('[data-block-key]')
      Array.from(nodes ?? []).find(node => node.dataset.blockKey === block.blockKey)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    const field = block && part?.[3] ? part[1] === 'layout' ? issueField(block,part[3]) :
      returnedField(block,part[3]) : part?.[3]
    if (block && field) setImageFocus({blockKey:block.blockKey,
      field:field === 'alt' && block.blockType === 'mediaFigure' ? 'media' : field})
    if (window.matchMedia(compactScreen).matches) setDrawer('properties')
    setFocus(field || path.slice(1) || 'title')
  }
  function closePreview() {
    setReturnCandidate(lastCandidate.current)
    setPreview(undefined)
  }
  function locatePreviewIssue(locale: Locale, path: string) {
    closePreview()
    if (!site.locales.includes(locale) || !details.permissions?.previewLocales.includes(locale)) return
    // Indexes belong to the signed snapshot. Resolve the durable key before
    // the host loads the same page in another language.
    let field = path.startsWith('/') ? path : '/' + path.replaceAll('.', '/')
    if (field.startsWith('/site/')) {
      if (manager && locale === 'zh' && /^\/site\/(?:name|shortName)$/.test(field)) navigate({ kind:'settings' })
      else if (manager && props.navigationEnabled) navigate({ kind:'navigation', locale, focusPath:field })
      else setPlacement('请联系有权限的站点管理员核对' + language(locale) + '站名和导航。')
      return
    }
    if (!details.permissions.readLocales.includes(locale)) {
      setPlacement('当前账号无法打开该语言的编辑页面。')
      return
    }
    const row = /^\/layout\/(\d+)\/(.+)$/.exec(field)
    if (row) {
      const block = fields.layout[Number(row[1])]
      if (!block || !allowLayout) {
        setPlacement('该区块无法在当前画布编辑，请核对原稿。')
        return
      }
      field = '/blocks/' + block.blockKey + '/' + issueField(block, row[2])
    }
    bookmark.current = undefined
    if (page.locale === locale) locate(field)
    else navigate({ kind:'page', id:page.id, locale, focusPath:field })
  }
  function history(direction: 'undo' | 'redo') {
    if (locked || !(direction === 'undo' ? state.canUndo : state.canRedo)) return
    setPlacement('')
    queue.history(direction)
    const next = queue.current()
    const restored = next.fields.layout.find(block => block.blockKey === next.selection)
    setAnnounce((direction === 'undo' ? '已撤销' : '已重做') + (restored ? '，' + blockTitle(restored) : ''))
    if (narrow) setDrawer('properties')
    setFocus(restored?.blockType === 'mediaFigure' ? 'alt' : 'title')
  }
  function edit(next: PageFields, key?: string, coalesce?: string, copying = false) {
    if (locked) return false
    if (next.layout !== fields.layout || next.leadMode !== fields.leadMode) {
      const plan = planLayout({ layout: next.layout, pageRole: live.role, leadMode: next.leadMode, locale:page.locale,
        catalogStarter:base.starterKey === 'catalog',
        enabledModules: Object.fromEntries(site.modules.map(name => [name, true])) })
      const conflict = plan.issues.find(issue => issue.code==='BAD_REFERENCE' && issue.path.endsWith('/showcase') || issue.code === 'LEAD_CONFLICT' || issue.code === 'BAD_PLACEMENT' ||
        issue.code === 'MODULE_OFF')
      if (conflict) {
        setPlacement(conflict.message)
        setPicker(undefined)
        const source = next.layout[Number(conflict.path.split('/')[2])]
        const block = source && !fields.layout.some(row => row.blockKey === source.blockKey) ? selected : source
        if (block && fields.layout.some(b => b.blockKey === block.blockKey)) {
          queue.select(block.blockKey)
          if (narrow) setDrawer('properties')
          setFocus(copying && narrow && block === selected ? 'copy' : conflict.code === 'MODULE_OFF' ? 'source' : 'variant')
        } else locate('/leadMode')
        return false
      }
    }
    setPlacement('')
    queue.edit(next, key, coalesce)
    return true
  }
  function update(fieldsPatch: Partial<PageFields>, key?: string) {
    edit({ ...fields, ...fieldsPatch }, selection, key)
  }
  const replaceImages: ImageControlsProps['replaceImages'] = (confirmed,targets,image,alt) => {
    const latest = queue.current()
    if (!queue.editable() || !targets.length || image.owner.siteId !== site.id ||
        latest.fields !== fields || latest.selection !== selection ||
        confirmed !== JSON.stringify([latest.base.revision,latest.base.imageBasis])) {
      setPlacement('页面已变化，图片尚未替换。请重新核对位置。')
      return
    }
    const keys = new Set<string>()
    const next = [...fields.layout]
    for (const target of targets) {
      const key = target.blockKey + ':' + addressKey(target)
      const i = next.findIndex(block => block.blockKey === target.blockKey)
      if (i < 0 || keys.has(key) || !slotsOf(next[i]).includes(target.slot) ||
          target.scope !== page.locale && (target.scope !== 'shared' || !base.canEditShared)) return
      keys.add(key)
      next[i] = chosenImage(next[i],target,image,alt)
    }
    if (edit({...fields,layout:next},selection)) {
      rememberImage(image)
      setAnnounce('已将图片 #' + image.id + ' 用于选定的 ' + targets.length + ' 处。')
    }
  }
  function move(key: string, to: number) {
    const layout = [...fields.layout]
    const from = layout.findIndex(b => b.blockKey === key)
    if (!canArrange || from < 0 || from === to || to < 0 || to >= layout.length || locked) return
    const [moved] = layout.splice(from, 1)
    layout.splice(to, 0, moved)
    if (!edit({ ...fields, layout }, key)) return
    setAnnounce(blockTitle(moved) + ' 移至第 ' + (to + 1) + ' 位。')
  }
  function insert(block: EditableBlock, position: Position = 'after', media?: MediaChoice, copying = false) {
    const latest = queue.current()
    if (!canArrange || locked || !queue.editable() || latest.fields !== fields || latest.base !== base ||
        latest.selection !== selection || !supported(block) || media && media.owner.siteId !== site.id) return
    if (position === 'replace') {
      if (!selected || block.blockKey !== selected.blockKey || block.blockType !== selected.blockType || block.id !== selected.id) return
    } else if (fields.layout.length >= 24 || fields.layout.some(b => b.blockKey === block.blockKey)) return
    const layout = place(fields.layout,current,block,position)
    if (!edit({ ...fields, layout }, block.blockKey, undefined, copying)) return
    if (media) rememberImage(media)
    setPicker(undefined)
    setImageFocus(undefined)
    if (narrow) setDrawer('properties')
    setFocus(block.blockType === 'mediaFigure' ? 'alt' : 'title')
    setAnnounce((position === 'replace' ? '已原位替换' : '已插入') + blockTitle(block))
  }
  function remove() {
    if (!canArrange || current < 0) return
    const layout = fields.layout.filter(b => b.blockKey !== selection)
    const key = layout[current]?.blockKey ?? layout.at(-1)?.blockKey
    if (!edit({ ...fields, layout }, key)) return
    setFocus(layout.find(row => row.blockKey === key)?.blockType === 'mediaFigure' ? 'alt' : 'title')
  }
  function leave(destination: Destination) {
    const saved = queue.current()
    if (editable && saved.phase === 'clean') void rememberPosition?.(saved.base.revision, saved.selection)
    if (destination.kind === 'publish' && saved.phase === 'clean') {
      const candidateId = forVersion(lastCandidate.current ?? returnCandidate,saved.base.revision)?.candidateId
      onNavigate({...destination,candidateId})
    } else onNavigate(destination)
  }
  function navigate(destination: Destination) {
    if (intent.current || queue.current().phase === 'denied') return
    setPageList(false)
    if (queue.current().phase !== 'clean') {
      intent.current = destination
      setDrawer(undefined)
      setLeaving(destination)
    } else leave(destination)
  }
  function stay() { intent.current = undefined; setLeaving(undefined) }
  function depart(target: Destination) {
    if (intent.current !== target) return
    intent.current = undefined
    setLeaving(undefined)
    leave(target)
  }
  async function saveAndLeave() {
    if (!leaving) return
    const confirmed = await queue.save()
    if (intent.current !== leaving) return
    if (confirmed && queue.current().phase === 'clean') depart(leaving)
    else stay()
  }
  async function openPreview(confirmed = false) {
    if (!canPreview || stale) return
    if (pending && !confirmed) { setSavePreview(true); return }
    setSavePreview(false)
    if (pending && !await queue.save()) return
    const saved = queue.current()
    if (intent.current || saved.phase !== 'clean') return
    setPreview({ expected:forVersion(lastCandidate.current, saved.base.revision) })
  }
  function escape() {
    if (drawer) { setDrawer(undefined); return }
    queue.select(undefined)
    canvas.current?.focus()
  }
  if (phase === 'denied' || grant === 'denied' || (preview && !canPreview)) return <NoAccess />
  if (trialOpen && motionGrant) {
    function closeTrial(message?: string) {
      setTrial(undefined)
      if (narrow) setDrawer('properties')
      setFocus('motion')
      if (message) {
        setPlacement(message)
        reload()
      }
    }
    return <section className={s.studio} aria-label="动效与三维" ref={root}>
      <MotionTrial {...{ session, request, site }} page={live} locale={page.locale} grant={motionGrant}
        block={selected} initialWidth={viewport} onClose={closeTrial}
        onApply={motion => {
          const latest = queue.current()
          if (!queue.editable() || !canDesignMotion || latest.phase !== 'clean' || latest.base !== base ||
              latest.fields !== fields || latest.selection !== selected.blockKey || selected.hidden ||
              Date.now() >= motionGrant.expiresAt || !forVersion(motionGrant,latest.base.revision) ||
              resolveBlockMotion(motion,selected.blockType,selected.variant,selected.source).issue) {
            closeTrial('页面或动效已变化，请重新核对区块。试看内容未应用。')
            return
          }
          const layout = fields.layout.map(block => block === selected ? { ...block, motion } : block)
          if (edit({ ...fields,layout },selected.blockKey)) {
            setAnnounce('动效已应用到“' + blockTitle(selected) + '”的草稿。')
          }
          closeTrial()
        }} />
    </section>
  }
  const canPublish = site.state === 'staging' ? site.permissions.first :
    site.state === 'active' && details.permissions?.publish
  const releaseScope = site.state === 'staging' ? 'first' : 'page'
  function openOrdinary(mode:OrdinaryAction) {
    if (phase !== 'clean' || page.locale !== 'zh') return
    setPageList(false)
    setDrawer(undefined)
    setOrdinary(mode)
  }
  const standard = live.role === 'standard' && readableAliasSlug(live.slug)
  const invalidPath = fields.slug !== base.fields.slug && !validOrdinarySlug(fields.slug)
  const saveDraft = editable && <button type="button" className={css.save} disabled={!pending || locked || phase === 'saving'}
    onClick={() => void queue.save()} aria-label={phase === 'retry' ? '重试保存' : '保存草稿'}>
    <SymbolIcon name="save" />{phase === 'retry' ? '重试' : '保存草稿'}
  </button>
  const pageTitle = fields.title || '标题待填写'
  const sectionTitle = selected ? blockTitle(selected) : pageTitle
  const home = live.role === 'home'
  const pageLabel = site.name + ' / ' + (home ? '首页' : pageTitle)
  const heading = <header className={css.header} data-page-toolbar>
    <button type="button" className={css.back} onClick={() => navigate({kind:'dashboard'})}
      title={props.returnLabel ?? '工作台'} aria-label={'返回' + (props.returnLabel ?? '工作台或切换站点')}>
      <SymbolIcon name="arrow_back" /><span>{props.returnLabel ?? '工作台'}</span>
    </button>
    <button type="button" className={css.pageSelect} title={pageLabel} aria-haspopup="dialog"
      aria-label={'切换页面，' + pageLabel} onClick={() => setPageList(true)}>
      <span>{pageLabel}</span><SymbolIcon name="expand_more" />
    </button>
    <div role="group" className={css.languages} aria-label="编辑语言">
      {details.permissions?.readLocales.map(locale => <button key={locale} type="button"
        aria-pressed={locale === page.locale} onClick={() => {
          if (locale !== page.locale) navigate({kind:'page',id:page.id,locale})
        }}>{language(locale)}</button>)}
    </div>
    <span className={css.status} role="status" title={session.account}>
      <StatusBadge tone={!editable ? 'neutral' : phase === 'clean' ? 'verified' : 'warning'}>
        <span>v{base.revision} · </span>{editable ? statuses[phase] : '只读'}
      </StatusBadge>
    </span>
    {canPreview && <button type="button" aria-label="预览" title="设备预览"
      onClick={() => void openPreview()} disabled={(editable && locked) || phase === 'saving' || stale}>
      <SymbolIcon name="visibility" /><span>设备预览</span>
    </button>}
    {canCheckRelease(site,releaseScope,props.pages,page.id) &&
      <button type="button" aria-label="发布中心" title={canPublish ? '发布检查' : '提交核对'}
        disabled={stale || editable && locked}
        onClick={() => navigate({ kind:'publish', id:page.id, scope:releaseScope })}>
        <SymbolIcon name="upload" /><span>发布中心</span>
      </button>}
    {saveDraft}
  </header>
  function changeWidth(width: number) {
    manualWidth.current = true
    setViewport(width)
  }
  const actions = canArrange && selected && <BlockActions index={current} count={fields.layout.length}
    hidden={selected.hidden} description={placement ? placementId : undefined}
    move={delta => move(selected.blockKey, current + delta)}
    copy={() => insert(cloneBlock(selected), 'after', undefined, true)}
    toggle={() => update({ layout: fields.layout.map(row => row === selected ? { ...row, hidden: !row.hidden } : row) })} />
  const addBlock = canArrange && <button type="button" ref={addButton} aria-label="添加区块"
    className={css.add} disabled={locked || fields.layout.length >= 24}
    onBlur={compactAdd ? () => setPickerReturn(undefined) : undefined}
    onClick={() => setPicker('after')}><SymbolIcon name="add" />添加版块</button>
  const tree = <div className={css.tree}>
    <div className={css.treeHead}><h2>版块结构</h2>
    {canArrange &&
      <GroupLayoutPicker brand={base.groupDesign ? 'group' : base.carbonDesign ? 'carbon' : base.ruilaiDesign ? 'ruilai' : undefined}
        modules={site.modules} name={site.name} carbon={base.carbonDesign} ruilai={base.ruilaiDesign} fields={fields} page={live} pages={canvasData.pages} locale={page.locale}
        news={site.modules.includes('news')} procurement={site.modules.includes('procurement')} disabled={locked} apply={edit} />}
    </div>
    <div className={css.treeBody}>
    {!allowLayout ? <>
      <Notice tone="warning">此页含无法安全转换的历史区块或富文本。布局已保留，只能编辑页面级字段。</Notice>
      {!!base.lockedBlocks?.length && <ol>{base.lockedBlocks.map((row,index) => <li key={index}>
        {row.type ? blockRegistry[row.type].label : '未知历史区块'} · {row.version ? 'v' + row.version : '旧版'}
        {row.hidden && ' · 已隐藏'} · 只读
      </li>)}</ol>}
    </> :
      !fields.layout.length ? <p>本页还没有区块。</p> : <>
        {canArrange && <small className={s.sr}>拖动排序，或聚焦区块后按 Alt 和上下方向键。</small>}
        <ol className={css.outline} data-studio-tree>
          {fields.layout.map((block, i) => <li key={block.blockKey} data-selected={selection === block.blockKey} draggable={canArrange && !locked}
            onDragStart={event => {
              moving.current = block.blockKey
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('text/plain', '区块')
            }}
            onDragEnd={() => { moving.current = undefined }}
            onDragOver={event => { if (moving.current) event.preventDefault() }}
            onDrop={event => {
              event.preventDefault()
              if (moving.current) move(moving.current, i)
              moving.current = undefined
            }}>
            <button type="button" aria-pressed={selection === block.blockKey}
              title={blockTitle(block) + ' · ' + blockName(block) + (block.hidden ? ' · 已隐藏' : '')}
              aria-keyshortcuts={canArrange ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
              onClick={() => select(block.blockKey, true)}
              onKeyDown={e => {
                if (!canArrange || !e.altKey || (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
                e.preventDefault(); move(block.blockKey, i + (e.key === 'ArrowDown' ? 1 : -1))
              }}>
              <span className={css.ordinal} aria-hidden="true">{String(i+1).padStart(2,'0')}</span>
              <span className={css.name}>{blockTitle(block)}</span>
              <small className={s.sr}>{blockName(block)}{block.hidden && ' · 已隐藏'}</small>
            </button>
            {canArrange && <div className={css.arrows}>
              <button type="button" disabled={locked || i === 0} aria-label={'上移第 ' + (i+1) + ' 个版块'}
                onClick={() => move(block.blockKey,i-1)}><SymbolIcon name="arrow_upward"/></button>
              <button type="button" disabled={locked || i === fields.layout.length-1} aria-label={'下移第 ' + (i+1) + ' 个版块'}
                onClick={() => move(block.blockKey,i+1)}><SymbolIcon name="arrow_downward"/></button>
            </div>}
            <span title={block.hidden ? '已隐藏' : '已显示'} className={css.visibility}>
              <SymbolIcon name={block.hidden ? 'visibility_off' : 'visibility'}/>
            </span>
          </li>)}
        </ol>
      </>}
    </div>
    {canArrange && <div className={css.treeFooter}>{addBlock}</div>}
  </div>

  const inspector = <div ref={properties} className={css.inspector} tabIndex={-1}>
    {selected && allowLayout ? <InspectorTabs id={panelId} active={active} select={setTab} /> :
      <h2>页面属性</h2>}
    {narrow && placement && <div id={placementId} className={s.placement} role="alert">{placement}</div>}
    <fieldset disabled={locked} className={s.stack}>
      {selected && allowLayout ? <BlockInspector active={active} panelId={panelId} displayChoices={base.displayChoices} key={selected.blockKey} block={selected} canArrange={canArrange} page={live} pages={[...visible.values()]}
        {...{basis,images,imageFocus,replaceImages}} layout={fields.layout} canEditShared={base.canEditShared === true}
        groupDesign={base.groupDesign} carbonDesign={base.carbonDesign} ruilaiDesign={base.ruilaiDesign}
        catalogue={catalogue} leadGallery={fields.leadMode === 'gallery' && fields.layout.find(row => !row.hidden) === selected}
        site={site} session={session} index={current} actions={narrow ? actions : undefined}
        request={request} locale={page.locale} imagePickerEnabled={props.imagePickerEnabled && !locked}
        remove={remove} replace={() => setPicker('replace')}
        patch={(patch, key) => update({ layout: fields.layout.map(b => b.blockKey === selected.blockKey
          ? { ...b, ...patch } : b) }, key && selected.blockKey + '/' + key)}
        motionReady={!!motionGrant}
        tryMotion={canDesignMotion ? () => {
          if (!motionGrant || selected.hidden || !availableEffects(selected.blockType,selected.variant,selected.source).length) return
          if (Date.now() >= motionGrant.expiresAt) { reload(); return }
          setDrawer(undefined)
          setPlacement('')
          setTrial({ block:selected, candidateId:motionGrant.candidateId })
        } : undefined} /> : <>
        <label>标题 · {language(page.locale)}
          <input data-field="title" value={fields.title} maxLength={120}
            onChange={e => update({ title: e.target.value }, 'title')} />
        </label>
        {live.role !== 'home' && <>
          <label>栏目眉标
            <input data-field="pageHero/eyebrow" maxLength={120} value={fields.pageHero?.eyebrow ?? ''}
              onChange={e => update({ pageHero: { ...fields.pageHero, eyebrow: e.target.value } }, 'pageHero/eyebrow')} />
          </label>
          <label>页面导语
            <textarea data-field="pageHero/summary" maxLength={600} rows={4} value={fields.pageHero?.summary ?? ''}
              onChange={e => update({ pageHero: { ...fields.pageHero, summary: e.target.value } }, 'pageHero/summary')} />
          </label>
        </>}
        <PageFeatureFields fields={fields} choices={base.featureChoices} disabled={locked} onChange={update} />
        {live.role === 'contact' && base.embeddedIntake && <Notice>
          本页已指定自定义表单。仅使用首个未隐藏的表单，停用或未核准时不转为商务咨询。
        </Notice>}
        {live.role === 'contact' && !base.embeddedIntake && fields.intakePlacement && <label>受理入口
          <select data-field="intakePlacement" value={fields.intakePlacement}
            disabled={base.canArrange !== true || page.locale !== 'zh'}
            onChange={event => {
              const value = event.target.value
              if (value === 'none' || value === 'contact') update({ intakePlacement: value })
            }}>
            {fields.intakePlacement === 'legacy' && <option value="legacy" disabled>保留原设置</option>}
            <option value="none">仅展示联系说明</option>
            <option value="contact">在联系页受理商务咨询</option>
          </select>
          <small>{page.locale !== 'zh' ? '中英文共用受理位置，请在中文草稿中修改。' :
            base.canArrange !== true ? '调整受理位置需要页面设计权限。' :
            !site.modules.includes('inquiries') ? '咨询受理模块已关闭，页面只展示联系说明。' :
            '发布后由「渠道、表单与隐私」核准收件人和告知内容，未核准前不会收件。'}</small>
        </label>}
        <label>页面路径
          <input data-field="slug" readOnly={base.canArrange !== true || live.role === 'home' || !readableAliasSlug(base.fields.slug) || page.locale !== 'zh'} value={fields.slug}
            autoCapitalize="none" spellCheck={false} aria-invalid={invalidPath}
            onChange={e => update({ slug: e.target.value }, 'slug')} />
          {invalidPath && <small role="alert">请使用小写字母、数字和分隔短横线，最多四段。首页、业务入口及其子路径已保留。</small>}
        </label>
        {live.role !== 'home' && <>
          <small>更改路径会影响所有语言。{details.references?.length
            ? '现有引用包括' + details.references.join('、') + '。' : '请先检查导航和已有链接。'}</small>
          {details.publishedSlug && details.publishedSlug !== fields.slug && !invalidPath &&
            <small>单页发布后，原公开地址 /{encodeRouteSlug(details.publishedSlug)} 将跳转到 /{fields.slug}。</small>}
          {!!details.oldPaths?.length && <small>已启用的旧址跳转包括 {details.oldPaths.join('、')}。</small>}
        </>}
        {canArrange && <label>首屏布局
          <select data-field="leadMode" value={fields.leadMode} onChange={e => update({ leadMode: e.target.value as PageFields['leadMode'] })}>
            {Object.entries(modeNames).map(([key, name]) =>
              <option value={key} key={key} disabled={key === 'finder' && !site.modules.includes('products')}>{name}</option>)}
          </select>
        </label>}
        {canArrange && !site.modules.includes('products') && <small>目录检索需由管理员启用产品与服务模块。</small>}
        {editable && allowLayout && !canArrange && <small>版式已锁定，选择章节可改文字、图片和链接。</small>}
        {!allowLayout && <Notice tone="warning">此页含旧区块或复杂富文本，原布局只读。可在预览中核对已存内容。</Notice>}
        {site.locales.length > 1 && <Notice>路径、区块顺序和设备设置跨语言共用。标题与正文只修改当前语言。</Notice>}
      </>}
    </fieldset>
    {selected && <button type="button" className={css.backPage} aria-label="返回页面" title={sectionTitle + ' · 返回页面'}
      onClick={() => select(undefined, true)}><SymbolIcon name="arrow_back" />返回页面属性</button>}
    {editable && props.assistEnabled && base.assistAvailable && (page.locale === 'en' && (fields.title === '' || !!base.assistUndo) ||
      page.locale === 'zh' && details.role === 'home' && selected?.blockKey === 'projects' &&
      selected.blockType === 'contentList' && canArrange &&
      (selected.variant === 'rows' || selected.variant === 'gallery' && !!base.assistUndo)) &&
      <button type="button" disabled={locked} onClick={() =>
        navigate({ kind: 'assist', id: page.id, blockKey: selected?.blockKey, locale: page.locale, undoRequestId: base.assistUndo })}>
        离线助手 · {base.assistUndo && '撤销'}{page.locale === 'en' ? '英文标题' : '项目版式'}
      </button>}
  </div>

  return <section className={`${s.studio} ${css.studio}`} aria-label="页面工作室" ref={root}
    data-tree={showTree} data-inspector={showInspector}
    onCompositionStart={() => queue.compose(true)}
    onCompositionEnd={() => queue.compose(false)}
    onKeyDown={event => {
      if ((event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) || event.defaultPrevented) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (editable) void queue.save()
      } else if ((event.metaKey || event.ctrlKey) && !event.altKey && ['z','y'].includes(event.key.toLowerCase())) {
        event.preventDefault()
        history(event.shiftKey || event.key.toLowerCase() === 'y' ? 'redo' : 'undo')
      } else if (event.key === 'Escape') { event.preventDefault(); escape() }
    }}>
    <h1 className={s.sr}>页面编辑</h1>
    {heading}
    <div className={s.statusArea + ' ' + css.alerts} aria-live="polite">
      <span className={s.sr}>{announce}</span>
      {props.resumeNotice && <Notice>{props.resumeNotice}</Notice>}
      {positionWarning && <Notice tone="warning">未能同步上次编辑位置，草稿保存状态请看顶栏。</Notice>}
      {placement && !(narrow && drawer === 'properties') &&
        <div id={placementId} className={s.placement} role="alert">{placement}</div>}
      {state.message && <Notice tone={locked || phase === 'rejected' ? 'danger' : 'warning'}>
        {state.message}{phase === 'conflict' && <button type="button" onClick={async () => {
          if (!state.latest) await queue.reloadConflict()
          if (queue.current().latest) setMerge(true)
        }}>查看差异</button>}
      </Notice>}
      <IssueList issues={state.issues} onLocate={issue => locate(issue.path)} />
      {editable && base.englishReviewRequired && page.locale === 'en' && <Notice tone="warning">
        英文标题待人工核对。<button type="button" disabled={pending || !fields.title.trim() || !base.englishSourceTitle?.trim()}
          onClick={() => setReview(true)}>核对英文标题</button>
      </Notice>}
    </div>
    <div className={css.editor} data-narrow={narrow}>
      {!narrow && <aside hidden={!showTree} className={css.left} aria-label="版块结构">{tree}</aside>}
      <div className={css.artboard} tabIndex={-1} ref={canvas}>
        {narrow && <div className={css.jump}>
          <button type="button" aria-label="页面" title="页面与区块" onClick={() => setDrawer('tree')}>
            <SymbolIcon name="layers" />{selected && <span>{current + 1} / {fields.layout.length}</span>}<b>{sectionTitle}</b>
          </button>
          {compactAdd && addBlock}
          <button type="button" aria-label="编辑" onClick={() => select(selection,true)}><SymbolIcon name="edit" />编辑</button>
        </div>}
        <div data-canvas-tools className={css.tools} role="group" aria-label="画布控制">
          {!narrow && <button type="button" aria-label="页面与区块侧栏" aria-expanded={showTree}
            title={showTree ? '收起页面与区块' : '展开页面与区块'} onClick={() => setShowTree(!showTree)}>
            <SymbolIcon name={showTree ? 'left_panel_close' : 'left_panel_open'} />
          </button>}
          <button type="button" title="撤销" aria-label="撤销" disabled={locked || !state.canUndo}
            onClick={() => history('undo')}><SymbolIcon name="undo" /></button>
          <button type="button" title="重做" aria-label="重做" disabled={locked || !state.canRedo}
            onClick={() => history('redo')}><SymbolIcon name="redo" /></button>
          <div className={css.devices} role="group" aria-label="编辑画布设备">
            {devices.map(({width,label,icon}) => <button type="button" key={width} title={label + ' · ' + width + ' px'}
              aria-label={label} aria-pressed={viewport === width || width === 390 && viewport < 390}
              onClick={() => changeWidth(width)}><SymbolIcon name={icon} />{width}</button>)}
          </div>
          <button type="button" title={actual ? '适应画布' : '按实际大小显示'} aria-pressed={actual}
            aria-label={'显示比例 ' + (scale ? Math.round(scale*100) + '%' : '待测量') + (actual ? '，适应画布' : '，切换到 100%')}
            onClick={() => setActual(!actual)}>
            <SymbolIcon name="fit_screen" />{scale ? Math.round(scale*100) + '%' : '—'}
          </button>
          <button type="button" onClick={() => setSizing(true)} title="设备宽度与轮廓"
            aria-label={'设备宽度与轮廓，' + viewport + ' px'} aria-haspopup="dialog">
            <SymbolIcon name="tune" />
          </button>
          {!narrow && <button type="button" aria-label="属性侧栏" aria-expanded={showInspector}
            title={showInspector ? '收起属性' : '展开属性'} onClick={() => setShowInspector(!showInspector)}>
            <SymbolIcon name={showInspector ? 'right_panel_close' : 'right_panel_open'} />
          </button>}
        </div>
        <div className={css.surface}>
            {preview ? <div aria-hidden="true" /> : showSaved ? (
              typeof grant === 'object' ? <CanvasFrame key={[grant.candidateId,grant.expiresAt,grant.carbonView,grant.ruilaiView].join(':')} grant={grant} width={viewport}
                {...{ actual, outlines, selection, bookmark, locate, reload }} onScale={setScale} layout={allowLayout ? fields.layout : []} locale={page.locale} /> :
              grant === 'waiting' ? <p role="status">正在读取已保存的页面…</p> :
              stale ? <Notice tone="warning">页面或关联内容已更新，请重新读取后再核对。
                <button type="button" onClick={() => navigate({ kind:'page', id:page.id, locale:page.locale,
                  focusPath:selection ? '/blocks/' + selection + '/title' : undefined })}>重新读取页面</button>
              </Notice> :
              <Notice tone="warning">{grant === 'expired' ? '画布预览已到期。' : '暂时无法读取已保存的页面。'}
                <button type="button" onClick={reload}>重新获取</button>
              </Notice>
            ) : allowLayout ? <LiveCanvas data={canvasData} width={viewport} locale={page.locale}
              layout={fields.layout} onScale={setScale} {...{ actual, outlines, selection, bookmark, locate }} />
              : <Notice>原布局只读，可在获准的设备预览中查看。</Notice>}
          </div>
        {selected && catalogue?.data && !selected.hidden && <CanvasComparison block={selected} catalogue={catalogue.data}/>}
        {(!narrow || actions) && <div className={css.blockBar}>
          {!narrow && <button type="button" aria-label="定位当前属性" title={sectionTitle}
            onClick={() => select(selection, true)}>
            <SymbolIcon name="edit" /><b>{sectionTitle}</b>
          </button>}
          {actions && <fieldset className={css.actions} disabled={locked}>
            {actions}
            <button type="button" aria-label="更多区块操作" title="更多区块操作"
              onClick={() => { if (narrow) setDrawer('properties'); setFocus('replace') }}><SymbolIcon name="more_horiz" /></button>
          </fieldset>}
        </div>}
      </div>
      {!narrow && <aside hidden={!showInspector} className={css.right} aria-label="属性检查器">{inspector}</aside>}
    </div>
    {pageList && <Dialog title="切换页面" close={() => setPageList(false)}>
      <div className={s.stack}>
        <div className={s.split}><h2>页面</h2>
          {manager && props.navigationEnabled && <button type="button" className={s.action}
            onClick={() => navigate({ kind: 'navigation',locale:page.locale })}>页面与导航</button>}
        </div>
        {page.locale === 'zh' && site.state !== 'paused' && <div className={s.row}>
          {site.permissions.createPage && <button type="button" disabled={phase !== 'clean'} onClick={()=>openOrdinary('new')}>新建普通页</button>}
          {standard && site.permissions.createPage && <button type="button" disabled={phase !== 'clean'}
            onClick={()=>openOrdinary('copy')}>复制本页文字</button>}
          {standard && manager && details.permissions?.withdraw && site.published && details.publishedSlug === live.slug && !live.draft &&
            details.revision === base.revision && <button type="button" disabled={phase !== 'clean'}
              className={s.danger} onClick={()=>openOrdinary('withdraw')}>下架本页</button>}
        </div>}
        <ul className={s.tree}>
          {Array.from(visible.values()).filter(p => p.permissions?.readable && p.permissions.readLocales.includes(page.locale)).map(p => <li key={p.id}>
            <button type="button" aria-current={p.id === page.id ? 'page' : undefined}
              onClick={() => p.id === page.id ? select(undefined, true) : navigate({ kind: 'page', id: p.id, locale: page.locale })}>
              <strong>{p.title || '标题待填写'}</strong>
              <small>{roleNames[p.role]} · {language(page.locale)} · v{p.revision}</small>
              <small>/{p.role === 'home' ? '' : p.slug} · {p.inNavigation ? '导航草稿有入口' : '导航草稿无入口'}</small>
              {(p.untranslated || p.draft) && <small>{p.untranslated && (page.locale === 'en' ? '缺译 ' : '缺标题 ')}{p.draft && '草稿'}</small>}
            </button>
          </li>)}
        </ul>
        <small>移出导航只移除菜单入口，不等于下架页面。</small>
        {manager && <button type="button" onClick={() => navigate({ kind: 'settings' })}>站点设置</button>}
        {manager && props.appearanceEnabled && <button type="button" onClick={() => navigate({ kind: 'appearance' })}>
          主题与品牌
        </button>}
        {!manager && site.permissions.edit && canPreview && <button type="button"
          onClick={() => navigate({ kind:'trial',blockKey:selection })}>试用主题</button>}
      </div>
    </Dialog>}
    {savePreview && <Dialog title="保存草稿后预览？" close={() => setSavePreview(false)}>
      <p>设备预览使用已保存的页面，保存本次输入不会发布。</p>
      <div className={s.row}>
        <button type="button" onClick={() => setSavePreview(false)}>继续编辑</button>
        <button type="button" className={s.primary} disabled={locked || phase === 'saving'}
          onClick={() => void openPreview(true)}>保存草稿并预览</button>
      </div>
    </Dialog>}
    {sizing && <Dialog title="编辑画布宽度与轮廓" close={() => setSizing(false)}>
      <DeviceSize value={viewport} onChange={changeWidth} label="编辑画布宽度" />
      <button type="button" aria-pressed={outlines} onClick={() => setOutlines(!outlines)}>轮廓</button>
    </Dialog>}
    {narrow && drawer && <Dialog title={drawer === 'tree' ? '页面与区块' : '编辑'}
      actions={drawer === 'properties' ? saveDraft : null}
      size={drawer === 'tree' ? 'start' : 'end'} close={() => setDrawer(undefined)}>
      {drawer === 'tree' ? tree : inspector}
    </Dialog>}
    {ordinary && phase === 'clean' && <OrdinaryPageDialog {...{site,session,request}} page={live}
      mode={ordinary} close={()=>setOrdinary(undefined)}
      done={id=>{ setOrdinary(undefined); navigate({kind:'page',id,locale:'zh'}) }} />}
    {picker && canArrange && !locked && <BlockPicker data={canvasData} access={{session,request}}
      basis={basis} index={current} start={picker} allowLocations={base.canEditShared === true} allowImage={!!props.imagePickerEnabled}
      apply={insert} close={closePicker} />}
    {preview && canPreview && <DraftPreview request={request} session={session} site={site} page={live}
      initialLocale={page.locale} initialWidth={viewport} blockKey={selection} expected={preview.expected} carbonDesign={base.carbonDesign} ruilaiDesign={base.ruilaiDesign}
      onCandidate={rememberCandidate} onLocate={locatePreviewIssue} onClose={closePreview} />}
    {leaving && <Dialog title="有尚未保存的更改" close={stay}>
      <p>{site.name} / {fields.title} · {language(page.locale)} · v{base.revision}</p>
      <p>{phase === 'saving' || phase === 'retry' ? '上次请求的结果尚未确认，不能撤销服务器可能已经接收的写入。'
        : '离开前可以先保存草稿。放弃只会清除本次未保存的输入。'}</p>
      <div className={s.row}>
        <button type="button" onClick={stay}>留在本站</button>
        <button type="button" disabled={phase === 'saving' || phase === 'reading'} onClick={() => depart(leaving)}>放弃本次输入</button>
        <button type="button" className={s.primary} disabled={locked || phase === 'saving'}
          onClick={() => void saveAndLeave()}>保存后继续</button>
      </div>
    </Dialog>}
    {merge && state.latest && <MergeDialog queue={queue} close={() => setMerge(false)} />}
    {review && <Dialog title="确认英文标题" close={() => setReview(false)}>
      <p>{site.name} · v{base.revision}</p>
      <p>中文原题　{base.englishSourceTitle}</p><strong>英文标题　{fields.title}</strong>
      <p>确认会记录你已人工核对本页英文标题，不会直接发布。</p>
      <div className={s.row}>
        <button type="button" onClick={() => setReview(false)}>继续修改</button>
        <button type="button" className={s.primary} onClick={() => { setReview(false); void queue.save(true) }}>
          已核对，确认保存
        </button>
      </div>
    </Dialog>}
  </section>
}

function MergeDialog({ queue, close }: { queue: DraftQueue; close: () => void }) {
  const { fields, base, latest } = queue.current()
  const [picks, setPicks] = useState<Record<string, Selection>>({})
  const [failed, setFailed] = useState(false)
  if (!latest) return null
  const rows = differences(base.fields, fields, latest.fields)
  function choose(choice: Record<string, Selection> | 'latest') {
    if (queue.resolve(choice)) close()
    else setFailed(true)
  }
  return <Dialog title="核对并合并更改" size="wide" close={close}>
    <p>以服务器 v{latest.revision} 为新基础。仅一侧改动的字段已预选，双方都改过的字段请逐项选择。</p>
    {rows.map(row => <fieldset key={row.key} className={s.merge}>
      <legend>{row.label}</legend>
      <div><strong>原稿 v{base.revision}</strong><pre>{displayValue(row.original, row.key, base)}</pre></div>
      {(['mine', 'latest'] as const).map(choice => <div key={choice}>
        <label className={s.check}><input type="radio" name={row.key} checked={(picks[row.key] ?? row.initial) === choice}
          onChange={() => setPicks(old => ({ ...old, [row.key]: choice }))} />
          {choice === 'mine' ? '我的输入' : '最新版本'}</label>
        <pre>{displayValue(row[choice], row.key, choice === 'mine' ? base : latest)}</pre>
      </div>)}
    </fieldset>)}
    {failed && <Notice tone="danger">原布局或关联无法安全合并。请保留对应的最新版本，或返回继续核对。</Notice>}
    <div className={s.row}>
      <button type="button" onClick={close}>返回</button>
      <button type="button" onClick={() => choose('latest')}>放弃本地输入并重载</button>
      <button type="button" className={s.primary} disabled={rows.some(row => !picks[row.key] && !row.initial)}
        onClick={() => choose(picks)}>采用选择并继续编辑</button>
    </div>
  </Dialog>
}

function displayValue(value: unknown, field: string, page: PageSnapshot): string {
  if (field === 'relatedProducts' || field === 'relatedDocuments') {
    const options = field === 'relatedProducts' ? page.featureChoices?.products : page.featureChoices?.documents
    if (!Array.isArray(value) || !options) return '当前无法核对，保留原关联'
    return value.map(id => options.find(item => item.id === id)?.label ?? '原记录不可用').join('、') || '未关联'
  }
  if (field === 'featureKind' && isFeatureKind(value)) return featureKinds[value]
  if (field === 'intakePlacement') return value === 'contact' ? '在联系页受理商务咨询' :
    value === 'legacy' ? '保留原设置' : '仅展示联系说明'
  if (field === 'pageRole') {
    if (typeof value === 'string' && Object.hasOwn(roleNames, value)) return roleNames[value as keyof typeof roleNames]
    if (value && typeof value === 'object' && 'pageRole' in value && 'featureKind' in value) {
      return displayValue(value.pageRole, field, page) + (isFeatureKind(value.featureKind) ? ' · ' + featureKinds[value.featureKind] : '')
    }
  }
  if (field === 'leadMode' && typeof value === 'string' && Object.hasOwn(modeNames, value)) return modeNames[value as keyof typeof modeNames]
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (value == null || value === '') return '（空）'
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
}
