import React from 'react'
import type { Locale } from '../../lib/design/public-model'
import { appendTechnicalSelection } from '../../lib/site/module-path'
import type { PublicTechnical, PublicTechnicalSheet } from '../../lib/site/materials/technical-contract'
import { PublicFigure } from './builder-primitives'
import { TechnicalNotes, TechnicalTable, technicalRows } from './Comparison'
import { TechnicalPrint } from './TechnicalPrint'
import type { TechnicalSelection } from './technical-selection'

type Sheet = PublicTechnicalSheet
type Column = Sheet['columns'][number]
type Samples = PublicTechnical['samples']

function SamplesView({ samples, lang }: { samples: Samples; lang: Locale }) {
  const en = lang === 'en'
  return samples.map(sample => <div className="hyt-sample" key={sample.id}>
    {sample.image && <PublicFigure image={sample.image} />}
    <p>{sample.name}</p>
    {sample.processing && <small>{en ? 'Processing' : '加工状态'} · {sample.processing}</small>}
    {sample.particleSize && <small>{en ? 'Particle size' : '粒度'} · <bdi>{sample.particleSize}</bdi></small>}
  </div>)
}

type Props = {
  lang: Locale
  data?: PublicTechnical
  selection?: TechnicalSelection
  query: URLSearchParams
  path: string
  legacyHref?: string
  codeLabel?: string
  useLabel?: string
}

export function TechnicalComparison({ lang, data, selection, query, path, legacyHref, codeLabel, useLabel }: Props) {
  const en = lang === 'en'
  const sheets = data?.sheets ?? []
  const samples = data?.samples ?? []
  const sheet = selection?.sheet
  const columns = selection?.columns ?? []
  const pair = columns.length === 2
  const diff = selection?.diff === '1' && pair
  const rows = sheet && columns.length ? technicalRows(sheet, columns) : []
  const differences = rows.filter(row => row.state === 'different')
  const missing = rows.filter(row => row.state === 'missing').length
  const incomparable = rows.filter(row => row.state === 'incomparable').length
  const visible = diff ? differences : rows
  const extra = samples.filter(sample => !sample.sheetId || (sample.sheetId === sheet?.id && !sample.columnId))
  if (!selection && !sheets.length && !extra.length) return null

  function href(table: Sheet, chosen: Column[] = [], onlyDifferences = false) {
    const params = new URLSearchParams(query)
    appendTechnicalSelection(params, {
      sheet: table.id, column: chosen.map(c => c.id), diff: onlyDifferences ? '1' : undefined,
    })
    return path + '?' + params + '#technical-sheet'
  }

  const application = useLabel || (en ? 'Application' : '用途')
  const grade = codeLabel || (en ? 'Grade' : '牌号')
  const term = (column: Column) => column.kind === 'application' ? application : grade
  const mixed = sheet?.columns.some(c => c.kind !== sheet.columns[0].kind)
  function label(column: Column) {
    const duplicate = sheet?.columns.some(c => c.id !== column.id && c.kind === column.kind && c.label === column.label)
    return [mixed ? term(column) : '', column.label, duplicate ? column.target : ''].filter(Boolean).join(' · ')
  }
  const headings = columns.map(column => ({...column, label: label(column)}))
  const specimens = headings.map(column => samples.filter(s => s.sheetId === sheet?.id && s.columnId === column.id))
  const reset = selection?.issue && (sheet ?? sheets[0])
  return <section className="hyt-sheet" id="technical-sheet" tabIndex={-1}
    data-sheet-id={sheet?.id} aria-label={en ? 'Technical specifications' : '技术指标'}>
    <div className="hyb-wrap">
      {(sheets.length > 1 || !sheet || legacyHref) && (sheets.length > 0 || legacyHref) &&
        <nav className="hyt-nav" aria-label={en ? 'Specification sheets' : '指标表'}>
          {sheets.map(item => <a key={item.id} href={href(item)} aria-current={item === sheet ? 'page' : undefined}>
            {item.title}{sheets.some(other => other.id !== item.id && other.title === item.title) && ' · ' + item.version}
          </a>)}
          {legacyHref && <a href={legacyHref}>{en ? 'Original specifications' : '查看原规格表'}</a>}
        </nav>}
      {selection?.issue && <p role="status">
        {selection.issue === 'sheet'
          ? (en ? 'This sheet is unavailable in the current language.' : '该指标表在当前语言下不可用。')
          : (en ? 'Select up to two distinct published columns.' : '请选择本表已发布的列，最多两列，不能重复。')}
        {reset && <a href={href(reset)}>{en ? 'Reset columns' : '重置选列'}</a>}
      </p>}
      {sheet && columns.length > 0 && <>
        <header className="hyt-intro">
          <div>
            <h2>{sheet.title}</h2>
            <p>{[mixed ? '' : term(columns[0]), sheet.version].filter(Boolean).join(' · ')}</p>
            {pair && <p role="status">
              {en ? differences.length + ' of ' + rows.length + ' limits differ'
                : rows.length + ' 项指标中有 ' + differences.length + ' 项限值不同'}
              {!!missing && (en ? ' · Incomplete ' + missing : ' · 缺值 ' + missing + ' 项')}
              {!!incomparable && (en ? ' · Not directly comparable ' + incomparable : ' · 不可直接比较 ' + incomparable + ' 项')}
            </p>}
          </div>
          <div className="hyt-columns">
            {headings.map((column, i) => <div key={column.id} id={'technical-column-' + (i + 1)} tabIndex={-1}>
              <SamplesView lang={lang} samples={specimens[i].slice(0, 1)} />
              <strong><i aria-hidden>0{i + 1}</i> <bdi>{column.label}</bdi></strong>
            </div>)}
          </div>
        </header>
        {sheet.columns.length > 1 && <form method="get" action={path + '#technical-sheet'} className="hyt-select">
          {Array.from(query, ([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <input type="hidden" name="sheet" value={sheet.id} />
          <input type="hidden" name="column" value={columns[0].id} />
          {diff && <input type="hidden" name="diff" value="1" />}
          <label>{en ? 'Compare with' : '对照列'}
            <select name="column" defaultValue={columns[1]?.id ?? ''}>
              <option value="">{en ? 'First column only' : '仅查看第一列'}</option>
              {sheet.columns.filter(c => c.id !== columns[0].id).map(column =>
                <option key={column.id} value={column.id}>{label(column)}</option>)}
            </select>
          </label>
          <button type="submit">{pair ? (en ? 'Change column' : '换一列') : (en ? 'Compare' : '对照')}</button>
        </form>}
        <div className="hyt-tools">
          {pair && <>
            <div>
              <a href={href(sheet, columns, true)} aria-current={diff ? 'true' : undefined}>{en ? 'Differences' : '只看差异'}</a>
              <a href={href(sheet, columns)} aria-current={!diff ? 'true' : undefined}>
                {en ? 'All ' + rows.length : '全部 ' + rows.length + ' 项'}
              </a>
            </div>
            <a href={href(sheet, [columns[1], columns[0]], diff)}>{en ? 'Swap' : '交换列'}</a>
          </>}
          <TechnicalPrint lang={lang} />
        </div>
        {visible.length ? <TechnicalTable rows={visible} lang={lang} columns={headings} title={sheet.title} />
          : <p role="status">{diff
            ? (en ? 'No differences among comparable values.' : '可直接比较的限值中没有差异。')
            : (en ? 'No specifications have been published.' : '暂未发布可查指标。')}</p>}
        <p className="hyt-footnote">{en ? 'For selection only. Refer to the test report for batch results.'
          : '表中数值供选型参考。批次实测值请查对应检验报告。'}</p>
        {sheet.columns.length > 1 && <nav className="hyt-nav" aria-label={en ? 'Individual specifications' : '单列指标表'}>
          {sheet.columns.map(column => <a key={column.id} href={href(sheet, [column])}
            aria-current={!pair && columns[0].id === column.id ? 'page' : undefined}>
            {en ? 'View ' : '查看'}<bdi>{label(column)}</bdi>{!en && '指标表'}
          </a>)}
        </nav>}
        <TechnicalNotes rows={visible} columns={headings} lang={lang} />
        {specimens.map((group, i) => group.length > 1 && <div key={headings[i].id}>
          <h3>{headings[i].label}</h3>
          <div className="hyt-samples"><SamplesView samples={group.slice(1)} lang={lang} /></div>
        </div>)}
      </>}
      {!!extra.length && <div className="hyt-samples"><SamplesView lang={lang} samples={extra} /></div>}
    </div>
  </section>
}
