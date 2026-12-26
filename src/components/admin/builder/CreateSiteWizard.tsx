'use client'

import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, FileText, LockKeyhole } from 'lucide-react'
import { parseSitePlan } from '../../../lib/builder/site-plan-contract'
import {
  language, moduleKeys, moduleNames, starterNames, themeKeys, themeNames, type BuilderAccess,
  type CreationReceipt, type Issue, type ModuleKey, type PlanRenderer, type SitePlanV1, type Starter,
} from './contracts'
import { api, creationReceipt, failure, isObject, issuesOf, requestKey } from './transport'
import { defaultIntent, invalidField, planFor, type Intent } from './starter'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation, Viewport } from './ui'
import s from './studio.module.css'

export type WizardProps = BuilderAccess & {
  seed?: Intent
  onExit: () => void
  onCreated: (result: CreationReceipt) => void
  renderPlan?: PlanRenderer
  // Optional, permission-checked entry points. They do not grant permission
  // to copy content or hand a raw source record to the creation endpoint.
  onStart?: Partial<Record<'assistant' | 'reference' | 'copy', () => void>>
}
const steps = ['基本资料', '用途和页面', '比较外观', '提交前核对', '创建中', '进入编辑']
const extra = { assistant: '一句话建站', reference: '授权参考', copy: '复制结构' } as const
const starterOptions: [Starter, string][] = [
  ['blank', '只创建首页'], ['brand', '首页、关于我们和联系'], ['catalog', '首页、产品专页和联系'], ['services', '首页、项目档案和联系'],
]
const progress: Record<string, string> = {
  site: '正在创建网站', pages: '正在建立页面', navigation: '正在关联导航', complete: '已处理',
}
const labelOf = (plan: SitePlanV1) =>
  plan.navigation.map(link => link.label).concat(plan.site.modules.includes('products') ? ['产品专页'] : []).join('、')

export function CreateSiteWizard(props: WizardProps) {
  if (!props.session.platform?.create) return <NoAccess />
  return <Wizard key={props.session.scopeKey} {...props} />
}

function Wizard(props: WizardProps) {
  const { session, onExit, onCreated, renderPlan, onStart } = props
  const { busy, run, denied } = useOperation(props)
  const [step, setStep] = useState(props.seed ? 1 : 0)
  const [fields, setFields] = useState<Intent>(props.seed ?? defaultIntent)
  const [problem, setProblem] = useState('')
  const [invalid, setInvalid] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  const [result, setResult] = useState<CreationReceipt>()
  const [job, setJob] = useState<{ id: string; plan?: SitePlanV1; retry: boolean }>()
  const [pendingTemplate, setPendingTemplate] = useState<Starter>()
  const [cancel, setCancel] = useState(false)
  const [device, setDevice] = useState(1440)
  const [pageKey, setPageKey] = useState('home')
  const [warned, setWarned] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const [orphan, setOrphan] = useState(false)
  const prefix = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const storageKey = 'builder:create:' + (session.requestNamespace ?? session.scopeKey)
  const current = planFor(fields)
  const allPages = planFor({ ...fields, omit: [] }).pages
  const warnings = issues.some(i => i.severity === 'warning')
  useLeaveWarning(!!fields.name && !result && !denied && !job)
  useLayoutEffect(() => {
    try {
      // Only a request key, never the company, form input or a signed URL.
      const saved = sessionStorage.getItem(storageKey)
      if (saved && /^[a-zA-Z0-9_-]{8,64}$/.test(saved)) {
        setJob({ id: saved, retry: false })
        setStep(5)
        setProblem('上次提交尚未核实。请先查询原任务。')
      }
    } catch { setStorageError(true) }
  }, [storageKey])
  useLayoutEffect(() => {
    if (invalid) document.getElementById(prefix + invalid)?.focus()
    else if (step) heading.current?.focus()
  }, [step, invalid, prefix, problem])

  function patch(values: Partial<Intent>) {
    setFields(old => ({ ...old, ...values }))
    setProblem(''); setInvalid(''); setIssues([]); setWarned(false)
  }
  function changeStarter(starter: Starter) {
    patch({ starter, omit: [], compare: false })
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
  function forget() {
    setJob(undefined)
    try { sessionStorage.removeItem(storageKey) } catch { setStorageError(true) }
  }

  async function validate() {
    const parsed = parseSitePlan(JSON.stringify(current))
    if (!parsed.ok) { setIssues(parsed.issues); return }
    const reply = await run({ method: 'POST', path: api + '/plans/validate', body: { plan: current } })
    if (!reply) return
    const found = issuesOf(reply.body)
    setIssues(found ?? [])
    if (reply.status !== 200 || !found || found.some(i => i.severity === 'error') ||
      !isObject(reply.body) || !isObject(reply.body.summary) || reply.body.summary.canCreate !== true ||
      reply.body.summary.pages !== current.pages.length) {
      setProblem(failure(reply))
      return
    }
    setProblem(''); setWarned(false); setStep(4)
  }
  function next() {
    if (busy) return
    const issue = invalidField(fields)
    if (issue) { setStep(1); setInvalid(issue.key); setProblem(issue.text); return }
    if (step === 3) { void validate(); return }
    setProblem(''); setIssues([]); setStep(step + 1)
  }
  async function submit(mode: 'start' | 'retry' | 'lookup') {
    if (busy || (mode === 'start' && (step !== 4 || job || (warnings && !warned))) ||
      (mode === 'retry' && (!job?.retry || !job.plan))) return
    const task = mode === 'start' ? { id: requestKey(), plan: current, retry: false } : job
    if (!task) return
    setJob({ ...task, retry: false })
    try { sessionStorage.setItem(storageKey, task.id) } catch { setStorageError(true) }
    setStep(5); setProblem(''); setIssues([]); setOrphan(false)
    const lookup = mode === 'lookup'
    const reply = await run(lookup
      ? { method: 'GET', path: api + '/requests/' + task.id }
      : { method: 'POST', path: api + '/sites', body: { requestId: task.id, plan: task.plan } }, lookup)
    if (!reply) return
    const receipt = creationReceipt(reply, task.plan?.pages.map(page => page.key))
    if (receipt) { forget(); setResult(receipt); setStep(6); return }
    const body = isObject(reply.body) ? reply.body : {}
    const found = issuesOf(body) ?? []
    setIssues(found)
    if (!lookup && ((reply.status === 409 && body.code === 'PATH_TAKEN') ||
      reply.status === 400 || reply.status === 422)) {
      forget()
      setStep(body.code === 'PATH_TAKEN' ? 1 : 2)
      setInvalid(body.code === 'PATH_TAKEN' ? 'slug' : '')
      setProblem(failure(reply)); return
    }
    if (reply.status === 202 || (lookup && reply.status === 200 && body.state === 'pending')) {
      const stage = typeof body.step === 'string' && Object.hasOwn(progress, body.step) ? progress[body.step] : '正在处理'
      setProblem(stage + '，可稍后查询进度。')
      return
    }
    const absent = lookup && reply.status === 404
    setJob({ ...task, retry: !!task.plan && (absent || reply.status === 0 || reply.status >= 500 ||
      (body.retryable === true && body.code !== 'KEY_REUSED')) })
    if (!task.plan && (absent || (lookup && reply.status === 200 && body.state === 'failed'))) {
      // No original content in storage. Never submit a newly entered plan under
      // an unverified key or replay a pending operation with a different key.
      setOrphan(true)
      setProblem('原任务未能恢复。请核对站点列表和请求编号后再决定是否重新创建。')
      return
    }
    setProblem(absent ? '未查到原任务，可原样重试。' : failure(reply.status ? reply : undefined))
  }
  if (denied) return <NoAccess />
  const previewKey = current.pages.some(page => page.key === pageKey) ? pageKey : 'home'
  return <section className={s.studio} aria-label="新建网站">
    <div className={s.topbar}>
      <strong>新建网站</strong><span className={s.grow}>{fields.name || '新站'} · {result ? '草稿' : '尚未公开'}</span>
      <span>{session.account}</span>
      <button type="button" disabled={busy} onClick={() => {
        if (step === 0 || step >= 5) onExit()
        else setCancel(true)
      }}>{step >= 5 ? '返回工作台' : '取消'}</button>
    </div>
    <div className={s.content}>
      {step > 0 && <ol className={s.steps} aria-label="建站步骤">
        {steps.map((label, i) => <li key={label} aria-current={step === i + 1 ? 'step' : undefined} data-done={step > i + 1}>
          <span>{step > i + 1 ? <Check size={16} aria-label="完成" /> : i + 1}</span>{label}
        </li>)}
      </ol>}
      <h1 ref={heading} tabIndex={-1}>{steps[step - 1] ?? '选择建站方式'}</h1>
      {storageError && <Notice tone="warning">本次无法在刷新后自动找回请求编号。提交中请保留此页。</Notice>}
      {problem && <Notice tone={step === 5 ? 'warning' : 'danger'}>{problem}</Notice>}
      <IssueList issues={issues} />
      {!step && <>
        <div className={s.choices}>
          {(['blank', 'brand'] as const).map(start => <button type="button" key={start} className={s.choice}
            onClick={() => { changeStarter(start); setStep(1) }}>
            <FileText size={22} />
            <strong>{start === 'blank' ? '从空白开始' : '使用行业模板'}</strong>
            <span>{start === 'blank' ? '仅含首页，稍后添加内容。' : '从品牌、项目服务或目录结构起步。'}</span>
          </button>)}
          {(Object.keys(extra) as (keyof typeof extra)[]).map(key => <button type="button" className={s.choice}
            key={key} disabled={!onStart?.[key]} onClick={onStart?.[key]}>
            <strong>{extra[key]}</strong><span>{!onStart?.[key] ? '尚未启用，可手工建站。'
              : key === 'copy' ? '只复制获准结构，清空人员、域名、业务、表单和媒体。' : '先确认范围，再比较候选。'}</span>
          </button>)}
        </div>
        <p className={s.muted}>域名、图片和正式内容都可以后补。选择方式不会创建网站。</p>
      </>}
      {step === 1 && <form className={s.panel} onSubmit={e => { e.preventDefault(); next() }}>
        <div className={s.two}>
          <label>网站名称<input id={prefix + 'name'} aria-invalid={invalid === 'name'} value={fields.name}
            onChange={e => patch({ name: e.target.value })} autoComplete="off" required /><small>1 至 80 字</small></label>
          <label>简称（选填）<input id={prefix + 'shortName'} value={fields.shortName} aria-invalid={invalid === 'shortName'}
            onChange={e => patch({ shortName: e.target.value })} placeholder={current.site.shortName || '默认使用网站名称'} />
            <small>最多 32 字；没有标志时显示简称。</small></label>
          <label>网站路径<input id={prefix + 'slug'} value={fields.slug} aria-invalid={invalid === 'slug'}
            autoCapitalize="none" spellCheck={false} dir="ltr" required onChange={e => patch({ slug: e.target.value })} />
            <small>/sites/{fields.slug || '…'} · 域名可在站点设置中补充</small></label>
          <fieldset><legend>内容语言</legend>
            <span>中文（默认）</span>
            <label className={s.check}><input type="checkbox" checked={fields.english}
              onChange={e => patch({ english: e.target.checked })} />同时提供英文</label>
          </fieldset>
        </div>
      </form>}
      {step === 2 && <div className={s.withAside}>
        <div className={s.panel}>
          <fieldset><legend>网站用途</legend>
            <div className={s.choices}>{starterOptions.map(([key, label]) =>
              <button type="button" key={key} className={s.choice} aria-pressed={fields.starter === key}
                onClick={() => { if (key !== fields.starter) setPendingTemplate(key) }}>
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
                disabled={fields.starter === 'catalog' && key === 'products'} onChange={() => toggle(key)} />{moduleNames[key]}
            </label>)}</div>
            {fields.starter === 'catalog' && <p>目录起步依赖产品模块。要关闭它，请先更换起步结构。</p>}
            {current.site.modules.includes('products') && <label className={s.check}>
              <input type="checkbox" checked={fields.compare} onChange={e => patch({ compare: e.target.checked })} />启用产品对比
            </label>}
          </fieldset>
        </div>
        <aside className={s.panel}><h2>页面结构</h2>
          <ol>{current.pages.map(page => <li key={page.key}>{page.title}<small>/{page.slug === 'home' ? '' : page.slug}</small></li>)}</ol>
          {current.site.modules.includes('products') && <p>产品专页 <small>/products · 由模块管理</small></p>}
          {fields.english && <p className={s.muted}>各页英文内容待补充，不自动采用中文回退。</p>}
        </aside>
      </div>}
      {step === 3 && <fieldset className={s.panel} disabled={busy}>
        <legend>同一内容，四种外观</legend>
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
              {renderPlan({ plan: current, theme, pageKey: previewKey })}
            </Viewport> : <div className={s.sample} data-device={device}>
              <small>{current.site.shortName}</small>
              <strong>{current.pages.find(p => p.key === previewKey)?.title}</strong>
              <span>{labelOf(current)}</span>
            </div>}
            <button type="button" aria-pressed={fields.theme === theme} onClick={() => patch({ theme })}>
              {fields.theme === theme && <Check size={16} />}{themeNames[theme]}
            </button>
          </div>)}
        </div>
      </fieldset>}
      {step === 4 && <section className={s.panel}>
        <h2>{current.site.name}</h2>
        <dl className={s.summary}>
          <dt>简称</dt><dd>{current.site.shortName}</dd>
          <dt>路径</dt><dd>/sites/{fields.slug}</dd>
          <dt>语言</dt><dd>{current.site.locales.map(language).join('、')}</dd>
          <dt>页面</dt><dd>{labelOf(current)}</dd>
          <dt>外观</dt><dd>{themeNames[fields.theme]} · v1</dd>
          <dt>模块</dt><dd>{current.site.modules.map(k => moduleNames[k]).join('、') || '未启用业务模块'}</dd>
          <dt>待补资料</dt><dd>页面正文{fields.english && '、各页英文翻译'}，不提供默认企业资料</dd>
        </dl>
        <Notice>新站只保存为草稿，不加入公开目录。你将担任本站首位管理员，获得本站编辑、发布和素材上传权限。收件需单独授权。</Notice>
        {warnings && <label className={s.check}><input type="checkbox" checked={warned}
          onChange={e => setWarned(e.target.checked)} />我已核对以上提示</label>}
      </section>}
      {step >= 1 && step <= 4 && <footer className={s.split}>
        <button type="button" onClick={() => { setStep(step - 1); setProblem(''); setInvalid(''); setIssues([]) }}
          disabled={busy}><ArrowLeft size={16} />上一步</button>
        {step === 4
          ? <button type="button" className={s.primary} disabled={busy || (warnings && !warned)} onClick={() => void submit('start')}>
            <LockKeyhole size={16} />创建并编辑</button>
          : <button type="button" className={s.primary} disabled={busy} onClick={next}>
            {busy ? '正在检查…' : '下一步'}<ArrowRight size={16} /></button>}
      </footer>}
      {step === 5 && job && <section className={s.panel} aria-busy={busy}>
        <h2>{busy ? '正在确认处理进度…' : '继续上次建站'}</h2>
        <p>请求编号：<code>{job.id}</code></p>
        <p>在创建、页面与导航全部就绪前，网站不会公开。请勿另开一个重复任务。</p>
        <div className={s.row}>
          <button type="button" className={s.primary} disabled={busy} onClick={() => void submit('lookup')}>查询原任务</button>
          {orphan && <button type="button" onClick={() => { forget(); onExit() }}>结束本地跟踪，返回站点列表核对</button>}
          {job.retry && job.plan && <button type="button" disabled={busy} onClick={() => void submit('retry')}>原样重试</button>}
        </div>
      </section>}
      {step === 6 && result && <div className={s.panel}>
        <Notice tone="success">已创建草稿站点，包含 {Object.keys(result.pageIds).length} 个页面。尚未发布。</Notice>
        <button type="button" className={s.primary} onClick={() => onCreated(result)}>进入工作室 <ArrowRight size={16} /></button>
      </div>}
      {pendingTemplate && <Dialog title="更换起步结构？" close={() => setPendingTemplate(undefined)}>
        <p>当前：{labelOf(current)}</p>
        <p>改为：{labelOf(planFor({ ...fields, starter: pendingTemplate, omit: [] }))}</p>
        <p>名称、路径、语言及自行勾选的模块会保留。可选页和产品对比设置重新选择。</p>
        <div className={s.row}><button type="button" onClick={() => setPendingTemplate(undefined)}>保留当前结构</button>
          <button type="button" className={s.primary} onClick={() => changeStarter(pendingTemplate)}>更换结构</button></div>
      </Dialog>}
      {cancel && <Dialog title="取消本次建站？" close={() => setCancel(false)}>
        <p>尚未创建站点。离开后，当前填写的资料不会保留。</p>
        <div className={s.row}><button type="button" onClick={() => setCancel(false)}>继续填写</button>
          <button type="button" className={s.danger} onClick={onExit}>放弃并离开</button></div>
      </Dialog>}
    </div>
  </section>
}
