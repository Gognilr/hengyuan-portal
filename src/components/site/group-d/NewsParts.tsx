import React, { type ReactNode } from 'react'
import type { Locale, PortalItem } from '../../../lib/design/public-model'
import { PublicFigure } from '../builder-primitives'
import { Action, Heading, Icon } from './HomeParts'
import './group.css'
import './news.css'

export function NewsSurface({lang,scene,children}:{lang:Locale;scene:string;children:ReactNode}) {
  return <div className={lang === 'en' ? 'gd-site en' : 'gd-site'} data-group-design={scene}>
    <div className="gd-news">{children}</div>
  </div>
}

export function NewsMeta({date,category,source}:{date?:string;category:string;source?:string}) {
  return <div className="md-meta row">
    {date && <><time>{date}</time><i aria-hidden="true"/></>}
    <span>{category}</span>{source && <><i aria-hidden="true"/><span>{source}</span></>}
  </div>
}

export function NewsPicture({item,notice}:{item:PortalItem;notice?:boolean}) {
  if (!item.image) return notice ? <figure className="md-drawing" aria-hidden="true">
    <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 2h10l6 6v14H4ZM14 2v6h6M8 12h8m-8 4h5"/>
    </svg>
  </figure> : null
  return <PublicFigure image={item.image}/>
}

export function NewsFurther({items,lang,all}:{items:PortalItem[];lang:Locale;all:string}) {
  if (!items.length) return null
  const en = lang === 'en'
  return <section className="pad md-sec md-further">
    <div className="flex">
      <Heading name="EXPLORE MORE" title={en ? 'Related reading' : '延伸阅读'}/>
      <Action to={{href:all,label:en ? 'All news' : '全部新闻'}}/>
    </div>
    <div className="md-linkgrid">{items.map(item => <article key={item.href}
      data-letter={item.href?.split('?')[0].endsWith('/story-hibiscus') || undefined}>
      <NewsPicture item={item} notice={item.href?.split('?')[0].endsWith('/story-energy')}/>
      <div><small>{item.date || (en ? 'Hengyuan' : '走进恒源')}</small>
        <h3><a href={item.href}>{item.title}</a></h3>
      </div>
      <Icon/>
    </article>)}</div>
  </section>
}

export function NewsLines({items,name,title}:{items:PortalItem[];name:string;title:string}) {
  if (!items.length) return null
  return <section className="pad md-sec md-split">
    <Heading name={name} title={title}/>
    <div className="md-lines">{items.map((item,index) => <article key={index}>
      <em>{item.date || String(index + 1).padStart(2,'0')}</em>
      <div><h3><a href={item.href}>{item.title}</a></h3>
        {item.summary && <p>{item.summary}</p>}
      </div>
      <Icon/>
    </article>)}</div>
  </section>
}
