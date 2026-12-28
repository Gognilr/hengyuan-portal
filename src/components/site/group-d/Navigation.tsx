import React, { type ReactNode } from 'react'
import type { Locale, PortalLink, PortalMenu, PortalSite } from '../../../lib/design/public-model'
import { scenePoster } from '../../../lib/design/scene-posters'
import { linkAttributes, validLink, visibleLink } from '../links'
import { validSearchScope } from '../search-model'
import { SiteSearch } from '../SiteSearch'
import type { GroupView } from './model'

type NavProps = {items:readonly PortalMenu[];lang:Locale;render:(item:PortalMenu)=>ReactNode}
const number = (i:number) => String(i+1).padStart(2,'0')
export const pathOf = (item:PortalLink) => item.href.split(/[?#]/,1)[0]
function target(items:readonly PortalMenu[],suffix:string) {
  return items.flatMap(item => [item,...(item.children ?? [])]).find(item => validLink(item) && pathOf(item).endsWith('/'+suffix))
}

export function Arrow({straight=false}:{straight?:boolean}) {
  return <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <path d={straight ? 'M2 12H21M14 5l7 7-7 7' : 'M4 20L20 4M6 4H20V18'}/>
  </svg>
}
export function Kicker({children}:{children:ReactNode}) {
  return <div className="eyebrow row" lang="en">
    <svg aria-hidden="true" className="star" viewBox="0 0 20 20" fill="currentColor">
      <path d="M10 0C11 8 12 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0Z"/>
    </svg>{children}
  </div>
}

export function GroupDirectory({items,lang,render,name,language,industryMenu}:NavProps & {
  name:string;language:ReactNode;industryMenu?:(item:PortalMenu)=>ReactNode
}) {
  const en = lang === 'en'
  const map = target(items,'sitemap')
  const industry = target(items,'industries')
  const globe = scenePoster('globe','GD01',lang)
  return <div className={'gd-site gd-directory' + (en ? ' en' : '')}>
    <section className="ac-menu night fit pad" data-scene={en ? 'GD91' : 'GD15'}>
      <div className="ac-index">
        <div className="ac-heading flex"><Kicker>Explore Hengyuan</Kicker>{language}</div>
        <div className="ac-map">{items.map((item,i) => <article key={i}>
          <em>{number(i)}</em><h2>{render(item)}</h2>{industryMenu?.(item)}
          <div className="ac-list">{item.children?.map((sub,j) => <React.Fragment key={j}>{render(sub)}</React.Fragment>)}</div>
          <Arrow/>
        </article>)}</div>
        <div className="flex ac-end"><span>{name}</span>
          {map && <a {...linkAttributes(map)}>{map.label}<Arrow/></a>}
        </div>
      </div>
      <aside>
        {globe && <img className="ac-earth" src={globe.src} loading="lazy" alt=""/>}
        <article><Kicker>Since 1970</Kicker>
          <h2 className="ac-display">{en ? <>From Linyi to<br/>Port Dickson</> : <>从临邑，<br/>到波德申</>}</h2>
          {industry && <a className="link" {...linkAttributes(industry)}>{en ? 'Our industries' : '探索产业布局'}<Arrow straight/></a>}
        </article>
      </aside>
    </section>
  </div>
}

export function IndustryMenu({items,lang,render,parent}:NavProps & {parent:PortalMenu}) {
  const en = lang === 'en'
  const groups = new Map<string,PortalMenu[]>()
  const shortcuts:PortalMenu[] = []
  for (const child of items) {
    const path = pathOf(child)
    if (/\/(?:directory|members|contact|services)$/.test(path) || child.contact) {shortcuts.push(child);continue}
    const label = child.badge || (/\/(?:carbon|needle-coke|linyi)$/.test(path) ? (en ? 'Carbon materials' : '高端碳材料')
      : /\/(?:refinery|distribution|international|international\/products)$/.test(path) ? (en ? 'Refining' : '海外炼化')
      : /\/(?:packaging|woven-bags|valve-testing)$/.test(path) ? (en ? 'Packaging' : '恒源塑编') : (en ? 'More' : '更多业务'))
    const list = groups.get(label) ?? []
    list.push(child)
    groups.set(label,list)
  }
  const refinery = target(items,'international/refinery') ?? target(items,'international')
  return <div className={'gd-site gd-industry-menu' + (en ? ' en' : '')}>
    <section className="ac-mega ivory pad" data-scene="GD78">
      <div className="ac-mhead flex">
        <div><Kicker>Industries</Kicker><h2 className="ac-display">{parent.label}</h2></div>
        <a className="link" {...linkAttributes(parent)}>{en ? 'Overview' : '产业全景'} <Arrow straight/></a>
      </div>
      <div className="ac-navrow">
        <div className="ac-groups">{Array.from(groups,([label,links],i) => <article key={label}>
          <h3><em>{number(i)}</em>{label}</h3>
          {links.map((link,j) => <div className="ac-row flex" key={j}>{render({...link,badge:undefined})}<Arrow/></div>)}
        </article>)}</div>
        {refinery && <figure className="night">
          <img className="shot bleed" src="/qianyu/group-d/G-M28-r14.jpg" alt="" loading="lazy"/>
          <figcaption><Kicker>Port Dickson</Kicker>
            <h3><a {...linkAttributes(refinery)}>{en ? 'Port Dickson refinery' : '走进波德申炼厂'}<Arrow/></a></h3>
          </figcaption>
        </figure>}
      </div>
      {!!shortcuts.length && <div className="ac-megalinks">{shortcuts.map((link,i) =>
        <div key={i}>{render(link)}<Arrow/></div>)}</div>}
    </section>
  </div>
}

export function CorporateIndex({site,page,lang,blocks,preview}:GroupView) {
  const scope = site.searchScope
  const en = lang === 'en'
  const items:readonly PortalMenu[] = site.navigation?.filter(visibleLink) ?? []
  return <div className="gd-map" data-block-key={blocks[0]?.key}>
    <div className="pad flex">
      <div><Kicker>Site index</Kicker><h1 data-page-field="title">{page.title}</h1></div>
      {!preview && site.enabledModules?.search === true && validSearchScope(scope) &&
        site.home === '/sites/'+scope+(en ? '?lang=en' : '') ?
        <SiteSearch scope={scope} lang={lang} group={items} inline/> : null}
    </div>
    <section className="pad ivory">{items.map((item,i) => <article key={i}>
      <em>{number(i)}</em><h2><a {...linkAttributes(item)}>{item.label}</a></h2>
      <div>{item.children?.filter(visibleLink).map((child,j) =>
        <a key={j} {...linkAttributes(child)}>{child.label}<Arrow/></a>)}</div>
    </article>)}</section>
  </div>
}

type ArchiveEntry = {title:string;year:string;href:string}
export function GroupUnavailable({site,back,entry}:{site:PortalSite;back?:PortalLink;entry?:ArchiveEntry}) {
  const menu = site.navigation ?? []
  const links = entry ? [
    [target(menu,'about'),'About Hengyuan'],
    [site.groupLinks?.news,'Newsroom'],
    [site.groupLinks?.contact,'Contact us'],
  ] as const : undefined
  const extra = links ? links.flatMap(([link,label]) => validLink(link) &&
    link.href.startsWith(site.home.split('?')[0]+'/') && link.href.endsWith('?lang=en')
    ? [{...link,label}] : []) : menu.filter(validLink).slice(0,3)
  const split = '恒源搬迁入园项目'
  return <div className="gd-site en">
    <section data-scene="GD93" className="ac-absent night pad">
      <article><Kicker>Language availability</Kicker>
        <h1>Available in<br/>Chinese only</h1>
        <p>{entry ? 'This archive entry has not been translated into English. You can read the original in Chinese or return to the English archive.'
          : 'This page has not been translated into English.'}</p>
        <div className="ac-actions">
          {visibleLink(back) && <a className="btn" {...linkAttributes(back)}>Read in Chinese<Arrow/></a>}
          {entry ? <a className="link" {...linkAttributes({label:'English archive',href:entry.href})}>English archive<Arrow straight/></a>
            : site.home && <a className="link" {...linkAttributes({label:'Home',href:site.home})}>Home<Arrow straight/></a>}
        </div>
      </article>
      {entry && validLink(back) && <aside className="ac-sheet">
        <div><Kicker>Journal archive</Kicker><em>{entry.year}</em></div>
        <a {...linkAttributes(back)} lang="zh-CN">
          <small>《恒源期刊》　 / 　中文原文</small>
          <h3>{entry.title.startsWith(split) && entry.title.length > split.length
            ? <>{split}<br/>{entry.title.slice(split.length)}</> : entry.title}</h3>
          <Arrow/>
        </a>
      </aside>}
    </section>
    <section className="ac-extra pad">{extra.map((link,i) =>
      <a key={i} {...linkAttributes(link)} className="ac-row flex">{link.label}<Arrow/></a>)}</section>
  </div>
}
