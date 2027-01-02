import React, { useRef, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { StatusBadge } from '../ui/StatusBadge'
import type { TechnicalMethod, TechnicalSheet } from '../../../lib/site/materials/technical-contract'
import { preflightTechnicalImport, technicalHeader, technicalTemplate } from '../../../lib/site/materials/technical-import'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'
import t from './technical.module.css'

export function TechnicalImport({sheet,methods,apply,close}:{
  sheet:TechnicalSheet; methods:TechnicalMethod[]; apply:(next:TechnicalSheet)=>void; close:()=>void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [text,setText] = useState('')
  const [report,setReport] = useState<ReturnType<typeof preflightTechnicalImport>>()
  const [reading,setReading] = useState(false)
  const [error,setError] = useState('')
  function replace(value:string) {
    setText(value)
    setReport(undefined)
    setError('')
  }
  async function load(file:File) {
    setReading(true)
    setReport(undefined)
    setError('')
    try {
      if (file.size > 2 * 1024 * 1024) {
        setError('文件超过 2 MiB，请分批导入。')
        return
      }
      replace(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()))
    } catch {
      setError('无法读取此文件，请使用 UTF-8 编码的制表符文本。')
    } finally { setReading(false) }
  }
  const candidate = report && !report.issues.length ? report.sheet : undefined
  return <Dialog title="TSV 导入预检 · 核对差异" size="end" close={close} busy={reading} cycleFocus>
    <fieldset className={t.importFields} disabled={reading}>
      <div className={s.row}>
        <button type="button" onClick={() => {
          const template = technicalTemplate(sheet,methods)
          if (template === technicalHeader) {
            setReport(undefined)
            setError('本表暂不能生成导入内容，请先核对原值和方法。')
          } else replace(template)
        }}><SymbolIcon name="content_copy"/>带入本表模板</button>
        <button type="button" onClick={() => picker.current?.click()}><SymbolIcon name="upload"/>选择 UTF-8 文件</button>
        <input type="file" ref={picker} hidden aria-label="选择 UTF-8 制表符文本" accept=".tsv,.txt,text/tab-separated-values,text/plain"
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void load(file)
          }}/>
      </div>
      <label>TSV 文本预览（{sheet.title.zh} · {sheet.version}）
        <textarea rows={7} value={text} wrap="off" spellCheck={false} placeholder={technicalHeader}
          onChange={event => replace(event.target.value)}/>
      </label>
      <small>可直接粘贴表格内容或上传不超过 2 MiB 的文件。保留首行和标识，删除无需更新的行。</small>
      <button type="button" disabled={!text || !!error}
        onClick={() => setReport(preflightTechnicalImport(sheet,text,methods))}>预检并核对差异</button>
    </fieldset>
    {error && <Notice tone="warning">{error} 当前表未改动。</Notice>}
    {report && (report.issues.length ? <Notice tone="danger">未导入，当前表未改动。
      <ul>{report.issues.map((reason,i) => <li key={i}>{reason}</li>)}</ul>
    </Notice> : report.changes.length ? <>
      <div role="status" className={t.passed}>
        <StatusBadge tone="verified"><SymbolIcon name="verified_user"/>预检通过 · 将更新 {report.changes.length} 格（当前草稿尚未改动）</StatusBadge>
      </div>
      <section className={t.changes}>
        <h3>核对差异列表</h3>
        <ol>{report.changes.map((change,i) => <li key={i}>{change}</li>)}</ol>
      </section>
    </> : <Notice>与当前表一致，无需导入。</Notice>)}
    <footer className={t.importActions}>
      <button type="button" disabled={reading} onClick={close}>取消导入</button>
      <button type="button" className={s.primary} disabled={reading || !candidate || !report?.changes.length}
        onClick={() => candidate && apply(candidate)}>仅应用到当前编辑</button>
    </footer>
  </Dialog>
}
