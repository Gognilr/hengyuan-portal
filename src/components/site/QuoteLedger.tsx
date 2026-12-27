import React from 'react'
import { ProductGradeInquiryButton } from '../ProductGradeInquiryButton'
import type { Locale } from '../../lib/design/public-model'
import { quoteHistories } from '../../lib/trust/records'
import { priceTerms, quotedAmount, quoteLedger, type PublicQuote as Quote } from '../../lib/trust/quotes'
import { QuoteTrend } from './QuoteTrend'
import type { PriceDirectory, RuilaiQuotes } from './RuilaiQuotes'

function displayPrice(row: Quote, lang: Locale) {
  return row.currency + ' ' + quotedAmount(row.price,lang) + ' / ' + row.unitCode
}

/** Only render approved amounts. Histories use the domain comparator, not a visual grouping by name. */
export function QuoteLedger({ prices, siteId, lang, primary, canInquire, standalone, ruilai }: {
  prices: { active: Quote[]; archived: Quote[] }; siteId: string | number; lang: Locale
  primary: string; canInquire: boolean; standalone: boolean
  ruilai?: { directory: PriceDirectory; Component: typeof RuilaiQuotes }
}) {
  const en = lang === 'en'
  const now = Date.now()
  const {active,archived} = quoteLedger([...prices.active,...prices.archived],Number(siteId),now)
  if (ruilai) {
    const { Component, directory } = ruilai
    return <Component active={active} archived={archived} lang={lang} directory={directory} now={now}/>
  }
  const history = quoteHistories([...active, ...archived],now)
  function rows(list: Quote[], current: boolean) {
    return <ul className="hyp-quotes">
      {list.map(row => <li key={row.id}>
        <div>
          <h3>{[row.gradeName,row.formKey,row.gradeCode].filter(Boolean).join(' · ')}</h3>
          <p>{displayPrice(row, lang)}</p>
          {!current && <p>{Date.parse(row.validUntil) <= now ? (en ? 'Expired' : '已过期') : (en ? 'Archived' : '已归档')}</p>}
        </div>
        <div>
          <dl className="hyp-product-specs">
            <div><dt>{en ? 'Validity' : '有效期'}</dt><dd>
              <time dateTime={row.quotedAt}>{row.quotedAt.slice(0,16).replace('T',' ')}</time>
              {en ? ' to ' : ' 至 '}
              <time dateTime={row.validUntil}>{row.validUntil.slice(0,16).replace('T',' ')} UTC</time>
            </dd></div>
            <div><dt>{en ? 'Terms' : '报价条件'}</dt><dd>{priceTerms(row)}</dd></div>
            <div><dt>{en ? 'Source' : '来源单号'}</dt><dd>{row.sourceRef}</dd></div>
            {row.note && <div><dt>{en ? 'Note' : '备注'}</dt><dd>{row.note}</dd></div>}
          </dl>
          {canInquire && current && <ProductGradeInquiryButton
            productInterest={[row.gradeName,row.formKey,row.gradeCode].filter(Boolean).join(' · ')} primaryColor={primary}
            label={en ? 'Enquire' : '询价'} />}
        </div>
      </li>)}
    </ul>
  }
  // Keep legacy #pricing links and the published #prices section destination.
  return <section className="hyb-wrap hyp-ledger scroll-mt-28" id="pricing" aria-labelledby="prices" tabIndex={-1}>
    <h2 id="prices" className="scroll-mt-28" tabIndex={-1}>{standalone ? (en ? 'Current quotes' : '当期报价') :
      (en ? 'Approved reference prices' : '核准参考报价')}</h2>
    {active.length ? rows(active, true) :
      <p>{en ? 'No current prices have been approved.' : '暂无当期核准报价。'}</p>}
    {archived.length > 0 && <details>
      <summary>{en ? 'Archived quotes' : '历史报价'} ({archived.length})</summary>
      {rows(archived, false)}
    </details>}
    {history.length > 0 ? history.map(group => {
      const first = group[0]
      const name = [first.gradeName,first.formKey,first.gradeCode, first.currency + '/' + first.unitCode, priceTerms(first)]
        .filter(Boolean).join(' · ')
      return <details key={first.id}>
        <summary>{name} · {en ? 'Approved quote history' : '核准报价历史'}</summary>
        <QuoteTrend rows={group} lang={lang} color={primary}/>
        <div className="hyp-history" role="region" aria-label={name} tabIndex={0}>
          <table>
            <caption>{name}</caption>
            <thead><tr>
              <th scope="col">{en ? 'Effective date' : '生效日期'}</th>
              <th scope="col">{en ? 'Unit price' : '挂牌单价'}</th>
              <th scope="col">{en ? 'Source' : '来源单号'}</th>
            </tr></thead>
            <tbody>{group.map(row => <tr key={row.id}>
              <th scope="row">{row.quotedAt.slice(0, 10)}</th><td>{quotedAmount(row.price,lang)}</td><td>{row.sourceRef}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>
    }) : (active.length || archived.length) ? <p>
      {en ? 'Insufficient comparable approved quotes for a trend.' : '暂无足够的同口径核准历史报价，不展示走势。'}
    </p> : null}
  </section>
}
