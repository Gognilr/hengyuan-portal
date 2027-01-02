import React from 'react'
import type { Locale } from '@/lib/design/public-model'
import type { PublicCell, PublicTechnicalSheet } from '@/lib/site/materials/technical-contract'
import { technicalRows } from '../Comparison'
import { field } from '../operation-paths'
import { TechnicalPrint } from '../TechnicalPrint'
import { Action, Mark } from './DetailActions'
import { carbonAsset } from './assets'
import { columnLabel, columnUse, detailLink, sheetLink, sourceFilters, useArt } from './detail-model'
import type { Column, DetailProps, Sample } from './detail-model'

type Row = ReturnType<typeof technicalRows>[number]
type Specs = { lang: Locale; sheet: PublicTechnicalSheet; columns: Column[]; href: string }
type TechnicalProps = Pick<DetailProps,'lang'|'technical'|'links'|'inquiryHref'|'industry'|'product'|'sp'> & {
  href: string; back: string
}

function method(cell?: PublicCell) {
  return cell?.method ? [cell.method,cell.version].filter(Boolean).join(' · ') : ''
}

function Value({cell,lang,withUnit}: {cell?:PublicCell;lang:Locale;withUnit?:boolean}) {
  const en = lang === 'en'
  if (!cell || cell.operator === 'missing') return <small>{en ? 'Not provided' : '未提供'}</small>
  // Style the original operator separately without reformatting precision, signs or ranges.
  const sign = withUnit && /^(\s*(?:<=|>=|[≤≥<>=≦≧＜＞＝])\s*)/u.exec(cell.raw)?.[1]
  return <>
    <bdi className="xt-raw">{sign ? <><i>{sign}</i>{cell.raw.slice(sign.length)}</> : cell.raw}</bdi>
    {withUnit && cell.unit && !cell.raw.trimEnd().endsWith(cell.unit) && <small> {cell.unit}</small>}
    {cell.pending && <small className="xt-pending">{en ? 'Limit pending review' : '限值待核'}</small>}
  </>
}

export function CarbonSummary({ lang,sheet,columns,href }: Specs) {
  const en = lang === 'en'
  const [primary,other] = columns
  if (!primary) return null
  const rows = technicalRows(sheet,columns)
  const summary = rows.filter(row => row.summary)
  const use = columnUse(primary)
  const three = summary.length === 3 && summary.every(row => row.state === 'different')
  const heading = en ? 'Reference limits' : three && (use === 'electrode' || use === 'nipple')
    ? (use === 'nipple' ? '接头用焦，三项差异' : '电极用焦，三项差异') : '关键指标'
  const compare = columns.length === 2
  const byUse = columns.every(c => c.kind === 'application')
  return <div className="cd-detail" id="technical-summary" tabIndex={-1}>
    <article className="specs pad" data-sheet-id={sheet.id} data-sheet-version={sheet.version}>
      <div className="ruleh flex">
        <div><div className="route">{en ? 'Quality' : 'Specifications'}</div><h2>{summary.length ? heading : sheet.title}</h2></div>
        <Action href={sheetLink(href,sheet,columns)} icon="right">
          {compare ? (en ? 'Compare all ' + rows.length : '对照全部 ' + rows.length + ' 项')
            : (en ? 'View specifications' : '查看技术指标')}
        </Action>
      </div>
      {!!summary.length && <div className="trip">{summary.map(row => {
        const [first,second] = row.cells
        return <section key={row.id} data-row-id={row.id} data-comparison-state={row.state}>
          <div className="flex"><h3>{row.name}</h3><small>{method(first)}</small></div>
          <div className="val"><Value cell={first} lang={lang} withUnit/></div>
          {first?.condition && <div className="baseline">{first.condition}</div>}
          {other && <div className="baseline">
            {columnLabel(sheet,other,lang)}　<Value cell={second} lang={lang} withUnit/>
            {row.state === 'incomparable' && <small>{[second?.condition,method(second),
              en ? 'Not directly comparable' : '不可直接比较'].filter(Boolean).join(' · ')}</small>}
          </div>}
        </section>
      })}</div>}
      <div className="flex quote"><p>
        {sheet.version} · {byUse ? (en ? 'Limits by use only. Request the inspection record for a specific batch.'
          : '公开用途指标仅供选型。核对到货数据，请查对应批次的质量文件。')
          : (en ? 'For selection only. Refer to the test report for batch results.' : '表中数值为选型参考，非批次实测值。')}
      </p>
        <Action href={sheetLink(href,sheet,[primary])} icon="document">
          {en ? columnLabel(sheet,primary,lang) + ' data sheet' : columnLabel(sheet,primary,lang) + '检验表'}
        </Action>
      </div>
    </article>
  </div>
}

function Method({cell,lang,url}: {cell?:PublicCell;lang:Locale;url?:string}) {
  const en = lang === 'en'
  if (!cell?.method) return <>{en ? 'Not provided' : '未提供'}</>
  const target = url && cell.methodId ? detailLink(url,{method:cell.methodId}) +
    '&edition=' + encodeURIComponent(cell.version) + '#method-' + encodeURIComponent(cell.methodId) : undefined
  return <>
    {target ? <a href={target}>{method(cell)}</a> : method(cell)}
    {cell.scope && <small>{en ? 'Scope' : '适用范围'} · {cell.scope}</small>}
    {cell.specimen && <small>{en ? 'Specimen' : '试样'} · {cell.specimen}</small>}
  </>
}

function Matrix({columns,rows,lang,sheet,methods}: Omit<Specs,'href'> & {rows:Row[];methods?:string}) {
  const pair = columns.length === 2
  const en = lang === 'en'
  const labels = columns.map(c => columnLabel(sheet,c,lang))
  const empty = en ? 'Not provided' : '未提供'
  const unit = en ? 'Unit' : '单位'
  const test = en ? 'Method' : '试验方法'
  return <div role="table" aria-label={sheet.title} className={'xt-table' + (pair ? '' : ' xt-one')} data-comparison={columns.length}>
    <div role="row" className="xt-thead">
      <strong role="columnheader">{en ? 'Test' : '检验项目'}</strong><span role="columnheader">{unit}</span>
      {columns.map((c,i) => <b key={c.id} role="columnheader" data-column-id={c.id}>
        {pair ? labels[i] : (en ? 'Limit' : '指标要求')}
      </b>)}
      <span role="columnheader">{test}</span>
    </div>
    {rows.map(row => {
      const [a,b] = row.cells
      const commonUnit = !pair || a?.unit === b?.unit
      const commonMethod = !pair || (a?.methodId === b?.methodId && a?.method === b?.method &&
        a?.version === b?.version && a?.condition === b?.condition && a?.scope === b?.scope && a?.specimen === b?.specimen)
      return <article key={row.id} role="row" data-row-id={row.id} data-comparison-state={row.state}
        className={row.state === 'different' ? 'xt-mark' : undefined}>
        <div role="rowheader">{row.name}
          {commonMethod && a?.condition && <small>{a.condition}</small>}
          {row.state === 'incomparable' && <small>{en ? 'Not directly comparable' : '不可直接比较'}</small>}
          {row.state === 'different' && <span className="hyt-sr">{en ? 'Different limits' : '限值不同'}</span>}
        </div>
        <span role="cell"><span className="hyt-sr">{unit} </span>{commonUnit ? a?.unit || empty :
          columns.map((c,i) => <span key={c.id} className="xt-multi">{labels[i]} · {row.cells[i]?.unit || empty}</span>)}</span>
        {columns.map((column,i) => <b key={column.id} role="cell" data-column-id={column.id}
          className={columnUse(column) === 'nipple' ? 'xt-highlight' : undefined}>
          <Value cell={row.cells[i]} lang={lang}/>
          {!commonMethod && row.cells[i]?.condition && <small>{row.cells[i]?.condition}</small>}
        </b>)}
        <span role="cell"><span className="hyt-sr">{test} </span>{commonMethod ? <Method cell={a} lang={lang} url={methods}/> :
          columns.map((c,i) => <span key={c.id} className="xt-multi">{labels[i]} · <Method cell={row.cells[i]} lang={lang} url={methods}/></span>)}
        </span>
      </article>
    })}
  </div>
}

function Pair({lang,sheet,columns,href,samples}: Specs & {samples:Sample[]}) {
  return <aside className="xt-pair">{columns.map((column,i) => {
    const sample = samples.find(s => s.sheetId === sheet.id && s.columnId === column.id && s.image)
    const use = columnUse(column)
    // The two R14 plates illustrate an application. Neither is a grade or sieve measurement.
    const photo = sheet.id === 'r14-needle-coke' && use === 'electrode' ? carbonAsset('C-M16') : sample?.image?.src
    return <figure key={column.id}>
      <a href={sheetLink(href,sheet,[column])}>
        {photo && <div className="plate"><img className="shot" src={photo} alt=""/></div>}
        <figcaption><em>0{i + 1}</em>{columnLabel(sheet,column,lang)}</figcaption>
      </a>
    </figure>
  })}</aside>
}

function ColumnPicker({lang,sheet,columns,href,diff}: Specs & {diff:boolean}) {
  const en = lang === 'en'
  const [path,query] = sheetLink(href,sheet).split('#')[0].split('?')
  return <form className="xt-select" action={path + '#technical-sheet'} method="get">
    {Array.from(new URLSearchParams(query),([key,value],i) => <input key={i} type="hidden" name={key} value={value}/>)}
    {diff && <input name="diff" value="1" type="hidden"/>}
    {[0,1].map(i => <label key={i}>{i === 0 ? (en ? 'First column' : '第一列') : (en ? 'Compare with' : '对照列')}
      <select name="column" defaultValue={columns[i]?.id ?? ''} required={i === 0}>
        {i === 1 && <option value="">{en ? 'First column only' : '仅查看第一列'}</option>}
        {sheet.columns.map(c => <option key={c.id} value={c.id}>{columnLabel(sheet,c,lang)}</option>)}
      </select>
    </label>)}
    <button type="submit" className="link">{en ? 'Change column' : '换一列'}</button>
  </form>
}

function LimitNote({rows,columns,lang,inquiryHref}: Pick<Specs,'columns'|'lang'> & {rows:Row[];inquiryHref?:string}) {
  const nitrogen = rows.find(row => row.id === 'nitrogen' && row.state === 'different')
  const nipple = nitrogen?.cells[columns.findIndex(c => columnUse(c) === 'nipple')]
  const electrode = nitrogen?.cells[columns.findIndex(c => columnUse(c) === 'electrode')]
  if (!nitrogen || nipple?.operator !== '≤' || electrode?.operator !== '≤') return null
  const en = lang === 'en'
  const limit = (cell:PublicCell) => [cell.lower,cell.unit].join(' ')
  return <section className="pad xt-sec xt-explain white">
    <figure><img className="shot" alt="" src={carbonAsset('C-M40')}/>
      <figcaption>{en ? 'Nipple illustration' : '接头结构示意'}</figcaption></figure>
    <article><div className="route">Nitrogen</div><h2>{en ? 'Reading the limit' : '看懂' + nitrogen.name + '上限'}</h2>
      <p>{en ? 'For nipples, the published maximum is ' + limit(nipple) + '. For electrode bodies, it is ' + limit(electrode) +
        '. Ask for the test report for your batch to check the measured value.' :
        '公开表中，接头用焦的' + nitrogen.name + '上限为 ' + limit(nipple) + '，电极用焦为 ' + limit(electrode) +
        '。要确认某批次的' + nitrogen.name + '，请按批号索取检验报告。'}</p>
      <Action href={inquiryHref} primary>{en ? 'Ask about testing' : '咨询技术指标'}</Action>
    </article>
  </section>
}

function retryLink(href:string, sp:DetailProps['sp']) {
  const [base,query] = href.split('?')
  const params = new URLSearchParams(query)
  if (field(sp.sheet)) params.set('sheet',field(sp.sheet))
  const requested = Array.isArray(sp.column) ? sp.column : [sp.column]
  for (const id of requested.slice(0,2)) if (field(id)) params.append('column',field(id))
  if (!params.has('sheet') && !params.has('column')) return
  if (sp.diff === '1') params.set('diff','1')
  return base + '?' + params + '#technical-sheet'
}

export function DetailTechnical({lang,technical,industry,product,href,back,links,inquiryHref,sp}: TechnicalProps) {
  const en = lang === 'en'
  const sheet = technical?.sheet
  const columns = technical?.columns ?? []
  const sheets = industry.technical?.sheets ?? []
  const tabs = <div className="xt-options">
    {sheets.map(s => <a key={s.id} href={sheetLink(href,s)} aria-current={sheet === s ? 'page' : undefined}>{s.title} · {s.version}</a>)}
    <a href={back}>{en ? 'Back to product' : '返回产品详情'}</a>
  </div>
  if (!sheet || technical?.issue || !columns.length) return <section className="pad xt-sec tech" role="status" id="technical-sheet">
    <h1>{en ? 'Technical specifications' : '技术指标'}</h1>
    <p>{technical?.issue === 'column' ? (en ? 'Select up to two distinct published columns.' : '请选择本表已发布的列，最多两列，不能重复。')
      : (en ? 'This sheet is unavailable in the current language.' : '该指标表在当前语言下不可用。')}</p>
    {tabs}
    <Action href={retryLink(href,sp)}>{en ? 'Retry' : '重新加载'}</Action>
  </section>
  const pair = columns.length === 2
  const diff = pair && technical?.diff === '1'
  const rows = technicalRows(sheet,columns)
  const differences = rows.filter(row => row.state === 'different')
  const visible = diff ? differences : rows
  const missing = rows.filter(row => row.state === 'missing').length
  const incomparable = rows.filter(row => row.state === 'incomparable').length
  const noComparison = pair && missing + incomparable === rows.length
  const support = inquiryHref || links.contact
  const source = new URLSearchParams(href.split('?')[1])
  const context:Record<string,string> = {product:product.slug,version:sheet.version}
  for (const key of sourceFilters) {
    const value = field(source.get(key))
    if (value) context['from-'+key] = value
  }
  const infoLink = (path?:string) => path && sheetLink(detailLink(path,context),sheet,columns,diff).split('#')[0]
  const methods = infoLink(links.methods)
  const documents = infoLink(links.downloads)
  const current = columns[0]
  const second = sheet.columns.find(c => c.id !== current.id)
  const use = columnUse(current)
  const art = use && useArt[use]
  const r14 = sheet.id === 'r14-needle-coke'
  const applicationPair = r14 && pair && columns.some(c => columnUse(c) === 'nipple') && columns.some(c => columnUse(c) === 'electrode')
  const props = {lang,sheet,columns,href}
  return <div className={'tech' + (en ? ' r15' : '')} id="technical-sheet" tabIndex={-1}
    data-sheet-id={sheet.id} data-sheet-version={sheet.version}>
    {pair ? <section className="pad xt-sec xt-top xt-comp">
      <article><div className="route">{en ? 'Product selection' : 'Specification Comparison'}</div>
        <h1>{sheet.title}</h1>
        <p role="status">{en ? differences.length + ' of ' + rows.length + ' limits differ.' :
          (applicationPair ? '对照电极本体与螺纹接头两种用途，' : '') + rows.length + ' 项指标中有 ' + differences.length + ' 项限值不同。'}
          {!!missing && (en ? ' · Incomplete ' + missing : ' · 缺值 ' + missing + ' 项')}
          {!!incomparable && (en ? ' · Not directly comparable ' + incomparable : ' · 不可直接比较 ' + incomparable + ' 项')}
        </p>
      </article>
      <Pair {...props} samples={industry.technical?.samples ?? []}/>
    </section> : <section className="pad xt-sec xt-top xt-sheet white">
      <article><div className="route">Technical Data Sheet</div>
        <h1>{r14 && art && !en ? <>{use === 'electrode' ? '石墨电极' : art.part}用<br/>油系针状焦</> : columnLabel(sheet,current,lang)}</h1>
        <p>{r14 && !en && links.ownerName ? links.ownerName+'　 / 　公开用途指标表' : sheet.title}</p>
        <div className="xt-act">
          <div className="xt-print"><TechnicalPrint lang={lang}/></div>
          {second && <Action icon="swap" href={sheetLink(href,sheet,[current,second])}>
            {en ? 'Compare' : r14 ? '对照两种用途' : '对照'}
          </Action>}
        </div>
      </article>
      {art && <figure className="xt-render"><img className="shot" src={carbonAsset(art.small)} alt=""/>
        <figcaption>{en ? art.partEn + ' · Illustration' : (use === 'nipple' ? '螺纹接头' : use === 'electrode' ? '电极本体' : art.part) + '　 / 　应用示意'}</figcaption>
      </figure>}
    </section>}
    <section className={pair ? 'pad xt-data' : 'pad xt-sec xt-sheetbody'}>
      {sheet.columns.length > 2 && <ColumnPicker {...props} diff={diff}/>}
      {pair ? <div className="xt-controls flex">
        <div className="xt-mode">
          <a href={sheetLink(href,sheet,columns,true)} aria-current={diff ? 'page' : undefined} className={diff ? 'xt-is' : undefined}>
            <span>{en ? 'Differences' : '只看差异'}</span></a>
          <a href={sheetLink(href,sheet,columns)} aria-current={!diff ? 'page' : undefined} className={diff ? undefined : 'xt-is'}>
            <span>{en ? 'All ' + rows.length : '全部 ' + rows.length + ' 项'}</span></a>
        </div>
        <div className="row">
          <a href={sheetLink(href,sheet,[columns[1],columns[0]],diff)}><span className="row"><Mark icon="swap"/>{en ? 'Swap' : '交换列'}</span></a>
          <TechnicalPrint lang={lang}/>
        </div>
      </div> : <div className="xt-shcap flex"><h2>{en ? 'Technical specifications' : '技术指标'}</h2>
        <Action href={methods} icon="document">{en ? 'Test methods' : '检验方法'}</Action>
      </div>}
      {noComparison && <p role="status">{en ? 'No directly comparable values.' : '暂无可直接比较的指标。'}</p>}
      {!!visible.length && <Matrix {...props} rows={visible} methods={methods}/>}
      {!visible.length && !noComparison && <p role="status">{diff
        ? (en ? 'No differences among comparable values.' : '可直接比较的限值中没有差异。')
        : (en ? 'No specifications have been published.' : '暂未发布可查指标。')}</p>}
      <article className="xt-sources"><div>
        <p>{sheet.version} · {en ? 'For selection only. Refer to the test report for batch results.' : '表中数值为选型参考，非批次实测值。'}</p>
        {r14 && !diff && rows.some(row => row.id === 'tappedDensity' && row.cells.some(cell => cell?.pending)) &&
          <p>{en ? 'Verify the original tapped density limit. The test condition does not specify delivery size.'
            : '振实密度限值使用前请复核。试验条件不代表交付粒度。'}</p>}
      </div><Action href={documents}>{en ? 'View source' : '核对原表'}</Action></article>
    </section>
    {applicationPair && diff && <LimitNote rows={differences} columns={columns} lang={lang} inquiryHref={support}/>}
    {pair ? <>
      {(!diff || !applicationPair) && <div className="pad xt-more flex">
        <Action href={methods} icon="document">{en ? 'Test methods' : '查阅检验方法'}</Action>
        <Action href={support} primary>{en ? 'Ask about testing' : '咨询技术指标'}</Action>
      </div>}
      <section className="pad xt-sec xt-duos">{columns.map(c => {
        const kind = columnUse(c)
        return <a key={c.id} href={sheetLink(href,sheet,[c])}><article>
          {kind && <img src={carbonAsset(useArt[kind].small)} alt="" className="shot"/>}
          <div><small>{en ? 'Specification sheet' : c.kind === 'grade' ? '牌号指标表' : '用途指标表'}</small>
            <h3>{columnLabel(sheet,c,lang)}</h3></div><Mark/>
        </article></a>
      })}</section>
    </> : <section className="pad xt-sec xt-split xt-tint">
      <article className="xt-title"><div className="route">Product support</div><h2>{en ? 'Documents and support' : '查阅与咨询'}</h2></article>
      <div className="xt-rows">
        {documents && <a href={documents}><article><em>01</em><div><h3>{en ? 'Documents' : '资料与资质'}</h3>
          <p>{en ? 'View technical documents' : '返回技术资料目录'}</p></div><Mark/></article></a>}
        {support && <a href={support}><article><em>02</em><div><h3>{en ? 'Enquire' : '向业务部门咨询'}</h3>
          <p>{en ? 'Confirm application, grade and batch records' : '核实用途、品级与批次文件'}</p></div><Mark/></article></a>}
      </div>
    </section>}
    {tabs}
  </div>
}
