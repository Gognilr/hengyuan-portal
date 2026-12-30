'use client'
import {Comparison} from './Comparison'
import React, {useId, useRef, useState} from 'react'
import type {DisplayGroup, DisplayRow} from '../../../lib/design/showcase'
import type {PortalLink,Locale,BlockBinding} from '../../../lib/design/public-model'
import {PublicFigure} from '../builder-primitives'
import {linkAttributes,visibleLink,isImagePath} from '../links'

export function StoryLink({link,children,style='hy-link'}:{link?:PortalLink;children?:React.ReactNode;style?:string}) {
  return visibleLink(link) ? <a className={style} {...linkAttributes(link)}>{children||link.label}<span aria-hidden="true"> →</span></a> : null
}
function Text({text}:{text?:string}) {
  return text?.split(/\r?\n/).filter(Boolean).map((p,i)=><p key={i}>{p}</p>)
}
function Photo({row,style='',lead=false}:{row:DisplayRow;style?:string;lead?:boolean}) {
  return row.binding.image ? <div className={'ed-photo '+style} data-block-key={row.key}>
    <PublicFigure image={row.binding.image} lead={lead} slot="media"/></div> : null
}
function Copy({text,en}:{text:string;en:boolean}) {
  const [status,set]=useState('')
  return <button type="button" className="hy-link" aria-live="polite" onClick={async()=>{
    try { await navigator.clipboard.writeText(text);set(en?'Copied':'已复制') }
    catch {set(en?'Select and copy the text':'请选中文字复制')}
  }}>{status||(en?'Copy':'复制')}</button>
}
export function Expand({image,en}:{image:BlockBinding['image'];en:boolean}) {
  const modal=useRef<HTMLDialogElement>(null)
  const title=en?'View full image':'放大查看图片'
  if (!image?.src || !isImagePath(image.src)) return null
  return <><button className="ed-zoom" aria-label={title} type="button" onClick={()=>modal.current?.showModal()}>＋</button>
    <dialog ref={modal} className="ed-modal" aria-label={title} onClick={e=>{if(e.target===modal.current)modal.current.close()}}>
      <button type="button" onClick={()=>modal.current?.close()} aria-label={en?'Close':'关闭'}>×</button>
      <img src={image.src} alt={image.alt} loading="lazy"/>
    </dialog></>
}
function Series({main,items,en,selected,preview}:{main:DisplayRow;items:DisplayRow[];en:boolean;selected?:string;preview?:boolean}) {
  const process=main.view.kind==='sequence'
  const slides=process?items:items.filter(item=>item.binding.image)
  const [choice,pick]=useState('')
  const x=useRef<number|null>(null)
  const found=slides.findIndex(item=>item.key===(selected||choice))
  const current=found>=0?found:Math.min((main.view.initial??1)-1,Math.max(0,slides.length-1))
  const active=slides[current]
  const move=(offset:number)=>{if(slides.length)pick(slides[(current+offset+slides.length)%slides.length].key)}
  const H=main.lead?'h1':'h2'
  const screen=<div className={process?'ed-unit':'ed-screen'} onTouchStart={e=>{x.current=e.touches[0].clientX}}
    onTouchEnd={e=>{const dx=x.current===null?0:e.changedTouches[0].clientX-x.current;x.current=null;if(Math.abs(dx)>60)move(dx<0?1:-1)}}>
    {slides.map((s,i)=><div className={'ed-photo '+(i===current?'ed-active':'')} aria-hidden={i!==current} data-block-key={s.key} key={s.key}>
      <PublicFigure image={s.binding.image} lead={main.lead&&i===current} slot="media"/>
    </div>)}
    {!preview&&!process&&<Expand image={active?.binding.image} en={en}/>}
    {process&&main.view.caption&&<small>{main.view.caption}</small>}
  </div>
  const buttons=slides.map((s,i)=><button type="button" key={s.key} aria-pressed={i===current}
    onClick={()=>pick(s.key)}>{process&&<span>{String(i+1).padStart(2,'0')}</span>}{s.title}</button>)
  if(process) return <div className="ed-process">
    <div className="ed-stageWords"><H>{main.title}</H><div aria-live="polite">
      {active&&<h2>{active.title}</h2>}<Text text={active?.body||main.body}/>
      {active?.binding.highlights?.map(f=><p key={f.key}>{f.title}　{f.display}</p>)}</div>
      <StoryLink link={active?.binding.action||main.binding.action}/></div>
    {active?.binding.image&&screen}<div className="ed-phases">{buttons}</div>
  </div>
  return <><div className="ed-rowtitle"><H>{main.title}</H><Text text={main.body}/></div>
    {!!active&&<div className="ed-gallery">{screen}<div className="ed-choose"><div>{buttons}</div>
      {slides.length>1&&<div><button type="button" onClick={()=>move(-1)} aria-label={en?'Previous':'上一张'}>←</button>
      <button type="button" onClick={()=>move(1)} aria-label={en?'Next':'下一张'}>→</button></div>}</div></div>}</>
}

export function Editorial({main,items,lang,preview,selected}:{lang:Locale;preview?:boolean;selected?:string}&DisplayGroup) {
  const {view,binding,title,body,lead}=main
  const H=lead?'h1':'h2'
  const en=lang==='en'
  const uid=useId()
  const action=<StoryLink link={binding.action}/>
  const heading=<H data-field="title">{title}</H>
  const metric=(f:NonNullable<BlockBinding['highlights']>[number])=><>{f.prefix}<strong>{f.value}</strong>{f.suffix} {f.unit}</>
  const facts=binding.highlights
  const numbers=!!facts?.length&&<div className="ed-facts">{facts.map(f=><div key={f.key}><div>{metric(f)}</div><span>{f.title}</span>{f.scope&&<small>{f.scope}</small>}</div>)}</div>
  const photo=<Photo row={main} lead={lead}/>
  const tag=view.eyebrow&&<div className="eyebrow">{view.eyebrow}</div>
  const secondary=items.map(item=><StoryLink link={item.binding.action} key={item.key}>{item.title}</StoryLink>)
  const phone=(v:string)=>preview?<span>{v}</span>:<a href={'tel:'+v.replace(/[^0-9+]/g,'')}>{v}</a>
  const address=binding.departments?.[0]
  function section(){
    switch(view.kind){
      case 'matrix':return <div className="ed-journal ed-mwrap"><H>{title}</H><Text text={body}/>
        {view.matrix&&<Comparison table={view.matrix} title={title} en={en}/>}<StoryLink link={binding.action}/></div>
      case 'overview':return <><div className="ed-intro">{heading}<Text text={body}/></div>
        <Photo row={main} style="ed-wide ed-office" lead={lead}/>{numbers}{action}</>
      case 'values':{
        const words=title.split(/[、，,\s]+/).filter(Boolean)
        return <><div className="ed-culture"><div>{tag}<H>{words.length===4?
          <>{words[0]}<span>{words[1]}</span><br/>{words[2]}<span>{words[3]}</span></>:title}</H></div>{photo}</div>
          <div className="ed-credo">{items.map(s=><div key={s.key} data-block-key={s.key}><h2>{s.title}</h2><Text text={s.body}/></div>)}</div></>
      }
      case 'album':case 'sequence':return <Series {...{main,items,en,preview,selected}}/>
      case 'chapter':return <div className={'ed-lab'+(!lead?' ed-soft ed-hire':'')}><div>{tag}{heading}<Text text={body}/>{action}</div>{photo}</div>
      case 'impactStory':return <div className="ed-green">{photo}<div className="ed-green-title">{heading}
        {facts?.map(f=><React.Fragment key={f.key}><div>{metric(f)}</div><p>{f.title}</p></React.Fragment>)}<Text text={body}/>{action}</div></div>
      case 'banner':return <div className="ed-notice">{heading}<Photo row={main} style="ed-ribbon" lead={lead}/><Text text={body}/></div>
      case 'routes':return <div className="ed-purchase"><div>{heading}{items.map(s=>
        <StoryLink link={s.binding.action} key={s.key} style="ed-line-link">{s.title}</StoryLink>)}</div>{photo}</div>
      case 'location':return <div className="ed-location"><div>{heading}
        {address?.address&&<><p>{address.address}</p>{!preview&&<Copy text={address.address} en={en}/>}</>}
        {address?.phone&&<div className="ed-phone"><span>{en?'Telephone':'联系电话'}</span>{phone(address.phone)}</div>}
        {address?.fax&&<div className="ed-fax">{en?'Fax':'传真'}　{address.fax}</div>}<Text text={body}/>{action}</div>{photo}</div>
      case 'departments':return <div className="ed-departments"><div className="ed-linehead">{heading}{action}</div>
        {binding.departments?.map(d=><div className="ed-dept" key={d.key}><div><h3>{d.department}</h3><span>{d.purpose}</span></div>
          {d.phone?phone(d.phone):<span/>}<div>{d.email&&(preview?d.email:<><a href={'mailto:'+d.email}>{d.email}</a><Copy text={d.email} en={en}/></>)}</div>
          {d.fax&&<span>{en?'Fax':'传真'}　{d.fax}</span>}{d.address&&<p>{d.address}</p>}{d.hours&&<small>{d.hours}</small>}
          {!preview&&d.external&&<a href={d.external} rel="noopener noreferrer">{en?'Visit':'访问渠道'} ↗</a>}</div>)}</div>
      case 'message':return <div className="ed-message">{heading}<Text text={body}/>{action}{photo}</div>
      case 'measurements':return <>{lead&&heading}{numbers}</>
      case 'related':return items.some(s=>visibleLink(s.binding.action))?<div className="ed-related">{secondary}</div>:null
      default:return <div className={'ed-split'+(view.kind==='disclosure'||view.kind==='capacities'||view.kind==='prose'&&binding.image?' ed-soft':'')}>
        <div>{tag}{heading}{photo}{action}</div>
        {view.kind==='timeline'?<div>{items.map(s=><div key={s.key} className="ed-event" data-block-key={s.key}><strong>{s.title}</strong><Text text={s.body}/></div>)}</div>
        :view.kind==='capacities'?<div className="ed-units">{facts?.map(f=><div key={f.key}><h3>{f.title}</h3><span>{metric(f)}</span></div>)}</div>
        :view.kind==='disclosure'?<div className="ed-folds">{items.map((s,i)=><details key={s.key} data-block-key={s.key} name={uid}
          open={selected?selected===s.key:i===(view.initial??1)-1}><summary>{s.title}</summary><Text text={s.body}/><StoryLink link={s.binding.action}/></details>)}</div>
        :<div className="ed-prose">
          {!binding.items?.length&&body?.split(/\r?\n/).filter(Boolean).map((line,i)=>
            !preview&&/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(line)?
              <div className="ed-materials" key={i}><a href={'mailto:'+line}>{line}</a><Copy text={line} en={en}/></div>:<p key={i}>{line}</p>)}
          {items.map(s=><StoryLink key={s.key} link={s.binding.action} style="ed-item"/>)}
          {binding.items?.map((s,i)=><StoryLink key={i} link={{href:s.href??'',label:s.title,disabledReason:s.disabledReason}} style="ed-item">
            {s.date&&<time>{s.date}</time>}<span>{s.title}</span></StoryLink>)}
          {numbers}<StoryLink link={binding.secondary}/>
        </div>}</div>
    }
  }
  return <section id={binding.anchor} data-block-key={main.key} className="ed-page" data-mode={view.kind}>{section()}
    {!preview&&binding.citation&&<div className="ed-origin">
      <a href={binding.citation.href} target="_blank" rel="noopener noreferrer">{binding.citation.label} ↗</a>
    </div>}</section>
}
