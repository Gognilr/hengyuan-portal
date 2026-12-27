import React, { useState } from 'react'
import type { TechnicalMethod, TechnicalSheet } from '../../../lib/site/materials/technical-contract'
import { preflightTechnicalImport, technicalHeader, technicalTemplate } from '../../../lib/site/materials/technical-import'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'

export function TechnicalImport({sheet,methods,apply,close}:{
  sheet:TechnicalSheet; methods:TechnicalMethod[]; apply:(next:TechnicalSheet)=>void; close:()=>void
}) {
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
  return <Dialog title={'导入预检 · '+sheet.title.zh} size="wide" close={close} busy={reading}>
    <p>表版本 {sheet.version || '未填写'}。带入本表后可删去无需更新的行，保留首行和标识。空值请写明空缺原因，零值填 0。</p>
    <fieldset className={s.stack} disabled={reading}>
      <div className={s.row}>
        <button type="button" onClick={() => {
          const template = technicalTemplate(sheet,methods)
          if (template === technicalHeader) {
            setReport(undefined)
            setError('本表暂不能生成导入内容，请先核对原值和方法。')
          } else replace(template)
        }}>带入本表</button>
        <label>选择 UTF-8 制表符文本（不超过 2 MiB）
          <input type="file" accept=".tsv,.txt,text/tab-separated-values,text/plain" onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void load(file)
          }}/>
        </label>
      </div>
      <label>或粘贴表格内容
        <textarea rows={8} value={text} wrap="off" spellCheck={false} placeholder={technicalHeader}
          onChange={event => replace(event.target.value)}/>
      </label>
      <button type="button" disabled={!text || !!error} onClick={() => setReport(preflightTechnicalImport(sheet,text,methods))}>预检并核对差异</button>
    </fieldset>
    {error && <Notice tone="warning">{error} 当前表未改动。</Notice>}
    {report && (report.issues.length ? <Notice tone="danger">未导入，当前表未改动。
      <ul>{report.issues.map((reason,i) => <li key={i}>{reason}</li>)}</ul>
    </Notice> : report.changes.length ? <>
      <h3>将更改 {report.changes.length} 格</h3>
      <ul>{report.changes.map((change,i) => <li key={i}>{change}</li>)}</ul>
    </> : <Notice>与当前表一致，无需导入。</Notice>)}
    <div className={s.row}>
      <button type="button" disabled={reading} onClick={close}>取消导入</button>
      {candidate && !!report?.changes.length && <button type="button" className={s.primary} onClick={() => apply(candidate)}>
        仅应用到当前编辑
      </button>}
    </div>
  </Dialog>
}
