import React from 'react'
import type { Locale, PortalComparison } from '../../lib/design/public-model'
import type { OriginalValues } from '../../lib/site/materials/grade-matrix'
import { isPublicPath } from './links'

/** Span the selected grades so a historical position can never appear
 * directly under a guessed code. Raw values are never used for differences. */
export function OriginalCells({ original, lang }: { original: OriginalValues; lang: Locale }) {
  const en = lang === 'en'
  const pending = original.reason === 'LEGACY_PROOF_REQUIRED' || original.reason === 'LEGACY_PROOF_MISMATCH'
  const missing = en ? 'Not provided' : '未提供'
  return <>
    <small>{pending ? (en ? 'Original order, column mapping pending review' : '原列序，编码对应关系待核实')
      : (en ? 'Original values pending review' : '原值待核实')}</small>
    {original.values.length ? original.values.map((cell, i) => <div key={i}>
      <bdi>{cell.gradeCode ?? (en ? 'Column ' + (i + 1) : '原第 ' + (i + 1) + ' 列')}</bdi>
      {' · '}{cell.value ?? missing}
    </div>) : <div>{missing}</div>}
  </>
}

export function Comparison({ model, lang }: { model: PortalComparison; lang: Locale }) {
  const en = lang === 'en'
  const missing = en ? 'Not provided' : '未提供'
  const columns = model.columns.filter((col, i, all) =>
    col.code.trim() && all.findIndex(c => c.code === col.code) === i).slice(0, 2)
  const rows = columns.length ? model.rows : model.rows.filter(row => row.original)
  if (!rows.length) return null
  return <div className="hyb-wrap hyp-spec">
    <table data-comparison={columns.length}>
      <caption>{model.caption}</caption>
      <thead><tr>
        <th scope="col">{en ? 'Indicator' : '指标'}</th>
        <th scope="col" className="hyp-unit">{en ? 'Unit' : '单位'}</th>
        {!columns.length && <th scope="col">{en ? 'Original values' : '原始值'}</th>}
        {columns.map(col => <th scope="col" key={col.code}>
          {isPublicPath(col.href) ? <a href={col.href}>{col.label || col.code}</a> : col.label || col.code}
        </th>)}
        <th scope="col" className="hyp-method">{en ? 'Method' : '方法'}</th>
      </tr></thead>
      <tbody>{rows.map((row, i) => <tr key={row.id ? row.id + '/' + i : i} data-row-id={row.id}>
        <th scope="row">
          {row.indicator}
          <span className="hyp-folded">
            <span>{en ? 'Unit: ' : '单位：'}{row.unit || missing}</span>
            <span>{en ? 'Method: ' : '方法：'}{row.method || missing}</span>
          </span>
        </th>
        <td className="hyp-unit">{row.unit || missing}</td>
        {row.original ? <td colSpan={columns.length || 1}>
          <OriginalCells original={row.original} lang={lang} />
        </td> : columns.map(col => {
          const v = Object.hasOwn(row.values, col.code) ? row.values[col.code] : null
          return <td key={col.code}>{v == null || typeof v === 'string' && !v.trim() ? missing : v}</td>
        })}
        <td className="hyp-method">{row.method || missing}</td>
      </tr>)}</tbody>
    </table>
  </div>
}
