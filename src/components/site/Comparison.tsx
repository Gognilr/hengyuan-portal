import React from 'react'
import type { Locale, PortalComparison } from '../../lib/design/public-model'
import type { OriginalValues } from '../../lib/site/materials/grade-matrix'
import type { PublicCell, PublicTechnicalSheet } from '../../lib/site/materials/technical-contract'
import { compareCells } from '../../lib/site/materials/technical-values'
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

type Columns = PublicTechnicalSheet['columns']

/** One public projection drives the full table, summaries and differences.
 * Looking up by id is essential: localized display order is independent of
 * the order of the stored cells. */
export function technicalRows(sheet: PublicTechnicalSheet, columns: Columns) {
  return sheet.rows.map(row => {
    const byId = new Map(row.cells.map(cell => [cell.columnId, cell]))
    const cells = columns.map(column => byId.get(column.id))
    const state = columns.length === 2 ? compareCells(cells[0], cells[1]) : 'single' as const
    return { id: row.id, name: row.name, summary: row.summary, state, cells }
  })
}

type Rows = ReturnType<typeof technicalRows>

function methodName(cell: PublicCell | undefined, missing: string) {
  return cell?.method ? [cell.method, cell.version].filter(Boolean).join(' · ') : missing
}

function Value({ cell, lang }: { cell?: PublicCell; lang: Locale }) {
  const en = lang === 'en'
  return <>
    {!cell || cell.operator === 'missing'
      ? <small>{en ? 'Not provided' : '未提供'}</small>
      : <bdi className="hyt-value">{cell.raw}</bdi>}
    {cell?.pending && <small>{en ? 'Limit pending review' : '限值待核'}</small>}
  </>
}

export function TechnicalTable({ rows, columns, title, lang }: {
  rows: Rows; columns: Columns; title: string; lang: Locale
}) {
  const en = lang === 'en'
  const missing = en ? 'Not provided' : '未提供'
  const pair = columns.length === 2
  return <table className="hyt-table" data-comparison={columns.length}>
    <caption className="hyt-sr">{title}</caption>
    <thead><tr>
      <th scope="col">{en ? 'Test' : '检验项目'}</th>
      <th scope="col" className="hyt-unit">{en ? 'Unit' : '单位'}</th>
      {columns.map((column, index) => <th key={column.id} scope="col" data-column-id={column.id}
        data-column-kind={column.kind}>
        {pair ? <a href={'#technical-column-' + (index + 1)}><bdi>{column.label}</bdi></a> : <bdi>{column.label}</bdi>}
      </th>)}
      <th scope="col" className="hyt-method">{en ? 'Test method' : '试验方法'}</th>
    </tr></thead>
    <tbody>{rows.map(row => {
      const [first, second] = row.cells
      const commonUnit = !pair || first?.unit === second?.unit
      const commonMethod = !pair || (first?.methodId === second?.methodId && first?.method === second?.method &&
        first?.version === second?.version && first?.scope === second?.scope && first?.specimen === second?.specimen &&
        first?.condition === second?.condition)
      return <tr key={row.id} data-row-id={row.id} data-comparison-state={row.state}>
        <th scope="row">{row.name}
          {commonMethod && first?.condition && <small>{first.condition}</small>}
          {row.state === 'incomparable' && <small>{en ? 'Not directly comparable' : '不可直接比较'}</small>}
          {row.state === 'different' && <span className="hyt-sr">{en ? 'Different limits' : '限值不同'}</span>}
        </th>
        <td className="hyt-unit">
          <span className="hyt-sr">{en ? 'Unit ' : '单位 '}</span>
          {commonUnit ? first?.unit || missing : columns.map((column, i) =>
            <div key={column.id}><bdi>{column.label}</bdi> · {row.cells[i]?.unit || missing}</div>)}
        </td>
        {columns.map((column, i) => <td key={column.id} data-column-id={column.id}>
          <Value cell={row.cells[i]} lang={lang} />
          {!commonMethod && row.cells[i]?.condition && <small>{row.cells[i]?.condition}</small>}
        </td>)}
        <td className="hyt-method">
          <span className="hyt-sr">{en ? 'Test method ' : '试验方法 '}</span>
          {commonMethod ? methodName(first, missing) : columns.map((column, i) => {
            const cell = row.cells[i]
            return <div key={column.id}><bdi>{column.label}</bdi> · {methodName(cell, missing)}
              {cell?.scope && <small>{en ? 'Scope' : '适用范围'} · {cell.scope}</small>}
              {cell?.specimen && <small>{en ? 'Specimen' : '试样'} · {cell.specimen}</small>}
            </div>
          })}
        </td>
      </tr>
    })}</tbody>
  </table>
}

export function TechnicalNotes({ rows, columns, lang }: { rows: Rows; columns: Columns; lang: Locale }) {
  const en = lang === 'en'
  const methods = new Map<string, PublicCell>()
  for (const row of rows) {
    for (const cell of row.cells) if (cell?.methodId && cell.method) methods.set(cell.methodId, cell)
  }
  const summary = rows.filter(row => row.summary)
  return <>
    {!!summary.length && <details>
      <summary>{en ? 'Key specifications' : '关键指标'}</summary>
      <dl>{summary.map(row => <div key={row.id}>
        <dt>{row.name}</dt>
        {columns.map(({id, label}, i) => {
          const cell = row.cells[i]
          return <dd key={id}>
            <bdi>{label}</bdi> · <Value cell={cell} lang={lang} />
            {cell?.unit && !cell.raw.trimEnd().endsWith(cell.unit) && <> {cell.unit}</>}
            {cell?.condition && <small>{cell.condition}</small>}
            {cell?.method && <small>{methodName(cell, '')}</small>}
          </dd>
        })}
      </div>)}</dl>
    </details>}
    {!!methods.size && <details id="technical-methods">
      <summary>{en ? 'Test methods and conditions' : '检验方法与条件'}</summary>
      <dl>{Array.from(methods.values(), cell => <div key={cell.methodId}>
        <dt>{methodName(cell, '')}{!cell.version && (en ? ' · Edition not specified' : ' · 未注明版次')}</dt>
        {cell.scope && <dd>{en ? 'Scope' : '适用范围'} · {cell.scope}</dd>}
        {cell.specimen && <dd>{en ? 'Specimen' : '试样'} · {cell.specimen}</dd>}
        {cell.condition && <dd>{en ? 'Test conditions' : '试验条件'} · {cell.condition}</dd>}
      </div>)}</dl>
    </details>}
  </>
}
