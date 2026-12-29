import React from 'react'
import { Icon, Threads } from './ruilai-d/Icon'
import { Tag, targetHref } from './ruilai-d/CatalogueParts'
import { appendParams } from './ruilai-d/CorporateParts'
import { ServiceRows } from './ruilai-d/Service'
import { ServiceReturn } from './ruilai-d/ServiceReturn'
import type { RuilaiLinks } from './ruilai-d/model'
import { QuoteWindow } from './ruilai-d/QuoteWindow'
import type { Product } from '@/payload-types'
import type { Locale } from '@/lib/design/public-model'
import { scenePoster } from '@/lib/design/scene-posters'
import { publicFormNames } from '@/lib/site/applications'
import { productFormHref, productPath } from '@/lib/site/product-routes'
import { quoteKey, quotedAmount, type PublicQuote } from '@/lib/trust/quotes'
import { comparableSeries, quoteSeries } from '@/lib/trust/records'
import type { SearchParams } from './operation-paths'
import { QuoteTrend } from './QuoteTrend'
import s from './QuoteLedger.module.css'

type ProductRow = Pick<Product,'id'|'name'|'slug'|'forms'|'entryKind'|'updatedAt'>
type Choice = {
  id:number; revision:string; formKey:string; name:string; productName:string; slug:string
  tab:string; detail:string; specifications:string; supply:string; checklist?:string; maleic:boolean; solidAvailable:boolean
}
export type PriceDirectory = { choices:Choice[]; requested?:Choice|null; standalone?:boolean; independent?:boolean; prices?:string }

// RD10 order is a presentation choice for the original files, never an
// assignment of a substance, form, grade, price or supply status.
const order = ['maleic-anhydride','isobutane','propane','c5-fraction']
const rank = (slug:string) => order.includes(slug) ? order.indexOf(slug) : order.length
export function priceDirectory(products:readonly ProductRow[],root:string,listing:string,lang:Locale,
  query:SearchParams,checklist:boolean,links?:RuilaiLinks):PriceDirectory {
  const choices:Choice[] = []
  const independent = links ? !links.products : !products.length
  const standalone = independent || query.tab==='prices' || query.quoteProduct!==undefined || query.quoteForm!==undefined
  for (const row of [...products].sort((a,b)=>rank(a.slug)-rank(b.slug))) {
    const path = productPath(row.slug)
    if (row.entryKind === 'service' || !path || !row.name?.trim()) continue
    const original = root + path + (lang==='en' ? '?lang=en' : '')
    const forms = publicFormNames(row.forms)
    for (const [formKey,name] of [['',row.name],...forms]) {
      const tab = new URLSearchParams({quoteProduct:String(row.id)})
      if (formKey) tab.set('quoteForm',formKey)
      const selection = {slug:row.slug,formKey:formKey || undefined}
      const detail = productFormHref(original,selection.formKey)
      const planner = links ? links.inquiry : checklist ? root+'/contact'+(lang==='en'?'?lang=en':'')+'#checklist' : undefined
      const destination = targetHref(planner,selection)
      choices.push({id:row.id,revision:row.updatedAt,formKey,name,productName:row.name,slug:row.slug,detail,
        maleic:!formKey && (links ? original===links.maleic : row.slug==='maleic-anhydride'),
        solidAvailable:!!links?.solid,
        specifications:targetHref(links?.specifications,selection) ?? detail+'#documents',
        supply:links?.supply ?? detail+'#availability',
        tab:listing+(listing.includes('?') ? '&' : '?')+tab+'#pricing',
        checklist:destination && /[?&]view=RD39(?:&|$)/.test(destination)
          ? appendParams(destination,{dept:'price'}) : destination})
    }
  }
  if (links) {
    const slots = [links.maleic,links.solid,links.isobutane,links.propane,links.c5]
    const position = (item:Choice)=>slots.includes(item.detail) ? slots.indexOf(item.detail) : slots.length
    choices.sort((a,b)=>position(a)-position(b))
  }
  const directory = {choices,standalone,independent,prices:links?.prices}
  if (query.quoteProduct === undefined && query.quoteForm === undefined) return directory
  const requested = choices.find(item=>String(item.id)===query.quoteProduct && (item.formKey || undefined)===query.quoteForm)
  return {...directory,requested:requested ?? null}
}

const applies = (row:PublicQuote,choice:Choice) =>
  row.product === choice.id && row.formKey === choice.formKey && row.productRevision === choice.revision

function priceBlocks(rows:PublicQuote[],now:number,current:Set<number>) {
  const series = quoteSeries(rows,now)
  const groups:PublicQuote[][] = []
  const byUnit = new Map<string,PublicQuote[]>()
  for (const group of series) {
    if (group.length !== 1) { groups.push(group); continue }
    // Two isolated units may share the RD43 table, never an axis or series.
    const key = String(current.has(group[0].id))+quoteKey({...group[0],unitCode:''})
    const unitRows = byUnit.get(key)
    if (unitRows) unitRows.push(group[0])
    else { byUnit.set(key,group); groups.push(group) }
  }
  return groups
}

function beijing(value:string) {
  return new Date(Date.parse(value)+8*3600000).toISOString().slice(0,-1).replace('T',' ').replace(/\.000$/,'')
}

function QuoteBlock({rows,lang,choice,current}:{
  rows:PublicQuote[]; lang:Locale; choice?:Choice; current:Set<number>
}) {
  const en = lang==='en'
  const list = [...rows].sort((a,b)=>Date.parse(b.quotedAt)-Date.parse(a.quotedAt))
  const first = list[0]
  const units = [...new Set(list.map(row=>row.unitCode))]
  const mixed = units.length>1
  const trend = !mixed && list.some(row=>current.has(row.id)) && comparableSeries(rows)
  const title = mixed ? (en ? 'Different units' : '计量单位不同') : trend ? (en ? 'Comparable prices' : '同口径价格')
    : rows.length === 1 ? (en ? 'Single price record' : '单次价格记录') : (en ? 'Price records' : '价格记录')
  const currency = first.currency==='CNY' && !en ? '元' : first.currency
  const amount = (row:PublicQuote) => <>{quotedAmount(row.price,lang)} <small>{currency} / {row.unitCode}</small></>
  return <section className={s.block+' section'} data-scene={mixed?'RD43':trend?'RD42':rows.length===1?'RD41':undefined}>
    <div>
      <Tag a={choice?.name || first.gradeName} b={first.gradeName===first.gradeCode ? first.gradeCode : first.gradeName+' · '+first.gradeCode}/>
      <h2>{title}</h2>
      <p className={s.terms}>{[!en && first.currency==='CNY' ? '人民币' : first.currency,first.deliveryTerm,
        mixed ? (en ? 'Multiple units' : '多种单位') : currency+' / '+first.unitCode].join('　 /　 ')}</p>
      <p className={s.terms}>{[first.quoteKind,first.taxBasis,first.deliveryPlace,!choice && first.formKey].filter(Boolean).join(' · ')}</p>
      {trend ? <div className={s.chart}><QuoteTrend rows={rows} lang={lang} color="#e72b1b" ruilai/></div> :
        mixed ? <p className={s.amount}>{units.join('　≠　')}</p> :
          rows.length===1 && current.has(first.id) ? <p className={s.amount}>{amount(first)}</p> : null}
    </div>
    <div>
      <table aria-label={title}>
        <thead><tr>{(en ? ['Date','Source','Price'] : ['日期','记录','价格']).map(label=>
          <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{list.map(row=><tr key={row.id}>
          <th scope="row"><time dateTime={row.quotedAt}>{beijing(row.quotedAt).slice(0,10).replaceAll('-','.')}</time>
            {!current.has(row.id) && <small>{en?'Historical':'历史'}</small>}</th>
          <td>{row.sourceRef}</td><td><strong>{amount(row)}</strong></td>
        </tr>)}</tbody>
      </table>
      {list.some(row=>current.has(row.id)) && <p className="ui-notice">{mixed ? (en ? 'Different units are shown separately without a combined trend.' :
        '计量单位不同，分开列示，不绘制合并趋势。') : trend ? (en ? 'All plotted records use the same pricing terms.' :
        '记录的产品、形态、等级、币种、税费、交付方式及单位一致。') : rows.length === 1 ?
          (en ? 'Only one record is available. No trend is shown.' : '当前仅一条记录，暂不生成价格走势。') :
          (en ? 'These records cannot be compared.' : '记录无法独立比较，暂不生成价格走势。')}</p>}
      <details className={s.periods}>
        <summary>{en ? 'Source, validity and notes' : '来源、有效期与说明'}</summary>
        {list.map(row=><p key={row.id}>{en?'Source · ':'来源单号　'}{row.sourceRef}<br/>
          {choice && <>{en?'Product · ':'产品　'}{choice.productName}<br/></>}
          {row.formKey && <>{en?'Form · ':'交付形态　'}{choice?.name ?? row.formKey}<br/></>}
          {[row.gradeName,row.gradeCode].join(' · ')}<br/>
          {[row.deliveryPlace,row.deliveryTerm,row.taxBasis,row.quoteKind].join(' · ')}<br/>
          <time dateTime={row.quotedAt}>{beijing(row.quotedAt)}</time> – {' '}
          <time dateTime={row.validUntil}>{beijing(row.validUntil)}</time> {en?'UTC+8':'北京时间'}
          {row.note && <><br/>{row.note}</>}</p>)}
      </details>
    </div>
  </section>
}

function EmptyPrice({choice,lang,stale}:{choice?:Choice;lang:Locale;stale:boolean}) {
  const en = lang==='en'
  // RD10 and RD01 share the exact R14 maleic-d.png master (R-M20).
  const maleic = choice?.maleic
  const model = maleic && scenePoster('molecule','RD01',lang)
  return <section className={s.empty+' section'} data-scene="RD10">
    <ServiceReturn>
      <Tag a={choice?.name || (en?'Price lookup':'价格查询')} b={choice ? en?'Price lookup':'价格查询' : undefined}/>
      <h2 className="hd">{en?'No public price available':'暂无公开价格'}<i/></h2>
      {stale ? <p>{en ? 'The selected product or form is unavailable. Please select again.' :
        '所选产品或形态已不可用，请重新选择。'}</p> : choice && <p>{en ?
        'Please prepare the required form, quantity, expected delivery date and destination.' :
        (maleic && choice.solidAvailable ? '如需了解顺酐或固酐的价格，' : '')+'请备好所需形态、数量、期望到货时间与收货地区。'}</p>}
      {choice?.checklist && <a className="cta red" id={'price-'+choice.id+(choice.formKey?'-'+choice.formKey:'')} data-rd-return
        href={choice.checklist}>{en?'Plan an enquiry':'准备询价清单'}<Icon name="ar"/></a>}
    </ServiceReturn>
    {model && <picture><source media="(max-width: 700px)" srcSet={scenePoster('molecule','RD01',lang,'phone')?.src}/>
      <img src={model.src} width={model.width} height={model.height} alt={model.alt} loading="lazy"/></picture>}
  </section>
}

export function RuilaiQuotes({active,archived,directory,lang,now}:{
  active:PublicQuote[]; archived:PublicQuote[]; directory:PriceDirectory; lang:Locale; now:number
}) {
  const en = lang==='en'
  const {choices,requested} = directory
  const choice = requested === undefined ? choices.find(item=>active.some(row=>applies(row,item))) ??
    choices.find(item=>archived.some(row=>applies(row,item))) ?? choices[0] : requested ?? undefined
  const included = (row:PublicQuote) => choice ? applies(row,choice) : requested !== null && !!directory.independent
  const current = new Set(active.filter(included).map(row=>row.id))
  const blocks = priceBlocks([...active,...archived].filter(included),now,current)
  const cutoff = active.filter(included).map(row=>row.validUntil).sort()[0]
  const live = (group:PublicQuote[]) => group.some(row=>current.has(row.id))
  const past = blocks.filter(group=>!live(group))
  const block = (rows:PublicQuote[])=><QuoteBlock key={rows[0].id} rows={rows} lang={lang} choice={choice} current={current}/>
  const Heading = directory.standalone ? 'h1' : 'h2'
  return <section className={'rd-site rd-service '+s.ledger} id="pricing" aria-labelledby="prices" tabIndex={-1}
    data-embedded={Heading==='h2' || undefined}>
    <header className={'pad ui-lead fit '+s.banner}>
      <Threads/><article>
        <Tag a={en?'Chemicals':'化工产品'} b={en?'Business services':'商务服务'}/>
        <Heading className="hd" id="prices" tabIndex={-1}>{en?'Product prices':'产品价格'}<i/></Heading>
        <p>{en?'Look up public prices by product. Confirm the batch, destination and unit before enquiring.' :
          '按产品查询公开价格。批次、交付地点和计量单位请在询价前确认。'}</p>
      </article>
    </header>
    {(choices.length>1 || requested===null) && <nav className="ui-tabs pad" aria-label={en?'Prices by product':'按产品查询价格'}>
      {!choices.length && directory.prices && <span><a href={directory.prices}>{en?'Product prices':'产品价格'}</a></span>}
      {choices.map(item=><span key={item.tab} className={item===choice?'selected':undefined}>
        <a href={item.tab} aria-current={item===choice?'page':undefined}>{item.name}</a></span>)}
    </nav>}
    <div className="pad">
      <QuoteWindow key={cutoff} until={cutoff} serverTime={now} href={choice?.tab ?? directory.prices}
        standalone={directory.standalone} lang={lang}>
      {current.size ? blocks.filter(live).map(block) : <EmptyPrice choice={choice} lang={lang} stale={requested===null}/>}
      {past.length>0 && <details className={s.history}>
        <summary>{en?'Historical prices':'历史报价'}</summary>{past.map(block)}
      </details>}
      </QuoteWindow>
    </div>
    {choice && <ServiceRows title={en?'Before enquiring':'询价之前'} label={en?'Purchasing support':'采购支持'} rows={[
      {href:choice.specifications,title:en?'Specifications and units':'规格与单位',note:en?'Check the data basis':'核对数据口径'},
      {href:choice.supply,title:en?'Supply information':'供应说明',note:en?'Review supply status':'了解不同供应状态'},
    ]}/>}
  </section>
}
