'use client'

import React, { useState } from 'react'
import type { EditionAction, EditionJob, EditionKind, EditionRow } from '../../../lib/builder/edition-contract'
import type { BuilderAccess, Locale } from './contracts'
import { EditionConfirm, EditionLoading, EditionName, EditionPager } from './EditionActions'
import { useEditionRead, type EditionChange } from './edition-client'
import { Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import q from './provision.module.css'

type ListProps = BuilderAccess & {
  page:number
  go:(page:number)=>void
  open:(id:string)=>void
  create:()=>void
}
export type EditionNavigation = {
  onReview:(siteId:string,kind:EditionKind)=>void
  onPreview:(jobId:string,siteId:string,pageId:string,locale:Locale,blockKey?:string)=>void
}
type DetailProps = BuilderAccess & EditionNavigation & {
  jobId:string
  notify:(message:string)=>void
}
type Control = 'expand'|'claim'|'pause'|'resume'
type Batch = 'check'|'apply'|'retry'
type Confirm = {action:Control|EditionAction;changes:EditionChange[];rows:EditionRow[]}
const states = {
  pending:'待预检',ready:'可采用',conflict:'存在冲突',failed:'处理失败',skipped:'已跳过',
  applied:'已生成草稿',restored:'已生成恢复稿',
}
const titles = {
  pause:'暂停作业',resume:'继续作业',expand:'确认试点并开放分批采用',claim:'接手作业',
  check:'预检差异',pilot:'生成试点草稿',apply:'生成草稿',retry:'重试失败站点',skip:'跳过本站',restore:'生成恢复稿',
}
const hints = {
  pause:'保留已有进度，暂停后不再处理后续站点。',
  resume:'继续后仍需明确选择待处理的站点。已生成的草稿不会重复写入。',
  claim:'接手后你将成为本作业的负责人，保留已有回执和操作记录。',
  expand:'请确认已核对试点的电脑、平板、手机和无图状态。开放后需分批勾选站点，本次不写入其他站。',
  check:'逐站核对发行基准、本站修改和目标版本。预检不修改草稿。',
  pilot:'只为该站生成试点草稿。核对各端与空态后，再决定是否扩大范围。',
  apply:'仅对下列站点逐一生成草稿。已变化或不兼容的站点保留原稿。',
  retry:'仅重试所选失败站点的原操作。其他站点保留现状。',
  skip:'保留本站现状，结束本站在本作业中的处理并释放配额。后续采用需另建作业。',
  restore:'仅把本次修改的设置恢复为原值，另存为本站草稿。稿件有变化时，需核对新差异后再次确认。',
}

function phase(job:EditionJob) {
  return job.paused ? '已暂停' : !job.pending ? '已处理' : job.phase === 'batch' ? '分批处理' :
    job.pilotSiteId ? '待核试点' : '试点阶段'
}
function Progress({job}:{job:EditionJob}) {
  return <div>
    <strong>{phase(job)} · {job.total} 站</strong>
    <small>已写稿 {job.done} · 已跳过 {job.total - job.done - job.pending}</small>
    <small>待处理 {job.pending}，其中失败 {job.failed}</small>
  </div>
}

export function EditionJobs(props:ListProps) {
  const {page,go,open,create} = props
  const {data,error,refresh} = useEditionRead(props,'jobs',{page})
  return <section className={q.list}>
    <header className={s.split + ' ' + q.listHead}>
      <h2>批量作业清单</h2>
      <div className={s.row}>
        <button type="button" onClick={refresh}>刷新</button>
        <button type="button" className={s.primary} onClick={create}>选版本建作业</button>
      </div>
    </header>
    {!data ? <EditionLoading error={error} refresh={refresh} /> : <>
      <div className={q.columns} aria-hidden="true">
        <span>发行版本</span><span>授权范围内的进度</span><span>负责人</span><span>操作</span>
      </div>
      {data.jobs.map(job => <article className={q.site} key={job.id}>
        <EditionName edition={job.edition} />
        <Progress job={job} />
        <span>{job.owner}</span>
        <div className={s.row}>
          <button type="button" onClick={() => open(job.id)}>作业 {job.id} · 查看逐站结果</button>
        </div>
      </article>)}
      {!data.jobs.length && <p className={s.empty}>暂无可查看的作业。选择可用版本和目标站点后创建。</p>}
      <EditionPager page={page} total={data.total} go={go} />
    </>}
  </section>
}

export function EditionJobDetail(props:DetailProps) {
  const {data,error,refresh} = useEditionRead(props,'job',{jobId:props.jobId})
  if (!data) return <EditionLoading error={error} refresh={refresh} />
  return <JobRows {...props} {...data} refresh={refresh} />
}

function Result({row}:{row:EditionRow}) {
  return <div className={s.stack}>
    <div>
      <strong>{row.name} · 编号 {row.siteId}</strong>
      <small>{row.pageId && '页面 ' + row.pageId + ' · '}{row.blockKey && '区段 ' + row.blockKey + ' · '}
        {states[row.state]} · 已尝试 {row.attempts} 次</small>
      <small>{row.beforeRevision !== undefined && '原稿 v' + row.beforeRevision}
        {row.afterRevision !== undefined && '　采用稿 v' + row.afterRevision}
        {row.restoredRevision !== undefined && '　恢复稿 v' + row.restoredRevision}</small>
    </div>
    {!!row.details.length && <ul>{row.details.map((text,index) => <li key={index}>{text}</li>)}</ul>}
    {!!row.conflicts.length && <Notice tone="warning">
      <ul>{row.conflicts.map((text,index) => <li key={index}>{text}</li>)}</ul>
    </Notice>}
    <p>{row.message}</p>
  </div>
}

function Review({row,job,onPreview,onReview}:EditionNavigation & {row:EditionRow;job:EditionJob}) {
  const {siteId,pageId,blockKey,previewLocale} = row
  if (row.state !== 'applied' && row.state !== 'restored') return null
  return <>
    {pageId && previewLocale && <button type="button"
      onClick={() => onPreview(job.id,siteId,pageId,previewLocale,blockKey)}>预览当前页面</button>}
    <button type="button" onClick={() => onReview(siteId,job.edition.spec.kind)}>
      {job.edition.spec.kind === 'module' ? '核对本站模块' : '进入本站审核发布'}</button>
  </>
}

function JobRows(props:DetailProps & {job:EditionJob;rows:EditionRow[];refresh:()=>void}) {
  const {job,jobId,rows,refresh,notify} = props
  const [filter,setFilter] = useState('')
  const [batch,setBatch] = useState<Batch>('check')
  const [chosen,setChosen] = useState<string[]>([])
  const [confirm,setConfirm] = useState<Confirm>()
  const visible = rows.filter(row => !filter || row.state === filter)
  const allowed = (row:EditionRow,action:EditionAction) => !job.paused && row.actions.includes(action)
  const modes = (['check','apply','retry'] as const).filter(action =>
    (action === 'check' || job.phase === 'batch') && visible.some(row => allowed(row,action)))
  const mode = modes.find(action => action === batch) ?? modes[0]
  const selected = visible.filter(row => chosen.includes(row.siteId) && mode && allowed(row,mode))
  const pilot = rows.find(row => row.siteId === job.pilotSiteId)
  function control(action:Control) {
    if (!job.canManage) return
    if (action === 'expand') {
      if (!job.canExpand || !job.pilotProof || !job.pilotRevision || !pilot) return
      return setConfirm({action,changes:[{action,jobId,version:job.version,pilotProof:job.pilotProof}],rows:[pilot]})
    }
    setConfirm({action,changes:[{action,jobId,version:job.version}],rows:[]})
  }
  function act(action:EditionAction,targets:EditionRow[]) {
    if (!targets.length || targets.some(row => !allowed(row,action)) ||
        targets.length > 1 && (action !== 'check' && action !== 'apply' && action !== 'retry' ||
          job.phase === 'pilot' && action !== 'check')) return
    setConfirm({action,rows:targets,changes:targets.map(row => ({
      action,jobId,jobVersion:job.version,siteId:row.siteId,version:row.version,
    }))})
  }
  return <>
    <section className={a.panel}>
      <header className={a.head}>
        <div><h2>作业 {job.id} · {job.owner}</h2>
          <small>{job.canManage ? '可管理整单' : '仅显示当前有权处理的站点和进度'}</small>
        </div>
        <div className={s.row}>
          <button type="button" onClick={() => { notify(''); refresh() }}>重新读取</button>
          {job.canManage && <>
            {job.owner !== '账号 #' + props.session.requestNamespace &&
              <button type="button" onClick={() => control('claim')}>接手作业</button>}
            <button type="button" onClick={() => control(job.paused ? 'resume' : 'pause')}>
              {job.paused ? '继续作业' : '暂停作业'}</button>
            {job.canExpand && job.pilotProof && job.pilotRevision && pilot && <button type="button" className={s.primary}
              onClick={() => control('expand')}>确认试点并开放分批采用</button>}
          </>}
        </div>
      </header>
      <div className={a.body}>
        <div className={s.split}><EditionName edition={job.edition} /><Progress job={job} /></div>
        <p>{job.edition.note}</p>
        {pilot && <strong>试点 · {pilot.name}（编号 {pilot.siteId}）{job.pilotRevision && ' · 当前稿 v' + job.pilotRevision}</strong>}
        <small>{job.paused ? '作业已暂停，请由有整单权限的负责人继续。' :
          job.edition.state === 'deprecated' ? '该版本已弃用，未采用的站点可跳过。' :
          job.phase === 'pilot' && job.pending ? pilot ? '核对试点草稿后，再决定是否开放其余站点。' :
            '先预检差异，在可采用的站点中选择一个试点。' : ''}
          采用与恢复只生成草稿。请到各站预览，核对后另行发布。</small>
      </div>
    </section>
    <section className={q.list}>
      <div className={s.split + ' ' + q.filters}>
        <select aria-label="按处理结果筛选" value={filter} onChange={e => { setFilter(e.target.value); setChosen([]) }}>
          <option value="">全部结果</option>
          {Object.entries(states).map(([key,label]) => <option value={key} key={key}>
            {label}（{rows.filter(row => row.state === key).length}）</option>)}
        </select>
        {mode && <div className={s.row}>
          <select aria-label="本批操作" value={mode} onChange={e => { setBatch(e.target.value as Batch); setChosen([]) }}>
            {modes.map(key => <option key={key} value={key}>{titles[key]}</option>)}
          </select>
          <button type="button" disabled={!selected.length} className={s.primary}
            onClick={() => act(mode,selected)}>{titles[mode]}（{selected.length} 站）</button>
        </div>}
      </div>
      {visible.map(row => <article key={row.siteId} className={a.head}>
        <div className={s.grow}>
          {mode && allowed(row,mode) && <label className={s.check}>
            <input type="checkbox" checked={chosen.includes(row.siteId)} aria-label={'本批选择' + row.name + '，编号' + row.siteId}
              onChange={e => setChosen(e.target.checked ? [...chosen,row.siteId] : chosen.filter(id => id !== row.siteId))} />
            加入本批 · {titles[mode]}
          </label>}
          <Result row={row} />
        </div>
        <div className={s.row}>
          {row.actions.map(action => <button type="button" key={action} disabled={!allowed(row,action)}
            onClick={() => act(action,[row])}>{titles[action]}</button>)}
          <Review job={job} row={row} onPreview={props.onPreview} onReview={props.onReview} />
        </div>
      </article>)}
      {!visible.length && <p className={s.empty}>没有符合条件的站点。</p>}
    </section>
    {confirm && <EditionConfirm {...props} title={titles[confirm.action]} changes={confirm.changes}
      pause={job.canManage && !job.paused ? {action:'pause',jobId,version:job.version} : undefined}
      close={reload => { setConfirm(undefined); if (reload) { notify(''); refresh() } }}
      done={(receipt,received) => {
        notify(confirm.changes.length > 1 && receipt.siteId ?
          '本批已收到 ' + received + ' / ' + confirm.changes.length + ' 份回执，请逐站查看结果。' +
          '最后一份回执来自站点 ' + receipt.siteId + '。' + receipt.message : receipt.message)
        refresh()
      }}>
      <EditionName edition={job.edition} />
      <Notice>{hints[confirm.action]}</Notice>
      {confirm.action === 'expand' && <strong>正在确认试点当前稿 v{job.pilotRevision}</strong>}
      {confirm.action === 'restore' && confirm.rows[0].siteId === job.pilotSiteId &&
        <Notice tone="warning">恢复试点后，未处理的站点需另选试点。</Notice>}
      {confirm.rows.map(row => <Result key={row.siteId} row={row} />)}
    </EditionConfirm>}
  </>
}
