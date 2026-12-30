'use client'

import React, { useState } from 'react'
import { FileText, Files, Folder, Languages, Search } from 'lucide-react'
import type { DocumentItem, DocumentLibrary } from '../../../lib/builder/document-contract'
import { fileCategories, fileLanguages, fileModes } from '../../../lib/trust/document-policy'
import { sizeLabel, targetNames } from './DocumentFields'
import s from './studio.module.css'
import a from './management.module.css'
import c from './certificate.module.css'
import d from './documents.module.css'

export const states = { pending:'待核准', approved:'已核准', withdrawn:'已撤回', legacy:'历史登记' }
export function expired(entry:DocumentItem,now:number) {
  return !!entry.draft.expiresAt && Date.parse(entry.draft.expiresAt) <= now
}

export function DocumentList({ library,now,open }: {
  library:DocumentLibrary; now:number; open:(item:DocumentItem,button:HTMLButtonElement) => void
}) {
  const [category,setCategory] = useState(!library.canCreate && !library.entries.length && library.canUpload ? 'files' : '')
  const [query,setQuery] = useState('')
  const [language,setLanguage] = useState('')
  const [state,setState] = useState('')
  const [fileQuery,setFileQuery] = useState('')
  const files = category === 'files'
  const options:string[][] = !library.canCreate && !library.entries.length && library.canUpload ? [] :
    [['','全部资料'],...Object.entries(fileCategories)]
  if (library.canUpload || library.files.length) options.push(['files','登记用文件'])
  const term = query.trim().toLowerCase().replace(/^https?:\/\/[^/]+\//,'/')
  const rows = library.entries.filter(row => {
    const draft = row.draft
    return (!category || draft.category === category) && (!language || draft.languageTag === language) &&
      (!state || (state === 'expired' ? expired(row,now) : row.state === state)) &&
      (!term || [draft.title,draft.titleEn,draft.docCode,draft.version,...targetNames(draft,library),...row.links]
        .some(text => text.toLowerCase().includes(term)))
  })
  const matches = library.files.filter(file => ('#' + file.id + ' ' + file.name).toLowerCase().includes(fileQuery.trim().toLowerCase()))
  return <div className={c.layout}>
    <section className={a.panel}>
      <div className={a.body}>
        <h2>资料分类</h2>
        <div className={c.nav}>
          {options.map(([key,title]) => <button key={key} type="button" aria-pressed={category === key}
            onClick={() => setCategory(key)}>{key === 'files' ? <Folder size={18}/> : <Files size={18}/>}{title}</button>)}
        </div>
        <select className={c.select} aria-label="资料分类" value={category} onChange={e => setCategory(e.target.value)}>
          {options.map(([key,title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </div>
    </section>
    <section className={a.panel}>
      <div className={a.head}>
        <div className={c.search}><Search size={16} aria-hidden/>
          <input type="search" aria-label={files ? '搜索登记用文件' : '搜索资料或旧链'}
            placeholder={files ? '搜索原件说明或编号' : '搜索标题、编号、版次或旧链'}
            value={files ? fileQuery : query} onChange={e => (files ? setFileQuery : setQuery)(e.target.value)}/>
        </div>
        {!files && <div className={s.row}>
          <select aria-label="资料语种" value={language} onChange={e => setLanguage(e.target.value)}>
            <option value="">全部语种</option><option value="zh">中文</option><option value="en">英文</option>
            <option value="zh-en">中英共用</option>
          </select>
          <select aria-label="登记状态" value={state} onChange={e => setState(e.target.value)}>
            <option value="">全部状态</option>
            {Object.entries(states).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
            <option value="expired">许可已失效</option>
          </select>
        </div>}
      </div>
      {files ? matches.map(file => <div className={d.file} key={file.id}>
        <FileText size={20}/><div><strong>{file.name}</strong><small>#{file.id} · 本站私有 PDF</small></div>
        <span>{sizeLabel(file.size)}</span>
      </div>) : <>
        <div className={c.labels}><span>标题与版次</span><span>语言</span><span>状态</span><span>操作</span></div>
        {rows.map(row => {
          const value = row.draft
          const missing = value.languageTag !== 'zh' && (!value.titleEn.trim() || !value.summaryEn.trim())
          const editable = row.state === 'pending' && row.canEdit
          return <div className={c.item} key={row.id}>
            <div className={c.identity}>
              <span><Files size={24}/></span>
              <div><strong>{value.title || value.titleEn || value.docCode}</strong>
                <small>{value.docCode} · {value.version || '未标版次'} · {fileModes[value.accessMode]}</small>
              </div>
            </div>
            {missing ? <span className={c.warning}><Languages size={15}/>英文待补</span> :
              <span>{value.languageTag === 'zh-en' ? '中 / 英' : fileLanguages[value.languageTag]}</span>}
            <div className={c.status}>
              <span data-warning={row.state === 'pending'}>{states[row.state]}</span>
              {expired(row,now) && <span data-warning>许可已失效</span>}
            </div>
            <button type="button" className={s.action} onClick={e => open(row,e.currentTarget)}>
              {editable && missing ? '补齐翻译' : row.canPublish && row.state === 'pending' ? '核对' : editable ? '编辑' : '查看'}
            </button>
          </div>
        })}
      </>}
      {!(files ? matches : rows).length && <div className={a.body} role="status">
        {files ? '没有符合条件的登记用文件。' : library.entries.length ? '没有符合筛选条件的资料。' : '本站暂无可查看的资料。'}
      </div>}
      <div className={a.head}><small>{files ? '上传后保持私有，登记与核准分别办理。' : '独立登记的原件按版次和语种分别维护。'}</small>
        <small>共 {files ? matches.length : rows.length} 条</small></div>
    </section>
  </div>
}
