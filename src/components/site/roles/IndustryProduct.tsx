import React, { useId } from 'react'
import type { Locale, PortalComparison } from '../../../lib/design/public-model'
import { supplyLabel } from '../../../lib/site/applications'
import { productFormHref, productLinkRoot } from '../../../lib/site/product-routes'
import { compareCells, parseTechnicalValue } from '../../../lib/site/materials/technical-values'
import { documentLink, fileCategories } from '../../../lib/trust/document-policy'
import { Comparison } from '../Comparison'
import { TechnicalComparison } from '../TechnicalComparison'
import { selectTechnical, technicalGrades } from '../technical-selection'
import { isPublicPath } from '../links'
import { field } from '../operation-paths'
import { Relations } from './IndustryPage'
import type { Grade, GradeTable, IndustryProductProps } from './models'

type Ready = Exclude<GradeTable, { state: 'needs-review' }>
const label = (g: Grade) => g.gradeTag?.trim() ? g.gradeCode + ' · ' + g.gradeTag : g.gradeCode

/** Both coded cells share the method of this saved row. An unproven
 * positional value or a different row cannot enter the comparison. */
function compare(table: Ready, en: boolean) {
  const pair = table.columns.length === 2 && table.rows.some(row => !row.original)
  const columns = table.columns.map((g, i) => ({
    code: g.gradeCode, label: label(g), href: pair ? '#grade-column-' + (i + 1) : undefined,
  }))
  const differences: string[] = []
  const incomplete: string[] = []
  const incomparable: string[] = []
  const rows = table.rows.map(({ id, indicator, method, unit, cells, original }) => {
    const values = Object.fromEntries(columns.map(({ code }) => {
      const cell = cells.find(c => c.gradeCode === code)
      return [code, cell?.state === 'provided' ? cell.value : null]
    })) as Record<string, string | null>
    if (!original && columns.length === 2) {
      const a = values[columns[0].code], b = values[columns[1].code]
      const name = [indicator, unit, method].filter(Boolean).join(' · ')
      if (a == null || b == null) incomplete.push(name)
      else {
        const project = (raw:string,columnId:string) => {
          const value = parseTechnicalValue(raw,unit ?? '')
          return value && {...value,columnId,unit:unit ?? '',methodId:method ? id : '',method:method ?? '',
            version:'',scope:'',specimen:'',condition:'',pending:false}
        }
        const left = project(a,columns[0].code), right = project(b,columns[1].code)
        const state = left && right ? compareCells(left,right) : 'incomparable'
        if (state==='different') differences.push(name)
        else if (state==='incomparable') incomparable.push(name)
        else if (state==='missing') incomplete.push(name)
      }
    }
    return { id, indicator, method, unit, values, original }
  })
  const model: PortalComparison = {
    caption: en ? 'Published values. A missing value is not zero.' : '已发布的指标值。未提供不代表零。',
    columns, rows,
  }
  return { model, differences, incomplete, incomparable, pair }
}

function gradeQuery(lang: Locale, filters: IndustryProductProps['filters']) {
  const en = lang === 'en'
  const query = new URLSearchParams()
  if (en) query.set('lang', 'en')
  for (const key of ['q', 'category', 'use', 'app', 'kind', 'order', 'tab', 'process', 'size'] as const) {
    const input = field(filters?.[key])
    if (input) query.set(key, input)
  }
  const page = field(filters?.page)
  if (/^[1-9]\d*$/.test(page) && Number.isSafeInteger(Number(page))) query.set('page', page)
  return query
}

function GradeForm({ path, lang, options, codes, query, reset, codeLabel }: {
  path: string; lang: Locale; options: readonly Grade[]; codes: string[]
  query: URLSearchParams; reset: string; codeLabel:string
}) {
  const en = lang === 'en'
  const gradeId = useId()
  return <form method="get" action={path + '#material-grades'} className="hyp-search hyr-grade-form"
    aria-label={en ? 'Select · ' + codeLabel : '选择' + codeLabel}>
    {Array.from(query, ([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
    {[0, 1].map(i => <label key={i}>
      <span id={gradeId + '-' + i}>
        {i === 0 ? (en ? codeLabel : '第一' + codeLabel) : (en ? 'Compare with (optional)' : '对照' + codeLabel + '（可不选）')}
      </span>
      <select name="grade" defaultValue={codes[i] ?? ''} aria-labelledby={gradeId + '-' + i} required={i === 0}>
        {(i === 1 || !codes[i]) && <option value="" disabled={i === 0}>
          {i === 1 ? (en ? 'Show one column' : '仅查看第一列') : (en ? 'Select' : '请选择' + codeLabel)}
        </option>}
        {options.map(g => <option key={g.gradeCode} value={g.gradeCode}>{label(g)}</option>)}
      </select>
    </label>)}
    <button className="hyb-action" type="submit">{en ? 'Show values' : '查看参数'}</button>
    <a href={reset}>{en ? 'Reset selection' : '重置' + codeLabel}</a>
  </form>
}

function GradeSection({ table, grades, lang, product, filters, separateTable, codeLabel, compact, technical }: IndustryProductProps) {
  const en = lang === 'en'
  const term = codeLabel || (en ? 'Specification' : '规格')
  if (table.state === 'no-grades' && !table.rows.some(row => row.original)) {
    return compact ? <p className="hyb-wrap hyr-info" role="status">
      {technical?.sheets.length
        ? (en ? 'The original specifications are unavailable. Select a published sheet above.' : '暂无可查原规格表，请选择上方已发布的指标表。')
        : (en ? 'No specifications are available for this product.' : '该产品暂无已发布的' + term + '和指标。')}
    </p> : null
  }
  if (table.state === 'needs-review') return <p className="hyb-wrap hyr-info" role="status">
    {en ? 'The column mapping is awaiting review. Any legacy values keep their original order.'
      : '按' + term + '编码的指标对照待核实。旧表如有数据，仍按原顺序展示。'}
  </p>
  const codes = table.columns.map(g => g.gradeCode)
  const options = grades ?? table.columns
  const requested = Array.isArray(filters?.grade) ? filters.grade
    : filters?.grade == null ? [] : [filters.grade]
  const changed = requested.some(v => v !== '' && (typeof v !== 'string' || !codes.includes(v))) ||
    requested.filter(Boolean).length > new Set(requested.filter(Boolean)).size
  const { model, differences, incomplete, incomparable, pair } = compare(table, en)
  const path = product.href.split('?')[0]
  const query = gradeQuery(lang, filters)
  const resetQuery = new URLSearchParams(query)
  if (technical?.sheets.length) {
    for (const grade of options.slice(0, 2)) resetQuery.append('grade', grade.gradeCode)
  }
  const reset = path + (resetQuery.size ? '?' + resetQuery : '') + '#material-grades'
  return <section id="material-grades" tabIndex={-1} className="hyr-grades hyr-section" aria-labelledby="hyr-spec-title">
    <div className="hyb-wrap hyr-copy">
      <h2 id="hyr-spec-title">{pair ? (en ? 'Compare · ' + term : term + '对照') : (en ? 'Specifications' : '技术参数')}</h2>
      {options.length > 1 && <GradeForm path={path} lang={lang} options={options} codes={codes} query={query} reset={reset} codeLabel={term} />}
      {options.length > 0 && (changed || !codes.length) && <p role="status">
        {en ? 'Select up to two distinct, published options.'
          : '请选择已发布的' + term + '，最多两种，不能重复。'}
        {!codes.length && options.length < 2 && <a href={reset}>
          {en ? 'View available options' : '查看可用' + term}</a>}
      </p>}
      {codes.length > 0 && !table.rows.length && <p>
        {en ? 'No specifications have been published for this selection.' : '所选' + term + '暂未发布可查指标。'}
      </p>}
      {pair && table.rows.length > 0 && <>
        <details className="hyr-diff">
          <summary>
            <span>{en ? 'Different values: ' + differences.length + ' · Incomplete rows: ' + incomplete.length
              : '列值不同 ' + differences.length + ' 项 · 缺值 ' + incomplete.length + ' 项'}</span>
          </summary>
          {!!differences.length && <p>{en ? 'Different: ' : '列值不同：'}{differences.join(en ? '; ' : '；')}</p>}
          {!!incomplete.length && <p>{en ? 'Incomplete: ' : '存在缺值：'}{incomplete.join(en ? '; ' : '；')}</p>}
          {!!incomparable.length && <p>{en ? 'Not directly comparable · ' : '不可直接比较 · '}{incomparable.join('、')}</p>}
          <p>{en ? 'Limits are compared within the same published row and method. Units are never converted.'
            : '仅在同一指标行、同一方法和单位下比较限值，保留原文，不换算单位。'}</p>
        </details>
        {!separateTable && <p className="hyr-note">{en ? 'Select a heading to highlight the column.' : '点选表头可突出显示对应列。'}</p>}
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

function Specifications(props: IndustryProductProps) {
  const { lang, product, technical, filters, table, grades } = props
  const selection = props.technicalSelection ?? selectTechnical(technical, filters, table)
  const path = product.href.split('?')[0]
  const query = gradeQuery(lang, filters)
  const original = new URLSearchParams(query)
  if (selection && table.state !== 'needs-review' && table.rows.length) {
    const available = grades ?? table.columns
    const current = technicalGrades(selection, available)
    const codes = current.length ? current : available.slice(0, 2).map(grade => grade.gradeCode)
    for (const code of codes) original.append('grade', code)
  }
  const legacyHref = original.has('grade') ? path + '?' + original + '#material-grades' : undefined
  const hasOriginals = table.state === 'needs-review' || table.rows.some(row => row.original)
  return <>
    <TechnicalComparison data={technical} selection={selection} path={path} query={query}
      legacyHref={legacyHref} codeLabel={props.codeLabel} useLabel={props.useLabel} lang={lang} />
    {(!selection || (!legacyHref && hasOriginals)) && <GradeSection {...props} />}
  </>
}

function Delivery({ product, delivery, lang, filters }: IndustryProductProps) {
  if (!delivery) return null
  const { choices, substance, producedAt, packaging, inquiry } = delivery
  const en = lang === 'en'
  const path = product.href.split('?')[0]
  const query = gradeQuery(lang,filters)
  const target = path + (query.size ? '?' + query : '')
  const options = choices.filter(item => item.href === productFormHref(path + (en ? '?lang=en' : ''),item.formKey))
  if (!product.formKey && !substance && options.length < 2) return null
  return <section className="hyb-wrap hyr-section hyr-copy">
    <h2>{en ? 'Substance and form' : '物质与形态'}</h2>
    {options.length > 1 && <nav className="hyr-route-nav" aria-label={en ? 'Product and delivery forms' : '产品与交付形态'}>
      {options.map(item => <a key={item.href} href={productFormHref(target,item.formKey)}
        aria-current={item.formKey === product.formKey ? 'page' : undefined}>
        {item.title}{item.formKey && options.some(o => o.href !== item.href && o.title === item.title) && ' · ' + item.formKey}
      </a>)}
    </nav>}
    <dl className="hyr-facts">
      {substance?.name && <div><dt>{en ? 'Substance' : '物质名称'}</dt><dd>{substance.name}</dd></div>}
      {substance?.cas && <div><dt>{en ? 'CAS No.' : 'CAS 号'}</dt><dd>{substance.cas}</dd></div>}
      {substance?.formula && <div><dt>{en ? 'Molecular formula' : '分子式'}</dt><dd>{substance.formula}</dd></div>}
      {product.formKey && <>
        <div><dt>{en ? 'Delivery form' : '交付形态'}</dt><dd>{product.title}</dd></div>
        {producedAt && <div><dt>{en ? 'Production' : '生产记录'}</dt>
          <dd>{en ? 'Produced on ' : '已产出 · '}<time dateTime={producedAt}>{producedAt}</time></dd></div>}
        <div><dt>{en ? 'Packaging' : '包装'}</dt>
          <dd className="hyr-point-text">{packaging || (en ? 'Please confirm the packaging.' : '包装方式待核对。')}</dd></div>
        {inquiry && <div><dt>{en ? 'Before enquiring' : '询价前核对'}</dt><dd className="hyr-point-text">{inquiry}</dd></div>}
      </>}
    </dl>
  </section>
}

const categories = {tds:'Technical data sheet',msds:'Safety data sheet',batch:'Batch certificate',
  esg:'Sustainability report',brochure:'Brochure',journal:'Journal',compliance:'Compliance'}

function ProductDocuments({ product, delivery, lang, site }: IndustryProductProps & {site:string}) {
  const files = delivery?.documents
  if (!files || (!product.formKey && !files.length)) return null
  const en = lang === 'en'
  const scope = {productId:product.id,formKey:product.formKey ?? null}
  return <section className="hyb-wrap hyr-section hyr-index">
    <h2>{en ? 'Product documents' : '产品资料'}</h2>
    {files.length ? <ul className="hyr-lines">
      {files.map(file => {
        const href = documentLink(site.slice('/sites/'.length),file.id,file.version,lang,scope)
        const available = isPublicPath(href) && href === file.href
        const content = <>
          <span>{file.title}
            <span className="hyr-note">
              {[en ? categories[file.category] : fileCategories[file.category],file.code,file.version,
                file.language?.toUpperCase()].filter(Boolean).join(' · ')}
            </span>
            {file.summary && <span className="hyr-note">{file.summary}</span>}
          </span>
          <span className="hyr-row-meta">{available ? (en ? 'Download PDF' : '下载核准 PDF')
            : (en ? 'Description only' : '仅提供说明')}</span>
        </>
        return <li key={file.id}>{available ? <a href={href}>{content}</a> : <div>{content}</div>}</li>
      })}
    </ul> : <p>{en ? 'No approved documents are available for this form.' : '该形态暂无核准的公开资料。'}</p>}
  </section>
}

/** Legacy originals and prices belong only to the original product route. */
export function IndustryProduct(props: IndustryProductProps) {
  const { product, lang } = props
  if (!isPublicPath(product.href)) return null
  const site = productLinkRoot(product.href, lang,product.formKey)
  if (!site) return null
  const en = lang === 'en'
  const first = !product.formKey && (props.compact || !!props.technical?.sheets.length)
  return <>
    {first && <Specifications {...props} />}
    <Delivery {...props} />
    <p className="hyb-wrap hyr-availability">
      <span>{en ? 'Supply status' : '供应状态'}</span>
      <strong>{supplyLabel(product.supplyState, lang)}</strong>
      {product.supplyState === 'available' && <span>{en ? 'Confirm quantity, delivery date and price separately.'
        : '具体数量、交期和价格另行确认。'}</span>}
      {props.delivery?.producedAt && product.supplyState !== 'available' && <span>
        {en ? 'The production record does not confirm availability.' : '生产记录不能证明当前可供。'}
      </span>}
    </p>
    <Relations site={site} applications={product.applications} lang={lang} />
    <ProductDocuments {...props} site={site} />
    {!product.formKey && !first && <Specifications {...props} />}
  </>
}
