import React from 'react'
import { moduleEnabled } from '@/access/publicSite'
import type { Locale } from '@/lib/design/public-model'
import { getSiteBySlug, getSitePosts } from '@/lib/portal-data'
import { newsDate, visiblePost } from '@/lib/site/news'
import type { PublicCertificate } from '@/lib/trust/certificate'
import { detailPath, field, listingHref } from '../operation-paths'
import { Action, Mark } from './DetailActions'
import type { CarbonLinks } from './model'

type Props = {
  lang:Locale
  certificates:readonly PublicCertificate[]
  links:CarbonLinks
  siteSlug:string
  newsEnabled:boolean
  sp?:Readonly<{lang?:unknown; category?:unknown; q?:unknown}>
}

const categories = {
  system: {zh:'国际/国家体系认证',en:'ISO / System Certifications'},
  license: {zh:'安全生产与行政许可',en:'Safety & Licenses'},
  patent: {zh:'核心发明与工艺专利',en:'Core Patents'},
  honor: {zh:'国家级/省级荣誉',en:'Honors & Rankings'},
}
const terms = {
  honor:{zh:'历史荣誉',en:'Past honor'},
  historical:{zh:'已到期 · 历史记录',en:'Expired · Historical record'},
  expiring:{zh:'30 日内到期',en:'Expires within 30 days'},
  current:{zh:'现行有效',en:'Valid'},
}

// CD83 / corp.cjs records. This is a list of news titles, never a mapping to
// certificates. The issue date, scope and status come only from publicCertificate.
const stories = new Map<string,{zh:string;en:string;resourceTitle?:string}>([
  ['恒源碳材获评山东省先进级智能工厂',{zh:'智能制造',en:'Smart manufacturing',resourceTitle:'获评山东省先进级智能工厂'}],
  ['恒源碳材入选省级绿色工厂名单',{zh:'绿色发展',en:'Green development',resourceTitle:'入选省级绿色工厂名单'}],
  ['恒源碳材获认定为山东省专精特新中小企业',{zh:'企业新闻',en:'Company news',resourceTitle:'山东省专精特新中小企业认定'}],
  ['恒源碳材发布高新技术企业认定消息',{zh:'企业新闻',en:'Company news'}],
])

export async function recognitionNews({siteSlug,lang,newsEnabled,links}:Pick<Props,'siteSlug'|'lang'|'newsEnabled'|'links'>) {
  if (!newsEnabled || !links.news) return []
  const site = await getSiteBySlug(siteSlug,lang)
  if (!site || site.slug !== siteSlug || site.identity?.key !== 'carbon' || site.designVersion !== 'v1' ||
      !moduleEnabled(site,'news') || (lang === 'en' && !moduleEnabled(site,'bilingual'))) return []
  const articles = await getSitePosts(site.id,lang,0,'news')
  // The approved list identifies the Chinese originals. An English item must
  // itself be live, with exactly the same site, record ID and URL segment.
  const originals = lang === 'zh' ? articles : await getSitePosts(site.id,'zh',0,'news')
  const keys = new Map(originals.filter(row => row.category === 'company_news' && visiblePost(row,site.id,'zh'))
    .map(row => [row.id,{slug:row.slug,tag:stories.get(row.title)}] as const))
  const path = '/sites/' + siteSlug + '/news'
  return articles.flatMap(item => {
    const original = keys.get(item.id)
    if (!original?.tag || original.slug !== item.slug || item.category !== 'company_news' ||
        !visiblePost(item,site.id,lang) || articles.some(row => row.id !== item.id && row.slug === item.slug)) return []
    const date = newsDate(item.publishedAt)
    const target = detailPath(path,item.slug)
    if (!date || !target) return []
    return [{id:item.id,title:item.title,date,label:original.tag[lang],href:listingHref(target,lang),
      resourceTitle:lang === 'zh' ? original.tag.resourceTitle ?? item.title : item.title}]
  })
}

function Register({lang,links,certificates,sp,siteSlug}:Props) {
  const en = lang === 'en'
  const path = '/sites/' + siteSlug + '/certificates'
  const chosen = field(sp?.category)
  const category = Object.hasOwn(categories,chosen) ? chosen : ''
  const query = field(sp?.q)
  const needle = query.toLowerCase()
  const rows = certificates.filter(item => (!category || item.category === category) &&
    (!needle || [item.title,item.certCode,item.holder,item.issuer,item.scope].join(' ').toLowerCase().includes(needle)))
  return <section id="certificate-register" tabIndex={-1} className="pad c-sec c-register">
    <h2>{en ? 'Certificates and patents' : '资质证书与专利'}</h2>
    <form method="get" action={path + '#certificate-register'} role="search">
      {en && <input type="hidden" name="lang" value="en"/>}
      <select name="category" aria-label={en ? 'Category' : '资料类型'} defaultValue={category}>
        <option value="">{en ? 'All (' + certificates.length + ')' : '全部公开资料 (' + certificates.length + ')'}</option>
        {Object.entries(categories).map(([key,item]) => <option key={key} value={key}>{item[lang]}</option>)}
      </select>
      <input name="q" type="search" maxLength={128} defaultValue={query}
        placeholder={en ? 'Search number, holder or name' : '按编号、获证主体或名称查找'}
        aria-label={en ? 'Search certificates' : '搜索资质与荣誉'}/>
      <button className="link" type="submit">{en ? 'Search' : '查找'}</button>
      {(category || query) && <a href={listingHref(path,lang) + '#certificate-register'}>{en ? 'Reset' : '清空筛选'}</a>}
    </form>
    {!rows.length && <p role="status">{certificates.length
      ? (en ? 'No certificates match your filters.' : '暂无符合筛选条件的证书。')
      : (en ? 'No certificates are available in this language.' : '当前语言暂无可查证书。')}</p>}
    {!!rows.length && <div className="c-list">
      {rows.map(item => <article key={item.id} id={'credential-' + item.id} tabIndex={-1}>
        <div><small>{categories[item.category][lang]}</small><p>{terms[item.term][lang]}</p></div>
        <div><h3>{item.title}</h3><p><bdi>{item.certCode}</bdi></p><p>{item.scope}</p>
          <p>{en ? 'Holder' : '获证主体'}　{item.holder}</p>
          <p>{en ? 'Issuer' : '颁发机构'}　{item.issuer}</p>
          <p>{item.category === 'honor' ? (en ? 'Awarded' : '获奖日期') : (en ? 'Validity' : '有效期')}　
            <time dateTime={item.issuedAt}>{item.issuedAt}</time>
            {item.category !== 'honor' && <> — {item.validUntil
              ? <time dateTime={item.validUntil}>{item.validUntil}</time> : (en ? 'Long-term' : '长期有效')}</>}
          </p>
        </div>
      </article>)}
    </div>}
    <div className="buttons">
      <Action href={links.downloads}>{en ? 'Documents' : '资料与资质'}</Action>
      <Action href={links.quality}>{en ? 'Quality and testing' : '质量与检测'}</Action>
    </div>
  </section>
}

export async function CarbonCredentials(props:Props) {
  const {lang,certificates,links,siteSlug} = props
  const en = lang === 'en'
  const articles = await recognitionNews(props)
  const systems = certificates.filter(item => item.category === 'system')
  const path = listingHref('/sites/' + siteSlug + '/certificates',lang,{category:'system'})
  return <div className="cd-resources"><div className="corp r83">
    <section className="pad c-panel"><div className="route">Recognition &amp; Certification</div>
      <h1>{en ? 'Recognition and certification' : '资质与荣誉'}</h1>
      <p>{en ? 'Browse company announcements or look up certificates by management system.'
        : '从公司历年消息查阅认定记录，或按体系类型核对资质原件。'}</p>
    </section>
    {!!articles.length && <section className="pad c-honor c-sec">
      <article><div className="route">Company News</div><h2>{en ? 'Recognition' : '荣誉记录'}</h2>
        <p>{en ? 'Dates refer to publication. Consult the original document for its scope, issue date and period of validity.'
          : '下列日期为消息刊发日期。资质范围、认定时间与有效期请以相关文件为准。'}</p>
      </article>
      <section className="c-recent">{articles.map(item => <article key={item.id}>
        <div><time dateTime={item.date.replaceAll('.','-')}>{item.date}</time><small>{item.label}</small></div>
        <h3><a href={item.href}>{item.title}</a></h3><Mark/>
      </article>)}</section>
    </section>}
    {!!systems.length && <section className="pad c-sec c-cert c-warm">
      <div className="route">Management Systems</div><h2>{en ? 'Management systems' : '管理体系'}</h2>
      <div className="c-badges">{systems.map(item => <article key={item.id}>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
          strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d="M4 3H20V21L12 16L4 21ZM8 8H16M8 12H14"/></svg>
        <h3><a href={path + '#credential-' + item.id}>{item.title}</a></h3><p>{terms[item.term][lang]}</p>
      </article>)}</div>
      <p>{en ? 'To verify a certificate, specify the management system and business scope when requesting the original.'
        : '如需核验，请说明所需体系与业务范围，向公司索取相应证书原件。'}</p>
      <Action href={links.contact}>{en ? 'Contact Hengyuan Carbon' : '联系恒源碳材'}</Action>
    </section>}
    {(certificates.length > 0 || !articles.length || props.sp?.category !== undefined || props.sp?.q !== undefined) &&
      <Register {...props}/>}
  </div></div>
}
