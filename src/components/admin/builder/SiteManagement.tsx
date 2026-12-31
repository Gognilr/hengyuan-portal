'use client'

import React, { useCallback, useState } from 'react'
import { Building2, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { businessKeys, moduleCatalog, moduleImpacts, moduleKeys } from '../../../lib/site/module-catalog'
import { catalogueDefaults, catalogueKeys, catalogueLabels, materialTerms } from '../../../lib/site/catalogue-contract'
import { editableKeys, profileFields, settingDifferences, validReview,
  type SiteReview, type ProfileKey, type Settings, type Term } from '../../../lib/builder/settings-contract'
import { filingInputs } from '../../../lib/builder/filing-contract'
import { FilingEditor } from './FilingEditor'
import { EditionPolicy } from './EditionPolicy'
import { continuitySections, continuityTitles, type ContinuitySection } from './continuity-view'
import { monitorSections, monitorTitles, type MonitorSection } from '../../../lib/builder/monitor-contract'
import { language, transferTitles, type BuilderAccess, type BuilderRequest, type Issue, type Locale, type SiteContext, type TransferKey } from './contracts'
import { same } from './merge'
import { api, failure, isObject, issuesOf, numericId, requestKey, savedRevision } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import { useStudioLeave } from './StudioHeader'
import s from './studio.module.css'
import a from './management.module.css'

type Props = BuilderAccess & {
  site: SiteContext
  initial: SiteReview
  startFiling?: boolean
  focusPath?: string
  initialLocale?: Locale
  startCopyright?: Locale
  onReleaseFooter?: () => void
  onRestoreFooter?: () => void
  onProject?: () => void
  onDomains?: () => void
  onContinuity?: (section: ContinuitySection) => void
  onMonitor?: (section: MonitorSection) => void
  onTransfer?: (section: TransferKey) => void
  startContact?: boolean
  returnLabel?: string
  onBack: () => void
  onReload: () => void
  onTranslate?: () => void
}
type Panel = 'profile' | 'modules' | 'language' | 'terms' | 'filing' | 'copyright'
const titles = { profile: '网站基本信息', modules: '站点模块', language: '语言与术语', terms: '本站术语',
  filing: '备案与版权', copyright: '版权主体与声明' }
const states = { staging: '筹备中', active: '已启用', paused: '暂停访问' }
type Confirm = 'save' | 'publish' | 'reload' | { leave: () => void }
type Attempt = { command: BuilderRequest; publish: boolean }
type Diff = ReturnType<typeof settingDifferences>

function describeSetting({ path }: Issue) {
  const term = /^\/changes\/terms\/(\d+)\/(zh|en)$/.exec(path)
  if (term) return { hint: (term[2] === 'zh' ? '中文' : '英文') + '术语 ' + (Number(term[1]) + 1) }
  const key = editableKeys('zh').find(field => path === '/settings/' + field)
  if (key) return { hint: profileFields[key][0] }
  switch (path) {
    case '/baseRevision': return { hint: '站点草稿版本' }
    case '/requestId': return { hint: '原操作记录' }
    case '/locales': return { hint: '发布语言' }
    case '/settings/catalogMode': return { hint: '产品目录模式' }
    case '/settings/catalogTerms': return { hint: '产品与服务目录用词' }
    case '/settings/filing': return { hint: titles.filing }
    case '/preferences':
    case '/changes/terms': return { hint: titles.terms }
    default: return { hint: '站点设置' }
  }
}

function Differences({ rows }: { rows: Diff }) {
  return <ul className={a.changes}>{rows.map(row => <li key={row.path}>
    <strong>{row.label}</strong><del>{row.before || '未填写'}</del><span>{row.after || '清空'}</span>
  </li>)}</ul>
}

export function SiteManagement(props: Props) {
  const { site, initial, onBack, onReload, onTranslate } = props
  const { busy, denied, run } = useOperation(props)
  const [base,setBase] = useState(initial)
  const [draft,setDraft] = useState(initial.draft)
  const [terms,setTerms] = useState(initial.preferences.terms)
  const [panel,setPanel] = useState<Panel>(props.startCopyright ? 'copyright' : props.startFiling ? 'filing' :
    props.focusPath === '/site/enabledModules' || props.focusPath?.startsWith('/site/enabledModules/') ||
      props.focusPath?.startsWith('/site/catalogTerms/') ||
      props.focusPath === '/site/catalogMode' ? 'modules' : 'profile')
  const [locale,setLocale] = useState<Locale>(props.startCopyright ?? props.initialLocale ?? 'zh')
  const [selected,setSelected] = useState<keyof Settings['modules']>('products')
  const [confirm,setConfirm] = useState<Confirm>()
  const [attempt,setAttempt] = useState<Attempt>()
  const [issues,setIssues] = useState<Issue[]>([])
  const [stale,setStale] = useState(false)
  const [message,setMessage] = useState('')
  const [receipt,setReceipt] = useState('')
  const [waiting,setWaiting] = useState(false)
  const root = api + '/sites/' + site.id + '/settings'
  const preferences = panel === 'terms'
  const local = settingDifferences(base.draft,draft)
  const changingCopy = local.some(row => row.path.startsWith('catalogTerms.'))
  const pending = base.current ? settingDifferences(base.current,base.draft) : []
  const dirty = !!local.length || !same(terms,base.preferences.terms)
  const locked = busy || waiting || !!attempt || stale
  const invalid = panel === 'modules' && !draft.modules.products && (draft.catalogMode === 'compare' || changingCopy)
  const disabled = locked || dirty
  const hasCopyright = pending.some(item => item.path.endsWith('footer.copyright'))
  const canRelease = !hasCopyright && !!base.current && base.state === 'active' && site.permissions.publish &&
    !!pending.length && !base.blockers.length
  const impacts = moduleImpacts(base.draft.modules,draft.modules)
  const savedImpacts = base.current ? moduleImpacts(base.current.modules,base.draft.modules) : []
  const filingChange = pending.some(item => item.path.startsWith('filing.'))
  const title = panel === 'terms' ? '保存术语' :
    panel === 'filing' && dirty && draft.filing.state === 'reviewed' ? '复核并保存草稿' :
    panel === 'filing' && dirty && draft.filing.state === 'withdrawn' ? '保存撤回草稿' : '保存草稿'
  const noAccess = denied || !site.permissions.configure || initial.siteId !== site.id
  const leave = useCallback((go: () => void) => {
    if (dirty || attempt) setConfirm({ leave: go })
    else go()
  }, [dirty, attempt])
  useStudioLeave(noAccess || busy || waiting || attempt ? false : leave)
  useLeaveWarning(!denied && (dirty || !!attempt))
  if (noAccess) return <NoAccess />

  function reset(next: SiteReview) {
    setBase(next)
    setDraft(next.draft)
    setTerms(next.preferences.terms)
    setMessage('')
    setIssues([])
    if (!next.draft.modules.bilingual) setLocale('zh')
  }
  function choose(next: Panel) {
    if (disabled) return
    setPanel(next)
    setLocale('zh')
    setIssues([])
    setMessage('')
  }
  function setField(key: ProfileKey, value: string) {
    setDraft({ ...draft,profile:{ ...draft.profile,[locale]:{ ...draft.profile[locale],[key]:value } } })
  }
  function toggle(key: keyof Settings['modules']) {
    setSelected(key)
    setDraft({ ...draft,modules:{ ...draft.modules,[key]:!draft.modules[key] } })
  }
  function payload() {
    if (preferences) return { section: 'preferences', changes: { terms } }
    if (panel === 'filing') {
      if (draft.filing.state === 'withdrawn') return { section:'filing',changes:{ action:'withdraw' } }
      const data = Object.fromEntries(filingInputs.map(key => [key,draft.filing[key]]))
      return { section:'filing',changes:{ action:draft.filing.state === 'reviewed' ? 'review' : 'draft',data } }
    }
    if (panel === 'profile' || panel === 'copyright') {
      const changes = Object.fromEntries(editableKeys(locale).filter(key =>
        draft.profile[locale][key] !== base.draft.profile[locale][key]).map(key => [key,draft.profile[locale][key]]))
      return { section:'profile', locale, changes }
    }
    return { section:'modules', changes:{ modules:businessKeys.filter(key => draft.modules[key]),
      ...(changingCopy && {catalogTerms:draft.catalogTerms}),
      catalogMode:draft.catalogMode,locales:draft.modules.bilingual ? ['zh','en'] : ['zh'] } }
  }
  async function commit(publish: boolean) {
    if (waiting || busy || stale || (!attempt && (publish ? !canRelease || dirty : !dirty || invalid))) return
    const operation: Attempt = attempt ?? { publish,command:{
      method:publish ? 'POST' : 'PATCH', path:publish ? root + '-publish' : root,
      body:{ requestId:requestKey(),baseRevision:base.revision,...(publish ?
        { current:base.current,draft:base.draft,locales:base.locales,dependencies:base.dependencies } : payload()) },
    } }
    setAttempt(operation)
    setWaiting(true)
    setReceipt('')
    setMessage('')
    setIssues([])
    try {
      const reply = await run(operation.command,false,20000)
      if (!reply) return
      setConfirm(undefined)
      const next = savedRevision(reply,base.revision)
      if (next !== base.revision + 1 || !isObject(reply.body) || !numericId(reply.body.eventId)) {
        if (reply.status >= 400 && reply.status < 500) setAttempt(undefined)
        if (reply.status === 409) setStale(true)
        setIssues(issuesOf(reply.body) ?? [])
        setMessage(failure(reply.status ? reply : undefined))
        return
      }
      const fresh = await run({ method:'GET',path:root },false,15000)
      if (!fresh) return
      if (fresh.status !== 200 || !validReview(fresh.body,site.id) || fresh.body.revision !== next ||
          (publish ? !same(fresh.body.current,base.draft) || !same(fresh.body.draft,base.draft) :
            !same(fresh.body.current,base.current))) {
        setAttempt(undefined)
        setStale(true)
        setMessage('请求已返回版本 ' + next + '，尚未核对最新内容。请复制本地输入后重新读取。')
        return
      }
      reset(fresh.body)
      setAttempt(undefined)
      setReceipt((publish ? '已发布站点设置' : preferences ? '已保存本站内部设置，公开内容不变' :
        '已保存草稿，公开内容不变') + ' · v' + next + ' · 回执 ' + reply.body.eventId)
    } finally {
      setWaiting(false)
    }
  }

  const primaryPanel = panel === 'terms' ? 'language' :
    panel === 'copyright' ? 'filing' : panel
  return <section className={s.studio + ' ' + a.shell + ' ' + a.settings} aria-label="站点设置">
    <div className={a.inner}>
      <div>
        <div className={a.heading}>
          <div>
            <small className={a.crumb}><span>工作台　/　</span><b>{base.draft.profile.zh.name}</b>　/　管理设置</small>
            <h1>站点设置</h1>
          </div>
          <div className={a.actions}>
            <button type="button" className={props.returnLabel || attempt ? undefined : a.centerReturn}
              disabled={waiting} onClick={() => leave(onBack)}>
              <Building2 size={17} />{props.returnLabel ?? '网站'}</button>
            <button type="button" className={s.primary} disabled={locked || !dirty || invalid}
              onClick={() => setConfirm('save')}><Save size={17} />{title}</button>
          </div>
        </div>
        <div className={s.split}>
          <div className={a.tabs} role="group" aria-label="站点设置栏目">
            {(['profile','modules','language','filing'] as const).map(key => <button type="button" key={key}
              aria-pressed={primaryPanel === key} disabled={disabled} onClick={() => choose(key)}>
              <span>{titles[key]}</span></button>)}
          </div>
          <span className={a.scope}><ShieldCheck size={16} />当前操作仅限{base.draft.profile.zh.name}</span>
        </div>
      </div>
      {receipt && <Notice tone="success">{receipt}</Notice>}
      {message && <Notice tone="warning">{message}</Notice>}
      <IssueList issues={issues} describe={describeSetting} />
      {(dirty || attempt || stale) && <div className={s.row}>
        {dirty && <small>切换栏目或语言前，请先保存或放弃当前输入。</small>}
        {attempt && <button type="button" disabled={waiting} onClick={() => void commit(attempt.publish)}>原编号重试</button>}
        {stale ? <button type="button" disabled={waiting} onClick={() => setConfirm('reload')}>重新读取</button> :
          !locked && <button type="button" onClick={() => reset(base)}>放弃本次输入</button>}
      </div>}
      <div className={a.layout}>
        <section className={a.panel}>
          <header className={a.head}><h2>{titles[panel]}</h2>
            {(panel === 'profile' || panel === 'copyright') && <div className={s.row}>
              {base.draft.modules.bilingual && (['zh','en'] as const).map(lang => <button type="button" key={lang}
                aria-pressed={locale === lang} disabled={disabled} onClick={() => setLocale(lang)}>{language(lang)}</button>)}
              {panel === 'profile' && props.onDomains && <button type="button" disabled={disabled}
                onClick={props.onDomains}>本站域名与证书</button>}
            </div>}
            {panel === 'filing' && <button type="button" disabled={disabled}
              onClick={() => choose('copyright')}>维护版权</button>}
            {(panel === 'terms' || panel === 'copyright') && <button type="button" disabled={disabled}
              onClick={() => choose(primaryPanel)}>返回{titles[primaryPanel]}</button>}
          </header>
          <fieldset disabled={locked && !stale}>
            {(panel === 'profile' || panel === 'copyright') && <div className={a.fields}>
              {panel === 'copyright' && <small className={a.full}>填写完整版权声明，包含实际版权主体。留空时页脚不显示版权行。</small>}
              {editableKeys(locale).filter(key => (key === 'footer.copyright') === (panel === 'copyright')).map(key => {
                const [name,limit,localized] = profileFields[key]
                const value = draft.profile[locale][key] ?? ''
                const hint = locale === 'en' ? draft.profile.zh[key] : undefined
                const suggestion = hint && terms.find(term => term.zh === hint.trim())?.en
                return <div key={key} className={key === 'overview' || key === 'footer.copyright' ? a.full : undefined}>
                  <label>{name}{localized ? ' · ' + language(locale) : ' · 共用'}
                    {hint && <small>中文原文　{hint}</small>}
                    {key === 'overview' ? <textarea rows={4} readOnly={stale} maxLength={limit} value={value}
                      autoFocus={props.focusPath === '/site/overview'}
                      onChange={e => setField(key,e.target.value)} /> :
                      <input type={key === 'contact.email' ? 'email' : 'text'} value={value} maxLength={limit}
                        autoFocus={props.focusPath === '/site/' + key.replaceAll('.','/') ||
                          props.startContact && key === 'contact.phone' && locale === 'zh'}
                        readOnly={stale} onChange={e => setField(key,e.target.value)} />}
                  </label>
                  {suggestion && suggestion !== value && suggestion.length <= limit && <button type="button" disabled={locked}
                    onClick={() => setField(key,suggestion)}>采用本站术语 · {suggestion}</button>}
                </div>
              })}
            </div>}
            {panel === 'filing' && <FilingEditor key={base.revision} site={site} request={props.request} session={props.session}
              value={draft.filing} saved={base.draft.filing} context={base.filingContext} locked={locked}
              change={filing => setDraft({ ...draft,filing })} />}
            {panel === 'modules' && <>
              <div className={a.labels}><span>模块</span><span>启用前核对</span><span>草稿状态</span></div>
              {moduleKeys.map(key => <div key={key} className={a.module} data-selected={selected === key}>
                <button type="button" aria-pressed={selected === key} autoFocus={props.focusPath === '/site/enabledModules/' + key}
                  onClick={() => setSelected(key)}>{moduleCatalog[key][0]}</button>
                <span>{moduleCatalog[key][1]}</span>
                {key === 'bilingual' ? <button type="button" disabled={disabled} onClick={() => choose('language')}>
                  {draft.modules.bilingual ? '中英文' : '中文'}</button> :
                  <label className={a.switch}><input type="checkbox" checked={draft.modules[key]} disabled={locked}
                    aria-label={moduleCatalog[key][0]} onChange={() => toggle(key)} />{draft.modules[key] ? '开启' : '关闭'}</label>}
              </div>)}
              <div className={a.body}>
                <label className={a.switch}><input type="checkbox" disabled={locked || !draft.modules.products && !invalid}
                  checked={draft.catalogMode === 'compare'} onChange={e => setDraft({ ...draft,catalogMode:e.target.checked ? 'compare' : 'standard' })} />
                  允许产品对比</label>
                {invalid && <Notice tone="warning">{changingCopy ? '请先保存或放弃目录用词改动，再关闭产品与服务。' :
                  '关闭产品与服务前，请取消产品对比。'}</Notice>}
                {draft.modules.products && <details open={props.focusPath?.startsWith('/site/catalogTerms/') || undefined}>
                  <summary>产品与服务目录用词</summary>
                  <p>首页查找和目录共用本站用词。留空时采用通用名称，切换对比方式不会改动这些文字。</p>
                  {(['zh','en'] as const).map(lang => {
                    if (lang === 'en' && !draft.modules.bilingual) return null
                    const labels = draft.catalogTerms?.[lang] ?? {}
                    const update = (value: typeof labels) => setDraft({...draft,catalogTerms:{...draft.catalogTerms,[lang]:value}})
                    return <div className={a.fields} key={lang}>
                      <div className={a.full}><div className={s.row}>
                        <h3>{language(lang)}</h3>
                        <button type="button" disabled={locked} onClick={() => update(materialTerms[lang])}>使用材料用词</button>
                        <button type="button" disabled={locked} onClick={() => update({})}>恢复通用用词</button>
                      </div></div>
                      {catalogueKeys.map(key => <label key={key}>{catalogueLabels[key]}
                        <input type="text" readOnly={stale} maxLength={64} value={labels[key] ?? ''}
                          placeholder={catalogueDefaults[lang][key]} autoFocus={lang === locale && props.focusPath === '/site/catalogTerms/' + key}
                          onChange={event => update({...labels,[key]:event.target.value})} />
                      </label>)}
                    </div>
                  })}
                </details>}
              </div>
            </>}
            {panel === 'language' && <div className={a.body}>
              <h3>主语言 · 中文</h3>
              <label className={a.switch}><input type="checkbox" disabled={locked} checked={draft.modules.bilingual}
                onChange={() => toggle('bilingual')} />启用英文</label>
              <p>双语范围包括网站资料、菜单和页面。缺译处保留空白，必填项补齐后才能发布。关闭英文会停止英文访问，已录入的译文保留。</p>
              <div className={s.row}>
                {base.draft.modules.bilingual && onTranslate && <button type="button" disabled={disabled} onClick={onTranslate}>补译站名与导航</button>}
                <button type="button" disabled={disabled} onClick={() => choose('terms')}>维护术语 · {terms.length} 对</button>
              </div>
            </div>}
            {panel === 'terms' && <Terms terms={terms} change={setTerms} locked={locked} />}
          </fieldset>
        </section>
        <aside className={a.panel}>
          <header className={a.head}><h2>操作影响</h2><small>v{base.revision}</small></header>
          <div className={a.body}>
            <div className={a.summary}><strong>{base.draft.profile.zh.name}</strong>
              <small>{states[base.state]} · /sites/{site.slug}</small></div>
            {panel === 'profile' && site.permissions.project && props.onProject &&
              <button type="button" disabled={disabled} onClick={props.onProject}>项目概览与交付</button>}
            {panel === 'profile' && props.onTransfer && (['exchange','offboard'] as const).map(section => site.permissions[section] &&
              <button type="button" key={section} disabled={disabled} onClick={() => props.onTransfer?.(section)}>
                {transferTitles[section]}</button>)}
            {panel === 'profile' && props.onContinuity && continuitySections.map(section => props.session.platform?.[section] &&
              <button type="button" key={section} disabled={disabled} onClick={() => props.onContinuity?.(section)}>
                {continuityTitles[section]}</button>)}
            {panel === 'profile' && props.onMonitor && monitorSections.map(section => site.permissions[section] &&
              <button type="button" key={section} disabled={disabled} onClick={() => props.onMonitor?.(section)}>
                {monitorTitles[section]}</button>)}
            {panel === 'modules' && <>
              <h3>{moduleCatalog[selected][0]}</h3>
              <small>公开版　{!base.current ? '未首发' : base.current.modules[selected] ? '开启' : '关闭'}</small>
              <p>{moduleCatalog[selected][2]}</p>
              {!!base.dependencies[selected] && <small>公开页面中有 {base.dependencies[selected]} 处关联。</small>}
              <EditionPolicy session={props.session} request={props.request} siteId={site.id} disabled={disabled} />
            </>}
            {primaryPanel === 'filing' && <>
              <h3>全站页脚</h3>
              <p>覆盖首页、列表、详情和共用页脚的错误页。中英文保留备案号原文，版权按语言填写。</p>
              {props.onRestoreFooter && <button type="button" disabled={disabled} onClick={props.onRestoreFooter}>页脚版权历史</button>}
              {base.current && <small>公开版　{base.filingContext.publicReasons.length ?
                base.filingContext.publicReasons.join(' ') : '已按主办者与域名复核'}</small>}
              {base.current && base.state === 'active' && <div className={s.row}>
                {base.locales.filter(lang => lang === 'zh' || base.current?.modules.bilingual).map(lang =>
                  <a key={lang} href={'/sites/' + encodeURIComponent(site.slug) + (lang === 'en' ? '?lang=en' : '') + '#site-footer'}
                    target="_blank" rel="noopener noreferrer">查看{language(lang)}首页页脚</a>)}
              </div>}
            </>}
            {impacts.map(row => <Notice key={row.key} tone={row.enabled ? 'info' : 'warning'}>
              {row.label} · {row.enabled ? '启用前核对' : '停用影响'}　{row.detail}</Notice>)}
            {preferences ? <small>只供本站管理使用，不随公开版本发布。</small> :
              <small>保存只更新站点草稿。手机和电脑共用同一版本。停用模块保留原记录，不改变人员授权。</small>}
            <h3>待发布的站点设置</h3>
            {!base.current ? <p>筹备中的设置随首次发布生效。</p> :
              pending.length ? <Differences rows={pending} /> : <small>与公开版一致</small>}
            {base.state === 'paused' && <Notice tone="warning">网站已暂停，恢复访问后才能发布。</Notice>}
            {pending.length > 0 && base.blockers.map(reason => <Notice key={reason} tone="warning">{reason}</Notice>)}
            {hasCopyright && base.state === 'active' && <>
              <small>请先单独核对页脚版权。备案、联系方式和其他站点设置保留在草稿中。</small>
              {props.onReleaseFooter && <button type="button" disabled={disabled} className={s.primary}
                onClick={props.onReleaseFooter}>核对页脚版权</button>}
            </>}
            {canRelease && <button type="button" disabled={disabled} className={s.primary} onClick={() => setConfirm('publish')}>
              核对并发布设置</button>}
            {!site.permissions.publish && !!pending.length && <small>请交由有本站发布权限的管理员处理。</small>}
          </div>
        </aside>
      </div>
      {confirm && <Dialog title={confirm === 'publish' ? '确认发布站点设置' : confirm === 'save' ? title : '放弃本次输入？'}
        close={() => setConfirm(undefined)} busy={waiting}>
        <p>{base.draft.profile.zh.name} · v{base.revision}</p>
        {confirm === 'save' && (preferences ? <p>只保存{titles[panel]}，不修改公开网站。</p> :
          <><Differences rows={local} /><p>保存后仍需发布，公开网站不变。</p></>)}
        {confirm === 'save' && panel === 'filing' && draft.filing.state === 'reviewed' &&
          <p>确认已核对主办者、域名、两项适用性、编号原文和核准去向。系统将记录本次复核人和复核时间。</p>}
        {confirm === 'save' && local.some(row => row.path === 'zh.name') && base.draft.filing.state === 'reviewed' &&
          <p>更换中文网站名称后，备案草稿将转为待复核。请在发布设置前重新核对。</p>}
        {confirm === 'publish' && <>
          <p>生效语言　{base.locales.map(language).join('、')}</p>
          {filingChange && <p>共用页脚将同步更新首页、列表、详情及使用该页脚的错误页。</p>}
          <Differences rows={pending} />
          {savedImpacts.map(row => <p key={row.key}>{row.label} · {row.detail}
            {!!base.dependencies[row.key] && ' 公开页面关联 ' + base.dependencies[row.key] + ' 处。'}</p>)}
          <small>仅发布以上设置，不发布目录、导航、外观或页面。</small>
        </>}
        {(typeof confirm === 'object' || confirm === 'reload') && <p>本地输入将丢失。离开不会取消已提交的请求。</p>}
        <div className={s.row}><button type="button" disabled={waiting} onClick={() => setConfirm(undefined)}>继续核对</button>
          <button type="button" className={s.primary} disabled={waiting} onClick={() =>
            typeof confirm === 'object' ? confirm.leave() : confirm === 'reload' ? onReload() : void commit(confirm === 'publish')}>
            {confirm === 'publish' ? '确认发布' : confirm === 'save' ? '确认保存' : '确认放弃'}</button></div>
      </Dialog>}
    </div>
  </section>
}

function Terms({ terms, change, locked }: { terms: Term[]; change: (terms: Term[]) => void; locked: boolean }) {
  return <div className={a.body}>
    <small>最多保存 100 对。中文和英文各自不能重复。补译时可选用完全匹配的术语，原译文不会自动替换。</small>
    {terms.map((term,i) => <div key={i} className={a.term}>
      {(['zh','en'] as const).map(lang => <label key={lang}>{language(lang)}术语 {i + 1}
        <input lang={lang} value={term[lang]} readOnly={locked} maxLength={120} onChange={e =>
          change(terms.map((row,index) => i === index ? { ...row,[lang]:e.target.value } : row))} />
      </label>)}
      <button type="button" disabled={locked} aria-label={'移除术语 ' + (i+1)}
        onClick={() => change(terms.filter((_,index) => i !== index))}><Trash2 size={16} /></button>
    </div>)}
    <button type="button" disabled={locked || terms.length >= 100}
      onClick={() => change([...terms,{ zh:'',en:'' }])}><Plus size={16} />添加术语</button>
  </div>
}
