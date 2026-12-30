'use client'

import React, { useState } from 'react'
import type {
  DocumentCommand, DocumentDraft, DocumentItem, DocumentLibrary, DocumentReceipt,
} from '../../../lib/builder/document-contract'
import { fileCategories, fileLanguages, fileModes, validTargets } from '../../../lib/trust/document-policy'
import type { BuilderAccess, Issue } from './contracts'
import { DocumentSummary, OriginalReview } from './DocumentFields'
import { failure, isObject, isRevision, issuesOf, requestKey } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'

const nullableId = (id:unknown) => id === null || isRevision(id)
const strings = (list:unknown) => Array.isArray(list) && list.every(value => typeof value === 'string')
const flags = (...values:unknown[]) => values.every(value => typeof value === 'boolean')
const choice = (options:object,value:unknown) => typeof value === 'string' && Object.hasOwn(options,value)
export function readDocuments(value:unknown,siteId:string):value is DocumentLibrary {
  return isObject(value) && value.siteId === siteId && flags(value.canCreate,value.canUpload,value.downloads,value.bilingual) &&
    Array.isArray(value.files) && value.files.every(file => isObject(file) && isRevision(file.id) &&
      typeof file.name === 'string' && typeof file.size === 'number') &&
    Array.isArray(value.products) && value.products.every(row => isObject(row) && isRevision(row.id) &&
      typeof row.name === 'string' && Array.isArray(row.forms) && row.forms.every(form => isObject(form) &&
        typeof form.name === 'string' && typeof form.key === 'string')) &&
    Array.isArray(value.entries) && value.entries.every(row => {
      if (!isObject(row) || !isRevision(row.id) || !(isRevision(row.revision) || row.revision === 0 && row.state === 'legacy') ||
          !nullableId(row.previousId) || typeof row.state !== 'string' || !['legacy','pending','approved','withdrawn'].includes(row.state) ||
          !flags(row.canEdit,row.canPublish,row.canWithdraw,row.canRestore) ||
          !strings(row.links) || !strings(row.references) || !strings(row.blockers) ||
          !(row.digest === null || typeof row.digest === 'string')) return false
      const draft = row.draft
      return isObject(draft) && choice(fileCategories,draft.category) && choice(fileModes,draft.accessMode) &&
        choice(fileLanguages,draft.languageTag) && nullableId(draft.fileId) && validTargets(draft.applicability) &&
        strings([draft.title,draft.titleEn,draft.summary,draft.summaryEn,draft.sourceRef,draft.license,draft.docCode,draft.version]) &&
        [draft.issuedAt,draft.expiresAt,row.publishedAt,row.withdrawnAt].every(date => date === null || typeof date === 'string')
    })
}

export type Decision = { action:'upload' } | { action:'save'; draft:DocumentDraft; entry?:DocumentItem; previous?:DocumentItem } |
  { action:'approve'|'withdraw'|'restore'; entry:DocumentItem }
type Receipt = DocumentReceipt | { siteId:string; mediaId:number; fileName:string; description:string; size:number }
type Props = BuilderAccess & {
  decision:Decision; library:DocumentLibrary; name:string; path:string
  done:(library:DocumentLibrary,receipt:Receipt) => void
  close:(stale:boolean) => void
}
const actions = { save:'保存登记',approve:'核对并核准',withdraw:'撤回此版',restore:'恢复为待核资料',upload:'上传 PDF 原件' }

function prepare(decision:Decision,file:File | undefined,alt:string,reason:string):FormData | DocumentCommand {
  const requestId = requestKey()
  if (decision.action === 'upload') {
    const body = new FormData()
    body.set('requestId',requestId)
    body.set('file',file!)
    body.set('alt',alt.trim())
    return body
  }
  if (decision.action === 'save') {
    const { entry,previous,draft } = decision
    return {
      action:'save',requestId,id:entry?.id ?? null,revision:entry?.revision ?? previous?.revision ?? 0,
      previousId:entry?.previousId ?? previous?.id ?? null,
      draft:{ ...draft,...(draft.languageTag === 'zh' && { titleEn:'',summaryEn:'' }),
        ...(draft.languageTag === 'en' && { title:'',summary:'' }) },
    }
  }
  const { action } = decision
  const base = { requestId,id:decision.entry.id,revision:decision.entry.revision }
  if (action === 'approve') return { ...base,action,digest:decision.entry.digest,confirmed:true }
  if (action === 'withdraw') return { ...base,action,reason:reason.trim() }
  return { ...base,action }
}

function receiptOf(body:unknown,siteId:string,write:FormData | DocumentCommand):Receipt | undefined {
  if (!isObject(body) || body.siteId !== siteId) return
  if (write instanceof FormData) {
    const file = write.get('file'), description = write.get('alt')
    if (!isRevision(body.mediaId) || !file || typeof file === 'string' || typeof description !== 'string') return
    // The library stores the description, not the local filename. Keep the
    // latter only on this receipt, including when retrying the result read.
    return {siteId,mediaId:body.mediaId,fileName:file.name,description,size:file.size}
  }
  if (!isRevision(body.id) || !isRevision(body.revision)) return
  if (write.action === 'restore' || write.id === null) {
    if (body.revision !== 1 || body.id === write.id || write.action === 'save' && body.id === write.previousId) return
  } else if (body.id !== write.id || body.revision !== write.revision + 1) return
  return { siteId,id:body.id,revision:body.revision }
}

function matches(library:DocumentLibrary,receipt:Receipt,decision:Decision,before:DocumentLibrary) {
  if ('mediaId' in receipt) {
    if (before.files.some(item => item.id === receipt.mediaId)) return false
    const files = library.files.filter(item => item.id === receipt.mediaId)
    return files.length === 1 && files[0].size === receipt.size && files[0].name === receipt.description
  }
  const saved = library.entries.find(item => item.id === receipt.id)
  if (!saved || saved.revision !== receipt.revision) return false
  if (decision.action === 'approve') return saved.state === 'approved' && saved.digest === decision.entry.digest
  if (decision.action === 'withdraw') return saved.state === 'withdrawn' && !!saved.withdrawnAt
  if (decision.action === 'restore') return saved.state === 'pending' && saved.previousId === decision.entry.id &&
    !saved.draft.fileId && !saved.digest && !saved.draft.license && saved.draft.accessMode === 'internal'
  return decision.action === 'save' && saved.state === 'pending' && saved.draft.fileId === decision.draft.fileId &&
    saved.previousId === (decision.entry?.previousId ?? decision.previous?.id ?? null)
}

export function DocumentWrite(props:Props) {
  const { decision,library,path,name,done,close } = props
  const { action } = decision
  const { run,busy,denied } = useOperation(props)
  const [file,setFile] = useState<File>()
  const [alt,setAlt] = useState('')
  const [reason,setReason] = useState('')
  const [pending,setPending] = useState<FormData | DocumentCommand>()
  const [receipt,setReceipt] = useState<Receipt>()
  const [stale,setStale] = useState(false)
  const [exit,setExit] = useState(false)
  const [message,setMessage] = useState('')
  const [issues,setIssues] = useState<Issue[]>([])
  const locked = busy || !!pending || stale
  const dirty = !!(pending || file || alt || reason)
  useLeaveWarning(!denied && dirty)
  if (denied) return <NoAccess/>
  const validFile = file && file.type === 'application/pdf' && /\.pdf$/i.test(file.name) && file.size >= 5 && file.size <= 32 * 1024 * 1024
  const valid = action === 'upload' ? validFile && alt.trim() : action === 'withdraw' ? reason.trim() : true
  function cancel() { if (dirty) setExit(true); else close(stale) }

  async function send() {
    if (busy || stale || (!pending && !valid)) return
    const body = pending ?? prepare(decision,file,alt,reason)
    setMessage(''); setIssues([]); setPending(body)
    let saved = receipt
    if (!saved) {
      const upload = body instanceof FormData
      const reply = await run({ method:'POST',path:upload ? path + '/upload' : path,body },true,upload ? 180000 : 20000)
      if (!reply) return
      if (reply.status === 200) saved = receiptOf(reply.body,library.siteId,body)
      if (!saved) {
        if (reply.status >= 400 && reply.status < 500 && ![408,429].includes(reply.status)) {
          setPending(undefined)
          if (reply.status === 404 || reply.status === 409) setStale(true)
        }
        setIssues(issuesOf(reply.body) ?? [])
        setMessage(reply.status === 413 ? '文件超出大小限制，请重新选择。' : failure(reply.status ? reply : undefined))
        return
      }
      setReceipt(saved)
    }
    // A known receipt can only trigger a fresh read. Never replay the write after it.
    const reply = await run({ method:'GET',path },false,20000)
    if (!reply) return
    if (reply.status !== 200 || !readDocuments(reply.body,library.siteId)) {
      setMessage('已收到回执，尚未读到最新资料。请重新读取结果。')
      return
    }
    if (!matches(reply.body,saved,decision,library)) {
      setStale(true)
      setMessage('回执与本站最新资料不一致，请返回并重新读取后核对。')
      return
    }
    done(reply.body,saved)
  }

  return <Dialog title={actions[action]} busy={busy} close={cancel}>
    <strong>{name}</strong>
    {action === 'upload' ? <>
      <label>本站私有 PDF（不超过 32 MiB）<input type="file" accept=".pdf,application/pdf" disabled={locked}
        onChange={e => setFile(e.target.files?.[0])}/></label>
      {file && !validFile && <Notice tone="warning">请重新选择 32 MiB 以内的 PDF 文件。</Notice>}
      <label>原件说明<input required maxLength={160} disabled={locked} value={alt} onChange={e => setAlt(e.target.value)}/></label>
      <small>上传只增加本站登记用文件。原件用途和下载许可在资料中单独核准。</small>
    </> : <>
      <DocumentSummary library={library} value={action === 'save' ? decision.draft : decision.entry.draft}/>
      {action === 'approve' && <>
        <OriginalReview entry={decision.entry} path={path}/>
        <p>请核对本版内容、原件、语种、适用对象及许可范围。核准后按所选用途生效。</p>
      </>}
      {action === 'withdraw' && <>
        <p>撤下此版说明并停用其原下载地址。独立登记的其他版次和原件不受影响。</p>
        <label>撤回原因<input required maxLength={300} value={reason} disabled={locked} onChange={e => setReason(e.target.value)}/></label>
      </>}
      {action === 'restore' && <p>从这份历史记录新建待核登记。须重新选择原件并填写许可，旧链保持原状态。</p>}
      {action === 'save' && <p>保存为待核资料。已核准版次和原下载地址保持原状态。</p>}
    </>}
    {message && <Notice tone="warning">{message}</Notice>}
    {receipt && message && <small>{'mediaId' in receipt ? '文件 #' + receipt.mediaId :
      '登记 #' + receipt.id + ' · 修订 ' + receipt.revision}</small>}
    <IssueList issues={issues}/>
    <div className={s.row}>
      <button type="button" onClick={cancel} disabled={busy}>返回</button>
      {!stale && <button type="button" className={action === 'withdraw' ? s.danger : s.primary}
        disabled={busy || !pending && !valid} onClick={() => void send()}>
        {busy ? '正在处理…' : receipt ? '重新读取结果' : pending ? '原请求重试' : actions[action]}
      </button>}
    </div>
    {exit && <Dialog title="关闭当前窗口" close={() => setExit(false)}>
      <p>{pending ? '操作可能已经生效。关闭后请重新读取，核对处理结果。' : '将放弃本窗口尚未提交的输入。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => setExit(false)}>继续核对</button>
        <button type="button" className={s.danger} onClick={() => close(stale || !!pending)}>确认关闭</button>
      </div>
    </Dialog>}
  </Dialog>
}
