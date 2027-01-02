'use client'

import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type { DocumentItem, DocumentLibrary } from '../../../lib/builder/document-contract'
import { fileCategories, fileLanguages, fileModes } from '../../../lib/trust/document-policy'
import { DataTable } from '../ui/DataTable'
import { FilterBar } from '../ui/FilterBar'
import { StatusBadge } from '../ui/StatusBadge'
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
            onClick={() => setCategory(key)}>{key === 'files' ? <SymbolIcon name="folder"/> : <SymbolIcon name="file_copy"/>}{title}</button>)}
        </div>
        <select className={c.select} aria-label="资料分类" value={category} onChange={e => setCategory(e.target.value)}>
          {options.map(([key,title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </div>
    </section>
    <section className={a.panel}>
      <FilterBar label="筛选资料与文件">
        <div className={c.search+' '+d.search}><SymbolIcon name="search"/>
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
      </FilterBar>
      {files ? matches.map(file => <div className={d.file} key={file.id}>
        <SymbolIcon name="description"/><div><strong>{file.name}</strong><small>#{file.id} · 本站私有 PDF</small></div>
        <span>{sizeLabel(file.size)}</span>
      </div>) : <div className={d.table}>
        <DataTable label="资料与 PDF" columns={['标题与版次','语言','状态','操作']}
          empty={rows.length ? undefined : library.entries.length ? '没有符合筛选条件的资料。' : '本站暂无可查看的资料。'}>
        {rows.map(row => {
          const value = row.draft
          const missing = value.languageTag !== 'zh' && (!value.titleEn.trim() || !value.summaryEn.trim())
          const editable = row.state === 'pending' && row.canEdit
          return <tr key={row.id}>
            <td><div className={c.identity}>
              <span><SymbolIcon name="file_copy"/></span>
              <div><strong>{value.title || value.titleEn || value.docCode}</strong>
                <small>{value.docCode} · {value.version || '未标版次'} · {fileModes[value.accessMode]}</small>
              </div>
            </div></td>
            <td>{missing ? <span className={c.warning}><SymbolIcon name="translate"/>英文待补</span> :
              <span>{value.languageTag === 'zh-en' ? '中 / 英' : fileLanguages[value.languageTag]}</span>}</td>
            <td><StatusBadge tone={row.state==='pending' ? 'warning' : row.state==='approved' && !expired(row,now) ? 'verified' : 'neutral'}>
              {states[row.state]}
            </StatusBadge>
              {expired(row,now) && <StatusBadge tone="warning">许可已失效</StatusBadge>}
            </td>
            <td><button type="button" className={s.action} onClick={e => open(row,e.currentTarget)}>
              {editable && missing ? '补齐翻译' : row.canPublish && row.state === 'pending' ? '核对' : editable ? '编辑' : '查看'}
            </button></td>
          </tr>
        })}
        </DataTable>
      </div>}
      {files && !matches.length && <div className={a.body} role="status">没有符合条件的登记用文件。</div>}
      <div className={a.head}><small>{files ? '上传后保持私有，登记与核准分别办理。' : '独立登记的原件按版次和语种分别维护。'}</small>
        <small>共 {files ? matches.length : rows.length} 条</small></div>
    </section>
  </div>
}
