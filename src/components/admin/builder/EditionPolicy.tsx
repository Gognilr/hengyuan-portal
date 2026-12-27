'use client'

import React, { useState } from 'react'
import type { EditionPage } from '../../../lib/builder/edition-contract'
import type { BuilderAccess } from './contracts'
import { EditionConfirm, EditionLoading } from './EditionActions'
import { useEditionRead } from './edition-client'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'

type Props = BuilderAccess & {siteId:string;disabled?:boolean;changed?:()=>void}

export function EditionPolicy(props:Props) {
  const [open,setOpen] = useState(false)
  return <>
    <button type="button" disabled={props.disabled} onClick={() => setOpen(true)}>版本锁定与配额</button>
    {open && <PolicyDetails key={props.siteId} {...props} close={() => setOpen(false)} />}
  </>
}

function PolicyDetails(props:Props & {close:()=>void}) {
  const {siteId,session,close,changed} = props
  const policy = useEditionRead(props,'search',{siteId,search:'',page:1})
  const pages = useEditionRead(props,'choices',{siteId})
  const site = policy.data?.sites[0]
  const [edit,setEdit] = useState<'site'|EditionPage>()
  const [locked,setLocked] = useState(false)
  const [quota,setQuota] = useState('')
  const [notice,setNotice] = useState('')
  const [modified,setModified] = useState(false)
  const refresh = () => {
    policy.refresh()
    pages.refresh()
    setModified(true)
  }
  const canSetQuota = session.platform?.fleet
  if (site && edit) {
    const value = canSetQuota ? Number(quota) : site.quota
    const valid = !canSetQuota || (/^[0-9]{1,3}$/.test(quota) && value <= 100)
    const page = edit === 'site' ? undefined : edit
    return <EditionConfirm {...props} title={page ? page.locked ? '解除页面锁定' : '锁定页面' : '保存本站规则'}
      changes={page ? [{action:'pin',siteId,pageId:page.pageId,version:page.version,locked:!page.locked}] :
        valid && (locked !== site.locked || value !== site.quota) ? [{action:'policy',siteId,version:site.version,locked,quota:value}] : []}
      close={reload => { setEdit(undefined); if (reload) refresh() }}
      done={receipt => { setEdit(undefined); setNotice(receipt.message); refresh() }}>
      <strong>{site.name} · 站点编号 {siteId}</strong>
      {page ? <>
        <p>{page.name} · 页面编号 {page.pageId}</p>
        <small>{page.locked ? '解除页面锁定后，仍遵守本站的整体锁定规则。' : '锁定后，批量作业将保留该页面的模板与组件。'}</small>
      </> : <>
        <label className={s.check}><input type="checkbox" checked={locked} onChange={e => setLocked(e.target.checked)} />
          锁定本站，保留现有版本</label>
        {canSetQuota ? <label>本站可同时处理的作业数
          <input type="number" min={0} max={100} step={1} value={quota} onChange={e => setQuota(e.target.value)} />
          <small>目前占用 {site.used} 份。可设为 0 至 100，设为 0 后不再接收新作业。</small>
        </label> : <small>在途作业 {site.used} / {site.quota}。配额由平台运维调整。</small>}
      </>}
      <small>只影响发行作业。解锁不会自动采用新版本，也不会更改公开网站。</small>
    </EditionConfirm>
  }
  return <Dialog title="版本锁定与配额" close={() => { close(); if (modified) changed?.() }}>
    {notice && <Notice>{notice}</Notice>}
    {!policy.data ? <EditionLoading {...policy} /> : !site ? <Notice tone="warning">当前网站已不在可配置范围。</Notice> : <>
      <div className={s.split}>
        <div><h3>{site.name}</h3><small>站点编号 {siteId} · 规则版本 {site.version}</small></div>
        <button type="button" onClick={() => {
          setNotice(''); setQuota(String(site.quota)); setLocked(site.locked); setEdit('site')
        }}>调整本站规则</button>
      </div>
      <strong>{site.locked ? '本站已锁定' : '本站未锁定'} · 在途作业 {site.used} / {site.quota}</strong>
      <small>整站锁定适用于主题、模板、组件和模块。仅需保留某页的模板与组件时，可单独锁定该页。</small>
      {site.summary && <section className={s.stack}>
        <h3>本站改动与兼容性</h3>
        {site.summary.changes.length ? <ul>{site.summary.changes.map((text,index) => <li key={index}>{text}</li>)}</ul>
          : <small>当前未列出本地改动。</small>}
        {site.summary.conflicts.length ? <Notice tone="warning">
          <strong>不兼容项</strong>
          <ul>{site.summary.conflicts.map((text,index) => <li key={index}>{text}</li>)}</ul>
        </Notice> : <small>当前未列出不兼容项。采用前仍须核对目标版本和逐站差异。</small>}
      </section>}
      <h3>页面锁定</h3>
      {!pages.data ? <EditionLoading {...pages} /> : !pages.data.pages.length ? <p>暂无有权设置的页面。</p> :
        pages.data.pages.map(page => <div className={s.split} key={page.pageId}>
          <div><strong>{page.name}</strong>
            <small>页面编号 {page.pageId} · {page.locked ? '页面已锁定' : site.locked ? '受整站锁定保护' : '未锁定'}</small>
          </div>
          <button type="button" onClick={() => { setNotice(''); setEdit(page) }}>{page.locked ? '解除页面锁定' : '锁定页面'}</button>
        </div>)}
    </>}
  </Dialog>
}
