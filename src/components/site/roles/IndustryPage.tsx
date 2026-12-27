import React from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { supplyLabel, type SupplyState } from '../../../lib/site/applications'
import { productLinkRoot } from '../../../lib/site/product-routes'
import { isPublicPath, RouteLink } from '../links'
import { Journal } from './Journal'
import { TourPhoto } from './TourPhoto'
import type { ApplicationLinks, Channels, IndustryPageProps, Members, ProductLinks, Tour } from './models'

const ordinal = (index: number) => String(index + 1).padStart(2, '0')
const langPart = (lang: Locale) => lang === 'en' ? '?lang=en' : ''

/** Only the typed, already-projected relationship is rendered. Never infer a
 * counterpart from text, search tags or the old product-application labels. */
export function Relations({ lang, products, applications, site }: {
  lang: Locale; site: string
} & ({ products: ApplicationLinks['products']; applications?: never }
  | { applications: ProductLinks['applications']; products?: never })) {
  const en = lang === 'en'
  const heading = products ? (en ? 'Related products and services' : '相关产品与服务') : (en ? 'Applications' : '应用专题')
  const prefix = site + (products ? '/products/' : '/applications/')
  const rows: readonly { id:number; title:string; href:string; supplyState?:SupplyState
    formKey?:string; productName?:string; summary?:string; service?:boolean }[] = products ?? applications ?? []
  const links = rows.filter(item =>
    isPublicPath(item.href) && item.href.startsWith(prefix) &&
    (products ? productLinkRoot(item.href, lang,item.formKey) === site :
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.href.slice(prefix.length).split('?')[0]) &&
      item.href === item.href.split('?')[0] + langPart(lang)))
  if (!links.length) return null
  return <section aria-label={heading} className="hyb-wrap hyr-section hyr-index">
    <h2>{heading}</h2>
    <ol className="hyr-lines">{links.map((item, index) =>
      <li key={item.href}>
        <a href={item.href}>
          <span aria-hidden="true" className="hyr-number">{ordinal(index)}</span>
          <span>{item.title}
            {!products && <span className="hyr-note">
              #{item.id}{item.summary && ' · ' + item.summary}
            </span>}
            {products && item.formKey && <span className="hyr-note">{item.productName} · {item.formKey}</span>}
            {products && links.some(other => other.title === item.title && other.id !== item.id) &&
              <span className="hyr-note">#{item.id}</span>}
            {!item.service && item.supplyState && <span className="hyr-note">{supplyLabel(item.supplyState, lang)}</span>}
          </span>
          <span aria-hidden="true">→</span>
        </a>
      </li>)}</ol>
  </section>
}

/** A document, not a carousel: all stations can be read, copied or printed,
 * even without client JavaScript, licensed media or external resources. */
function TourGuide({ data, lang }: { data: Tour; lang: Locale }) {
  const en = lang === 'en'
  if (!data.points.length) return null
  const label = en ? 'Tour index' : '导览目录'
  return <div className="hyb-wrap hyr-section hyr-route">
    <nav className="hyr-route-index" id={data.indexAnchor} tabIndex={-1} aria-label={label}>
      <h2>{label}</h2>
      <ol>{data.index.map((item, i) => <li key={item.href}>
        <a href={item.href}><span className="hyr-number" aria-hidden="true">{ordinal(i)}</span>
          <span>{item.title}</span></a>
      </li>)}</ol>
    </nav>
    <div className="hyr-route-body">
      {data.points.map((point, i) => <section key={point.key} tabIndex={-1} id={point.anchor}
        aria-labelledby={'tour-title-' + point.key} className="hyr-copy">
        <p className="hyp-eyebrow">
          {en ? 'Stop ' + (i + 1) + ' of ' + data.points.length
            : '第 ' + (i + 1) + ' 站 / 共 ' + data.points.length + ' 站'}
        </p>
        <h2 id={'tour-title-' + point.key}>{point.title}</h2>
        <p className="hyr-point-text">{point.body}</p>
        {point.reading && isPublicPath(point.reading.href) && <aside className="hyr-point-reading">
          <h3>{en ? 'Further reading' : '延伸阅读'}</h3>
          <a href={point.reading.href}>{point.reading.title}</a>
        </aside>}
        {point.image && <TourPhoto point={point} en={en}/>}
        <nav className="hyr-route-nav" aria-label={en ? 'From ' + point.title : '从' + point.title + '出发'}>
          {point.previous && <a href={point.previous.href}>
            <span aria-hidden="true">← </span>{en ? 'Previous: ' : '上一站：'}{point.previous.title}
          </a>}
          <a href={point.back.href}>{point.back.title}</a>
          {point.next && <a href={point.next.href}>{en ? 'Next: ' : '下一站：'}{point.next.title}
            <span aria-hidden="true"> →</span>
          </a>}
        </nav>
      </section>)}
      <RouteLink back link={{ href: data.exit.href, label: data.exit.title }} />
    </div>
  </div>
}

function RelatedSites({ data, lang }: { data: Members; lang: Locale }) {
  const en = lang === 'en'
  const targets = data.filter(row => row.name && isPublicPath(row.href) &&
    (row.href === '/sites/' + row.slug || (en && row.href === '/sites/' + row.slug + '?lang=en')))
  if (!targets.length) return null
  const label = en ? 'Related websites' : '相关网站'
  return <nav aria-label={label} className="hyb-wrap hyr-section hyr-index">
    <h2>{label}</h2>
    <ul className="hyr-lines">{targets.map(row => {
      const english = row.href.endsWith('?lang=en')
      const targetLanguage = english ? 'en' : 'zh-CN'
      return <li key={row.id}><a href={row.href} hrefLang={targetLanguage}>
        <span>{row.name}</span>
        <span className="hyr-row-meta" lang={targetLanguage}>
          {english ? 'English' : '中文'} <span aria-hidden="true">→</span>
        </span>
      </a></li>
    })}</ul>
  </nav>
}

function ChannelIndex({ data, lang, site, path }: { data: Channels; lang: Locale; site: string; path: string }) {
  if (!data.length) return null
  const en = lang === 'en'
  // The projection has already checked the precise service, approval and site.
  // Do not make alternate links to other channels, contact forms or guessed emails.
  return <section className="hyb-wrap hyr-section hyr-index">
    <h2>{en ? 'Service directory' : '服务目录'}</h2>
    <ul className="hyr-lines">{data.map(({ key, label, status, href }) => {
      const offsite = !!href && /^https:\/\/[^\\\s?#@]+$/.test(href)
      const local = isPublicPath(href) && href.startsWith(site + '/') &&
        href !== site + '/' + path + langPart(lang) + '#' + key
      return <li id={key} key={key} tabIndex={-1}>
        {status === 'available' && href && (local || offsite)
          ? <a href={href} rel={offsite ? 'noreferrer' : undefined}>
            <span>{label}</span>
            <span className="hyr-row-meta">{offsite ? (en ? 'External site' : '站外渠道') : (en ? 'View' : '查看')}
              <span aria-hidden="true">{offsite ? ' ↗' : ' →'}</span></span>
          </a>
          : <div><span>{label}</span><span className="hyr-row-meta">
            {en ? 'No verified destination yet.' : '办理渠道待核实。'}</span></div>}
      </li>
    })}</ul>
  </section>
}

/** One per configured published page inside PortalFrame. Title, intro, generic
 * body, unavailable / missing translation states and metadata stay with the host. */
export function IndustryPage({ lang, siteSlug, path, entry, year }: IndustryPageProps) {
  if (!entry || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(siteSlug)) return null
  const site = '/sites/' + siteSlug
  switch (entry.kind) {
    case 'journal':
      return <Journal siteSlug={siteSlug} path={path} lang={lang} data={entry.data} issue={entry.issue} year={year} />
    case 'application':
      if (entry.data.href !== site + '/' + path + langPart(lang)) return null
      return <>
        {entry.data.body && <section className="hyb-wrap hyr-section hyr-copy">
          <h2>{lang === 'en' ? 'Selection guide' : '选型说明'}</h2>
          <p className="hyr-point-text">{entry.data.body}</p>
        </section>}
        <Relations lang={lang} site={site} products={entry.data.products} />
      </>
    case 'tour':
      return path === 'tour' && entry.data.href === site + '/tour' + langPart(lang)
        ? <TourGuide data={entry.data} lang={lang} /> : null
    case 'members':
      return path === 'members' ? <RelatedSites data={entry.data} lang={lang} /> : null
    case 'channels':
      return <ChannelIndex data={entry.data} lang={lang} site={site} path={path} />
  }
}
