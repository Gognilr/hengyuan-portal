import React from 'react'
import { OriginalDownload } from '../../OriginalDownload'
import { supplyLabel } from '../../../lib/site/applications'
import { PublicFigure } from '../builder-primitives'
import type { ListingFilters } from '../operation-paths'
import { carbonAsset } from './assets'
import { Action, Mark } from './DetailActions'
import { cardHref, productAnchor, type CatalogueView } from './catalogue-model'

export function Art({ id, lead }: { id: string; lead?: boolean }) {
  const src = carbonAsset(id)
  return src ? <img className="shot" src={src} alt="" loading={lead ? 'eager' : 'lazy'} /> : null
}

export function Opening({ route, title, children }: { route: string; title: string; children?: React.ReactNode }) {
  return <div className="opening pad"><div><div className="route">{route}</div><h2>{title}</h2></div>{children && <p>{children}</p>}</div>
}

export function Paths({ items }: { items: { href?: string; label: string; id?: string }[] }) {
  const available = items.filter(item => item.href)
  return available.length ? <div className="pathlist">{available.map(({ href, label, id }, index) =>
    <a className="flex" href={href} id={id} key={id ?? href}>
      <em>{String(index + 1).padStart(2, '0')}</em><span>{label}</span><Mark />
    </a>)}</div> : null
}

export function CategoryGrid({ items, en }: { items: CatalogueView['categories']; en: boolean }) {
  return <section className="catgrid">{items.map(({ value, label, design, href }) =>
    <a className="citem" key={value} href={href}>
      {design && <figure><Art id={design.image} /></figure>}
      <div>{!en && design && <small>{design.title}</small>}<h3>{label}</h3></div>
      <Mark />
    </a>)}</section>
}

export function Shelf({ view, cards, filters, page }: {
  view: CatalogueView; cards: CatalogueView['all']; filters?: ListingFilters; page?: number
}) {
  const { en, compare, downloads, siteSlug, lang } = view
  return <div className="shelf">{cards.map(row => {
    const { sample, target, record } = row
    const anchor = productAnchor(row)
    const href = cardHref(view, row, filters, page)
    const image = sample ? sample.image : record?.image
    const identifier = sample?.particleSize || sample?.processing
    const description = identifier ? (en ? 'Catalogue label · ' : '目录标识　') + identifier
      : sample && image ? (en ? 'Sample photograph' : '样品实拍') : target?.productName || row.seriesCode || row.category?.name
    const unavailable = sample && !image
    return <article key={anchor} id={anchor} tabIndex={-1}>
      <PublicFigure image={image} />
      <div>{description && <small>{description}</small>}
        <h3><a className="coverlink" href={href}>{row.name}</a></h3>
        {unavailable && <small>{en ? 'Sample photograph unavailable' : '样品照片暂时无法加载。'}</small>}
        {!sample && target && !target.service && <small>{supplyLabel(target.supplyState, lang)}</small>}
      </div>
      <Mark />
      {!sample && row.entryKind !== 'service' && !target?.formKey && !compare && downloads &&
        <div className="original"><OriginalDownload row={row} endpoint={'/api/tds/' + encodeURIComponent(row.slug)}
          siteSlug={siteSlug} lang={lang} /></div>}
    </article>
  })}</div>
}

export function SelectionPaths({ view }: { view: CatalogueView }) {
  const { usages, en } = view
  return <div className="paths pad white">
    {usages.map(({ key, title, part, intro, large, href, id }, i) => <article key={key} id={id} tabIndex={id ? -1 : undefined}>
      <figure><Art id={large} /></figure>
      <div><small><em>{String(i + 1).padStart(2, '0')}</em>{part}</small><h3>{title}</h3>
        <p>{intro}</p><Action href={href}>{en ? 'Explore ' + title.toLowerCase() : '了解' + title}</Action>
      </div>
    </article>)}
    <small>{en ? 'Downstream applications · Not to scale' : '下游应用示意　/　非等比例'}</small>
  </div>
}

export function SplitUse({ en, coke, material }: { en: boolean; coke?: string; material?: string }) {
  return <section className="splitUse pad white">
    <div><div className="route">Material selection</div><h2>{en ? 'Which material do you need?' : '你需要哪一种材料？'}</h2></div>
    {[
      { title: en ? 'Anode coke' : '负极焦', href: coke,
        copy: en ? 'For synthetic graphite. Specify feedstock, processing stage and the sample you need.'
          : '用于制备人造石墨。说明原料要求、加工状态及期望的样品规格。' },
      { title: en ? 'Anode materials' : '负极材料', href: material,
        copy: en ? 'For anodes. Identify the battery use, properties, evaluation conditions and sample data.'
          : '用于负极制造。说明电池应用，核对材料性能、评价条件和样品资料。' },
    ].map(({ title, href, copy }) => <div key={title}>
      <h3>{href ? <><a href={href}>{title}</a><Mark /></> : title}</h3><p>{copy}</p>
    </div>)}
  </section>
}

export function TechnicalBand({ view }: { view: CatalogueView }) {
  const { pair, en } = view
  if (!pair) return null
  return <section className="ctaband white pad flex"><div><div className="route">Technical data</div>
    <h2>{en ? 'Electrodes and nipples' : '电极用与接头用'}</h2>
    <p>{en ? 'Compare application specifications, test methods and conditions.'
      : pair.sheet.rows.length === 10 ? '对照十项用途指标，查询检验方法与试验条件。' : '对照用途指标，查询检验方法与试验条件。'}</p>
  </div><Action href={pair.href} primary>{en ? 'Compare specifications' : '技术指标对照'}</Action></section>
}
