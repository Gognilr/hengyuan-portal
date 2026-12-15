import React from 'react'
import type { Locale, PortalComparison } from '../../lib/design/public-model'
import { isPublicPath } from './links'

export function Comparison({ model, lang }: { model: PortalComparison; lang: Locale }) {
  const en = lang === 'en'
  const missing = en ? 'Not provided' : '未提供'
  const columns = model.columns.filter((col, i, all) =>
    col.code.trim() && all.findIndex(c => c.code === col.code) === i).slice(0, 2)
  if (!columns.length || !model.rows.length) return null
  return <div className="hyb-wrap hyp-spec">
    <table data-comparison={columns.length}>
      <caption>{model.caption}</caption>
      <thead><tr>
        <th scope="col">{en ? 'Indicator' : '指标'}</th>
        <th scope="col" className="hyp-unit">{en ? 'Unit' : '单位'}</th>
        {columns.map(col => <th scope="col" key={col.code}>
          {isPublicPath(col.href) ? <a href={col.href}>{col.label || col.code}</a> : col.label || col.code}
        </th>)}
        <th scope="col" className="hyp-method">{en ? 'Method' : '方法'}</th>
      </tr></thead>
      <tbody>{model.rows.map((row, i) => <tr key={i}>
        <th scope="row">
          {row.indicator}
          <span className="hyp-folded">
            <span>{en ? 'Unit: ' : '单位：'}{row.unit || missing}</span>
            <span>{en ? 'Method: ' : '方法：'}{row.method || missing}</span>
          </span>
        </th>
        <td className="hyp-unit">{row.unit || missing}</td>
        {columns.map(col => {
          const v = Object.hasOwn(row.values, col.code) ? row.values[col.code] : null
          return <td key={col.code}>{v == null || typeof v === 'string' && !v.trim() ? missing : v}</td>
        })}
        <td className="hyp-method">{row.method || missing}</td>
      </tr>)}</tbody>
    </table>
  </div>
}
