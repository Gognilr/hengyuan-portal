'use client'

import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { AdminLogo, SymbolIcon } from '../AdminBrand'
import { WizardBrand, WizardPreview, wizardDesign } from './WizardBrand'
import w from './wizard.module.css'
import o from './overview.module.css'
import { parseSitePlan } from '../../../lib/builder/site-plan-contract'
import { requiredModules, structurePlan, type CopyFrom, type SiteStructure } from '../../../lib/builder/site-structure-contract'
import {
  language, moduleKeys, moduleNames, starterNames, themeKeys, themeNames, type BuilderAccess, type BuilderTransport,
  type CreationReceipt, type Issue, type ModuleKey, type PlanRenderer, type SitePlanV1, type Starter,
} from './contracts'
import { api, creationReceipt, failure, isObject, issuesOf, numericId, requestKey } from './transport'
import { creationStorageKey, defaultIntent, enterpriseLabel, invalidField, pendingCreation, planFor, resumableCreation,
  structurePreview, structureResponse, validEnterpriseName, type Intent } from './starter'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation, Viewport } from './ui'
import { useStudioLeave } from './StudioHeader'
import { AssistantSiteStep } from './AssistantSiteStep'
import { SiteReview, useCandidateExpiry } from './AssistantViews'
import {
  adoption, assistantTimeout, emptyForm, manualSeed, type Form, type Prompt, type Purpose, type SiteCandidate, type SiteOffer,
} from './assistant-contract'
import s from './studio.module.css'
import q from './provision.module.css'

export type WizardProps = BuilderAccess & {
  seed?: Intent
  copySiteId?: string
  enterpriseId?: string
  enterpriseName?: string
  resumeRequest?: BuilderTransport
  onProfile?: () => void
  onExit: () => void
  onCreated: (result: CreationReceipt) => void
  renderPlan?: PlanRenderer
  assistEnabled?: boolean
  initialAssistant?: Purpose
  onManual?: (seed: Intent) => void
}
type Task = {
  id: string; plan?: SitePlanV1; enterpriseId?: string; enterpriseName?: string; copyFrom?: CopyFrom; retry: boolean
  assistant?: { candidate: SiteCandidate; prompt: Prompt }
}
type Source = { id: string; name: string }
const steps = ['选择起点', '主题令牌与品牌', '业务模块与语言', '核对并创建']
const methods = [
  ['blank', 'add_box', '空白建站', '自行安排页面和内容'],
  ['template', 'dashboard', '使用模板', '选好版式，再填入图文'],
  ['copy', 'content_copy', '复制网站结构', '保留布局，清空原站内容'],
  ['assistant', 'auto_awesome', '一句话建站', '描述需求，先看排版建议'],
  ['reference', 'scan', '授权参考建站', '用已获许可的设计作为参考'],
] as const
const templates = [['brand', '品牌官网'], ['catalog', '产品目录'], ['services', '项目展示']] as const
const starterOptions: [Starter, string][] = [
  ['blank', '只创建首页'], ['brand', '首页、关于我们和联系'], ['catalog', '首页、产品专页和联系'], ['services', '首页、项目档案和联系'],
]
const progress: Record<string, string> = {
  site: '正在创建网站', pages: '正在建立页面', navigation: '正在关联导航', complete: '已处理',
}
const labelOf = (plan: SitePlanV1) =>
  plan.navigation.map(link => link.label).concat(plan.site.modules.includes('products') ? ['产品专页'] : []).join('、')
const leaveEmptyWizard = (go: () => void) => go()

export function CreateSiteWizard(props: WizardProps) {
  if (props.session.role !== 'super_admin' || !props.session.platform?.create) return <NoAccess />
  return <Wizard key={props.session.scopeKey} {...props} />
}

function Wizard(props: WizardProps) {
  const { session, onExit, onCreated, renderPlan } = props
  const available = props.assistEnabled && session.role === 'super_admin' && !!renderPlan
  const [job, setJob] = useState<Task>()
  const { busy, run, denied } = useOperation({ session, request: job && props.resumeRequest ? props.resumeRequest : props.request })
  const listing = useOperation(props)
  const [step, setStep] = useState(props.seed ? 1 : 0)
  const [fields, setFields] = useState<Intent>(props.seed ?? defaultIntent)
  const [assistant, setAssistant] = useState<Purpose | undefined>(available ? props.initialAssistant : undefined)
  const [draft, setDraft] = useState<Form>(() => ({ ...emptyForm, name: fields.name, shortName: fields.shortName, slug: fields.slug }))
  const [offer, setOffer] = useState<SiteOffer>()
  const candidate = assistant && offer ? offer.options[offer.index] : undefined
  const expired = useCandidateExpiry(candidate?.expires)
  const [accepted, setAccepted] = useState(false)
  const returnMethod = useRef<string | undefined>(undefined)
  const [template, setTemplate] = useState<Exclude<Starter, 'blank'>>('services')
  const [show, setShow] = useState<'preview' | 'templates' | 'copy' | 'compare'>()
  const [sources, setSources] = useState<Source[]>()
  const [sourceId, setSourceId] = useState(props.copySiteId ?? '')
  const [structure, setStructure] = useState<SiteStructure>()
  const [sourceProblem, setSourceProblem] = useState('')
  const enterprises = session.platform?.lifecycle ? session.management?.enterprises : undefined
  const [enterpriseId, setEnterpriseId] = useState(props.enterpriseId ?? '')
  const [enterpriseName, setEnterpriseName] = useState(props.enterpriseName ?? '')
  const owner = enterprises?.find(row => row.id === enterpriseId)
  const sample = !!assistant && draft.sample
  const ownership = sample ? {} : owner ? { enterpriseId: owner.id } : enterprises && enterpriseName.trim()
    ? { enterpriseName: enterpriseName.trim() } : {}
  const [problem, setProblem] = useState('')
  const [invalid, setInvalid] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  const [result, setResult] = useState<CreationReceipt>()
  const [pendingTemplate, setPendingTemplate] = useState<Starter>()
  const [cancel, setCancel] = useState<'exit' | 'profile'>()
  const design = wizardDesign(fields)
  const invalidDesign = !!design.issues.length
  const [device, setDevice] = useState(1440)
  const [pageKey, setPageKey] = useState('home')
  const [warned, setWarned] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const [orphan, setOrphan] = useState(false)
  const prefix = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const storageKey = creationStorageKey(session)
  const resumeKey = session.requestNamespace ? storageKey + ':resume' : undefined
  const required = structure && requiredModules(structure, fields.omit)
  const base = planFor(required?.length ? { ...fields, enabled: [...new Set([...fields.enabled, ...required])] } : fields)
  const current = candidate?.plan ?? (structure ? structurePlan(structure, base.site, fields.omit) : base)
  const previewPlan = structure ? structurePreview(current, structure) : current
  const allPages = structure?.pages ?? planFor({ ...fields, omit: [] }).pages
  const origin = structure && !assistant ? { copyFrom: structure.copyFrom } : {}
  const source = sources?.find(row => row.id === structure?.copyFrom.siteId)
  const warnings = issues.some(i => i.severity === 'warning')
  const hasInput = !!(fields.name || fields.shortName || fields.slug || fields.english || fields.enabled.length ||
    fields.omit.length || fields.compare || fields.brand || fields.shell || fields.theme !== defaultIntent.theme || fields.starter !== defaultIntent.starter ||
    enterpriseName || enterpriseId !== (props.enterpriseId ?? '') || structure || draft.name || draft.shortName || draft.slug ||
    draft.brief || draft.key || draft.audience || draft.sample || draft.theme || draft.starter || draft.requirements.length || draft.areas?.length)
  useLeaveWarning(hasInput && !result && !denied && !job)
  useStudioLeave(busy || listing.busy || denied || listing.denied || hasInput || step !== 0 || assistant || show || cancel
    ? false : leaveEmptyWizard)
  useLayoutEffect(() => {
    // Across browser restarts keep only an opaque request id and expiry.
    // A lookup must still match the authenticated actor and current grants.
    let saved: string | undefined
    try { saved = pendingCreation(storageKey) } catch { setStorageError(true) }
    try {
      if (resumeKey) {
        saved ??= resumableCreation(resumeKey)
      }
    } catch { setStorageError(true) }
    if (saved) {
      setAssistant(undefined)
      setJob({ id: saved, retry: false })
      setStep(4)
      setProblem('上次提交尚未核实。请先查询原任务。')
    } else if (!props.initialAssistant) {
      void loadSources(props.copySiteId)
    }
  }, [storageKey, resumeKey])
  useLayoutEffect(() => {
    if (invalid) document.getElementById(prefix + invalid)?.focus()
    else if (step) heading.current?.focus()
    else if (!assistant) {
      if (returnMethod.current) document.getElementById(prefix + returnMethod.current)?.focus()
      returnMethod.current = undefined
    }
  }, [step, invalid, prefix, problem, assistant])

  function patch(values: Partial<Intent>) {
    setFields(old => ({ ...old, ...values }))
    if (values.name !== undefined || values.shortName !== undefined || values.slug !== undefined) {
      setDraft(old => ({ ...old, name: values.name ?? old.name, shortName: values.shortName ?? old.shortName,
        slug: values.slug ?? old.slug }))
    }
    setProblem(''); setInvalid(''); setIssues([]); setWarned(false)
  }
  function selectOffer(value?: SiteOffer) {
    setOffer(value); setAccepted(false); setProblem(''); setIssues([]); setWarned(false)
  }
  function leaveAssistant(manual: boolean) {
    if (busy || job) return
    if (!manual && props.initialAssistant) { onExit(); return }
    if (manual) {
      // Keep manually selected languages, modules and ownership. Discard
      // candidate-only structure and authorization when switching methods.
      const seed = manualSeed({ ...draft, sample: false })
      const starter = draft.starter || (!structure && draft.requirements.some(key => key === 'products' || key === 'project-index')
        ? seed.starter : fields.starter)
      const next = { ...fields, name: draft.name, shortName: draft.shortName, slug: draft.slug,
        starter, theme: draft.theme || fields.theme, omit: fields.starter === starter ? fields.omit : [] }
      if (props.onManual) { props.onManual(next); return }
      if (structure && draft.starter) setStructure(undefined)
      if (props.initialAssistant && !sources && !listing.busy) void loadSources()
      setFields(next); setStep(1)
    } else {
      returnMethod.current = assistant
      setFields(old => ({ ...old, name: draft.name, shortName: draft.shortName, slug: draft.slug }))
      setStep(0)
    }
    selectOffer(); setAssistant(undefined)
  }
  async function loadSources(direct?: string) {
    setSourceProblem('')
    const reply = await listing.run({ method: 'GET', path: api + '/sites/structure-sources' }, true, 20000)
    if (!reply) return
    const rows = isObject(reply.body) ? reply.body.sources : undefined
    if (reply.status !== 200 || !Array.isArray(rows) ||
        !rows.every((row): row is Source => isObject(row) && numericId(row.id) && typeof row.name === 'string')) {
      setSourceProblem('未能读取可复制的网站。')
      return
    }
    setSources(rows)
    if (direct && rows.some(row => row.id === direct)) {
      setShow('copy')
      await readSource(direct)
    } else {
      setSourceId(rows[0]?.id ?? '')
      if (direct) setSourceProblem('来源已不可用，请重新选择。')
    }
  }
  async function readSource(siteId: string) {
    if (!numericId(siteId)) return
    setSourceProblem('')
    const reply = await run({ method: 'GET', path: api + '/sites/' + siteId + '/structure' }, true, 20000)
    if (!reply) return
    if (reply.status !== 200 || !structureResponse(reply.body, siteId)) {
      setSourceProblem(issuesOf(reply.body)?.[0]?.message ?? '未能读取这个网站的结构。请重试或另选来源。')
      return
    }
    setStructure(reply.body)
    patch({ starter: 'blank', theme: reply.body.theme, omit: [] })
    setPageKey('home'); setShow(undefined); setStep(1)
  }
  function changeStarter(starter: Starter) {
    setStructure(undefined)
    if (structure || starter !== fields.starter) patch({ starter, omit: [], compare: false,
      ...(starter === 'services' ? { theme: 'editorial-gallery' } : {}) })
    if (starter !== 'blank') setTemplate(starter)
    setPageKey('home')
    setPendingTemplate(undefined)
  }
  function toggle(key: ModuleKey) {
    const selected = fields.enabled.includes(key)
    patch({
      enabled: selected ? fields.enabled.filter(k => k !== key) : [...fields.enabled, key],
      ...(selected && key === 'products' ? { compare: false } : {}),
    })
  }
  function clearTracking(id: string) {
    try { if (sessionStorage.getItem(storageKey) === id) sessionStorage.removeItem(storageKey) } catch { setStorageError(true) }
    try {
      if (resumeKey && localStorage.getItem(resumeKey)?.startsWith(id + ':')) localStorage.removeItem(resumeKey)
    } catch { setStorageError(true) }
  }
  function forget() {
    if (job) clearTracking(job.id)
    setJob(undefined)
  }

  async function validate() {
    if (busy || job) return
    if (assistant && (!available || !candidate || !offer || expired || candidate.expires <= Date.now() ||
      candidate.issues.some(issue => issue.severity === 'error'))) return
    if (assistant && !sample && (enterpriseId && !owner || !owner && enterpriseName.trim() && !validEnterpriseName(enterpriseName))) {
      setProblem('请回到基本资料核对企业归属后再继续。'); return
    }
    const parsed = parseSitePlan(JSON.stringify(current))
    if (!parsed.ok) { setIssues(parsed.issues); return }
    const reply = await run({ method: 'POST', path: api + '/plans/validate', body: { plan: current, ...ownership, ...origin } }, false, 20000)
    if (!reply) return
    const found = issuesOf(reply.body)
    setIssues(found ?? [])
    if (reply.status !== 200 || !found || found.some(i => i.severity === 'error') ||
      !isObject(reply.body) || !isObject(reply.body.summary) || reply.body.summary.canCreate !== true ||
      reply.body.summary.pages !== current.pages.length || candidate && (
        reply.body.summary.topLevelNavigation !== parsed.summary.topLevelNavigation ||
        JSON.stringify(reply.body.summary.modules) !== JSON.stringify(parsed.summary.modules))) {
      if (!assistant && isObject(reply.body) && reply.body.code === 'PATH_TAKEN') {
        setStep(1); setInvalid('slug')
      }
      setProblem(reply.status && reply.status !== 200 ? failure(reply) : '尚未完成检查，填写内容已保留，请重试。')
      return
    }
    if (candidate && candidate.expires <= Date.now()) { setProblem('候选已到期，请重新生成。'); return }
    setProblem(''); setWarned(false); setAccepted(false); setStep(3)
  }
  function previous() {
    setStep(assistant ? 0 : step - 1)
    setProblem(''); setInvalid(''); setIssues([]); setAccepted(false)
  }
  function next(review = false) {
    if (busy) return
    if (invalidDesign) { setStep(1); setProblem('请先检查品牌色和主题对比度。'); return }
    const issue = invalidField(fields)
    if (issue) { setStep(1); setInvalid(issue.key); setProblem(issue.text); return }
    if (enterpriseId && !owner) {
      setStep(1); setInvalid('enterpriseId'); setProblem('请重新选择所属企业。'); return
    }
    if (enterprises && !owner && enterpriseName.trim() && !validEnterpriseName(enterpriseName)) {
      setStep(1); setInvalid('enterpriseName'); setProblem('企业名称须为 1 至 120 字，不含控制字符。'); return
    }
    if (step === 2 || review) { void validate(); return }
    setProblem(''); setIssues([]); setStep(step + 1)
  }
  async function create(task: Task) {
    // The signed candidate provisions its own site. Never prepare or
    // submit a second creation command for an assistant request.
    if (task.assistant) {
      return run(adoption(task.assistant.candidate, task.assistant.prompt, task.id), false, assistantTimeout)
    }
    // A key-only write is available only after an explicit, authorized
    // lookup of the prepared command. Its payload never returns to the tab.
    if (!task.plan) {
      if (!task.retry) return
      return run({ method: 'POST', path: api + '/provision', body: { requestId: task.id } }, true, 30000)
    }
    const body = { requestId: task.id, plan: task.plan,
      ...(task.copyFrom ? { copyFrom: task.copyFrom } : {}),
      ...(task.enterpriseId ? { enterpriseId: task.enterpriseId } : {}),
      ...(task.enterpriseName ? { enterpriseName: task.enterpriseName } : {}) }
    const prepared = await run({ method: 'POST', path: api + '/sites/prepare', body }, false, 30000)
    // The same key may have completed in another tab. Pass its receipt
    // through the normal result checks without issuing a second write.
    if (prepared?.status !== 200 || !isObject(prepared.body) ||
      prepared.body.state !== 'prepared' || prepared.body.requestId !== task.id) return prepared
    return run({ method: 'POST', path: api + '/provision', body }, false, 30000)
  }
  async function submit(mode: 'start' | 'retry' | 'lookup') {
    if (busy || (mode === 'start' && (step !== 3 || job || (warnings && !warned))) ||
      (mode === 'retry' && !job?.retry)) return
    if (assistant && mode === 'start' && (!available || !candidate || !offer || !accepted ||
        expired || candidate.expires <= Date.now())) return
    if (mode === 'retry' && job?.assistant && (!available || job.assistant.candidate.expires <= Date.now())) return
    const task: Task | undefined = mode === 'start' ? { id: requestKey(), plan: current, ...ownership, ...origin, retry: false,
      ...(candidate && offer ? { assistant: { candidate, prompt: offer.prompt } } : {}) } : job
    if (!task) return
    setJob({ ...task, retry: false })
    try { sessionStorage.setItem(storageKey, task.id) } catch { setStorageError(true) }
    if (resumeKey && mode === 'start') {
      try { localStorage.setItem(resumeKey, task.id + ':' + (task.copyFrom?.expiresAt ?? Date.now() + 86_400_000)) } catch { setStorageError(true) }
    }
    setStep(4); setProblem(''); setIssues([]); setOrphan(false)
    const lookup = mode === 'lookup'
    const reply = lookup ? await run({ method: 'GET', path: api + '/requests/' + task.id }, true, 30000)
      : await create(task)
    if (!reply) return
    const receipt = creationReceipt(reply, task.plan?.pages.map(page => page.key))
    if (receipt && Object.hasOwn(receipt.pageIds, 'home') && (!task.enterpriseId || receipt.enterpriseId === task.enterpriseId)) {
      clearTracking(task.id); setResult(receipt); setStep(5)
      if (task.assistant) {
        setJob({ id: task.id, plan: task.plan, retry: false })
        setOffer(undefined); setAssistant(undefined); setDraft(emptyForm)
      }
      return
    }
    const body = isObject(reply.body) ? reply.body : {}
    const found = issuesOf(body) ?? []
    setIssues(found)
    if (!lookup && ((reply.status === 409 && body.code !== 'KEY_REUSED') ||
      reply.status === 400 || reply.status === 422)) {
      if (task.assistant && mode === 'retry') {
        setProblem('本次重试被拒绝，请使用原编号核对首次采用结果。'); return
      }
      clearTracking(task.id); setJob(undefined)
      if (task.assistant) {
        setStep(0); setOffer(undefined); setAccepted(false)
        setProblem(body.code === 'CANDIDATE_EXPIRED' ? '候选已到期。请重新生成，或手工建站。' :
          body.code === 'STALE' ? '网站、授权或助手配置已更新。请重新生成。' :
          body.code === 'ASSIST_DISABLED' ? '助手已停用，请手工建站。' :
          body.code === 'SCOPE_VIOLATION' ? '候选超出当前授权范围，输入仍保留。' : failure(reply))
        return
      }
      if (!task.plan) {
        setStep(0)
        void loadSources()
        setProblem(body.code === 'PATH_TAKEN' ? '原路径已被占用，请选择建站方式并更换路径。' : '原方案已无法继续，请重新选择建站方式。')
        return
      }
      setStep(1)
      setInvalid(body.code === 'PATH_TAKEN' ? 'slug' : '')
      setProblem(failure(reply)); return
    }
    if (!task.assistant && lookup && reply.status === 200 && body.state === 'pending' && body.step === 'prepared' &&
      body.requestId === task.id && body.retryable === true) {
      setJob({ ...task, retry: true })
      setProblem('已找到上次确认的建站方案，尚未创建网站或占用路径。可按原方案续建。')
      return
    }
    if (reply.status === 202 || (lookup && reply.status === 200 && body.state === 'pending')) {
      const stage = typeof body.step === 'string' && Object.hasOwn(progress, body.step) ? progress[body.step] : '正在处理'
      setProblem(stage + '，可稍后查询进度。')
      return
    }
    const absent = (lookup || !task.plan) && reply.status === 404
    const retry = task.assistant
      ? lookup && reply.status === 200 && body.state === 'failed' && body.retryable === true
      : !!task.plan && (absent || reply.status === 0 || reply.status >= 500 ||
        (body.retryable === true && body.code !== 'KEY_REUSED'))
    setJob({ ...task, retry })
    if ((task.assistant && lookup && (absent || (body.state === 'failed' && !retry))) || (!task.plan && absent) ||
      (lookup && (reply.status === 409 || reply.status === 422)) ||
      (lookup && reply.status === 200 && (body.state === 'ready' || (!task.plan && body.state === 'failed')))) {
      // No original content in storage. Never submit a newly entered plan under
      // an unverified key or replay a pending operation with a different key.
      setOrphan(true)
      setProblem('原任务未能恢复。请核对站点列表和请求编号后再决定是否重新创建。')
      return
    }
    setProblem(absent ? '未查到原任务，可原样重试。' : failure(reply.status ? reply : undefined))
  }
  if (denied || listing.denied) return <NoAccess />
  if (assistant && !available && !job) return <section className={s.studio + ' ' + q.shell}>
    <div className={s.content}>
      <Notice tone="warning">离线助手已停用，已保留你填写的网站资料。</Notice>
      <div className={s.row}>
        <button type="button" disabled={busy} onClick={() => leaveAssistant(false)}>返回</button>
        <button type="button" disabled={busy} className={s.primary} onClick={() => leaveAssistant(true)}>手工建站</button>
      </div>
    </div>
  </section>
  const ownerLabel = !sample && owner ? enterpriseLabel(owner) :
    (!sample && enterpriseName.trim() || (candidate ? candidate.plan.site.name : draft.name) || '默认使用网站名称') + ' · 新建独立企业'
  if (assistant && renderPlan && step === 0) {
    return <AssistantSiteStep session={session} request={props.request}
      goal={{ kind: 'new', mode: assistant, ...ownership }} form={draft} offer={offer} select={selectOffer}
      change={value => { setDraft(value); selectOffer() }} expired={expired} busy={busy} renderPlan={renderPlan}
      owner={ownerLabel} problem={problem} issues={issues} backLabel={props.initialAssistant ? '返回' : '返回向导'}
      manual={() => leaveAssistant(true)} back={() => leaveAssistant(false)} review={() => void validate()} />
  }
  const previewKey = current.pages.some(page => page.key === pageKey) ? pageKey : 'home'
  const selectionPending = busy || (!!props.copySiteId && listing.busy)
  const selectedPages = structure?.pages.filter(page => !fields.omit.includes(page.key))
  const selectedKeys = new Set(current.pages.map(page => page.key))
  const selectedSlots = selectedPages?.flatMap(page => page.blocks) ?? []
  const references = current.navigation.reduce((n, row) => n + 1 + (row.children?.length ?? 0), 0) +
    selectedSlots.reduce((n, block) => n + (block.type === 'contentList'
      ? block.items.filter(item => selectedKeys.has(item.to)).length : block.type === 'intro'
        ? [block.target, block.left, block.right].filter(key => key && selectedKeys.has(key)).length : 0), 0)
  const scopeNote = <p>只保留页面布局、区段空位和可复用模板，站内目标重新关联。原站名称、标志、图文、联系方式、域名、备案、人员、授权、业务资料、表单、来件、凭据和统计全部清空。</p>
  const copySummary = !assistant && structure && <Notice>
    <strong>复制结构 · {source?.name} · 来源版本 {structure.revision}</strong>
    <p>保留 {current.pages.length} 页、{selectedSlots.length} 个区段空位，重连 {references} 个站内目标。
      {structure.excluded > 0 && '已排除 ' + structure.excluded + ' 项专属页面、区段或菜单。'}</p>
    {scopeNote}
  </Notice>
  const example = planFor({ ...defaultIntent, starter: template, name: starterNames[template], slug: 'example' })
  const preview = renderPlan ? <Viewport width={1280} height={720} actual={false} label={starterNames[template]}>
    {renderPlan({ plan: example, theme: example.site.theme, pageKey: 'home' })}
  </Viewport> : <p>{labelOf(example)}</p>
  function leave(destination: 'exit' | 'profile') {
    if (step === 5) forget()
    if (step >= 4 || (!step && !hasInput)) (destination === 'profile' && props.onProfile || onExit)()
    else setCancel(destination)
  }
  return <div className={o.center + ' ' + w.host}>
    <header className={o.header}>
      <div className={o.brand}><AdminLogo /><h1 ref={heading} tabIndex={-1}>{step === 5 ? '建站回执' : '新建网站向导'}</h1></div>
      <div className={o.profile}>
        <button type="button" className={o.button} disabled={busy} onClick={() => leave('exit')}>
          <SymbolIcon name={step >= 4 ? 'arrow_back' : 'close'} />{step >= 4 ? props.initialAssistant ? '返回' : '返回工作台' : '取消并返回'}
        </button>
        {props.onProfile && <button type="button" className={o.user} disabled={busy} onClick={() => leave('profile')} aria-label={session.account + '，账号菜单'}>
          <span className={o.avatar}>{Array.from(session.account.trim()).slice(0,2).join('').toUpperCase()}</span>
          <span>{session.roleLabel || session.account}</span><SymbolIcon name="arrow_drop_down" />
        </button>}
      </div>
    </header>
    <section className={s.studio + ' ' + q.shell + ' ' + w.shell} aria-label="新建网站">
    <div className={s.content + ' ' + q.wizard + ' ' + w.main}>
      {step < 4 && <ol className={w.steps} aria-label="建站步骤">
        {steps.map((label, i) => <li key={label} data-done={step > i} aria-current={step === i ? 'step' : undefined}>
          <span>{step > i ? <SymbolIcon name="check" /> : i + 1}</span>{label}
        </li>)}
      </ol>}
      {storageError && <Notice tone="warning">本次无法在刷新后自动找回请求编号。提交中请保留此页。</Notice>}
      {problem && <Notice tone={step === 4 ? 'warning' : 'danger'}>{problem}</Notice>}
      <IssueList issues={issues} />
      {!assistant && structure && step > 0 && step < 4 && issues.some(issue => issue.path === '/copyFrom') &&
        <button type="button" disabled={busy} onClick={() => {
          setStep(0); setShow('copy'); setProblem(''); setIssues([])
        }}>重新选择来源</button>}
      {!step && <div className={q.grid}>
        <section className={q.methods}>
          <h2>从哪里开始？</h2>
          <div className={q.choices}>
            {methods.map(([key, icon, title, summary]) => {
              const mode = key === 'assistant' ? 'create' : key === 'reference' ? 'reference' : undefined
              const start = key === 'blank' || key === 'template' ? () => {
                changeStarter(key === 'blank' ? 'blank' : template); setStep(1)
              } : key === 'copy' ? sources?.length ? () => { setSourceProblem(''); setShow('copy') } : undefined :
                available && mode ? () => {
                  setDraft(old => ({ ...old, sample: mode === 'create' && old.sample }))
                  selectOffer(); setAssistant(mode)
                } : undefined
              const reason = key !== 'copy' ? '未启用' : listing.busy ? '读取中' : !sources ? '读取失败' : '暂无可复制的网站'
              return <button type="button" key={key} id={prefix + (mode ?? key)}
                disabled={selectionPending || !start} data-method={key} onClick={() => {
                  returnMethod.current = mode ?? key
                  start?.()
                }}>
                <span><SymbolIcon name={icon} /></span>
                <span><strong>{title}</strong><small>{start ? summary : <><span className={q.inactiveHint}>{summary} · </span>{reason}</>}</small></span>
                {key === 'template' && <SymbolIcon name="check_circle" filled />}
              </button>
            })}
          </div>
          {sourceProblem && show !== 'copy' && <Notice tone="warning">{sourceProblem}
            <button type="button" disabled={listing.busy} onClick={() => void loadSources()}>重新读取</button>
          </Notice>}
          <p><SymbolIcon name="lock" />新站先保存为草稿，仅团队可见。</p>
        </section>
        <section className={q.templates}>
          <div className={s.split}><h2>挑选模板</h2>
            <button type="button" className={s.action} disabled={selectionPending} onClick={() => setShow('templates')}>全部模板</button>
          </div>
          <div className={s.split}>
            <div className={q.tabs}>{templates.map(([key, label]) =>
              <button type="button" key={key} aria-pressed={key === template} onClick={() => setTemplate(key)}><span>{label}</span></button>)}</div>
            <button type="button" className={s.action} disabled={selectionPending} onClick={() => setShow('preview')}><SymbolIcon name="open_in_full" />放大预览</button>
          </div>
          {preview}
          <div className={s.split}>
            <div><h3>{starterNames[template]} <span>结构预览</span></h3>
              <small>{labelOf(example)}，共 {example.pages.length} 页{template === 'catalog' && '及产品模块'}</small></div>
            <button type="button" id={prefix + 'applyTemplate'} className={s.primary + ' ' + q.control} disabled={selectionPending}
              onClick={() => { returnMethod.current = 'applyTemplate'; changeStarter(template); setStep(1) }}><span>使用模板</span></button>
          </div>
        </section>
        {show === 'copy' && <Dialog title="复制网站结构" busy={busy} close={() => { setShow(undefined); setSourceProblem('') }}>
          <label>来源网站<select value={sourceId} disabled={busy} onChange={event => {
            setSourceId(event.target.value); setSourceProblem('')
          }}>
            {sources?.map(row => <option key={row.id} value={row.id}>{row.name} · 站点 {row.id}</option>)}
          </select></label>
          {scopeNote}
          {sourceProblem && <Notice tone="danger">{sourceProblem}</Notice>}
          <button type="button" className={s.primary} disabled={busy || !sourceId} onClick={() => void readSource(sourceId)}>
            {busy ? '正在读取结构…' : '使用此结构'}</button>
        </Dialog>}
        {(show === 'templates' || show === 'preview') && <Dialog title={show === 'preview' ? '模板预览' : '全部模板'} close={() => setShow(undefined)} size="wide">
          {show === 'preview' ? preview : <div className={s.choices}>{templates.map(([key, label]) =>
            <button type="button" className={s.choice} key={key} onClick={() => { setTemplate(key); setShow(undefined) }}>
              <strong>{label}</strong>{starterOptions.find(row => row[0] === key)?.[1]}
            </button>)}</div>}
          <small>只采用起步结构，新站内容由你填写。</small>
        </Dialog>}
      </div>}
      {step === 1 && <div className={w.columns}>
        <form className={w.settings} noValidate onSubmit={e => { e.preventDefault(); next() }}>
          <fieldset disabled={busy}>
            <section className={w.group}>
              <h2>站点基础标识</h2>
              {copySummary}
              <div className={w.fields}>
                {enterprises && <label>所属企业<select id={prefix + 'enterpriseId'} value={enterpriseId}
                  onChange={e => { setEnterpriseId(e.target.value); patch({}) }}>
                  <option value="">新建独立企业</option>
                  {enterprises.map(row => <option key={row.id} value={row.id}>{enterpriseLabel(row)}</option>)}
                </select></label>}
                <label>网站名称<input id={prefix + 'name'} aria-invalid={invalid === 'name'} value={fields.name}
                  onChange={e => patch({name:e.target.value})} autoComplete="off" required placeholder="请填写网站名称，最多 80 字" /></label>
                <label>网站简称<input id={prefix + 'shortName'} value={fields.shortName} aria-invalid={invalid === 'shortName'}
                  onChange={e => patch({shortName:e.target.value})} placeholder={current.site.shortName || '默认使用网站名称，最多 32 字'} /></label>
                <label>访问路径<span className={w.slug}><span aria-hidden="true">/sites/</span><input id={prefix + 'slug'}
                  value={fields.slug} aria-invalid={invalid === 'slug'} autoCapitalize="none" spellCheck={false} dir="ltr"
                  required onChange={e => patch({slug:e.target.value})} placeholder="小写字母、数字或短横线" /></span></label>
              </div>
              {enterprises && !owner && <details className={w.company} open={!!enterpriseName || invalid === 'enterpriseName' || undefined}>
                <summary>企业名称（选填，默认使用网站名称）</summary>
                <input id={prefix + 'enterpriseName'} value={enterpriseName} aria-label="企业名称"
                  aria-invalid={invalid === 'enterpriseName'} placeholder={current.site.name || '默认使用网站名称'}
                  onChange={e => { setEnterpriseName(e.target.value); patch({}) }} />
              </details>}
              {enterprises && !owner && enterprises.some(row => row.name === (enterpriseName.trim() || current.site.name)) &&
                <small>已有同名企业，将分配新编号。若要在同一企业建站，请选择已有企业。</small>}
            </section>
            <WizardBrand fields={fields} design={design} patch={patch} compare={() => setShow('compare')} />
          </fieldset>
          <footer className={w.actions}>
            <button type="button" disabled={busy} onClick={previous}>上一步</button>
            <button type="button" className={w.link} disabled={busy || invalidDesign} onClick={() => next(true)}>按当前结构直接核对</button>
            <button type="submit" className={s.primary} disabled={busy || invalidDesign} aria-label="下一步">
              下一步 · 配置业务模块<SymbolIcon name="arrow_forward" />
            </button>
          </footer>
        </form>
        <WizardPreview design={design} />
      </div>}
      {show === 'compare' && <Dialog title="比较外观" size="wide" close={() => setShow(undefined)}><fieldset className={s.panel} disabled={busy}>
        <legend>同一内容，不同主题</legend>
        <div className={s.row}>
          <select aria-label="比较页面" value={previewKey} onChange={e => setPageKey(e.target.value)}>
            {current.pages.map(page => <option key={page.key} value={page.key}>{page.title}</option>)}
          </select>
          {[1440, 768, 390].map(n => <button type="button" key={n} aria-pressed={device === n}
            onClick={() => setDevice(n)}>{n} px</button>)}
          <small>{renderPlan ? '仅预览，尚未创建' : '无图排版示意，不是访客实景'}</small>
        </div>
        <div className={s.two}>
          {themeKeys.map(theme => <div key={theme} className={s.theme} data-theme={theme}>
            {renderPlan ? <Viewport width={device} height={device === 390 ? 700 : 520} actual={false} label={themeNames[theme]}>
              {renderPlan({ plan: previewPlan, theme, pageKey: previewKey })}
            </Viewport> : <div className={s.sample} data-device={device}>
              <small>{current.site.shortName}</small>
              <strong>{current.pages.find(p => p.key === previewKey)?.title}</strong>
              <span>{labelOf(current)}</span>
            </div>}
            <button type="button" aria-pressed={fields.theme === theme} onClick={() => { patch({ theme }); setShow(undefined) }}>
              {fields.theme === theme && <SymbolIcon name="check" />}{themeNames[theme]}
            </button>
          </div>)}
        </div>
      </fieldset></Dialog>}
      {step === 2 && <div className={s.withAside}>
        <fieldset className={s.panel} disabled={busy} aria-label="业务模块与语言">
          <fieldset><legend>内容语言</legend><div className={s.row}>
            <span>中文（默认）</span>
            <label className={s.check}><input type="checkbox" checked={fields.english}
              onChange={e => patch({ english: e.target.checked })} />同时提供英文</label>
          </div></fieldset>
          <fieldset><legend>网站用途</legend>
            {structure && <p>已选择 {source?.name} 的网站结构。选用下列起步方式可更换结构。</p>}
            <div className={s.choices}>{starterOptions.map(([key, label]) =>
              <button type="button" key={key} className={s.choice} aria-pressed={!structure && fields.starter === key}
                onClick={() => { if (structure || key !== fields.starter) setPendingTemplate(key) }}>
                <strong>{starterNames[key]}</strong><span>{label}</span>
              </button>)}</div>
          </fieldset>
          <fieldset><legend>起步页面</legend>
            <div className={s.row}>{allPages.map(page => <label key={page.key} className={s.check}>
              <input type="checkbox" disabled={page.role === 'home'} checked={!fields.omit.includes(page.key)}
                onChange={e => patch({ omit: e.target.checked ? fields.omit.filter(k => k !== page.key) : [...fields.omit, page.key] })} />
              {page.role === 'home' ? '首页' : page.title}
            </label>)}</div>
          </fieldset>
          <fieldset><legend>启用业务模块</legend>
            <div className={s.checks}>{moduleKeys.map(key => <label key={key} className={s.check}>
              <input type="checkbox" checked={current.site.modules.includes(key)}
                disabled={required?.includes(key) || (fields.starter === 'catalog' && key === 'products')} onChange={() => toggle(key)} />{moduleNames[key]}
            </label>)}</div>
            {!!required?.length && <p>所选页面的开篇或内容列表需要{required.map(key => moduleNames[key]).join('、')}模块，仅关联新站内容。</p>}
            {fields.starter === 'catalog' && <p>目录起步依赖产品模块。要关闭它，请先更换起步结构。</p>}
            {current.site.modules.includes('products') && <label className={s.check}>
              <input type="checkbox" checked={fields.compare} onChange={e => patch({ compare: e.target.checked })} />启用产品对比
            </label>}
          </fieldset>
        </fieldset>
        <aside className={s.panel}><h2>页面结构</h2>
          <ol>{current.pages.map(page => <li key={page.key}>{page.title}<small>/{page.slug === 'home' ? '' : page.slug}</small></li>)}</ol>
          {current.site.modules.includes('products') && <p>产品专页 <small>/products · 由模块管理</small></p>}
          {fields.english && <p className={s.muted}>各页英文内容待补充，不自动采用中文回退。</p>}
        </aside>
      </div>}
      {step === 3 && <section className={s.panel}>
        <h2>{current.site.name}</h2>
        {copySummary}
        <dl className={s.summary}>
          <dt>简称</dt><dd>{current.site.shortName}</dd>
          <dt>路径</dt><dd>/sites/{current.site.slug}</dd>
          <dt>所属企业</dt><dd>{candidate ? ownerLabel : owner ? enterpriseLabel(owner) : (enterpriseName.trim() || current.site.name) + ' · 新建独立企业'}</dd>
          <dt>语言</dt><dd>{current.site.locales.map(language).join('、')}</dd>
          <dt>页面</dt><dd>{structure || candidate ? current.pages.map(page => page.title).join('、') : labelOf(current)}</dd>
          {candidate && <><dt>导航</dt><dd>{labelOf(current)}</dd></>}
          <dt>外观</dt><dd>{themeNames[current.site.theme]} · v{design.themeVersion}</dd>
          <dt>模块</dt><dd>{current.site.modules.map(k => moduleNames[k]).join('、') || '未启用业务模块'}</dd>
          {!candidate && <><dt>待补资料</dt><dd>页面正文{fields.english && '、各页英文翻译'}，不提供默认企业资料</dd></>}
        </dl>
        <Notice>新站只保存为草稿，不加入公开目录。你将担任本站首位管理员，获得本站编辑、发布和素材上传权限。收件需单独授权。</Notice>
        {candidate ? <>
          <SiteReview candidate={candidate} form={draft} />
          {(structure || fields.english || fields.enabled.length > 0 || fields.compare || fields.omit.length > 0) &&
            <Notice tone="warning">本次只创建上方列出的页面和模块。已填写的手工设置仍保留，可返回上一步改为手工建站。</Notice>}
          {expired ? <Notice tone="warning">候选或参考授权已到期，请返回上一步重新生成。</Notice> :
            <label className={s.check}><input type="checkbox" checked={accepted} disabled={busy}
              onChange={e => setAccepted(e.target.checked)} />已核对企业归属、页面、授权范围与待补内容，只采用所选方案</label>}
        </> : <p>确认后，服务器会暂存方案，{structure ? '来源版本有效期内' : '24 小时内'}可用同一账号查询原任务并续建。暂存不占用路径，建站成功即清除方案。</p>}
        {warnings && <label className={s.check}><input type="checkbox" checked={warned}
          onChange={e => setWarned(e.target.checked)} />我已核对以上提示</label>}
      </section>}
      {step >= 2 && step <= 3 && <footer className={s.split}>
        <button type="button" onClick={previous}
          disabled={busy}>上一步</button>
        {step === 3
          ? <button type="button" className={s.primary} disabled={busy || (warnings && !warned) || !!assistant && (!candidate || !accepted || expired)}
            onClick={() => void submit('start')}>
            <SymbolIcon name="lock" />{candidate ? '采用所选并创建草稿网站' : '创建草稿网站'}</button>
          : <div className={s.row}>
            <button type="button" className={s.primary} disabled={busy} onClick={() => next()}>
              {busy ? '正在检查…' : '下一步'}</button>
          </div>}
      </footer>}
      {step === 4 && job && <section className={s.panel} aria-busy={busy}>
        <h2>{busy ? '正在确认处理进度…' : '继续上次建站'}</h2>
        <p>请求编号：<code>{job.id}</code></p>
        <p>在创建、页面与导航全部就绪前，网站不会公开。请勿另开一个重复任务。</p>
        <div className={s.row}>
          <button type="button" className={s.primary} disabled={busy} onClick={() => void submit('lookup')}>查询原任务</button>
          {orphan && <button type="button" onClick={() => { forget(); onExit() }}>
            {props.initialAssistant ? '结束本地跟踪并返回' : '结束本地跟踪，返回站点列表核对'}</button>}
          {job.retry && !(job.assistant && (expired || !available)) && <button type="button" disabled={busy} onClick={() => void submit('retry')}>
            {job.plan ? '原样重试' : '按原方案续建'}</button>}
        </div>
        {job.assistant && expired && <Notice tone="warning">候选已到期。只能查询原任务，不能再次提交或延长候选期限。</Notice>}
      </section>}
      {step === 5 && result && <div className={s.panel}>
        <Notice tone="success">建站时已保存 {Object.keys(result.pageIds).length} 个草稿页面。首次发布前访客无法访问。</Notice>
        <dl className={s.summary}>
          {job && <><dt>请求编号</dt><dd><code>{job.id}</code></dd></>}
          {result.eventId && <><dt>建站事件</dt><dd>{result.eventId}</dd></>}
          {result.enterpriseId && <><dt>企业编号</dt><dd>{result.enterpriseId}</dd></>}
          <dt>站点编号</dt><dd>{result.siteId} · v{result.revision}</dd>
          {job?.plan && <><dt>网站路径</dt><dd>/sites/{job.plan.site.slug}</dd></>}
          <dt>页面编号</dt><dd>{Object.entries(result.pageIds).map(([key, id]) =>
            (job?.plan?.navigation.find(item => item.to === key)?.label ?? (key === 'home' ? '首页' : key)) + ' · ' + id).join('，')}</dd>
        </dl>
        <h2>交接清单</h2>
        <ul>
          <li>进入工作室，补充页面正文、图片和联系方式。{job?.plan?.site.locales[1] === 'en' && '核对各页英文译文。'}</li>
          <li>核对页面、导航和团队分工。来件处理须单独授权。</li>
          <li>预览后再首次发布。加入公开目录和设置独立域名均可后续办理。</li>
        </ul>
        <button type="button" className={s.primary} onClick={() => { forget(); onCreated(result) }}>进入工作室</button>
      </div>}
      {!busy && pendingTemplate && <Dialog title="更换起步结构？" close={() => setPendingTemplate(undefined)}>
        <p>当前：{labelOf(current)}</p>
        <p>改为：{labelOf(planFor({ ...fields, starter: pendingTemplate, omit: [] }))}</p>
        <p>名称、路径、语言及自行勾选的模块会保留。可选页和产品对比设置重新选择。</p>
        <div className={s.row}><button type="button" onClick={() => setPendingTemplate(undefined)}>保留当前结构</button>
          <button type="button" className={s.primary} onClick={() => changeStarter(pendingTemplate)}>更换结构</button></div>
      </Dialog>}
      {cancel && <Dialog title="取消本次建站？" close={() => setCancel(undefined)}>
        <p>尚未创建站点。离开后，当前填写的资料不会保留。</p>
        <div className={s.row}><button type="button" onClick={() => setCancel(undefined)}>继续填写</button>
          <button type="button" className={s.danger} onClick={cancel === 'profile' && props.onProfile || onExit}>放弃并离开</button></div>
      </Dialog>}
    </div>
    </section>
  </div>
}
