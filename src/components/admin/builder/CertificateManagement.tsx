'use client'

import React, { useEffect, useState } from 'react'
import { Award, Building2, Languages, Plus, Search, ShieldCheck } from 'lucide-react'
import { blankCertificate, completeCertificateCopy, type CertificateContent, type CertificateEntry,
  type CertificateList } from '../../../lib/builder/certificate-contract'
import { certificateCategories } from '../../../lib/trust/certificate'
import type { BuilderAccess, BuilderRequest, Issue, SiteContext } from './contracts'
import { CertificateFields, CertificateSummary, termLabel } from './CertificateFields'
import { api, failure, isObject, isRevision, issuesOf, numericId, requestKey } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import c from './certificate.module.css'

type Props = BuilderAccess & { site:SiteContext; onBack:() => void; backLabel:string }
const actions = { submit:'保存并送核',renew:'提交续证',publish:'核准并发布',withdraw:'撤回公开记录',discard:'撤销待核草稿' }
type Operation = keyof typeof actions
type Attempt = { operation:Operation; command:BuilderRequest }
type Selection = { entry?:CertificateEntry; value:CertificateContent; renewal:boolean; dirty:boolean }

function validList(body:unknown, siteId:string):body is CertificateList {
  return isObject(body) && body.siteId === siteId && typeof body.create === 'boolean' &&
    typeof body.enabled === 'boolean' && typeof body.bilingual === 'boolean' && typeof body.today === 'string' &&
    Array.isArray(body.rows) && body.rows.every(row => isObject(row) && isRevision(row.id) &&
      isRevision(row.revision) && typeof row.basis === 'string' && isObject(row.permissions) && isObject(row.current) &&
      isObject(row.current.zh) && isObject(row.current.en) && (row.draft === null ||
        (isObject(row.draft) && isObject(row.draft.content) && isObject(row.draft.content.zh) && isObject(row.draft.content.en))))
}

const displayed = (entry:CertificateEntry) => entry.draft?.content ?? entry.current
const warning = (entry:CertificateEntry) => entry.publication === 'approved' && entry.term === 'expiring'
const status = (entry:CertificateEntry) => entry.publication === 'pending' ? '未核准'
  : entry.publication === 'withdrawn' ? '已撤回' : termLabel[entry.term]

function List({ view,open }: { view:CertificateList; open:(entry:CertificateEntry) => void }) {
  const [query,setQuery] = useState('')
  const [pending,setPending] = useState(false)
  const [category,setCategory] = useState('')
  const [soon,setSoon] = useState(false)
  const count = view.rows.filter(warning).length
  const rows = view.rows.filter(entry => {
    const value = displayed(entry)
    return (!pending || entry.draft) && (!soon || warning(entry)) && (!category || value.category === category) &&
      [entry.current,value,entry.previous].some(item => item && [item.certCode,item.zh.title,item.zh.holder,item.en.title,item.en.holder]
        .join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  })
  return <div className={c.layout}>
    <section className={a.panel}>
      <div className={a.body}>
        <h2>资质类别</h2>
        <div className={c.nav}>
          {[['','全部资质'],...Object.entries(certificateCategories)].map(([key,title]) =>
            <button key={key} type="button" aria-pressed={category === key} onClick={() => setCategory(key)}>
              {key === 'honor' ? <Award size={18}/> : <ShieldCheck size={18}/>}{title}
            </button>)}
        </div>
        <select className={c.select} aria-label="资质类别" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">全部资质</option>
          {Object.entries(certificateCategories).map(([key,title]) => <option key={key} value={key}>{title}</option>)}
        </select>
        <label className={s.check}><input type="checkbox" checked={soon} onChange={e => setSoon(e.target.checked)}/>
          30 日内到期（{count}）</label>
      </div>
    </section>
    <section className={a.panel}>
      <div className={a.head}>
        <div className={c.search}><Search size={17} aria-hidden/>
          <input aria-label="查找资质" placeholder="搜索名称、编号、获证主体" type="search" value={query}
            onChange={e => setQuery(e.target.value)}/></div>
        <label className={s.check}><input type="checkbox" checked={pending}
          onChange={e => setPending(e.target.checked)}/>仅看待核草稿</label>
      </div>
      <div className={c.labels}><span>名称与编号</span><span>语言</span><span>状态</span><span>操作</span></div>
      {rows.map(row => {
        const item = displayed(row)
        const missing = view.bilingual && !completeCertificateCopy(item.en)
        return <div className={c.item} key={row.id}>
          <div className={c.identity}>
            <span>{item.category === 'honor' ? <Award size={23}/> : <ShieldCheck size={23}/>}</span>
            <div><strong>{item.zh.title || item.certCode}</strong>
              <small>{item.certCode} · {item.zh.holder || '主体待补'}</small>
              {row.current.validUntil && <small>截止日　{row.current.validUntil}</small>}
            </div>
          </div>
          {missing ? <span className={c.warning}><Languages size={15}/>英文待补</span>
            : <span>{view.bilingual ? '中 / 英' : '中文'}</span>}
          <div className={c.status}>
            <span data-warning={warning(row)}>{status(row)}</span>
            {row.draft && <span data-warning>{row.draft.renewal ? '续证待核' : '草稿待核'}</span>}
          </div>
          <button type="button" className={s.action} onClick={() => open(row)}>
            {row.draft && row.permissions.publish ? '审核' : !row.permissions.edit ? '查看' : missing ? '补齐翻译' : '编辑'}
          </button>
        </div>
      })}
      {!rows.length && <div className={a.body} role="status">{view.rows.length ? '没有符合筛选条件的资质。' : '本站暂无可查看的资质。'}</div>}
      <div className={a.head}><small>按北京时间计算有效期，截止日当天仍有效。</small><small>共 {rows.length} 条</small></div>
    </section>
  </div>
}

export function CertificateManagement(props:Props) {
  return <Desk key={props.session.scopeKey + '/' + props.site.id} {...props} />
}

function Desk(props:Props) {
  const { site,backLabel,onBack } = props
  const path = api + '/sites/' + site.id + '/qualifications'
  const { run,busy,denied } = useOperation(props)
  const [view,setView] = useState<CertificateList>()
  const [selection,setSelection] = useState<Selection>()
  const [confirm,setConfirm] = useState<Operation | 'leave' | 'reload'>()
  const [attempt,setAttempt] = useState<Attempt>()
  const [issues,setIssues] = useState<Issue[]>([])
  const [message,setMessage] = useState('')
  const [receipt,setReceipt] = useState('')
  const [stale,setStale] = useState(false)
  const entry = selection?.entry
  const dirty = selection?.dirty || !!attempt
  const locked = busy || !!attempt || stale
  const editable = entry ? entry.permissions.edit : !!view?.create
  useLeaveWarning(!denied && dirty)
  async function load() {
    const result = await run({ path,method:'GET' },false,15000)
    if (!result) return
    if (result.status !== 200 || !validList(result.body,site.id)) {
      setMessage(failure(result))
      return
    }
    setMessage('')
    setView(result.body)
    return result.body
  }
  // The desk is keyed to both session and site. useOperation cancels the request on unmount.
  useEffect(() => { if (site.permissions.qualifications) void load() },[])
  if (denied || !site.permissions.qualifications) return <NoAccess/>

  function reset() {
    setSelection(undefined); setAttempt(undefined); setIssues([]); setMessage(''); setStale(false); setConfirm(undefined)
  }
  function choose(row?:CertificateEntry) {
    setReceipt('')
    setSelection({ entry:row,value:row ? displayed(row) : blankCertificate(),renewal:!!row?.draft?.renewal,dirty:false })
  }
  async function commit(op:Operation) {
    if (busy || stale || !selection) return
    const write:Attempt = attempt ?? { operation:op,command:{ method:'POST',path,body:{
      requestId:requestKey(),operation:op,
      ...(entry && { certificateId:entry.id,baseRevision:entry.revision,basis:entry.basis }),
      ...((op === 'submit' || op === 'renew') && { content:selection.value }),
    } } }
    setAttempt(write); setConfirm(undefined); setIssues([]); setReceipt(''); setMessage('')
    const response = await run(write.command,false,20000)
    if (!response) return
    const body = response.body
    if (![200,201].includes(response.status) || !isObject(body) || body.siteId !== site.id ||
        !numericId(body.eventId) || !isRevision(body.certificateId) || (entry && body.certificateId !== entry.id) ||
        body.revision !== (entry?.revision ?? 0) + 1) {
      if (response.status >= 400 && response.status < 500) setAttempt(undefined)
      if (response.status === 409) setStale(true)
      setIssues(issuesOf(body) ?? [])
      setMessage(failure(response))
      return
    }
    const latest = await load()
    const saved = latest?.rows.find(item => item.id === body.certificateId)
    if (!saved || saved.revision !== body.revision ||
        (op === 'publish' && (saved.publication !== 'approved' || saved.draft)) ||
        (op === 'withdraw' && saved.publication !== 'withdrawn') ||
        ((op === 'submit' || op === 'renew') && !saved.draft) || (op === 'discard' && saved.draft)) {
      setStale(true); setAttempt(undefined)
      setMessage('已收到回执 ' + body.eventId + '，当前版本尚未确认。请先保留输入，再重新读取。')
      return
    }
    reset()
    setReceipt(({ submit:'已送核，公开内容不变',renew:'续证已送核，原证状态和期限不变',publish:'已核准并发布',
      withdraw:'已撤回公开记录',discard:'已撤销待核草稿' })[op] + ' · v' + saved.revision + ' · 回执 ' + body.eventId)
  }

  const submit = selection?.renewal ? 'renew' : 'submit'
  const returnToList = () => selection ? reset() : onBack()
  return <section className={s.studio + ' ' + a.shell} aria-label="资质与荣誉">
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　内容管理</small><h1>资质与荣誉</h1></div>
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={() => dirty || stale ? setConfirm('leave') : returnToList()}>
            <Building2 size={17}/>{selection ? '返回列表' : backLabel}</button>
          {!selection && view?.create && <button className={s.primary} type="button" disabled={busy} onClick={() => choose()}>
            <Plus size={18}/>新建资质</button>}
        </div>
      </div>
      {!view && busy && <Notice>正在读取本站资质…</Notice>}
      {view && !view.enabled && <Notice>本站或资质模块尚未启用。可维护草稿，暂不能发布。</Notice>}
      {receipt && <Notice tone="success">{receipt}</Notice>}
      {message && <Notice tone="warning">{message}</Notice>}
      <IssueList issues={issues}/>
      {(attempt || stale || (!view && message)) && <div className={s.row}>
        {attempt && <button type="button" disabled={busy} onClick={() => void commit(attempt.operation)}>原编号重试</button>}
        <button type="button" disabled={busy} onClick={() => selection ? setConfirm('reload') : void load()}>重新读取</button>
      </div>}
      {view && <div hidden={!!selection}><List view={view} open={choose}/></div>}
      {view && selection && <div className={a.layout}>
        <section className={a.panel}>
          <header className={a.head}>
            <h2>{!entry ? '新建资质' : selection.renewal ? '续证' : entry.draft ? '待核草稿' : '资质详情'}</h2>
            {entry && <small>v{entry.revision} · {status(entry)}</small>}
          </header>
          <div className={a.body}>
            {selection.renewal && <Notice>填写新的发证日期和有效期。新证核准后替换本站原证，保留上一版供查阅。</Notice>}
            <CertificateFields value={selection.value} disabled={locked || !editable} renewal={selection.renewal}
              onChange={value => setSelection({ ...selection,value,dirty:true })}/>
            <div className={s.row}>
              {editable && <button type="button" disabled={locked} className={s.primary}
                onClick={() => setConfirm(submit)}>{actions[submit]}</button>}
              {editable && entry && !entry.draft && entry.publication !== 'pending' && !selection.renewal &&
                entry.current.validUntil && entry.current.category !== 'honor' && <button type="button"
                  disabled={locked || dirty} onClick={() => setSelection({ ...selection,renewal:true,dirty:true,
                    value:{ ...entry.current,issuedAt:'',validUntil:'' } })}>续证</button>}
              {editable && entry?.draft && entry.publication !== 'pending' && <button type="button"
                disabled={locked || dirty} onClick={() => setConfirm('discard')}>{actions.discard}</button>}
            </div>
          </div>
        </section>
        <section className={a.panel}>
          <header className={a.head}><h2>发布影响</h2></header>
          <div className={a.body}>
            {entry && entry.publication !== 'pending' ? <>
              <h3>{entry.publication === 'withdrawn' ? '已撤回的记录' : '核准记录'}</h3>
              <CertificateSummary value={entry.current} today={view.today}/>
            </> : <small>尚无公开版本，送核后由本站发布负责人核准。</small>}
            {entry?.previous && <details><summary>上一版核准记录</summary>
              <CertificateSummary value={entry.previous} today={view.today}/></details>}
            {entry?.draft && <small>送核　账号 ${entry.draft.by} · {new Date(entry.draft.at).toLocaleString('zh-CN')}</small>}
            {!view.bilingual && <small>本站英文版已关闭，英文资料暂不展示。</small>}
            {entry?.draft && entry.permissions.publish && <button className={s.primary} type="button"
              disabled={locked || dirty || !view.enabled} onClick={() => setConfirm('publish')}>{actions.publish}</button>}
            {entry?.publication === 'approved' && entry.permissions.withdraw && <button className={s.danger} type="button"
              disabled={locked || dirty} onClick={() => setConfirm('withdraw')}>{actions.withdraw}</button>}
          </div>
        </section>
      </div>}
      {confirm && view && selection && <Dialog busy={busy} close={() => setConfirm(undefined)}
        title={confirm === 'leave' ? '返回资质列表' : confirm === 'reload' ? '重新读取' : actions[confirm]}>
        {confirm === 'leave' || confirm === 'reload' ? <>
          <p>当前输入会被清除。尚未确认的操作可能已生效，请重新读取核对。</p>
          <button type="button" disabled={busy} onClick={async () => {
            if (confirm === 'reload' || attempt || stale) {
              const latest = await load()
              if (!latest) { setConfirm(undefined); return }
            }
            reset()
          }}>放弃输入并返回列表</button>
        </> : <>
          <strong>{site.name}　{entry && 'v' + entry.revision}</strong>
          <CertificateSummary value={confirm === 'withdraw' && entry ? entry.current : selection.value} today={view.today}/>
          <p>{confirm === 'withdraw' ? '立即撤下本站中英文公开记录，保留原记录和待核草稿。'
            : confirm === 'publish' ? '仅发布这一份草稿。历史记录与往年荣誉不作为现行证明。'
            : confirm === 'discard' ? '撤销本次草稿，已核准记录保持不变。' : '仅保存待核草稿，当前公开记录不变。'}</p>
          <button type="button" className={confirm === 'withdraw' ? s.danger : s.primary} disabled={busy}
            onClick={() => void commit(confirm)}>确认{actions[confirm]}</button>
        </>}
      </Dialog>}
    </div>
  </section>
}
