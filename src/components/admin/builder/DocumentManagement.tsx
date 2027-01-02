'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type { DocumentDraft, DocumentItem, DocumentLibrary } from '../../../lib/builder/document-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { DocumentFields, DocumentHistory, DocumentSummary, initialDocument, OriginalReview } from './DocumentFields'
import { AssetHeader } from './AssetHeader'
import { MasterDetail } from '../ui/MasterDetail'
import { useStudioLeave } from './StudioHeader'
import { DocumentList, expired, states } from './DocumentList'
import { DocumentWrite, readDocuments, type Decision } from './DocumentWrite'
import { api, failure, numericId } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import h from './news-media.module.css'
import d from './documents.module.css'

type Props = BuilderAccess & { site:SiteContext; onBack:() => void; backLabel:string }
type Selection = { entry?:DocumentItem; previous?:DocumentItem; draft:DocumentDraft; dirty:boolean }
const result = { save:'已保存待核资料',approve:'已按本版用途核准',withdraw:'已撤回此版，其他独立登记不变',
  restore:'已恢复为新登记，请补齐原件和许可后再核准' }

export function DocumentManagement(props:Props) {
  const { site,session } = props
  if (!site.permissions.documents || !numericId(site.id)) return <NoAccess/>
  return <Desk key={JSON.stringify([session.scopeKey,site.id,site.revision])} {...props}/>
}

function Desk(props:Props) {
  const { site,backLabel,onBack } = props
  const path = api + '/sites/' + site.id + '/documents'
  const { run,busy,denied } = useOperation(props)
  const [library,setLibrary] = useState<DocumentLibrary>()
  const [selected,select] = useState<Selection>()
  const [decision,decide] = useState<Decision>()
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  const [stale,setStale] = useState(false)
  const [exit,setExit] = useState<true | {go:()=>void}>()
  const form = useRef<HTMLFormElement>(null)
  const [now,setNow] = useState(() => Date.now())
  const heading = useRef<HTMLHeadingElement>(null)
  const caller = useRef<HTMLButtonElement | null>(null)
  const { entry,previous,draft,dirty } = selected ?? {}
  const editable = entry ? entry.state === 'pending' && entry.canEdit : library?.canCreate
  const locked = stale || busy
  useLeaveWarning(!denied && !!dirty)
  useStudioLeave(busy || decision ? false : go=>dirty ? setExit({go}) : go())

  async function load() {
    setError('')
    const reply = await run({ method:'GET',path },false,20000)
    if (!reply) return
    if (reply.status !== 200 || !readDocuments(reply.body,site.id)) {
      setError(failure(reply))
      return
    }
    setLibrary(reply.body)
    setStale(false)
    setNotice('')
    select(undefined)
  }
  // The site and session key remount this desk and abort an outstanding request.
  useEffect(() => { void load() },[])
  useEffect(() => {
    if (!library) return
    let next = Infinity
    for (const row of library.entries) {
      const time = row.draft.expiresAt && Date.parse(row.draft.expiresAt)
      if (time && time > now) next = Math.min(next,time)
    }
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => setNow(Date.now()),Math.min(2147483647,Math.max(1,next - Date.now())))
    return () => clearTimeout(timer)
  },[library,now])
  const selectionKey = selected ? entry ? entry.id + '/' + entry.revision : 'new/' + previous?.id : ''
  useLayoutEffect(() => {
    if (selectionKey) heading.current?.focus()
    else if (caller.current) {
      const target = caller.current
      caller.current = null
      if (target.isConnected && !target.disabled) target.focus()
      else heading.current?.focus()
    }
  },[selectionKey])
  if (denied) return <NoAccess/>

  function open(item:DocumentItem | undefined,button:HTMLButtonElement) {
    caller.current = button
    setNotice('')
    select({ entry:item,draft:item?.draft ?? initialDocument(),dirty:false })
  }
  function back() {
    if (!selected) return onBack()
    if (dirty) return setExit(true)
    if (stale) void load()
    else select(undefined)
  }
  function upload() { decide({ action:'upload' }) }
  function refreshAfterUpload(next:DocumentLibrary,mediaId:number,fileName:string) {
    const file = next.files.find(item => item.id === mediaId)
    const uploaded = '已上传本站私有文件 #' + mediaId + ' ' + fileName + '。'
    if (!selected) return setNotice(uploaded + '可在“登记用文件”中按编号查看。')
    const source = entry ?? previous
    const fresh = next.entries.find(row => row.id === source?.id)
    if ((source && (!fresh || source.revision !== fresh.revision)) ||
        (entry && (!fresh?.canEdit || fresh.state !== 'pending')) || !next.canCreate || !file) {
      setStale(true)
      return setNotice(uploaded + '登记状态有变化，未关联。')
    }
    const current = { ...selected,entry:entry && fresh,previous:previous && fresh }
    if (selected.draft.accessMode === 'description' || selected.draft.fileId !== null) {
      select(current)
      return setNotice(uploaded + (selected.draft.accessMode === 'description'
        ? '当前仅公开说明，未关联原件。' : '已保留原选择。如需更换，请在“本站登记用文件”中选择新文件。'))
    }
    select({ ...current,draft:{ ...selected.draft,fileId:mediaId },dirty:true })
    setNotice(uploaded + '已选入当前登记，尚未保存。')
  }
  const expiredNow = entry && expired(entry,now)
  const canApprove = entry && !entry.blockers.length && !expiredNow &&
    (entry.draft.accessMode === 'description' ? !entry.draft.fileId : !!entry.draft.fileId && !!entry.digest)
  const missingFile = library?.canCreate && draft?.fileId && !library.files.some(file => file.id === draft.fileId)
  const conflict = !!missingFile || draft?.accessMode === 'description' && !!draft.fileId
  return <section className={s.studio+' '+a.shell+' '+d.desk+' '+h.page} aria-label="资料与文件版本"
    onKeyDown={event=>{
      if (!selected || event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode===229 ||
        event.repeat || event.target instanceof Element && event.target.closest('dialog')) return
      if (event.key==='Escape' && !busy) { event.preventDefault();back() }
      else if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase()==='s') {
        event.preventDefault()
        if (editable && !locked && !conflict && (!entry || dirty)) form.current?.requestSubmit()
      }
    }}>
    <div className={d.inner}>
      {!selected ? <AssetHeader active="documents" {...{site,onBack,backLabel}} disabled={busy}>
        {library && <div className={h.tools}>
          {library.canUpload && <button type="button" disabled={locked} onClick={upload}><SymbolIcon name="upload"/>上传 PDF 原件</button>}
          {library.canCreate && <button type="button" disabled={locked} className={s.primary} data-primary
            onClick={e=>open(undefined,e.currentTarget)}><SymbolIcon name="add"/>新建资料</button>}
        </div>}
      </AssetHeader> : <header className={s.row}>
        <button type="button" onClick={back} disabled={busy}><SymbolIcon name="arrow_back"/>返回列表</button>
        <h1 ref={heading} className={d.deskTitle} tabIndex={-1}>{previous ? '上新版' : entry ? '资料详情' : '新建资料'}</h1>
      </header>}
      {busy && <Notice>正在读取本站资料…</Notice>}
      {library && !library.downloads && <Notice>本站下载暂未开放。可以维护登记，暂不能核准公开用途。</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}
      {error && <Notice tone="warning">{error}</Notice>}
      {stale && <Notice tone="warning">资料或处理结果有变化，已保留当前输入。请先核对，再重新读取。</Notice>}
      {(error || stale) && <div className={s.row}>
        <button type="button" disabled={busy} onClick={() => dirty ? setExit(true) : void load()}>重新读取</button>
      </div>}
      {library && <div hidden={!!selected}>
        <DocumentList library={library} now={now} open={open}/>
      </div>}
      {library && selected && draft && <MasterDetail>
        <section className={a.panel}>
          <div className={a.head}>
            <h2>{editable ? '资料登记' : '登记信息'}</h2>
            {entry && <small>#{entry.id} · 修订 {entry.revision} · {states[entry.state]}</small>}
          </div>
          <div className={a.body}>
            {previous && <Notice>从 #{previous.id} 新建独立版次。请重新选定适用对象、原件和许可，原版不会自动撤回。</Notice>}
            {editable ? <form ref={form} className={s.stack} onSubmit={event => {
              event.preventDefault()
              if (!locked && !conflict && (!entry || dirty)) decide({ action:'save',entry,previous,draft })
            }}>
              <DocumentFields value={draft} library={library} originalId={entry?.draft.fileId}
                disabled={locked} upload={upload} change={value => {
                  setNotice('')
                  select({ ...selected,draft:value,dirty:true })
                }}/>
              <div className={s.row}>
                <button type="submit" className={dirty || !entry ? s.primary : ''} disabled={locked || conflict || !!entry && !dirty}>保存登记</button>
                <button type="button" onClick={back} disabled={busy}>返回列表</button>
              </div>
            </form> : <DocumentSummary value={draft} library={library}/>}
          </div>
        </section>
        <section className={a.panel}>
          <div className={a.head}><h2>原件与许可</h2></div>
          <div className={a.body}>
            {entry && !dirty ? <>
              {expiredNow && <Notice tone="warning">许可已失效，此版原下载地址停用。</Notice>}
              {!locked && <OriginalReview entry={entry} path={path}/>}
              {!!entry.blockers.length && entry.state !== 'withdrawn' &&
                <ul>{entry.blockers.map((text,n) => <li key={n}>{text}</li>)}</ul>}
              <div className={s.row}>
                {entry.state === 'pending' && entry.canPublish && <button type="button" className={s.primary}
                  disabled={locked || !canApprove} onClick={() => decide({ action:'approve',entry })}>核对</button>}
                {entry.state !== 'pending' && library.canCreate && <button type="button" disabled={locked}
                  onClick={() => { setNotice(''); select({ previous:entry,draft:initialDocument(entry.draft),dirty:false }) }}>上新版</button>}
                {entry.canRestore && (entry.state === 'approved' || entry.state === 'withdrawn') &&
                  <button type="button" disabled={locked} onClick={() => decide({ action:'restore',entry })}>恢复为待核资料</button>}
                {entry.canWithdraw && entry.state === 'approved' && <button type="button" className={s.danger}
                  disabled={locked} onClick={() => decide({ action:'withdraw',entry })}>撤回此版</button>}
              </div>
            </> : <small>先登记编号、版次和所选语种的标题。原件和许可可稍后补齐，保存后核对。</small>}
            {(entry || previous) && <DocumentHistory entry={(entry ?? previous)!} library={library}/>}
          </div>
        </section>
      </MasterDetail>}
      {decision && library && <DocumentWrite {...props} name={site.name} path={path} library={library} decision={decision}
        close={uncertain => { decide(undefined); if (uncertain) setStale(true) }}
        done={(next,receipt) => {
          decide(undefined)
          setLibrary(next)
          if ('mediaId' in receipt) {
            refreshAfterUpload(next,receipt.mediaId,receipt.fileName)
          } else {
            const saved = next.entries.find(row => row.id === receipt.id)!
            select({ entry:saved,draft:saved.draft,dirty:false })
            if (decision.action !== 'upload') setNotice(result[decision.action] + ' · #' + saved.id + ' · 修订 ' + saved.revision)
          }
        }}/>}
      {exit && <Dialog title={exit===true?'返回资料列表':'放弃未保存的登记'} close={() => setExit(undefined)}>
        <p>将放弃尚未保存的登记内容。已上传的独立文件仍保留在本站。</p>
        <div className={s.row}>
          <button type="button" onClick={() => setExit(undefined)}>继续编辑</button>
          <button type="button" className={s.danger} onClick={() => {
            setExit(undefined)
            if (exit!==true) exit.go()
            else if (stale) void load()
            else select(undefined)
          }}>{exit===true?'放弃输入并返回':'放弃并离开'}</button>
        </div>
      </Dialog>}
    </div>
  </section>
}
