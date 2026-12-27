'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, Check, FileText, House, LayoutPanelLeft, Maximize, Pencil, RefreshCw } from 'lucide-react'
import { starterNames, themeKeys, themeNames, type BuilderAccess, type Issue, type PlanRenderer, type Starter } from './contracts'
import {
  assistantTimeout, buildPrompt, readCandidates, requirementNames, sampleBrief,
  type Form, type Need, type SiteCandidate, type SiteGoal, type SiteOffer,
} from './assistant-contract'
import { AreaMapping, Authority, LockedFacts, readableDate } from './AssistantViews'
import { isObject, issuesOf } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useOperation, Viewport } from './ui'
import s from './studio.module.css'
import q from './provision.module.css'
import a from './assistant.module.css'

type StepProps = BuilderAccess & {
  goal: SiteGoal; form: Form; change: (form: Form) => void
  offer?: SiteOffer; select: (offer?: SiteOffer) => void
  renderPlan: PlanRenderer; owner: string; busy: boolean; expired: boolean
  manual: () => void; back: () => void; backLabel: string; review: () => void
  problem: string; issues: Issue[]
}
type BriefProps = { form: Form; change: (values: Partial<Form>) => void; reference: boolean }

function BriefFields({ form, change, reference }: BriefProps) {
  const details = <>
    <label>主要受众（选填）<input value={form.audience} maxLength={120} autoComplete="off"
      onChange={e => change({ audience: e.target.value })} /></label>
    <div className={a.two}>
      <label>首要目标<select value={form.starter} onChange={e => change({ starter: e.target.value as Form['starter'] })}>
        <option value="">按需求建议</option>
        {(Object.keys(starterNames) as Starter[]).map(key => <option key={key} value={key}>{starterNames[key]}</option>)}
      </select></label>
      <label>视觉风格<select value={form.theme} onChange={e => change({ theme: e.target.value as Form['theme'] })}>
        <option value="">{reference ? '按授权建议' : '按结构建议'}</option>
        {themeKeys.map(key => <option key={key} value={key}>{themeNames[key]}</option>)}
      </select></label>
    </div>
    <details className={a.capabilities}>
      <summary>必须保留的能力{form.requirements.length ? ' · 已选 ' + form.requirements.length + ' 项' : '（选填）'}</summary>
      <div className={s.checks}>
        {(Object.keys(requirementNames) as Need[]).map(key => <label className={s.check} key={key}>
          <input type="checkbox" checked={form.requirements.includes(key)} onChange={e => change({
            requirements: e.target.checked ? [...form.requirements, key] : form.requirements.filter(k => k !== key),
          })} />{requirementNames[key]}
        </label>)}
      </div>
      <small>产品目录需目录结构，项目索引需项目展示。其他能力可手工配置。</small>
    </details>
  </>
  return <>
    <div className={reference ? a.description : a.words}>
      {form.sample ? <p>{sampleBrief}</p> :
        <textarea aria-label="建站目标" required rows={3} value={form.brief} maxLength={2000}
          placeholder="用一句话说明目标，例如展示产品目录与联系入口。请勿填写个人信息、密钥或保密资料。"
          onChange={e => change({ brief: e.target.value })} />}
      {!reference && <div className={s.split}>
        <button type="button" className={s.action} aria-pressed={form.sample} onClick={() => change({ sample: !form.sample })}>
          <BookOpen size={15} />{form.sample ? '返回我的需求' : '使用固定简报'}
        </button>
        <small>虚构简报</small>
      </div>}
    </div>
    {form.sample ? <Notice tone="warning">仅供演练。采用后会在本平台新建独立企业及三页示例草稿，路径为 /sites/gravel-studio。</Notice> : <>
      {!reference && details}
      <div className={a.two}>
        <label>网站名称<input value={form.name} required autoComplete="off" placeholder="1 至 80 字"
          onChange={e => change({ name: e.target.value })} /></label>
        <label>简称（选填）<input value={form.shortName} autoComplete="off" placeholder="最多 32 字"
          onChange={e => change({ shortName: e.target.value })} /></label>
      </div>
      <label>网站路径<input value={form.slug} dir="ltr" required autoComplete="off" spellCheck={false}
        autoCapitalize="none" onChange={e => change({ slug: e.target.value })} />
        <small>/sites/{form.slug || '…'} · 小写英数及单个分隔短横线，最长 48 位。</small></label>
      {reference && <details className={a.capabilities}><summary>受众、风格和能力</summary>
        <div className={s.stack}>{details}</div>
      </details>}
    </>}
  </>
}

function PlanComparison({ offer, renderPlan, select, disabled, reference }: {
  offer: SiteOffer; renderPlan: PlanRenderer; select: (value: SiteOffer) => void; disabled: boolean; reference: boolean
}) {
  const { options, index } = offer
  const candidate = options[index]
  const { plan, source } = candidate
  const [page, setPage] = useState('home')
  const [width, setWidth] = useState(source?.device === 'mobile' ? 390 : 1440)
  const [expanded, setExpanded] = useState(false)
  const [compare, setCompare] = useState(false)
  const body = plan.pages.find(p => p.key !== 'home')
  const target = plan.pages.find(p => p.key === page) ?? plan.pages[0]
  const label = target.role === 'home' ? '首页' : target.title
  const previews = <div className={compare ? s.comparison : a.single}>
    {options.map((item, i) => {
      if (!compare && i !== index) return null
      const theme = item.plan.site.theme
      return <div key={i} className={a.preview}>
        <Viewport label={themeNames[theme] + ' · ' + label + ' · ' + width} width={width} actual={false}>
          {renderPlan({ plan: item.plan, theme, pageKey: target.key })}
        </Viewport>
        {compare && <small>{themeNames[theme]}{index === i && ' · 当前选择'}</small>}
      </div>
    })}
  </div>
  return <>
    <div className={a.head}>
      <div className={s.row}><h2>{reference ? '参考分区' : target.role === 'home' ? '首页提案' : '正文提案'}</h2>
        <span className={a.tag}>仅预览</span>
      </div>
      <div className={a.tabs} aria-label="候选预览">
        <button type="button" aria-pressed={target.role === 'home' && width !== 390}
          onClick={() => { setPage('home'); setWidth(1440) }}>首页</button>
        <button type="button" aria-pressed={target.role !== 'home' && width !== 390} disabled={!body}
          onClick={() => { if (body) setPage(body.key); setWidth(1440) }}>正文</button>
        <button type="button" aria-pressed={width === 390} onClick={() => setWidth(width === 390 ? 1440 : 390)}>手机</button>
      </div>
    </div>
    <div className={reference ? a.mat : a.site}>{previews}</div>
    <div className={a.alternatives}>
      <div className={s.row}>{options.map((item, i) => <button type="button" key={i} aria-pressed={i === index}
        disabled={disabled} onClick={() => select({ ...offer, index: i })}>
        {i === index && <Check size={15} />}{themeNames[item.plan.site.theme]}
      </button>)}</div>
      <div className={s.row}>
        {options.length > 1 && <button type="button" className={s.action} aria-pressed={compare}
          onClick={() => setCompare(!compare)}>并排对照</button>}
        <select aria-label="预览设备" value={width} onChange={e => setWidth(Number(e.target.value))}>
          <option value={1440}>电脑 · 1440</option><option value={768}>平板 · 768</option><option value={390}>手机 · 390</option>
        </select>
        <button type="button" className={s.icon} aria-label="放大预览" onClick={() => setExpanded(true)}><Maximize size={17} /></button>
      </div>
    </div>
    <div className={a.pages}>
      <h3>建议创建 {plan.pages.length} 页</h3>
      <div>{plan.pages.map(p => <button key={p.key} type="button" aria-pressed={p.key === target.key} onClick={() => setPage(p.key)}>
        {p.role === 'home' ? <House size={17} /> : <FileText size={17} />}{p.role === 'home' ? '首页' : p.title}
      </button>)}</div>
      {!body && <small>当前方案只含首页，没有正文页。</small>}
      <small>按候选结构和主题展示。{options.length > 1 && '两份方案的内容相同。'}有效至 {readableDate(candidate.expires)}。</small>
    </div>
    {expanded && <Dialog title={label + ' · ' + width + ' px'} size="preview" close={() => setExpanded(false)}>{previews}</Dialog>}
  </>
}

export function AssistantSiteStep(props: StepProps) {
  const { goal, form, change, offer, select, expired, review, manual, back, renderPlan } = props
  const { run, busy, denied, cancel } = useOperation(props)
  const [feedback, setFeedback] = useState<{ text: string; issues?: Issue[] }>()
  const [checked, setChecked] = useState(false)
  const [focus, setFocus] = useState<'brief' | 'reference' | 'result'>()
  const resultHeading = useRef<HTMLDivElement>(null)
  const keyField = useRef<HTMLInputElement>(null)
  const brief = useRef<HTMLFieldSetElement>(null)
  const reference = goal.mode === 'reference'
  const label = reference ? '授权参考建站' : '一句话建站'
  const chosen = offer?.options[offer.index]
  const locked = busy || props.busy
  useLayoutEffect(() => {
    if (!focus || locked) return
    if (focus === 'result') resultHeading.current?.focus()
    else if (focus === 'reference') keyField.current?.focus()
    else (brief.current?.querySelector('textarea') ?? brief.current)?.focus()
    setFocus(undefined)
  }, [focus, locked])

  function patch(values: Partial<Form>) {
    if (locked) return
    change({ ...form, ...values })
    setChecked(false); setFeedback(undefined)
  }
  function reject() {
    if (locked) return
    select(undefined); setChecked(false); setFeedback(undefined)
    setFocus(reference ? 'reference' : 'brief')
  }
  async function generate() {
    if (locked) return
    const prompt = buildPrompt(goal, form)
    setChecked(false); setFeedback(undefined); select(undefined)
    if (typeof prompt === 'string') { setFeedback({ text: prompt }); return }
    const reply = await run(prompt.command, false, assistantTimeout)
    if (!reply) return
    try {
      const options = readCandidates(reply, prompt, Date.now())
      if (options?.length && options.every((value): value is SiteCandidate => !!value.plan)) {
        select({ prompt, options, index: 0 }); setFocus('result'); return
      }
    } catch {
      setFeedback({ text: '候选内容无法核对，请重新生成或手工建站。' }); return
    }
    const issues = issuesOf(reply.body) ?? []
    const code = isObject(reply.body) ? reply.body.code === 'INVALID_PLAN' ? issues[0]?.code : reply.body.code : undefined
    const text = code === 'ASSIST_DISABLED' ? '助手已停用，输入已保留，可继续手工建站。' :
      code === 'TIMEOUT' ? '生成超时，输入已保留。可重试或手工建站。' :
      code === 'LIMIT' ? '已达到使用上限，可继续手工建站。' :
      code === 'SCOPE_VIOLATION' && reference ? '授权范围不符。请核对来源、使用账号、目标路径和设备，或改为手工建站。' :
      '未能生成可用的候选。请核对输入或手工建站。'
    setFeedback({ text, issues })
    if (reference && code === 'SCOPE_VIOLATION') setFocus('reference')
  }

  if (denied || props.session.role !== 'super_admin' || !props.session.platform?.create) return <NoAccess />
  const controls = <>
    <button type="button" className={s.action} disabled={locked} onClick={manual}>
      <Pencil size={16} />{reference ? '改为手工建站' : '手工建站'}
    </button>
    {busy ? <button type="button" onClick={() => {
      cancel(); setFeedback({ text: '已取消生成，输入仍保留。' })
    }}>取消生成</button> :
      <button type="button" disabled={locked} onClick={() => void generate()}>
        <RefreshCw size={16} />{offer ? '重新生成' : '生成候选'}
      </button>}
  </>
  const action = <>
    {chosen && <button type="button" disabled={locked} onClick={reject}>拒绝候选</button>}
    <button type="button" className={s.primary}
      disabled={locked || !chosen || expired || (reference && !checked) || chosen.issues.some(i => i.severity === 'error')}
      onClick={review}>{props.busy ? '正在核对…' : '采用布局，返回向导核对'}</button>
  </>
  const feedbackView = <>
    {feedback && <Notice tone="warning">{feedback.text}</Notice>}
    {props.problem && <Notice tone="danger">{props.problem}</Notice>}
    <IssueList issues={[...(feedback?.issues ?? []), ...props.issues, ...(chosen?.issues ?? [])]} />
    {expired && <Notice tone="warning">候选或所用授权已到期。请重新生成，或改为手工建站。</Notice>}
  </>
  const comparison = <div ref={resultHeading} tabIndex={-1} className={a.sketch} aria-busy={locked}>
    {offer && chosen ? <PlanComparison {...{ offer, renderPlan, reference }} disabled={locked}
      select={value => { setChecked(false); select(value) }} /> : <>
      <div className={a.head}><h2>{reference ? '参考分区' : '首页提案'}</h2><span className={a.tag}>仅预览</span></div>
      <div className={reference ? a.mat : a.empty} role="status">
        {busy ? '正在按本地规则生成…' : reference ? '核对授权后，在此查看结构和分区映射。' : '填写需求并生成候选，核对首页、正文与手机排版。'}
      </div>
    </>}
  </div>
  return <section className={s.studio + ' ' + q.shell + ' ' + a.shell} aria-label={label}>
    <div className={s.content}>
      <header className={s.split}>
        <div><small>工作台　/　新建网站</small><h1>{label}</h1></div>
        <button type="button" disabled={locked} onClick={back}><ArrowLeft size={17} />{props.backLabel}</button>
      </header>
      <div className={reference ? a.reference : a.creation}>
        <section className={a.card}>
          <div className={a.head}><h2>{reference ? '授权信息' : '描述你的网站'}</h2>
            <span className={a.tag} data-mode={goal.mode}>{reference ? '仅限结构' : '离线规则'}</span>
          </div>
          <fieldset tabIndex={-1} ref={brief} className={reference ? a.grant : a.form} disabled={locked}>
            {reference && <>
              <label className={a.source}>预登记的布局键
                <input ref={keyField} value={form.key} required autoComplete="off" dir="ltr" autoCapitalize="none" spellCheck={false}
                  onChange={e => patch({ key: e.target.value, areas: undefined })} />
                <small>只读取获准的结构说明，不接收网址、原图或文件。</small>
              </label>
              {chosen?.source && <Authority source={chosen.source} />}
              <div><h3>参考设备</h3>
                <div className={a.tabs}>
                  {(['desktop', 'mobile'] as const).map(device => <button type="button" key={device}
                    aria-pressed={form.device === device} onClick={() => patch({ device, areas: undefined })}>
                    {device === 'desktop' ? '电脑' : '手机'}
                  </button>)}
                </div>
              </div>
            </>}
            <BriefFields form={form} change={patch} reference={reference} />
            {!reference && <LockedFacts />}
            {!form.sample && <small>{props.owner} · {props.session.account} · 仅建中文草稿</small>}
            <small>本地规则仅匹配起步结构和风格，不向模型外发数据，费用为 0。</small>
            {reference && <label className={s.check}>
              <input type="checkbox" disabled={!chosen || expired} checked={checked && !expired}
                onChange={e => setChecked(e.target.checked)} />已核对授权与使用范围
            </label>}
          </fieldset>
          {feedbackView}
          {!reference && <div className={a.footer}>{controls}</div>}
        </section>
        {reference ? <div className={a.review}>
          {comparison}
          <AreaMapping form={form} candidate={chosen} disabled={locked} change={areas => patch({ areas })} />
        </div> : <section className={a.card}>
          {comparison}
          <div className={a.footer}><small>只采用所选结构，发布另行办理。</small><div className={s.row}>{action}</div></div>
        </section>}
      </div>
      {reference && <footer className={a.end}>
        <div className={s.row}><LayoutPanelLeft size={20} />
          <div><h3>返回向导后再核对</h3>
            <small>{chosen ? chosen.plan.navigation.map(row => row.label).join('、') + ' · 共 ' + chosen.plan.pages.length + ' 页' : '未创建网站'}</small>
          </div>
        </div>
        <div className={s.row}>{controls}{action}</div>
      </footer>}
    </div>
  </section>
}
