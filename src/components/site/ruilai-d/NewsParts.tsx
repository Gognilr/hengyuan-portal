import React from 'react'
import type { Locale, PortalImage } from '../../../lib/design/public-model'
import { bulletinWindow } from '../../../lib/site/bulletins'
import { ruilaiNewsLabel, ruilaiStoryOrigin } from '../../../lib/site/ruilai-news'
import { ruilaiDisclosureOrigin } from '../../../lib/site/ruilai-procurement-disclosure'
import type { NewsFilters, RuilaiNewsRow } from '../../../lib/site/ruilai-news-read'
import { listingHref } from '../operation-paths'
import { Break } from './CorporateParts'
import { Photo } from './HomeParts'
import { Icon } from './Icon'

export type NewsView = {lang:Locale;path:string;filters:NewsFilters}
export type Card = {href:string;title:string;label:string;image?:PortalImage;id?:string}

export function heading(lang:Locale,tab:string,news=true) {
  const en = lang==='en'
  if (tab==='procurement') return en?'Procurement notices':'招采公告'
  if (tab==='disclosure') return en?'Disclosures':'公示披露'
  if (!news) return en?'Procurement and disclosures':'招采与公示'
  return en?'News centre':'新闻中心'
}

export function postLabel(row:RuilaiNewsRow,lang:Locale) {
  const en = lang==='en'
  if (bulletinWindow(row,lang)?.archived) return en?'Archived':'已归档'
  if (ruilaiDisclosureOrigin(row)) return en?'Environmental disclosures':'环境公示'
  if (row.category==='procurement') {
    if (row.procurementStage==='awarded') return en?'Award notice':'中标 / 成交结果公示'
    if (row.procurementStage==='closed') return en?'Closed':'已结束'
  }
  return ruilaiNewsLabel(row,lang)
}

export function NewsTitle({row}:{row:RuilaiNewsRow}) {
  if (ruilaiDisclosureOrigin(row)) return <Break text={row.title} after="锂电负极中间体材料"/>
  if (row.title==='瑞来取得安全生产许可证') return <Break text={row.title} after="瑞来取得"/>
  const origin = ruilaiStoryOrigin(row)
  if (!origin || origin.title!==row.title) return <>{row.title}</>
  if (origin.scene==='RD14') return <Break text={row.title} after="直击顺酐装置"/>
  if (origin.scene==='RD91') return <Break text={row.title} after="获评"/>
  if (origin.scene==='RD92') return <Break text={row.title} after="瑞来通过"/>
  return <>{row.title}</>
}

export function NewsHeading({lang,path,filters,years,search,news=true,notices=false,preview=false}:NewsView & {
  years:string[];search:boolean;news?:boolean;notices?:boolean;preview?:boolean
}) {
  const en = lang==='en', {tab,year,q} = filters
  const all = en?'All years':'全部年份'
  const tabs = [
    ['',en?'All':'全部'],
    ...(news ? [['news',en?'News':'新闻'],['media',en?'Gallery':'图库'],
      ['publications',en?'Publications':'刊物'],['videos',en?'Videos':'视频']] : []),
    ...(notices && (!news || tab==='disclosure' || tab==='procurement') ?
      [['procurement',heading(lang,'procurement')],['disclosure',heading(lang,'disclosure')]] : []),
  ]
  const label = en?'Search':'搜索'
  return <>
    <section className="pad cp-news-top flex">
      <h1 className="hd">{heading(lang,tab,news)}<i/></h1>
      <div className="row cp-filter">
        {preview ? <><span>{all}<Icon name="chev"/></span><Icon name="search"/></> : <>
          <details>
            <summary aria-label={(en?'Year':'年份')+' · '+(year || all)}><span>{year || all}<Icon name="chev"/></span></summary>
            <div>{['',...years].map(value=><a key={value} href={listingHref(path,lang,{tab,year:value,q})}
              aria-current={year===value?'true':undefined}>{value || all}</a>)}</div>
          </details>
          {search && <details>
            <summary aria-label={label}><Icon name="search"/></summary>
            <form method="get" action={path} role="search">
              {en && <input type="hidden" name="lang" value="en"/>}
              {tab && <input type="hidden" name="tab" value={tab}/>}
              {year && <input type="hidden" name="year" value={year}/>}
              <input name="q" type="search" maxLength={128} defaultValue={q} aria-label={label}/>
              <button type="submit">{label}</button>
            </form>
          </details>}
        </>}
      </div>
    </section>
    <nav className="ui-tabs pad" aria-label={en?'Sections':'新闻分类'}>
      {tabs.map(([key,title])=><span className={tab===key?'selected':''} key={key}>
        {preview ? title : <a href={listingHref(path,lang,{tab:key,q})} aria-current={key===tab?'page':undefined}>{title}</a>}
      </span>)}
    </nav>
    {q && <div className="pad rd-query"><a href={listingHref(path,lang,{tab,year})}>
      {q}<Icon name="close"/><span className="rd-hidden">{en?'Clear search':'清除搜索'}</span>
    </a></div>}
  </>
}

export function NewsCards({cards}:{cards:Card[]}) {
  return cards.length ? <div className="cp-duo">{cards.map(card=><article key={card.href}>
    {card.image && <Photo image={card.image} slot={false}/>}
    <small>{card.label}</small>
    <h3 className="flex"><a className="rd-full" id={card.id} data-rd-return={card.id ? true : undefined}
      href={card.href}>{card.title}</a><Icon name="ne"/></h3>
  </article>)}</div> : null
}

export function NewsEmpty({path,lang,filters,overflow=false}:NewsView & {overflow?:boolean}) {
  const en = lang==='en'
  const {tab,year,q} = filters
  if (!overflow && year && !q && (tab==='media' || tab==='publications')) {
    const label = tab==='media' ? en?'photo albums':'图库' : en?'publications':'刊物'
    return <section className="pad section cp-blank fit"><article>
      <h2 role="status">{en?'No matching '+label+' for '+year:year+' 年暂无匹配的'+label}</h2>
      <p>{en?'Clear the year filter to see all '+label+'.':'可清除年份筛选，查看全部'+label+'。'}</p>
      <div className="buttons"><a className="cta red" href={listingHref(path,lang,{tab})}>
        {en?'Clear filters':'清除筛选'}<Icon name="ar"/>
      </a></div>
    </article></section>
  }
  const filtered = !!(year || q)
  return <section className="pad section cp-blank">
    <p role="status">{overflow ? en?'This page is outside the current results.':'当前页已超出结果范围。'
      : en?'No items in this section yet.':'当前栏目暂无发布内容。'}</p>
    <a className="quiet" href={listingHref(path,lang,overflow ? filters : filtered ? {tab} : {})}>
      {overflow ? en?'Back to the first page':'回到第一页' : filtered ? en?'Clear filters':'清除筛选' : en?'All news':'全部资讯'}
    </a>
  </section>
}
