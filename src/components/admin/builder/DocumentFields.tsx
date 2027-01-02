'use client'

import React from 'react'
import { SymbolIcon } from '../AdminBrand'
import type { DocumentDraft, DocumentItem, DocumentLibrary } from '../../../lib/builder/document-contract'
import { fileCategories, fileLanguages, fileModes, type Applicability } from '../../../lib/trust/document-policy'
import { ChannelDate } from './ChannelFields'
import { Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import i from './image-library.module.css'
import d from './documents.module.css'

export function initialDocument(previous?:DocumentDraft):DocumentDraft {
  return {
    docCode:previous?.docCode ?? '', category:previous?.category ?? 'tds', languageTag:previous?.languageTag ?? 'zh',
    title:previous?.title ?? '', titleEn:previous?.titleEn ?? '', summary:previous?.summary ?? '', summaryEn:previous?.summaryEn ?? '',
    version:'', sourceRef:'', license:'', accessMode:'internal', issuedAt:null, expiresAt:null, fileId:null, applicability:[],
  }
}

export const sizeLabel = (bytes:number) => bytes < 1024 * 1024 ? Math.ceil(bytes / 1024) + ' KiB' :
  (bytes / (1024 * 1024)).toFixed(2) + ' MiB'
const time = (value:string) => new Date(value).toLocaleString('zh-CN')
const needsTarget = (value:DocumentDraft) => ['tds','msds','batch'].includes(value.category)
const targetKey = ({ productId,formKey }:Applicability) => productId + '/' + (formKey ?? '')
export function targetNames(value:DocumentDraft,library:DocumentLibrary) {
  return value.applicability.map(({ productId,formKey }) => {
    const product = library.products.find(row => row.id === productId)
    const form = product?.forms.find(row => row.key === formKey)
    const name = product?.name || '产品 #' + productId
    if (formKey !== null) return name + ' · ' + (form?.name ?? formKey + '（形态待核对）')
    return product ? product.forms.length || product.hasForms ? name + '（仅原产品）' : name : name + '（适用范围待核对）'
  })
}

function Targets({ value,library,change }: {
  value:DocumentDraft; library:DocumentLibrary; change:(targets:Applicability[]) => void
}) {
  const targets = library.products.flatMap<Applicability & { label:string }>(product => product.forms.length ?
    product.forms.map(form => ({ productId:product.id,formKey:form.key,label:product.name + ' · ' + form.name +
      ' · #' + product.id + '/' + form.key })) : product.hasForms ? [] :
    [{ productId:product.id,formKey:null,label:product.name + ' · #' + product.id }])
  const selected = new Set(value.applicability.map(targetKey))
  const labels = targetNames(value,library)
  // A removed product or form remains explicit until the editor removes it.
  value.applicability.forEach((target,index) => {
    if (!targets.some(item => targetKey(item) === targetKey(target))) targets.push({ ...target,label:labels[index] })
  })
  return <fieldset className={a.full}>
    <legend>适用对象 · 已选 {selected.size} / 40</legend>
    <small>{needsTarget(value) ? '核准前至少选一项。' : '不选时为本站通用资料。'}有多种形态的产品，逐项勾选适用形态。</small>
    {!targets.length && <small>本站暂无可选产品。</small>}
    <div className={d.targets}>
      {targets.map(({ productId,formKey,label }) => {
        const key = targetKey({ productId,formKey })
        return <label key={key} className={s.check}>
          <input type="checkbox" checked={selected.has(key)} disabled={!selected.has(key) && selected.size >= 40}
            onChange={e => change(e.target.checked ? [...value.applicability,{ productId,formKey }] :
              value.applicability.filter(target => targetKey(target) !== key))}/>{label}
        </label>
      })}
    </div>
  </fieldset>
}

export function DocumentFields({ value,library,change,upload,disabled,originalId }: {
  value:DocumentDraft; library:DocumentLibrary; change:(draft:DocumentDraft) => void; upload:() => void
  disabled:boolean; originalId?:number | null
}) {
  function patch(fields:Partial<DocumentDraft>) { change({ ...value,...fields }) }
  const missing = library.canCreate && value.fileId !== null && !library.files.some(file => file.id === value.fileId)
  return <fieldset className={a.fields} disabled={disabled}>
    <label>资料类别<select value={value.category} onChange={e => {
      const category = e.target.value as DocumentDraft['category']
      patch({ category,accessMode:category === 'batch' ? 'internal' : value.accessMode })
    }}>
      {Object.entries(fileCategories).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
    </select></label>
    <label>资料语种<select value={value.languageTag} onChange={e => patch({ languageTag:e.target.value as DocumentDraft['languageTag'] })}>
      {Object.entries(fileLanguages).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
    </select></label>
    <label>资料编号<input required maxLength={100} value={value.docCode} onChange={e => patch({ docCode:e.target.value })}/></label>
    <label>版次<input required maxLength={80} value={value.version} onChange={e => patch({ version:e.target.value })}/></label>
    {(['zh','en'] as const).map(locale => {
      if (value.languageTag !== 'zh-en' && value.languageTag !== locale) return null
      const title = locale === 'zh' ? 'title' : 'titleEn'
      const summary = locale === 'zh' ? 'summary' : 'summaryEn'
      const language = locale === 'zh' ? '中文' : '英文'
      return <div key={locale} className={a.full + ' ' + d.group}>
        <label>{language}标题<input lang={locale} required maxLength={160} value={value[title]}
          onChange={e => patch({ [title]:e.target.value })}/></label>
        <label>{language}摘要<textarea lang={locale} maxLength={2000} value={value[summary]}
          onChange={e => patch({ [summary]:e.target.value })}/></label>
      </div>
    })}
    {value.languageTag !== 'zh-en' && <small className={a.full}>单语登记只保存所选语言的标题和摘要。独立语种的原件请分别登记。</small>}
    {!library.bilingual && value.languageTag !== 'zh' && <small className={a.full}>本站暂未启用英文展示。</small>}
    <Targets value={value} library={library} change={applicability => patch({ applicability })}/>
    <label className={a.full}>原件用途<select value={value.accessMode}
      onChange={e => patch({ accessMode:e.target.value as DocumentDraft['accessMode'] })}>
      {Object.entries(fileModes).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
    </select></label>
    <div className={a.full + ' ' + d.group}>
      <label>本站登记用文件<select value={value.fileId ?? ''} onChange={e => patch({ fileId:Number(e.target.value) || null })}>
        <option value="">暂不关联原件</option>
        {missing && <option disabled value={value.fileId!}>原件 #{value.fileId} 已不可选</option>}
        {library.canCreate ? library.files.map(file => <option key={file.id} value={file.id}>
          #{file.id}　{file.name} · {sizeLabel(file.size)}</option>) :
          originalId && <option value={originalId}>已关联的原件 #{originalId}</option>}
      </select></label>
      <div className={s.row}>
        {library.canUpload && library.canCreate && <button type="button" onClick={upload}><SymbolIcon name="upload"/>上传 PDF 原件</button>}
        <small>{!library.canCreate ? '当前授权仅可保留或解除已有原件关联。' :
          value.accessMode === 'description' ? '只公开说明，上传的文件不会关联到本登记。' :
          !library.canUpload ? '请从本站登记用文件中选择原件。' :
          value.fileId !== null ? '上传新文件将保留当前选择，如需更换请手动选择。' : '上传后自动选入当前登记，仍需保存。'}
          只有单独核准的公开原件可供下载。</small>
      </div>
      {missing && <Notice tone="warning">请重新选择本站文件，或取消关联后再登记。</Notice>}
      {value.accessMode === 'description' && value.fileId && <Notice tone="warning">只公开说明时，请先取消原件关联。</Notice>}
    </div>
    <label>来源或签发依据<input maxLength={300} value={value.sourceRef} onChange={e => patch({ sourceRef:e.target.value })}/></label>
    <label>许可及适用依据<input maxLength={300} value={value.license} onChange={e => patch({ license:e.target.value })}/></label>
    <ChannelDate label="签发时间" value={value.issuedAt ?? ''} change={issuedAt => patch({ issuedAt:issuedAt || null })}/>
    <ChannelDate label="许可失效时间（可留空）" value={value.expiresAt ?? ''} change={expiresAt => patch({ expiresAt:expiresAt || null })}/>
    <small className={a.full}>按当前设备时区填写。许可失效后，此版原下载地址停用。</small>
  </fieldset>
}

export function DocumentSummary({ value,library }: { value:DocumentDraft; library:DocumentLibrary }) {
  const file = library.files.find(row => row.id === value.fileId)
  return <div className={d.group}>
    <strong>{value.docCode} · {value.version || '待填版次'} · {fileLanguages[value.languageTag]}</strong>
    {value.languageTag !== 'en' && <div><h3>{value.title}</h3><p>{value.summary || '中文摘要待补'}</p></div>}
    {value.languageTag !== 'zh' && <div lang="en"><h3>{value.titleEn}</h3><p>{value.summaryEn || '英文摘要待补'}</p></div>}
    <dl className={d.facts}>
      <dt>资料类别</dt><dd>{fileCategories[value.category]}</dd>
      <dt>适用对象</dt><dd>{targetNames(value,library).join('、') || (needsTarget(value) ? '待指定' : '本站通用')}</dd>
      <dt>原件用途</dt><dd>{fileModes[value.accessMode]}</dd>
      <dt>登记原件</dt><dd>{file ? '#' + file.id + '　' + file.name + ' · ' + sizeLabel(file.size) :
        value.fileId ? '原件 #' + value.fileId : '未关联'}</dd>
      <dt>来源</dt><dd>{value.sourceRef || '待补'}</dd>
      <dt>许可</dt><dd>{value.license || '待补'}</dd>
      <dt>签发时间</dt><dd>{value.issuedAt ? time(value.issuedAt) : '待补'}</dd>
      <dt>失效时间</dt><dd>{value.expiresAt ? time(value.expiresAt) : '未设置'}</dd>
    </dl>
  </div>
}

export function OriginalReview({ entry,path }: { entry:DocumentItem; path:string }) {
  if (!entry.canPublish || entry.state !== 'pending' || !entry.draft.fileId || !entry.digest) return null
  return <div>
    <a href={path + '/' + entry.id + '/original?revision=' + entry.revision} download referrerPolicy="no-referrer">
      <SymbolIcon name="description"/>查看待核原件
    </a>
    <small>SHA-256　{entry.digest}</small>
  </div>
}

export function DocumentHistory({ entry,library }: { entry:DocumentItem; library:DocumentLibrary }) {
  const history:DocumentItem[] = []
  const seen = new Set<number>()
  let current:DocumentItem | undefined = entry
  while (current && !seen.has(current.id)) {
    history.push(current)
    seen.add(current.id)
    const previousId:number | null = current.previousId
    current = library.entries.find(row => row.id === previousId)
  }
  return <>
    <div className={i.uses}>
      <h3>引用位置　<span className={i.count}>{entry.references.length}</span></h3>
      {entry.references.length ? entry.references.map((text,index) => <div key={index} className={d.reference}>{text}</div>) :
        <small>当前权限内未见页面引用</small>}
    </div>
    <div className={i.end}>
      <h3>版次与旧链</h3>
      <small>保留地址供查找。撤回或失效后，旧链不转向新版。</small>
      {history.map((row,index) => <details key={row.id} open={index === 0}>
        <summary>#{row.id}　{row.draft.version || '未标版次'} · {fileLanguages[row.draft.languageTag]}</summary>
        <small>{row.draft.docCode} · {targetNames(row.draft,library).join('、') || fileCategories[row.draft.category]}</small>
        {row.publishedAt && <small>核准　{time(row.publishedAt)}</small>}
        {row.withdrawnAt && <small>撤回　{time(row.withdrawnAt)}</small>}
        {row.draft.expiresAt && <small>失效　{time(row.draft.expiresAt)}</small>}
        {row.links.length ? row.links.map((link,n) => <code className={d.reference} key={n}>{link}</code>) : <small>无原件下载地址</small>}
      </details>)}
    </div>
  </>
}
