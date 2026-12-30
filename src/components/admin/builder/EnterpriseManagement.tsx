'use client'

import React, { useEffect, useState } from 'react'
import { Building2, CalendarDays, FileText, Languages, Plus, Search } from 'lucide-react'
import {
  enterpriseLabels, factMetric, metricDisplay, unitCategories, type EnterpriseCommand, type EnterpriseDraft, type EnterpriseEntry,
  type EnterpriseKind, type EnterpriseLibrary, type EnterpriseReceipt,
} from '../../../lib/builder/enterprise-contract'
import { language, type BuilderAccess, type Locale, type SiteContext } from './contracts'
import { EnterpriseEditor, enterprisePath, readEnterprise, type EnterpriseSelection } from './EnterpriseEditor'
import { accessLost, numericId } from './transport'
import { NoAccess, Notice } from './ui'
import c from './certificate.module.css'
import a from './management.module.css'
import s from './studio.module.css'
import e from './enterprise.module.css'

type Props = BuilderAccess & { site:SiteContext; kind:EnterpriseKind; onBack:() => void; backLabel:string }
const headings = {profiles:'企业资料与文化',units:'成员与业务单位'}
const result = {
  save:'已保存草稿，公开内容未变',publish:'已核准发布',withdraw:'已撤回公开版',restore:'已恢复为草稿，公开内容未变',
}
const filters = {
  profiles:[['','全部资料'],...Object.entries(enterpriseLabels).filter(([key]) => key !== 'unit')],
  units:[['','全部单位'],...Object.entries(unitCategories)],
}

function state(entry:EnterpriseEntry) {
  if (entry.publishedVersion === entry.version) return '已发布'
  if (entry.publishedVersion) return '另有草稿'
  if (!entry.history.length) return '草稿'
  return '已撤回'
}

export function EnterpriseManagement(props:Props) {
  if (!numericId(props.site.id)) return <NoAccess />
  return <Board key={JSON.stringify([props.session.scopeKey,props.site.id,props.site.revision,props.kind])} {...props}/>
}

function Board(props:Props) {
  const {site,kind,request,session,backLabel,onBack} = props
  const {onAccessLost} = session
  const [library,setLibrary] = useState<EnterpriseLibrary>()
  const [failed,setFailed] = useState(false)
  const [attempt,retry] = useState(0)
  const [selection,select] = useState<EnterpriseSelection>()
  const [locale,setLocale] = useState<Locale>('zh')
  const [category,setCategory] = useState('')
  const [search,setSearch] = useState('')
  const [pending,setPending] = useState(false)
  const [receipt,setReceipt] = useState('')
  const title = headings[kind]
  const unit = kind === 'units'
  const choices = filters[kind]
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => { controller.abort(); setFailed(true) },20000)
    async function load() {
      try {
        const reply = await request({method:'GET',path:enterprisePath(site,kind)},controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status)) { onAccessLost(); return }
        if (reply.status === 200 && readEnterprise(reply.body,site,kind)) setLibrary(reply.body)
        else setFailed(true)
      } catch { if (!controller.signal.aborted) setFailed(true) }
      finally { clearTimeout(timer) }
    }
    void load()
    return () => { clearTimeout(timer); controller.abort() }
  },[attempt,site,kind,request,onAccessLost])
  function reload() {
    select(undefined)
    setLibrary(undefined)
    setReceipt('')
    setFailed(false)
    retry(n => n+1)
  }
  function done(next:EnterpriseLibrary,saved:EnterpriseReceipt,action:EnterpriseCommand['action']) {
    setLibrary(next)
    select(undefined)
    setLocale(selection?.options.locale ?? locale)
    setCategory('')
    setPending(false)
    setSearch('')
    setReceipt(result[action] + ' · #' + saved.id + ' · 版本 ' + saved.version)
  }
  const options = library?.options.find(o => o.locale === locale) ?? library?.options[0]
  const english = library?.options.find(o => o.locale === 'en')
  const entries = library?.entries ?? []
  const query = search.trim().toLowerCase()
  const rows = entries.filter(entry => {
    if (entry.locale !== options?.locale || pending && entry.publishedVersion === entry.version) return false
    const d = entry.draft
    const metric = factMetric(d)
    if (category && (d.type === 'unit' ? d.category : d.type) !== category) return false
    const detail = d.type === 'unit' ? [d.location,d.group,...d.businesses.flatMap(b => [b.name,b.contact])] :
      d.type === 'culture' ? d.principles : d.type === 'milestone' ? [d.period] :
      metric ? [metric.key,metricDisplay(metric),metric.scope] : []
    return [d.title,d.source,...detail].some(value => value.toLowerCase().includes(query))
  })
  function open(entry?:EnterpriseEntry,original?:EnterpriseEntry) {
    const current = entry ? library?.options.find(o => o.locale === entry.locale) : original ? english : options
    if (!current) return
    const type = entry?.draft.type ?? original?.draft.type ?? (unit ? 'unit' :
      !current.pages.length || category === 'fact' ? 'metric' : (category || 'intro') as EnterpriseDraft['type'])
    select({entry,type,options:current,original:original ?? entries.find(row => row.id === entry?.originalId)})
    setReceipt('')
  }
  return <section className={s.studio + ' ' + a.shell} aria-label={title}>
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　内容管理</small><h1>{title}</h1></div>
        <div className={s.row}>
          <button type="button" onClick={onBack}>{backLabel}</button>
          {library?.canCreate && <button type="button" className={s.primary} disabled={!options || unit && !options.pages.length}
            onClick={() => open()}><Plus size={18}/>{unit ? '新建单位' : '新建资料'}</button>}
        </div>
      </div>
      {receipt && <Notice tone="success">{receipt}</Notice>}
      {failed ? <Notice tone="warning">未能读取{title}。<button type="button" onClick={reload}>重新读取</button></Notice> :
        !library || !options ? <p role="status" aria-busy="true">正在读取{site.name}的{title}…</p> : <>
          {!options.pages.length && <Notice>{unit ? '请先发布本站对应语言的展示页面。' :
            '可以先填写共享数据。图文资料需要先发布对应语言的展示页面。'}</Notice>}
          <div className={c.layout}>
            <section className={a.panel}>
              <div className={a.body}>
                <h2>{unit ? '业务分类' : '资料分类'}</h2>
                <div className={c.nav}>
                  {choices.map(([key,label]) => <button type="button" key={key} aria-pressed={key === category}
                    onClick={() => setCategory(key)}>
                    {unit ? <Building2 size={17}/> : key === 'milestone' ? <CalendarDays size={17}/> : <FileText size={17}/>}
                    {label}</button>)}
                </div>
                <select className={c.select} aria-label="分类" value={category} onChange={event => setCategory(event.target.value)}>
                  {choices.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                {english && <select aria-label="语言" className={e.language} value={options.locale}
                  onChange={event => setLocale(event.target.value as Locale)}>
                  {library.options.map(o => <option key={o.locale} value={o.locale}>{language(o.locale)}</option>)}
                </select>}
              </div>
            </section>
            <section className={a.panel}>
              <div className={a.head}>
                <div className={c.search}><Search size={17} aria-hidden/>
                  <input type="search" placeholder={unit ? '搜索单位、业务或地点' : '搜索标题、数据、方针或出处'}
                    aria-label="搜索资料" value={search} onChange={event => setSearch(event.target.value)}/></div>
                <label className={s.check}><input type="checkbox" checked={pending}
                  onChange={event => setPending(event.target.checked)}/>仅看草稿</label>
              </div>
              <div className={c.labels}><span>{unit ? '单位与分类' : '标题与栏目'}</span><span>语言</span><span>状态</span><span>操作</span></div>
              {rows.map(entry => {
                const draft = entry.draft
                const metric = factMetric(draft)
                const picture = options.images.find(i => i.id === draft.image?.id && i.revision === draft.image?.revision)
                const other = entries.find(row => entry.locale === 'zh' ? row.originalId === entry.id : row.id === entry.originalId)
                const translate = entry.locale === 'zh' && english && !other && library.canCreate && (!!metric || !!english.pages.length)
                return <div key={entry.id} className={c.item}>
                  <div className={c.identity}>
                    <span>{picture ? <img className={e.photo} src={picture.src} alt=""/> :
                      unit ? <Building2 size={24}/> : <FileText size={24}/>}</span>
                    <div><strong>{draft.title}</strong>
                      {metric && <small>共享数据 · {metricDisplay(metric)}</small>}
                      <small>{draft.type === 'unit' ? unitCategories[draft.category] : enterpriseLabels[draft.type]}
                        {' · #' + entry.id + ' · 版本 ' + entry.version}</small>
                    </div>
                  </div>
                  <span>{other ? <button type="button" className={s.action} onClick={() => open(other)}>
                    {entry.locale === 'zh' ? '查看英文' : '返回原稿'}</button> :
                    translate ? <button type="button" className={s.action} onClick={() => open(undefined,entry)}>
                      <Languages size={15}/>补齐英文</button> : language(entry.locale)}</span>
                  <div className={c.status}>
                    <span data-warning={!entry.publishedVersion}>{state(entry)}</span>
                    {!draft.confirmed && <span data-warning>待核</span>}
                  </div>
                  <button type="button" className={s.action} onClick={() => open(entry)}>
                    {entry.canEdit ? '编辑' : entry.canPublish ? '审核' : '查看'}</button>
                </div>
              })}
              {!rows.length && <div className={a.body} role="status">{entries.length ? '没有符合条件的记录。' : '本站暂无可查看的记录。'}</div>}
              <div className={a.head}><button type="button" className={s.action} onClick={reload}>重新读取</button>
                <small>共 {rows.length} 条</small></div>
            </section>
          </div>
          {selection && <EnterpriseEditor {...{site,kind,request,session}} {...selection}
            close={() => select(undefined)} done={done} reload={reload}/>}
        </>}
    </div>
  </section>
}
