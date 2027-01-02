'use client'

import React, { useId, useState } from 'react'
import type { Edition, EditionOption, EditionReceipt } from '../../../lib/builder/edition-contract'
import { hasAsciiControl } from '../../../lib/ascii-controls'
import { pageTemplates, standardBlockRegistry } from '../../../lib/design/registry'
import { designThemes } from '../../../lib/design/resolve'
import { SymbolIcon } from '../AdminBrand'
import { PageHeader } from '../ui/PageHeader'
import { StatusBadge } from '../ui/StatusBadge'
import type { BuilderAccess } from './contracts'
import { BlockLibrary, TemplateLibrary, ThemeLibrary } from './EditionLibrary'
import { EditionConfirm, EditionLoading, EditionName, EditionPager, editionStates, kinds } from './EditionActions'
import { useEditionRead } from './edition-client'
import { EditionJobDetail, EditionJobs, type EditionNavigation } from './EditionJobs'
import { EditionSites } from './EditionSites'
import { NoAccess, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import q from './provision.module.css'
import c from './edition-library.module.css'
import o from './overview.module.css'

export type EditionSection = 'blocks'|'catalog'|'jobs'
type Section = 'catalog'|'jobs'|'resources'
const tabs = [
  {key:'themes',label:'主题令牌预设',count:designThemes.length},
  {key:'templates',label:'页面模板',count:pageTemplates.length},
  {key:'blocks',label:'版块库',count:Object.keys(standardBlockRegistry).length},
  {key:'versions',label:'版本发行与锁版配额',count:null},
] as const
type Tab = typeof tabs[number]['key']
type Props = BuilderAccess & EditionNavigation & {
  initial:EditionSection
  initialJobId?:string
  create?:()=>void
  resumeCreation:boolean
}

export function EditionDesk(props:Props) {
  const grants = props.session.platform
  if (!grants?.fleet && (!grants?.editions || props.initial === 'jobs' || props.initialJobId)) return <NoAccess />
  return <Desk {...props} />
}

function Desk(props:Props) {
  const {session,create,resumeCreation} = props
  const canIssue = session.platform?.editions
  const canRun = session.platform?.fleet
  const prefix = useId()
  const [tab,setTab] = useState<Tab>(props.initial === 'blocks' ? 'blocks' : 'versions')
  const [register,setRegister] = useState(false)
  const [section,setSection] = useState<Section>(props.initial === 'jobs' ? 'jobs' : 'catalog')
  const [edition,setEdition] = useState<Edition>()
  const [jobId,setJobId] = useState(props.initialJobId ?? '')
  const [notice,setNotice] = useState('')
  const [catalogPage,setCatalogPage] = useState(1)
  const [jobsPage,setJobsPage] = useState(1)
  const catalog = useEditionRead(props,'catalog',{page:catalogPage})
  const sections = {catalog:canIssue ? '版本发行' : '可选版本',jobs:'批量作业',resources:'锁版与站点配额'}
  function open(section:Section) {
    setTab('versions')
    setEdition(undefined)
    setJobId('')
    setNotice('')
    setSection(section)
  }
  function showJob(id:string,message = '') {
    open('jobs')
    setJobId(id)
    setNotice(message)
  }
  const count = tabs.find(item => item.key === tab)?.count
  const versionList = !edition && !jobId && section === 'catalog'
  const actions = tab !== 'versions' || versionList
  function registration(message:string) {
    setRegister(false)
    open('catalog')
    setNotice(message)
    if (catalogPage === 1) catalog.refresh()
    else setCatalogPage(1)
  }
  return <section className={c.library} aria-label="模板与版本">
    <PageHeader title="模板与版本" actions={<>
      {count != null && <span className={o.count}>{count}</span>}
      <span className={c.spacer} />
      {actions && canIssue && <button type="button" className={o.button} disabled={!catalog.data?.options.length}
        onClick={() => setRegister(true)}><SymbolIcon name="description" />登记版本</button>}
      {actions && create && <button type="button" className={o.button+' '+o.primary} onClick={create}>
        {!resumeCreation && <SymbolIcon name="add" />}{resumeCreation ? '继续上次建站' : '新建网站'}
      </button>}
    </>}>
      <div className={c.tabs} role="tablist" aria-label="模板与版本">
        {tabs.map(({key,label,count},i) => <button key={key} type="button" role="tab" id={prefix+key}
          aria-selected={tab===key} tabIndex={tab===key ? 0 : -1} aria-controls={prefix+'panel'}
          onClick={() => setTab(key)} onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 :
              event.key === 'ArrowRight' ? (i+1)%tabs.length : event.key === 'ArrowLeft' ? (i+tabs.length-1)%tabs.length : null
            if (next == null) return
            event.preventDefault()
            setTab(tabs[next].key)
            document.getElementById(prefix+tabs[next].key)?.focus()
          }}>{label}{count != null && ' ('+count+')'}</button>)}
      </div>
    </PageHeader>
    {canIssue && tab !== 'versions' && catalog.error && <EditionLoading error={catalog.error} refresh={catalog.refresh} />}
    <div role="tabpanel" id={prefix+'panel'} aria-labelledby={prefix+tab}>
      {tab === 'blocks' ? <BlockLibrary versions={() => open('catalog')} /> :
        tab === 'templates' ? <TemplateLibrary /> : tab === 'themes' ? <ThemeLibrary /> :
      <section className={[s.studio,a.shell,q.shell,c.versions].join(' ')} aria-label="版本发行与锁版配额">
        {(jobId || edition) && <div className={s.row}>
          <button type="button" className={s.action} onClick={() => open(section)}>返回{sections[section]}</button>
          <h2>{edition ? '选择作业站点' : '逐站结果'}</h2>
        </div>}
        {canRun && !jobId && !edition && <div className={a.tabs} role="group" aria-label="平台管理栏目">
          {(['catalog','jobs','resources'] as const).map(key =>
            <button key={key} type="button" aria-pressed={section === key} onClick={() => open(key)}>{sections[key]}</button>)}
        </div>}
      {notice && <Notice>{notice}</Notice>}
      {jobId ? <EditionJobDetail {...props} key={jobId} jobId={jobId} notify={setNotice} /> :
        edition || section === 'resources' ? <EditionSites {...props} edition={edition}
          checkCreation={uncertain => {
            if (uncertain) setJobsPage(1)
            open(uncertain ? 'jobs' : 'catalog')
            setNotice(uncertain ? '创建结果尚未确认。请先核对最近的作业和逐站记录，避免重复创建。' :
              '版本或站点状态已变化，请重新选择版本和目标站点。')
          }}
          created={receipt => { if (receipt.jobId) { setJobsPage(1); showJob(receipt.jobId,receipt.message) } }} /> :
          section === 'jobs' ? <EditionJobs {...props} page={jobsPage} go={setJobsPage}
            open={showJob} create={() => open('catalog')} /> :
            <Catalog {...props} catalog={catalog} page={catalogPage} go={setCatalogPage} notify={setNotice}
              choose={item => { setNotice(''); setEdition(item) }} />}
      </section>}
    </div>
    {register && canIssue && catalog.data && <div className={s.studio}>
      <Register {...props} options={catalog.data.options} done={receipt => registration(receipt.message)}
        close={reload => reload ? registration('本次操作的结果尚未确认，请先核对最新的发行记录。') : setRegister(false)} />
    </div>}
  </section>
}

type CatalogProps = BuilderAccess & {
  catalog:ReturnType<typeof useEditionRead<'catalog'>>
  page:number
  go:(page:number)=>void
  notify:(message:string)=>void
  choose:(edition:Edition)=>void
}

function Catalog(props:CatalogProps) {
  const {session,page,go,choose,notify} = props
  const {data,error,refresh} = props.catalog
  const [change,setChange] = useState<Edition>()
  const canIssue = session.platform?.editions
  function close(reload:boolean,uncertain = false) {
    setChange(undefined)
    if (uncertain) {
      notify('本次操作的结果尚未确认，请先核对最新的发行记录。')
    }
    if (reload) refresh()
  }
  function done(receipt:EditionReceipt) {
    notify(receipt.message)
    close(true)
  }
  if (!data) return <EditionLoading error={error} refresh={refresh} />
  return <section className={q.list}>
    <div className={s.split + ' ' + q.listHead}>
      <h2>{canIssue ? '发行记录' : '可选版本'}</h2>
      <div className={s.row}>
        <button type="button" onClick={refresh}>刷新</button>
      </div>
    </div>
    <div className={q.columns} aria-hidden="true">
      <span>适用范围</span><span>变更说明</span><span>状态</span><span>操作</span>
    </div>
    {data.editions.map(item => <article className={q.site} key={item.id}>
      <EditionName edition={item} />
      <span>{item.note}</span>
      <span><StatusBadge tone={item.state === 'published' ? 'verified' : 'neutral'}>{editionStates[item.state]}</StatusBadge></span>
      <div className={s.row}>
        {canIssue && item.state !== 'deprecated' && <button type="button" onClick={() => setChange(item)}>
          {item.state === 'registered' ? '核对并发行' : '标为弃用'}</button>}
        {session.platform?.fleet && item.state === 'published' &&
          <button type="button" onClick={() => choose(item)}>选择站点</button>}
        {item.state === 'deprecated' && <small>保留原有记录</small>}
      </div>
    </article>)}
    {!data.editions.length && <p className={s.empty}>{canIssue ? '暂无记录，请先登记兼容的变更。' : '暂无可选版本。'}</p>}
    <EditionPager page={page} total={data.total} go={go} />
    {canIssue && change &&
      <EditionConfirm {...props} title={change.state === 'registered' ? '发行可选版本' : '标为弃用'}
        changes={[{action:change.state === 'registered' ? 'publish' : 'deprecate',editionId:change.id,version:change.version}]}
        close={close} done={done}>
        <EditionName edition={change} />
        <p>{change.note}</p>
        <Notice>{change.state === 'registered' ? '发行后可由运维选择站点预检。不会自动升级任何网站。' :
          '停止新增采用。已使用的站点保留现状，原作业仍可查看和恢复。'}</Notice>
      </EditionConfirm>}
  </section>
}

function Register(props:BuilderAccess & {options:EditionOption[];close:(reload:boolean)=>void;done:(receipt:EditionReceipt)=>void}) {
  const [selected,setSelected] = useState('')
  const [from,setFrom] = useState('')
  const [to,setTo] = useState('')
  const [note,setNote] = useState('')
  const key = (option:EditionOption) => option.kind + '/' + option.subject
  const option = props.options.find(item => key(item) === selected)
  const validNote = !!note.trim() && !hasAsciiControl(note,'TAB+LF') && note.length <= 400
  return <EditionConfirm {...props} title="登记版本" changes={option && from && to && from !== to && validNote ?
    [{action:'register',spec:{kind:option.kind,subject:option.subject,from,to},note:note.trim()}] : []}>
    <label>发行内容
      <select value={selected} onChange={e => { setSelected(e.target.value); setFrom(''); setTo('') }}>
        <option value="">选择主题、模板、组件或模块</option>
        {props.options.map(item => <option value={key(item)} key={key(item)}>{kinds[item.kind]} · {item.label}</option>)}
      </select>
    </label>
    {option && <>
      <small>{option.compatibility}</small>
      <div className={s.row}>
        <label className={s.grow}>兼容的原版
          <select value={from} onChange={e => { setFrom(e.target.value); if (e.target.value === to) setTo('') }}>
            <option value="">选择原版</option>
            {option.values.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className={s.grow}>目标新版
          <select value={to} onChange={e => setTo(e.target.value)}>
            <option value="">选择新版</option>
            {option.values.filter(item => item.value !== from).map(item =>
              <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
      </div>
    </>}
    <label>变更说明
      <textarea rows={4} maxLength={400} value={note} onChange={e => setNote(e.target.value)} />
      <small>{note.length} / 400 字。登记后须核对发行，各站才能选择预检。</small>
    </label>
    {note && !validNote && <Notice tone="warning">请填写有效的变更说明。</Notice>}
  </EditionConfirm>
}
