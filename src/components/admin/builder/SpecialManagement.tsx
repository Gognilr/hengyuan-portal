'use client'

import React, { useEffect, useState } from 'react'
import { BookOpen, Languages, MapPin, Plus, Search } from 'lucide-react'
import { featureIds } from '../../../lib/builder/feature-contract'
import { validSlug } from '../../../lib/site/routes'
import { validFormKey } from '../../../lib/trust/document-policy'
import { newSpecial, specialLabels, specialNames, validApplicationForms, type SpecialDraft, type SpecialEntry, type SpecialKind,
  type SpecialLibrary } from '../../../lib/builder/special-contract'
import { language, type BuilderAccess, type Locale, type SiteContext } from './contracts'
import { SpecialFields } from './SpecialFields'
import { accessLost, api, failure, isObject, isRevision, issuesOf, numericId, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import a from './management.module.css'
import c from './certificate.module.css'
import d from './documents.module.css'
import i from './image-library.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {site:SiteContext;kind:SpecialKind;onBack:()=>void;focusId?:string;initialLocale:Locale
  publish:(id:string,locale:Locale,first:boolean)=>void}
type Selection = {entry?:SpecialEntry;draft:SpecialDraft;locale:Locale}
const endpoint = (props:Props) => api+'/sites/'+props.site.id+'/'+props.kind
function valid(value:unknown,props:Pick<Props,'site'|'kind'>):value is SpecialLibrary {
  return isObject(value) && value.siteId === props.site.id && isRevision(value.siteRevision) &&
    value.kind === props.kind && typeof value.canCreate === 'boolean' && Array.isArray(value.locales) &&
    value.locales.length > 0 && value.locales.every(v => v === 'zh' || v === 'en') &&
    [value.pages,value.documents,value.reports].every(rows => Array.isArray(rows) &&
      rows.every(r => isRevision(r.id) && typeof r.label === 'string')) &&
    (props.kind !== 'application' || Array.isArray(value.products) && value.products.every(p =>
      isRevision(p.id) && typeof p.label === 'string' && (p.locale === 'zh' || p.locale === 'en') &&
      Array.isArray(p.forms) && p.forms.every((form:unknown) => isObject(form) &&
        validFormKey(form.key) && typeof form.name === 'string'))) &&
    Array.isArray(value.entries) && value.entries.every(row => numericId(row.id) && isRevision(row.revision) &&
      (row.locale === 'zh' || row.locale === 'en') && typeof row.draft?.title === 'string' &&
      Array.isArray(row.versions) && (props.kind === 'application' ? row.draft.type === 'application' &&
        validSlug(row.draft.slug) && row.slug === 'applications/'+row.draft.slug &&
        typeof row.draft.body === 'string' && typeof row.draft.source === 'string' &&
        featureIds(row.draft.products) && validApplicationForms(row.draft.forms,row.draft.products) :
        props.kind === 'tour' ? row.slug === 'tour' && row.draft.type === 'tour' &&
        Array.isArray(row.draft.stops) : row.draft.type === 'archive' && row.slug === 'journal' ||
        row.draft.type === 'issue' && /^journal\/[a-z0-9-]+$/.test(row.slug) &&
        Array.isArray(row.draft.documents) && Array.isArray(row.draft.reports)))
}

function describe(p:SpecialDraft) {
  if (p.type === 'application') return '/applications/'+p.slug+' · '+p.products.length+' 个产品'
  if (p.type === 'tour') return p.stops.length + ' 个点位 · ' + p.stops.map(s => s.title).filter(Boolean).join('、')
  if (p.type === 'archive') return specialLabels.archive
  return [p.journalName,p.issueTotal && '总第 '+p.issueTotal+' 期',
    p.issueYear && p.issueNumber && p.issueYear+' 年第 '+p.issueNumber+' 期'].filter(Boolean).join(' · ')
}

export function SpecialManagement(props:Props) {
  if (!props.site.permissions[props.kind] || !numericId(props.site.id)) return <NoAccess/>
  return <Board key={[props.session.scopeKey,props.site.id,props.kind].join('/')} {...props}/>
}

function Board(props:Props) {
  const {site,kind,onBack,request,session:{onAccessLost},focusId,initialLocale} = props
  const [library,update] = useState<SpecialLibrary>()
  const [failed,setFailed] = useState(false)
  const [attempt,retry] = useState(0)
  const [query,search] = useState('')
  const [lookup,setLookup] = useState('text')
  const [year,setYear] = useState('')
  const [issue,setIssue] = useState('')
  const [filter,choose] = useState('')
  const [languageTab,setLanguage] = useState<Locale>(initialLocale)
  const [onlyDrafts,showDrafts] = useState(false)
  const [selection,open] = useState<Selection>()
  const [receipt,announce] = useState('')
  const path = endpoint(props)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {controller.abort();setFailed(true)},20000)
    async function load() {
      try {
        const response = await request({path,method:'GET'},controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(response.status)) return onAccessLost()
        if (response.status !== 200 || !valid(response.body,{site,kind})) setFailed(true)
        else {
          update(response.body)
          if (focusId && !attempt) {
            const entry = response.body.entries.find(row => row.id === focusId && row.locale === initialLocale)
            if (entry) open({entry,draft:entry.draft,locale:initialLocale})
          }
        }
      } catch { if (!controller.signal.aborted) setFailed(true) }
      finally { clearTimeout(timer) }
    }
    void load()
    return () => {clearTimeout(timer);controller.abort()}
  },[site,kind,path,request,onAccessLost,attempt,focusId,initialLocale])
  const locale = library?.locales.includes(languageTab) ? languageTab : library?.locales[0] ?? 'zh'
  const entries = library?.entries.filter(e => e.locale === locale) ?? []
  const term = query.trim().toLowerCase()
  const rows = entries.filter(e => {
    if (filter && filter !== e.draft.type || onlyDrafts && !e.pending) return false
    const draft = e.draft
    if (kind === 'journal' && filter !== 'archive' && lookup !== 'text') {
      if (draft.type !== 'issue') return false
      const annual = draft.issueYear && draft.issueNumber
      if (lookup === 'pending') return !annual
      if (lookup === 'total') return !!draft.issueTotal && (!issue || String(draft.issueTotal) === issue)
      return !!annual && (!year || String(draft.issueYear) === year) && (!issue || String(draft.issueNumber) === issue)
    }
    return [draft.title,describe(draft),e.slug,...(kind === 'application' ? ['#'+e.id] : [])]
      .some(v => v.toLowerCase().includes(term))
  })
  const categories = kind === 'tour' ? [['tour','文字路线']] : kind === 'application' ? [['application','应用专题']] :
    [['','全部栏目'],['issue','期刊单期'],['archive','期刊目录']]
  const create = (type:SpecialDraft['type']) => open({locale:'zh',draft:newSpecial(type)})
  const title = specialNames[kind]
  function reload() {
    setFailed(false)
    update(undefined)
    announce('')
    open(undefined)
    retry(n => n+1)
  }
  return <section className={s.studio+' '+a.shell+' '+d.desk} aria-label={title}>
    <div className={a.inner}>
      <div className={s.split}>
        <div>
          <div className={i.crumb+' '+d.crumb}><button type="button" className={s.action} onClick={onBack}>多站中心</button>
            / <b>{site.name}</b> / {kind === 'application' ? '产品与服务' : '内容管理'}</div>
          <h1 className={d.deskTitle}>{title}</h1>
        </div>
        {library?.canCreate && locale === 'zh' && <div className={s.row}>
          {kind === 'journal' ? <>
            {!entries.some(e => e.draft.type === 'archive') &&
              <button type="button" onClick={() => create('archive')}>建立期刊目录</button>}
            <button type="button" className={s.primary} onClick={() => create('issue')}><Plus size={18}/>新建期刊</button>
          </> : kind === 'application' ?
            <button type="button" className={s.primary} onClick={() => create('application')}><Plus size={18}/>新建应用</button> :
            !entries.length && <button type="button" className={s.primary} onClick={() => create('tour')}>
            <Plus size={18}/>建立文字路线</button>}
        </div>}
      </div>
      {receipt && <Notice tone="success">{receipt}</Notice>}
      {failed ? <Notice tone="warning">暂时无法读取{title}。<button type="button" onClick={reload}>重新读取</button></Notice>
        : !library ? <p role="status">正在读取本站{title}…</p> :
        <div className={c.layout}>
          <section className={a.panel}>
            <div className={a.body}>
              <h2>业务分类</h2>
              <div className={c.nav}>
                {categories.map(([key,label]) => <button type="button" key={key} aria-pressed={key === filter || kind !== 'journal'}
                  onClick={() => choose(key)}>{kind === 'tour' ? <MapPin size={17}/> : <BookOpen size={17}/>}{label}</button>)}
              </div>
              <select className={c.select} aria-label="业务分类" value={kind === 'journal' ? filter : kind}
                onChange={e => choose(e.target.value)}>
                {categories.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              {library.locales.length > 1 && <select aria-label="编辑语言" value={locale}
                onChange={e => setLanguage(e.target.value as Locale)}>
                {library.locales.map(code => <option key={code} value={code}>{language(code)}</option>)}
              </select>}
            </div>
          </section>
          <section className={a.panel}>
            <div className={a.head}>
              {kind === 'journal' && filter !== 'archive' && <select aria-label="期刊查找方式" value={lookup}
                onChange={event => {setLookup(event.target.value);setYear('');setIssue('')}}>
                <option value="text">关键词</option>
                <option value="total">总期号</option>
                <option value="annual">年份与当年期号</option>
                <option value="pending">待编年</option>
              </select>}
              {kind === 'journal' && filter !== 'archive' && lookup !== 'text' ? <div className={s.row}>
                {lookup === 'annual' && <input inputMode="numeric" value={year} placeholder="年份" aria-label="年份"
                  maxLength={16} onChange={event => setYear(event.target.value.trim())}/>}
                {lookup !== 'pending' && <input inputMode="numeric" value={issue} maxLength={16}
                  placeholder={lookup === 'total' ? '总期号' : '当年期号'} aria-label={lookup === 'total' ? '总期号' : '当年期号'}
                  onChange={event => setIssue(event.target.value.trim())}/>}
              </div> : <div className={c.search}><Search size={16} aria-hidden/>
                <input type="search" placeholder={kind === 'tour' ? '搜索标题、地点或工序' :
                  kind === 'application' ? '搜索标题、应用地址或编号' : '搜索标题、刊名或期号'}
                  aria-label="搜索内容" value={query} onChange={e => search(e.target.value)}/></div>}
              <label className={s.check}><input type="checkbox" checked={onlyDrafts}
                onChange={e => showDrafts(e.target.checked)}/>仅看草稿</label>
            </div>
            <div className={c.labels}><span>标题与栏目</span><span>语言</span><span>状态</span><span>操作</span></div>
            {rows.map(entry => {
              const en = library.entries.find(e => e.locale === 'en' && e.id === entry.id)
              const missing = en && (!en.draft.title || en.draft.type === 'issue' && !en.draft.journalName ||
                en.draft.type === 'application' && !en.draft.body ||
                en.draft.type === 'tour' && en.draft.stops.some(p => !p.title || !p.body))
              return <div className={c.item} key={entry.id}>
                <div className={c.identity}>
                  <span>{kind === 'tour' ? <MapPin size={24}/> : <BookOpen size={24}/>}</span>
                  <div><strong>{entry.draft.title || '标题待补'}</strong>
                    <small>{kind === 'application' && '#'+entry.id+' · '}{entry.linksRestricted ?
                      '/'+entry.slug+' · 关联受限' : describe(entry.draft)} · 版本 {entry.revision}</small></div>
                </div>
                {missing ? <span className={c.warning}><Languages size={15}/>英文待补</span> :
                  <span>{en && library.locales.length > 1 ? '中 / 英' : language(locale)}</span>}
                <div className={c.status}><span data-warning={entry.pending}>
                  {entry.pending ? entry.published ? '另有草稿' : '草稿' : '已发布'}</span></div>
                <button className={s.action} type="button" onClick={() => open({entry,draft:entry.draft,locale})}>
                  {entry.edit ? !entry.draft.title ? '补齐翻译' : '编辑' : entry.publish ? '核对' : '查看'}</button>
              </div>
            })}
            <div className={a.body}><small>{rows.length ? '共 '+rows.length+' 条' :
              term || filter || onlyDrafts ? '没有符合条件的记录。' : '当前语言暂无记录。'}</small></div>
          </section>
        </div>}
      {selection && library && <Editor {...props} selection={selection} library={library}
        close={() => open(undefined)} reload={reload} done={(next,message) => {
          update(next);open(undefined);choose('');showDrafts(false);search('');announce(message)
        }}/>}
    </div>
  </section>
}

type Action = 'withdraw'|'restore'|'save'
function Editor(props:Props & {selection:Selection;library:SpecialLibrary;close:()=>void;reload:()=>void
  done:(library:SpecialLibrary,message:string)=>void}) {
  const {site,library,selection,close,reload,done,publish} = props
  const {entry,locale} = selection
  const [draft,change] = useState(selection.draft)
  const [version,setVersion] = useState('')
  const [decision,decide] = useState<Action>()
  const [pending,hold] = useState<Record<string,unknown>>()
  const [receipt,saveReceipt] = useState<{page:string;revision:number}>()
  const [message,report] = useState('')
  const [leaving,leave] = useState(false)
  const {run,busy,denied} = useOperation(props)
  const dirty = draft !== selection.draft
  const editable = entry ? entry.edit : library.canCreate
  const locked = busy || !!pending
  const first = site.state === 'staging'
  const path = endpoint(props)
  useLeaveWarning(!denied && (dirty || !!pending))
  if (denied) return <NoAccess/>
  const cancel = () => {if (!busy) {if (dirty || pending) leave(true); else close()}}
  async function submit(action:Action) {
    if (busy) return
    decide(undefined)
    const body = pending ?? {action,requestId:requestKey(),pageId:entry?.id ?? null,siteRevision:library.siteRevision,
      baseRevision:entry?.revision ?? 0,locale,...(action === 'save' ? {draft} :
        action === 'restore' ? {versionId:version} : {confirmSlug:entry?.slug})}
    hold(body)
    report('')
    let ack = receipt
    if (!ack) {
      const reply = await run({method:'POST',path,body},true,20000)
      if (!reply) return
      const result = reply.body
      if (reply.status !== 200 || !isObject(result) || result.siteId !== site.id || !isObject(result.pageIds) ||
          !numericId(result.pageIds.page) || entry && entry.id !== result.pageIds.page ||
          !isRevision(result.revision) || result.revision !== (entry?.revision ?? 0)+1) {
        if (reply.status >= 400 && reply.status < 500 && ![408,429].includes(reply.status)) hold(undefined)
        report(issuesOf(result)?.map(i => i.message).join(' ') ||
          (isObject(result) && result.code === 'PATH_TAKEN' ? draft.type === 'application'
            ? '该应用地址已占用，请核对原记录，或换用其他地址。' : '该地址或期号已占用，请比对原记录。' : failure(reply)))
        return
      }
      ack = {page:result.pageIds.page,revision:result.revision}
      saveReceipt(ack)
    }
    const fresh = await run({method:'GET',path},false,20000)
    if (!fresh || fresh.status !== 200 || !valid(fresh.body,props)) {
      report('已收到保存回执，请重新读取结果。')
      return
    }
    const {page,revision} = ack
    const current = fresh.body.entries.find(row => row.id === page && row.locale === locale)
    if (!current || current.revision !== revision || !current.pending ||
        action === 'withdraw' && current.published) {
      report('记录已再次变化，请关闭后重新读取。')
      return
    }
    done(fresh.body,(action === 'withdraw' ? '已撤回公开页' : action === 'restore' ? '已恢复至草稿' : '已保存草稿')+
      ' · '+current.draft.title+(draft.type === 'application' ? ' · #'+current.id+' · /'+current.slug : '')+' · 版本 '+current.revision)
  }
  return <Dialog title={specialLabels[draft.type]+' · '+language(locale)} close={cancel} busy={busy} size="wide">
    <form className={s.stack} onSubmit={e => {e.preventDefault();if (editable && !locked) void submit('save')}}>
      {entry?.linksRestricted && <Notice tone="warning">您无权查看全部关联产品，已保留原选择。请由具备相应产品权限的人员维护。</Notice>}
      <SpecialFields {...props} draft={draft} locale={locale} revision={entry?.revision ?? 0}
        disabled={!editable || locked} change={change}/>
      {message && <Notice tone="warning">{message}</Notice>}
      {entry && !dirty && !locked && <>
        {entry.published && <a href={'/sites/'+site.slug+'/'+entry.slug+(locale === 'en' ? '?lang=en' : '')}
          target="_blank" rel="noreferrer">打开公开页</a>}
        {entry.versions.length > 0 && <div className={s.row}>
          <select aria-label="历史版本" value={version} onChange={e => setVersion(e.target.value)}>
            <option value="">选择历史版本</option>
            {entry.versions.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
          <button type="button" disabled={!version} onClick={() => decide('restore')}>恢复为草稿</button>
        </div>}
      </>}
      <div className={s.row}>
        <button type="button" disabled={busy} onClick={cancel}>返回列表</button>
        {pending ? <button type="button" disabled={busy} className={s.primary}
          onClick={() => void submit(pending.action as Action)}>
          {busy ? '正在处理…' : receipt ? '重新读取结果' : '原请求重试'}</button> : <>
          {editable && <button type="submit" disabled={!!entry && !dirty} className={s.primary}>保存草稿</button>}
          {!dirty && entry?.publish && entry.pending && (first ? site.permissions.first : site.published) &&
            <button type="button" onClick={() => publish(entry.id,locale,first)}>
              {first ? '核对首次发布' : '核对并发布'}</button>}
          {!dirty && entry?.withdraw && <button type="button" className={s.danger}
            onClick={() => decide('withdraw')}>撤回公开页</button>}
        </>}
      </div>
    </form>
    {decision && <Dialog title={decision === 'withdraw' ? '撤回公开页' : '恢复为草稿'} close={() => decide(undefined)}>
      <p>{entry?.draft.title}{draft.type === 'application' && ' · #'+entry?.id} · /{entry?.slug}</p>
      <p>{decision === 'withdraw' ? draft.type === 'application'
        ? '撤回本应用的所有语言公开版本，产品页将同步移除本应用入口。同名应用和产品保持原状态。'
        : '撤回该页所有语言的公开版本，独立原件和往期报道保持原状态。' :
        '将所选版本的专题内容恢复至当前语言草稿。中文稿同时恢复共享字段，不会直接发布。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => decide(undefined)}>取消</button>
        <button type="button" className={s.primary} onClick={() => void submit(decision)}>确认</button>
      </div>
    </Dialog>}
    {leaving && <Dialog title="确认退出编辑" close={() => leave(false)}>
      <p>{pending ? '请求可能已经完成，退出后将重新读取。' : '退出会放弃未保存的输入。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => leave(false)}>继续编辑</button>
        <button type="button" className={s.danger} onClick={pending ? reload : close}>确认退出</button>
      </div>
    </Dialog>}
  </Dialog>
}
