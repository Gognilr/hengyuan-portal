import React from 'react'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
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
  id:number; revision:string; formKey:string; name:string; slug:string
  tab:string; detail:string; original:string; checklist?:string
}
export type PriceDirectory = { choices:Choice[]; requested?:Choice|null }

// RD10 order is a presentation choice for the original files, never an
// assignment of a substance, form, grade, price or supply status.
const order = ['maleic-anhydride','isobutane','propane','c5-fraction']
const rank = (slug:string) => order.includes(slug) ? order.indexOf(slug) : order.length
export function priceDirectory(products:readonly ProductRow[],root:string,listing:string,lang:Locale,
  query:SearchParams,checklist:boolean):PriceDirectory {
  const choices:Choice[] = []
  for (const row of [...products].sort((a,b)=>rank(a.slug)-rank(b.slug))) {
    const path = productPath(row.slug)
    if (row.entryKind === 'service' || !path || !row.name?.trim()) continue
    const original = root + path + (lang==='en' ? '?lang=en' : '')
    const forms = publicFormNames(row.forms)
    for (const [formKey,name] of [['',row.name],...forms]) {
      const tab = new URLSearchParams({quoteProduct:String(row.id)})
      const contact = new URLSearchParams({product:row.slug})
      if (formKey) { tab.set('quoteForm',formKey); contact.set('form',formKey) }
      if (lang==='en') contact.set('lang','en')
      choices.push({id:row.id,revision:row.updatedAt,formKey,name,slug:row.slug,original,
        detail:productFormHref(original,formKey || undefined),
        tab:listing+(listing.includes('?') ? '&' : '?')+tab+'#pricing',
        checklist:checklist ? root+'/contact?'+contact+'#checklist' : undefined})
    }
  }
  if (query.quoteProduct === undefined && query.quoteForm === undefined) return {choices}
  const requested = choices.find(item=>String(item.id)===query.quoteProduct && (item.formKey || undefined)===query.quoteForm)
  return {choices,requested:requested ?? null}
}

const applies = (row:PublicQuote,choice:Choice) =>
  row.product === choice.id && row.formKey === choice.formKey && row.productRevision === choice.revision

function priceBlocks(rows:PublicQuote[],now:number) {
  const series = quoteSeries(rows,now)
  const groups:PublicQuote[][] = []
  const byUnit = new Map<string,PublicQuote[]>()
  for (const group of series) {
    if (group.length !== 1) { groups.push(group); continue }
    // Two isolated units may share the RD43 table, never an axis or series.
    const key = quoteKey({...group[0],unitCode:''})
    const unitRows = byUnit.get(key)
    if (unitRows) unitRows.push(group[0])
    else { byUnit.set(key,group); groups.push(group) }
  }
  return groups
}

function QuoteBlock({rows,lang,choice,current}:{
  rows:PublicQuote[]; lang:Locale; choice?:Choice; current:Set<number>
}) {
  const en = lang==='en'
  const list = [...rows].sort((a,b)=>Date.parse(b.quotedAt)-Date.parse(a.quotedAt))
  const first = list[0]
  const units = [...new Set(list.map(row=>row.unitCode))]
  const mixed = units.length>1
  const trend = !mixed && comparableSeries(rows)
  const title = mixed ? (en ? 'Different units' : '计量单位不同') : trend ? (en ? 'Comparable prices' : '同口径价格')
    : rows.length === 1 ? (en ? 'Single price record' : '单次价格记录') : (en ? 'Price records' : '价格记录')
  const currency = first.currency==='CNY' && !en ? '元' : first.currency
  const amount = (row:PublicQuote) => <>{quotedAmount(row.price,lang)} <small>{currency} / {row.unitCode}</small></>
  return <section className={s.block}>
    <div>
      <p className={s.label}>{choice?.name || first.gradeName}<span>/</span>{first.gradeCode}</p>
      <h3>{title}</h3>
      <p className={s.terms}>{[!en && first.currency==='CNY' ? '人民币' : first.currency,first.deliveryTerm,
        mixed ? (en ? 'Multiple units' : '多种单位') : currency+' / '+first.unitCode].join('　 /　 ')}</p>
      <p className={s.terms}>{[first.quoteKind,first.taxBasis,first.deliveryPlace,!choice && first.formKey].filter(Boolean).join(' · ')}</p>
      {trend ? <div className={s.chart}><QuoteTrend rows={rows} lang={lang} color="#e32b19"/></div> :
        mixed ? <p className={s.amount}>{units.join('　≠　')}</p> :
          rows.length===1 && current.has(first.id) ? <p className={s.amount}>{amount(first)}</p> : null}
    </div>
    <div>
      <table aria-label={title}>
        <thead><tr>{(en ? ['Date','Source','Price'] : ['日期','记录','价格']).map(label=>
          <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{list.map(row=><tr key={row.id}>
          <th scope="row"><time dateTime={row.quotedAt}>{row.quotedAt.slice(0,10).replaceAll('-','.')}</time>
            {!current.has(row.id) && <small>{en?'Historical':'历史'}</small>}</th>
          <td>{row.sourceRef}</td><td><strong>{amount(row)}</strong></td>
        </tr>)}</tbody>
      </table>
      <p className={s.notice}>{mixed ? (en ? 'Different units are shown separately without a combined trend.' :
        '计量单位不同，分开列示，不绘制合并趋势。') : trend ? (en ? 'All plotted records use the same pricing terms.' :
        '记录的产品、形态、等级、币种、税费、交付方式及单位一致。') : rows.length === 1 ?
          (en ? 'Only one record is available. No trend is shown.' : '当前仅一条记录，暂不生成价格走势。') :
          (en ? 'These records cannot be compared.' : '记录无法独立比较，暂不生成价格走势。')}</p>
      <details className={s.periods}>
        <summary>{en ? 'Validity and notes' : '有效期与说明'}</summary>
        {list.map(row=><p key={row.id}>{[row.sourceRef,row.gradeName].join(' · ')}<br/>
          <time dateTime={row.quotedAt}>{row.quotedAt.slice(0,16).replace('T',' ')}</time> – {' '}
          <time dateTime={row.validUntil}>{row.validUntil.slice(0,16).replace('T',' ')}</time> UTC
          {row.note && <><br/>{row.note}</>}</p>)}
      </details>
    </div>
  </section>
}

function EmptyPrice({choice,lang,stale}:{choice?:Choice;lang:Locale;stale:boolean}) {
  const en = lang==='en'
  // RD10 and RD01 share the exact R14 maleic-d.png master (R-M20).
  const maleic = choice?.slug==='maleic-anhydride' && !choice.formKey
  const model = maleic && scenePoster('molecule','RD01',lang)
  return <section className={s.empty}>
    <div>
      <p className={s.label}>{choice?.name && <>{choice.name}<span>/</span></>}{en?'Price lookup':'价格查询'}</p>
      <h3>{en?'No public price available':'暂无公开价格'}</h3>
      {stale ? <p>{en ? 'The selected product or form is unavailable. Please select again.' :
        '所选产品或形态已不可用，请重新选择。'}</p> : choice && <p>{en ?
        'Please prepare the required form, quantity, expected delivery date and destination.' :
        (maleic ? '如需了解顺酐或固酐的价格，' : '')+'请备好所需形态、数量、期望到货时间与收货地区。'}</p>}
      {choice?.checklist && <a href={choice.checklist}>{en?'Plan an enquiry':'准备询价清单'}<ArrowRight aria-hidden="true"/></a>}
    </div>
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
  const included = (row:PublicQuote) => choice ? applies(row,choice) : requested !== null && !choices.length
  const current = new Set(active.filter(included).map(row=>row.id))
  const blocks = priceBlocks([...active,...archived].filter(included),now)
  const live = (group:PublicQuote[]) => group.some(row=>current.has(row.id))
  const past = blocks.filter(group=>!live(group))
  const block = (rows:PublicQuote[])=><QuoteBlock key={rows[0].id} rows={rows} lang={lang} choice={choice} current={current}/>
  return <section className={s.ledger} id="pricing" aria-labelledby="prices" tabIndex={-1}>
    <header className={s.banner}>
      <div className={s.wrap}>
        <p className={s.label}>{en?'Chemicals':'化工产品'}<span>/</span>{en?'Business services':'商务服务'}</p>
        <h2 id="prices" tabIndex={-1}>{en?'Product prices':'产品价格'}</h2>
        <p>{en?'Look up public prices by product. Confirm the batch, destination and unit before enquiring.' :
          '按产品查询公开价格。批次、交付地点和计量单位请在询价前确认。'}</p>
      </div>
    </header>
    {choices.length>1 && <nav className={s.tabs} aria-label={en?'Prices by product':'按产品查询价格'}>
      <div className={s.wrap}>{choices.map(item=><a key={item.tab} href={item.tab}
        aria-current={item===choice?'page':undefined}>{item.name}</a>)}</div>
    </nav>}
    <div className={s.wrap}>
      {current.size ? blocks.filter(live).map(block) : <EmptyPrice choice={choice} lang={lang} stale={requested===null}/>}
      {past.length>0 && <details className={s.history}>
        <summary>{en?'Historical prices':'历史报价'}</summary>{past.map(block)}
      </details>}
    </div>
    {choice && <section className={s.support}>
      <div className={s.wrap}>
        <div><p className={s.label}>{en?'Purchasing support':'采购支持'}</p><h3>{en?'Before enquiring':'询价之前'}</h3></div>
        <div>
          <a href={choice.original}><span>01</span><b>{en?'Specifications and units':'规格与单位'}</b>
            <span>{en?'Check the data basis':'核对数据口径'}</span><ArrowUpRight aria-hidden="true"/></a>
          <a href={choice.detail}><span>02</span><b>{en?'Supply information':'供应说明'}</b>
            <span>{en?'Review supply status':'了解不同供应状态'}</span><ArrowUpRight aria-hidden="true"/></a>
        </div>
      </div>
    </section>}
  </section>
}
