'use client'
import React, { useRef, useState } from 'react'
import type { DisplayGroup, DisplayRow } from '../../../lib/design/showcase'
import type { Locale, PortalLink, PublicContact } from '../../../lib/design/public-model'
import { PublicFigure } from '../builder-primitives'
import { linkAttributes, visibleLink } from '../links'
import { editorial } from '../../../lib/design/showcase'
import { Editorial } from './Editorial'
import { PortableSection } from './PortableSection'
import { Structure } from './Structure'

function Facts({row}:{row:DisplayRow}) {
  const rows=row.binding.highlights
  return rows?.length ? <dl className="hy-display-facts">{rows.map(f=><div key={f.key}>
    <dt>{f.title}</dt><dd>{f.prefix}<strong>{f.value}</strong>{f.suffix}{f.unit}</dd>
    {f.scope && <dd className="hy-display-scope">{f.scope}</dd>}
  </div>)}</dl> : null
}
function Action({link,label}:{link?:PortalLink;label?:string}) {
  return visibleLink(link) ? <a className="hy-display-action" {...linkAttributes(link)}>{label?.trim()||link.label}
    <span aria-hidden="true">↗</span></a> : null
}
function Title({row}:{row:DisplayRow}) {
  const Tag=row.lead?'h1':'h2'
  const title=Array.from(row.title)
  const i=row.view.splitAt
  return <>
    {row.view.eyebrow && <p className="hy-display-label">{row.view.eyebrow}</p>}
    <Tag data-field="title">{i && i<title.length ? <>{title.slice(0,i).join('')}<br/>{title.slice(i).join('')}</> : row.title}</Tag>
  </>
}

type Props=DisplayGroup & {lang:Locale;carbon?:boolean;still?:boolean;preview?:boolean;selected?:string;contact?:PublicContact}
export function Panel(props:Props) {
  if (props.main.view.kind==='footageArchive') {
    const Heading=props.main.lead?'h1':'h2'
    return props.preview ? <section data-block-key={props.main.key} className="hyb-wrap">
      <Heading>{props.main.title}</Heading>
      {props.main.body && <p>{props.main.body}</p>}
      <p>{props.lang==='en'?'This page’s published films and photos appear here.':'此处展示本页已发布的影片与选帧相册。'}</p>
    </section> : null
  }
  if (['specComparison','resourceSearch','honorsCredentials','usageFinder'].includes(props.main.view.kind)) return <PortableSection {...props}/>
  return editorial(props.main.view.kind) ? <div className="hy-ed"><Editorial {...props}/></div> : <HomeSection {...props}/>
}
function HomeSection({main,items,news,lang,carbon,still=false,selected,preview=false,contact}:Props) {
  const en=lang==='en'
  const {view,binding}=main
  const kind=view.kind==='officialQrLinks' ? 'contact' : view.kind
  const [selection,set]=useState<string>()
  const dialog=useRef<HTMLDialogElement>(null)
  const gallery=kind==='gallery', process=kind==='process', feature=kind==='feature'
  // The original cover remains frame one. Each child owns its copy, artwork
  // and destination, even if that frame's media or article was withdrawn.
  const carousel=kind==='cover' && items.length>0
  const frames=carousel ? [main,...items] : items
  const samples=kind==='samples' ? binding.samples??[] : []
  const options=samples.length ? samples.map((s,i)=>({key:String(i),title:s.title})) : frames
  const initial=view.initial && view.initial<=options.length ? view.initial-1 : 0
  const picked=options.findIndex(o=>o.key===(still && frames.some(r=>r.key===selected) ? selected : selection))
  const index=picked>=0 ? picked : feature && !view.initial ? -1 : initial
  const item=frames[index]
  const sample=samples[index]
  const active=item ?? main
  const artwork=carbon && kind==='cover' && !binding.image && !carousel
  function pictureFor(entry:DisplayRow) {
    const schema=carbon && process && /^industry-process-[1-5]$/.test(entry.key)
    return entry.binding.image ?? binding.image ?? (feature ? items[0]?.binding.image : undefined) ??
      (schema ? {src:'/qianyu/industry/unit'+(Number(entry.key.slice(-1))-1)+'.webp',alt:en?'Process illustration':'工序示意'} : undefined)
  }
  const image=carousel ? active.binding.image : sample?.image ?? pictureFor(active)
  const body=carousel ? active.body : sample ? picked>=0 ? sample.summary : main.body || sample.summary : item?.body || main.body
  const caption=carousel ? active.view.caption : active.view.caption || (gallery && item?.title) || view.caption
  const link=carousel ? active.binding.action : active.binding.action || binding.action
  function choose(i:number) {
    if (options.length) set(options[(i+options.length)%options.length].key)
  }
  function navigate(event:React.KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
    const to=event.key==='ArrowLeft' ? index-1 : event.key==='ArrowRight' ? index+1 :
      event.key==='Home' ? 0 : event.key==='End' ? frames.length-1 : undefined
    if (to===undefined) return
    event.preventDefault()
    choose(to)
  }
  const selector=options.length>0 && <div className="hy-display-selector" role="group" aria-label={main.title}>
    {options.map((o,i)=><button type="button" key={o.key} aria-pressed={index===i} data-block-key={items[i]?.key}
      onClick={()=>feature && picked===i ? set(undefined) : choose(i)}>
      {samples[i]?.image && <PublicFigure image={samples[i].image}/>}
      {o.title}</button>)}
  </div>
  const photo=<div className="hy-display-picture">
    {artwork ? <Structure still={still} en={en}/> : !carousel && items.length && !still
      ? (feature ? [main,...items] : items).map(entry=>
        <div key={entry.key} className="hy-display-layer" aria-hidden={entry!==active} data-block-key={entry.key}>
          <PublicFigure image={pictureFor(entry)} lead={main.lead && entry===active} slot="media"/>
        </div>) : <PublicFigure image={image} lead={main.lead} slot="media"/>}
    {caption && !gallery && !carousel && <span className="hy-display-caption">{caption}</span>}
  </div>
  return <section id={binding.anchor} className="hy-display" data-view={kind} data-block-key={main.key}
    data-carousel={carousel || undefined} aria-roledescription={carousel ? en?'Carousel':'轮播' : undefined}
    onKeyDown={carousel ? navigate : undefined}
    data-art={carbon?'structure':undefined} data-photo={image||artwork?'yes':'no'} aria-label={main.title}>
    {news && <div className="hy-display-press" data-block-key={news.key}>
      <h2>{news.title}</h2>
      <Action link={news.more}/>
      {news.rows.map((row,i)=><a key={i} {...linkAttributes({label:row.title,href:row.href??'',disabledReason:row.disabledReason})}>
        {row.date && <time>{row.date}</time>}<span>{row.title}</span><i aria-hidden="true">↗</i>
      </a>)}
      {!news.rows.length && <p>{en?'No news available.':'暂无公开新闻'}</p>}
    </div>}
    <div className="hy-display-stage" data-has-child={item?'yes':undefined}>
      {photo}
      <div className="hy-display-copy" data-block-key={carousel && active!==main ? active.key : undefined}
        role={carousel?'group':undefined} aria-roledescription={carousel ? en?'Slide':'幻灯片' : undefined}
        aria-label={carousel ? (index+1)+' / '+frames.length : undefined} aria-live={carousel?'polite':undefined} aria-atomic={carousel || undefined}>
        <Title row={carousel ? {...active,lead:main.lead} : sample && picked>=0 ? {...main,title:sample.title} : main}/>
        {process && item && <h3 aria-live="polite"><span>{String(index+1).padStart(2,'0')}</span>{item.title}</h3>}
        {body && <p data-field="body" className="hy-display-desc" aria-live={carousel?undefined:'polite'}>{body}</p>}
        {carousel && caption && <p className="hy-display-caption">{caption}</p>}
        {sample?.caption && <p className="hy-display-desc">{sample.caption}</p>}
        {!carousel && <Facts row={main}/>}{item && <Facts row={item}/>}
        {feature && selector}
        {kind==='contact' && <>
          {contact?.address && <p className="hy-display-desc">{contact.address}</p>}
          {contact?.phone && (preview ? <span>{contact.phone}</span> : <a href={'tel:'+contact.phone.replace(/[^+0-9]/g,'')}>{contact.phone}</a>)}
          {contact?.email && <p>{contact.email}</p>}
          {view.kind==='contact' && <div className="hy-display-depts">
            {binding.departments?.map(d=><div key={d.key}>
              <strong>{d.department}</strong><p>{d.purpose}</p>
              {d.phone && (preview ? <span>{d.phone}</span> : <a href={'tel:'+d.phone.replace(/[ ()-]/g,'')}>{d.phone}</a>)}
              {d.fax && <span>{en?'Fax ':'传真 '}{d.fax}</span>}
              {d.email && (preview ? <span>{d.email}</span> : <a href={'mailto:'+encodeURIComponent(d.email).replace('%40','@')}>{d.email}</a>)}
              {d.address && <span>{d.address}</span>}{d.hours && <span>{d.hours}</span>}
              {!preview && d.external && <a href={d.external} rel="noopener noreferrer">{en?'Visit':'访问渠道'} ↗</a>}
            </div>)}
          </div>}
        </>}
        <div className="hy-display-actions">
          {sample && image && <button type="button" className="hy-display-action" onClick={()=>dialog.current?.showModal()}>
            {en?'View sample':'查看实样'}<span aria-hidden="true">＋</span></button>}
          {!preview && sample?.href && <Action link={{label:en?'Product details':'产品详情',href:sample.href}}/>}
          <Action link={carousel ? active.binding.secondary : binding.secondary}/>
          <Action link={link} label={carousel ? active.view.button : active.view.button || view.button}/>
          {kind==='cover' && active===main && !link && !view.article && view.button && <button type="button" className="hy-display-action"
            onClick={e=>e.currentTarget.closest('section')?.nextElementSibling?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}>
            {view.button}<span aria-hidden="true">↓</span></button>}
        </div>
      </div>
      {carousel && <div className="hy-display-pager" role="group" aria-label={en?'Slide controls':'轮播控制'}>
        <button type="button" aria-label={en?'Previous slide':'上一帧'} onClick={()=>choose(index-1)}>←</button>
        <small>{index+1} / {frames.length}</small>
        <button type="button" aria-label={en?'Next slide':'下一帧'} onClick={()=>choose(index+1)}>→</button>
      </div>}
      {gallery && (caption || !!items.length) && <div className="hy-display-pager" aria-live="polite">
        {items.map(r=><span hidden={item!==r} key={r.key} data-block-key={r.key}>{r.view.caption || r.title}</span>)}
        {!items.length && caption}
        {items.length>1 && <><small>{String(index+1).padStart(2,'0')} / {String(items.length).padStart(2,'0')}</small>
          <button type="button" aria-label={en?'Previous':'上一张'} onClick={()=>choose(index-1)}>←</button>
          <button type="button" aria-label={en?'Next':'下一张'} onClick={()=>choose(index+1)}>→</button></>}
      </div>}
      {(process || kind==='samples') && selector}
      {sample && image && <dialog ref={dialog} className="hy-display-zoom" aria-label={sample.title}>
        <button type="button" aria-label={en?'Close':'关闭'} onClick={()=>dialog.current?.close()}>×</button>
        <PublicFigure image={image} caption={sample.title}/>
      </dialog>}
    </div>
  </section>
}
