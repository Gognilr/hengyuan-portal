import React, { useId } from 'react'
import type { Locale, PortalComparison } from '../../../lib/design/public-model'
import { supplyLabel } from '../../../lib/site/applications'
import { productLinkRoot } from '../../../lib/site/product-routes'
import { Comparison } from '../Comparison'
import { isPublicPath } from '../links'
import { field } from '../operation-paths'
import { Relations } from './IndustryPage'
import type { Grade, GradeTable, IndustryProductProps } from './models'

type Ready = Exclude<GradeTable, { state: 'needs-review' }>
const label = (g: Grade) => g.gradeTag?.trim() ? g.gradeCode + ' · ' + g.gradeTag : g.gradeCode

/** The selected codes and source values are the server's. Look up each value by
 * its own code even when the displayed order and original column order differ.
 * Never parse a range, equate a missing cell with zero or rank specifications. */
function compare(table: Ready, en: boolean) {
  const pair = table.columns.length === 2 && table.rows.some(row => !row.original)
  const columns = table.columns.map((g, i) => ({
    code: g.gradeCode, label: label(g), href: pair ? '#grade-column-' + (i + 1) : undefined,
  }))
  const differences: string[] = []
  const incomplete: string[] = []
  const rows = table.rows.map(({ id, indicator, method, unit, cells, original }) => {
    const values = Object.fromEntries(columns.map(({ code }) => {
      const cell = cells.find(c => c.gradeCode === code)
      return [code, cell?.state === 'provided' ? cell.value : null]
    })) as Record<string, string | null>
    if (!original && columns.length === 2) {
      const a = values[columns[0].code], b = values[columns[1].code]
      const name = [indicator, unit, method].filter(Boolean).join(' · ')
      if (a == null || b == null) incomplete.push(name)
      else if (a !== b) differences.push(name)
    }
    return { id, indicator, method, unit, values, original }
  })
  const model: PortalComparison = {
    caption: en ? 'Published values. A missing value is not zero.' : '已发布的指标值。未提供不代表零。',
    columns, rows,
  }
  return { model, differences, incomplete, pair }
}

function gradeQuery(lang: Locale, filters: IndustryProductProps['filters']) {
  const en = lang === 'en'
  const query = new URLSearchParams()
  if (en) query.set('lang', 'en')
  for (const key of ['q', 'category', 'use', 'app'] as const) {
    const input = field(filters?.[key])
    if (input) query.set(key, input)
  }
  const page = field(filters?.page)
  if (/^[1-9]\d*$/.test(page) && Number.isSafeInteger(Number(page))) query.set('page', page)
  return query
}

function GradeForm({ path, lang, options, codes, query, reset }: {
  path: string; lang: Locale; options: readonly Grade[]; codes: string[]
  query: URLSearchParams; reset: string
}) {
  const en = lang === 'en'
  const gradeId = useId()
  return <form method="get" action={path + '#material-grades'} className="hyp-search hyr-grade-form"
    aria-label={en ? 'Grade selection' : '牌号选择'}>
    {Array.from(query, ([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
    {[0, 1].map(i => <label key={i}>
      <span id={gradeId + '-' + i}>
        {i === 0 ? (en ? 'First grade' : '第一牌号') : (en ? 'Compare with (optional)' : '对照牌号（可不选）')}
      </span>
      <select name="grade" defaultValue={codes[i] ?? ''} aria-labelledby={gradeId + '-' + i} required={i === 0}>
        {(i === 1 || !codes[i]) && <option value="" disabled={i === 0}>
          {i === 1 ? (en ? 'Show one grade' : '仅查看第一牌号') : (en ? 'Select a grade' : '请选择牌号')}
        </option>}
        {options.map(g => <option key={g.gradeCode} value={g.gradeCode}>{label(g)}</option>)}
      </select>
    </label>)}
    <button className="hyb-action" type="submit">{en ? 'Show values' : '查看参数'}</button>
    <a href={reset}>{en ? 'Reset grades' : '重置牌号'}</a>
  </form>
}

function GradeSection({ table, grades, lang, product, filters, separateTable }: IndustryProductProps) {
  const en = lang === 'en'
  if (table.state === 'no-grades' && !table.rows.some(row => row.original)) return null
  if (table.state === 'needs-review') return <p className="hyb-wrap hyr-info" role="status">
    {en ? 'Grade-code mapping is awaiting review. Any legacy values keep their original order.'
      : '按牌号编码的指标对照待核实。旧表如有数据，仍按原顺序展示。'}
  </p>
  const codes = table.columns.map(g => g.gradeCode)
  const options = grades ?? table.columns
  const requested = Array.isArray(filters?.grade) ? filters.grade
    : filters?.grade == null ? [] : [filters.grade]
  const changed = requested.some(v => v !== '' && (typeof v !== 'string' || !codes.includes(v))) ||
    requested.filter(Boolean).length > new Set(requested.filter(Boolean)).size
  const { model, differences, incomplete, pair } = compare(table, en)
  const path = product.href.split('?')[0]
  const query = gradeQuery(lang, filters)
  const reset = path + (query.size ? '?' + query : '') + '#material-grades'
  return <section id="material-grades" tabIndex={-1} className="hyr-grades hyr-section" aria-labelledby="hyr-spec-title">
    <div className="hyb-wrap hyr-copy">
      <h2 id="hyr-spec-title">{pair ? (en ? 'Compare grades' : '牌号对照') : (en ? 'Specifications' : '技术参数')}</h2>
      {options.length > 1 && <GradeForm path={path} lang={lang} options={options} codes={codes} query={query} reset={reset} />}
      {options.length > 0 && (changed || !codes.length) && <p role="status">
        {en ? 'Select up to two distinct, published grades.'
          : '请选择已发布的牌号，最多两种，不能重复。'}
        {!codes.length && options.length < 2 && <a href={reset}>
          {en ? 'View available grades' : '查看可用牌号'}</a>}
      </p>}
      {codes.length > 0 && !table.rows.length && <p>
        {en ? 'No specifications have been published for this selection.' : '所选牌号暂未发布可查指标。'}
      </p>}
      {pair && table.rows.length > 0 && <>
        <details className="hyr-diff">
          <summary>
            <span>{en ? 'Different values: ' + differences.length + ' · Incomplete rows: ' + incomplete.length
              : '列值不同 ' + differences.length + ' 项 · 缺值 ' + incomplete.length + ' 项'}</span>
          </summary>
          {!!differences.length && <p>{en ? 'Different: ' : '列值不同：'}{differences.join(en ? '; ' : '；')}</p>}
          {!!incomplete.length && <p>{en ? 'Incomplete: ' : '存在缺值：'}{incomplete.join(en ? '; ' : '；')}</p>}
          <p>{en ? 'Only the published text is compared. No conversion or ranking is implied.'
            : '仅对照已发布的文字，不换算单位，也不作优劣判断。'}</p>
        </details>
        {!separateTable && <p className="hyr-note">{en ? 'Select a column heading to highlight that grade.' : '点选表头可突出显示对应牌号。'}</p>}
        <div className="hyr-grades-key">{codes.map((code, i) =>
          <span key={code} id={'grade-column-' + (i + 1)} tabIndex={-1}>
            {i === 0 ? 'A' : 'B'} · <bdi>{code}</bdi>
          </span>)}
        </div>
      </>}
    </div>
    {!separateTable && <Comparison model={model} lang={lang} />}
  </section>
}

/** Product title, original documents, prices and the existing enquiry path are
 * owned by the caller. No SKU or application is inferred from the site name. */
export function IndustryProduct(props: IndustryProductProps) {
  const { product, lang } = props
  if (!isPublicPath(product.href)) return null
  const site = productLinkRoot(product.href, lang)
  if (!site) return null
  return <>
    <p className="hyb-wrap hyr-availability">
      <span>{lang === 'en' ? 'Supply status' : '供应状态'}</span>
      <strong>{supplyLabel(product.supplyState, lang)}</strong>
    </p>
    <Relations site={site} applications={product.applications} lang={lang} />
    <GradeSection {...props} />
  </>
}
