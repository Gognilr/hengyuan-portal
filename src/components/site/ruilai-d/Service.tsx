import React from 'react'
import type { Locale, PortalLink, PortalSite } from '../../../lib/design/public-model'
import { isPublicPath, validLink } from '../links'
import { Tag, ordinal } from './CatalogueParts'
import { MenuSearch } from './HomeMenu'
import { Icon, Threads } from './Icon'

type Row = {title:string;note?:string;href?:string}

// R14 service.cjs · split, common and code. Only known public targets get rows.
export function ServiceRows({label,title,rows}:{label:string;title:string;rows:Row[]}) {
  const items = rows.flatMap(row=>isPublicPath(row.href) ? [{...row,href:row.href}] : [])
  if (!items.length) return null
  return <section className="sv-more pad section">
    <article><Tag a={label}/><h2 className="hd">{title}<i/></h2></article>
    <nav className="ui-rows" aria-label={title}>
      {items.map((row,i)=><div key={row.title}>
        <small>{ordinal(i)}</small><b><a href={row.href}>{row.title}</a></b><span>{row.note}</span><Icon name="ne"/>
      </div>)}
    </nav>
  </section>
}

type Status = 403 | 404 | 410
const copy = {
  403:['暂时无法访问','此内容暂未开放。请返回首页，或通过业务渠道确认。',
    'Access unavailable','Return to the home page or contact the relevant team.'],
  404:['未找到页面','链接可能已经变更。试试站内搜索，或从首页重新出发。',
    'Page not found','The link may have changed. Try a site search or start again from the home page.'],
  410:['内容已撤回','该内容已从网站移除。你可以返回产品目录查看现有资料。',
    'Content withdrawn','This content has been removed. Visit the product catalogue for current information.'],
}

// The server chooses the status. Never use a query flag, a private lookup
// or the failed resource's title to distinguish an inaccessible record.
export function RuilaiAccess({site,lang,status,back,productNames}:{
  site:PortalSite;lang:Locale;status:Status;back?:PortalLink;productNames?:string[]
}) {
  const links = site.ruilaiLinks
  const t = (zh:string,en:string)=>lang==='zh'?zh:en
  const [title,body,english,description] = copy[status]
  const search = links?.search && site.searchScope
  const home = links?.home
  const rows:Row[] = [
    {href:links?.products,title:t('产品目录','Product catalogue'),note:productNames?.join(' · ')},
    {href:links?.resources,title:t('资料中心','Document library'),note:t('核对规格书与安全资料','Check specifications and safety data')},
    {href:links?.contact,title:t('联系瑞来','Contact us'),note:t('找到对应业务入口','Find the right team')},
  ]
  if (validLink(back) && !rows.some(row=>row.href===back.href) && back.href!==home) {
    rows.push({href:back.href,title:back.label})
  }
  const detail = status===404 && !search ? t('链接可能已经变更。','The link may have changed.') :
    status===410 && !links?.products ? t('该内容已从网站移除。','This content has been removed.') : t(body,description)
  return <div className="rd-service" data-scene={status===410?'RD66':status===403?'RD67':'RD68'}>
    <section className="sv-code pad fit">
      <Threads/>
      <article>
        <Tag a={site.shortName || site.name} b={t('访问提示','Page status')}/>
        <h1 className="hd"><span className="rd-hidden">{status} </span>{t(title,english)}<i/></h1>
        <p>{detail}</p>
        <div className="buttons">
          {isPublicPath(home) && <a className="cta red" href={home}>{t('返回首页','Home')}<Icon name="ar"/></a>}
          {search && <MenuSearch label={t('站内搜索','Site search')} inline/>}
        </div>
      </article>
      <div aria-hidden="true">{status}<i/></div>
    </section>
    <ServiceRows label={t('常用入口','Quick links')} title={t('继续浏览','Continue browsing')} rows={rows}/>
  </div>
}
