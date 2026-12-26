import React from 'react'
import type { BrandKey } from '@/lib/design/brand-assets'
import type { Locale, PortalLink } from '@/lib/design/public-model'
import { isPublicPath, validLink } from './links'
import { validSearchScope } from './search-model'
import { SiteSearch } from './SiteSearch'
import s from './SiteNotFoundBody.module.css'

type Props = {
  lang: Locale
  brand?: BrandKey
  name: string
  home?: string
  products?: string
  downloads?: string
  contact?: string
  sitemap?: string
  back?: PortalLink
  searchScope?: string
  productNames?: string[]
}

type Destination = PortalLink & { summary?: string }

function destination(href: string | undefined, label: string, summary?: string): Destination | undefined {
  if (isPublicPath(href) && (href.startsWith('/') || href === '#site-footer')) return { href, label, summary }
}

function routes(props: Props) {
  const { brand, lang, back } = props
  const en = lang === 'en'
  const home = destination(props.home, en ? 'Back to home' : '返回首页')
  const products = destination(props.products,
    brand === 'group' ? (en ? 'Products and services' : '产品与服务') : (en ? 'Product catalogue' : '产品目录'),
    brand === 'ruilai' ? props.productNames?.join(' · ') : undefined)
  const sitemap = destination(props.sitemap, en ? 'Site map' : '网站地图', en ? 'Browse the sections of this site' : '浏览各栏目入口')
  const downloads = destination(props.downloads, en ? 'Resources' : '资料中心',
    en ? 'Find specifications and safety data sheets' : '核对规格书与安全资料')
  const contact = destination(props.contact,
    brand === 'ruilai' ? (en ? 'Contact Ruilai' : '联系瑞来')
      : brand === 'carbon' ? (en ? 'Company contacts' : '企业联系') : (en ? 'Contact us' : '联系我们'),
    brand === 'ruilai' ? (en ? 'Find the right contact' : '找到对应业务入口') : (en ? 'Find the right department' : '查找对应业务部门'))
  const entries = brand === 'group' ? [sitemap, products, contact]
    : brand === 'carbon' ? [sitemap, contact]
      : brand === 'ruilai' ? [products, downloads, contact] : [products, downloads, sitemap, contact]
  const rows = entries.filter((entry): entry is Destination => !!entry)
  const secondary = brand === 'carbon' ? products : undefined

  // 同一目录只保留原稿中的一个入口。采用服务端给出的完整返回地址，保留语言和筛选。
  const origin = validLink(back) && back.href.startsWith('/') ? back : undefined
  const match = origin && [home, secondary, ...rows].find(entry =>
    entry && entry.href.split(/[?#]/, 1)[0] === origin.href.split(/[?#]/, 1)[0])
  if (match && origin) {
    match.href = origin.href
    match.label = origin.label
  }
  return { home, secondary, rows, back: match ? undefined : origin, hasDownloads: !!downloads }
}

function guidance(brand: BrandKey, en: boolean, home: boolean, catalogue: boolean, search: boolean) {
  if (brand === 'group') {
    const intro = en ? 'The link may have changed or the content may have been removed.' : '这个链接可能已更改，或相关内容已撤回。'
    if (home && search) return intro + (en ? ' Start from the homepage or search this site.' : '请从首页重新查找，也可通过站内搜索定位栏目。')
    if (home) return intro + (en ? ' Start from the homepage.' : '请从首页重新查找。')
    return intro + (search ? (en ? ' Try searching this site.' : '请通过站内搜索定位栏目。') : '')
  }
  if (brand === 'carbon') {
    const intro = en ? 'The link may have changed or the content may have been removed.' : '当前链接可能已变更或内容已撤回。'
    if (catalogue && search) return intro + (en ? ' Return to the product catalogue or search by product name, use or test method.'
      : '请返回产品目录，或尝试按品名、用途与检验方法重新搜索。')
    if (catalogue) return intro + (en ? ' Return to the product catalogue.' : '请返回产品目录。')
    return intro + (search ? (en ? ' Try searching this site.' : '请尝试站内搜索。') : '')
  }
  const intro = en ? 'The link may have changed.' : '链接可能已经变更。'
  if (home && search) return intro + (en ? ' Search this site or start from the homepage.' : '试试站内搜索，或从首页重新出发。')
  if (home) return intro + (en ? ' Start from the homepage.' : '请从首页重新出发。')
  return intro + (search ? (en ? ' Try searching this site.' : '试试站内搜索。') : '')
}

function Mark({ horizontal = false }: { horizontal?: boolean }) {
  return <svg className={s.mark} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
    <path d={horizontal ? 'M2 12 H21 M14 5l7 7-7 7' : 'M4 20L20 4M6 4H20V18'} />
  </svg>
}

// R14 RD68 · Ruilai-Complete-Studio/hdService-68.html，按原稿的 18 条静态曲线绘制。
function Threads() {
  return <svg className={s.threads} aria-hidden="true" viewBox="0 0 1440 560" fill="none" stroke="#74808f">
    {Array.from({ length: 18 }, (_, i) => <path key={i} opacity={.39 - .015 * i} strokeWidth={i ? 1 : 1.35}
      d={`M${120 + 2 * i} 650C${732 + 10 * i} 640 ${699 + 31 * i} ${68 + 15 * i} 1510 ${-40 + 7 * i}`} />)}
  </svg>
}

// R14 GD76、CD38 中间的 0。替换时同步版本化路径与原稿来源。
function Code({ brand }: { brand: BrandKey }) {
  return <div className={s.code} aria-hidden="true">
    {brand === 'group' ? <>
      <span>4</span>
      {/* Group-Complete-Studio/globe/globe.png */}
      <img src="/qianyu/brands/group-globe-r14.png" alt="" />
      <span>4</span>
    </> : brand === 'carbon' ? <>
      4<span className={s.sample}>
        {/* hdTech-38.html · Hengyuan-Review-R6/collection/carbon/site/img/Csample-10.jpg */}
        <img src="/qianyu/brands/carbon-csample-10-r14.jpg" alt="" />
      </span>4
    </> : '404'}
  </div>
}

export function SiteNotFoundBody(props: Props) {
  const { brand, lang, name, searchScope } = props
  const { home, secondary, rows, back, hasDownloads } = routes(props)
  const en = lang === 'en'
  const search = validSearchScope(searchScope) ? <SiteSearch scope={searchScope} lang={lang} /> : null
  const more = en ? 'Continue browsing' : '继续浏览'
  if (!brand) return <div className="hyb-wrap hyp-status">
    <h1>{en ? '404 · Page not found' : '404 · 未找到此页面'}</h1>
    <div className="hyp-actions">
      {[home, back, ...rows].map(link => link && <a href={link.href} key={link.href}>{link.label}</a>)}
      {search}
    </div>
  </div>

  const group = brand === 'group'
  const carbon = brand === 'carbon'
  const title = group ? (en ? 'We couldn’t find this page' : '找不到此页面')
    : carbon ? (en ? 'Page unavailable' : '页面已失效') : (en ? 'Page not found' : '未找到页面')
  const hint = carbon && secondary && (hasDownloads
    ? (en ? 'Search products, uses or technical documents' : '搜索产品、用途或技术资料')
    : (en ? 'Search products or uses' : '搜索产品或用途'))
  const trigger = search && <div className={s.trigger}>
    {search}
    {hint && <span className={s.hint} aria-hidden="true">{hint}</span>}
    {(group || carbon) && <Mark horizontal />}
  </div>

  return <div className={s.status + ' ' + s[brand]} lang={en ? 'en' : 'zh-CN'}>
    <section className={s.hero}>
      {brand === 'ruilai' && <Threads />}
      <article className={s.copy}>
        {group ? <div className={s.kicker} lang="en">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 0C11 8 12 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0Z" fill="currentColor" />
          </svg>
          PAGE NOT FOUND
        </div> : carbon ? <div className={s.kicker} lang="en">Page not found</div>
          : <div className={s.kicker}><b>{name}</b><span>/</span>{en ? 'Page status' : '访问提示'}</div>}
        <h1><span className={s.sr}>404 </span>{title}</h1>
        <p>{guidance(brand, en, !!home, !!secondary, !!search)}</p>
        {(home || back || secondary || (!carbon && search)) && <div className={s.actions}>
          {home && <a className={s.home} href={home.href}>{home.label}<Mark horizontal={brand === 'ruilai'} /></a>}
          {back && <a className={s.back} href={back.href}>{back.label}</a>}
          {secondary && <a className={s.catalogue} href={secondary.href}>{secondary.label}<Mark /></a>}
          {!carbon && trigger}
        </div>}
      </article>
      <Code brand={brand} />
    </section>
    {(rows.length > 0 || (carbon && search)) && <section className={s.more}>
      {!group && <div className={s.heading}>
        {carbon ? <div className={s.kicker} lang="en">Find a page</div>
          : <div className={s.kicker}><b>{en ? 'Quick links' : '常用入口'}</b></div>}
        <h2>{carbon ? (en ? 'Try again' : '重新查找') : more}</h2>
      </div>}
      <div>
        {carbon && trigger}
        {rows.length > 0 && <nav className={s.rows} aria-label={more}>
          {rows.map(({ href, label, summary }, index) => <a className={s.row} key={href} href={href}>
            {!group && <small aria-hidden="true">{String(index + 1).padStart(2, '0')}</small>}
            {carbon ? <div><h3>{label}</h3>{summary && <p>{summary}</p>}</div>
              : <><b>{label}</b>{!group && summary && <span>{summary}</span>}</>}
            <Mark />
          </a>)}
        </nav>}
      </div>
    </section>}
  </div>
}
