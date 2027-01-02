import React from 'react'
import { words } from '../../../lib/design/text'
import { headlineParts } from '../../../lib/site/editorial-lines'
import { isPublicPath } from '../links'
import { homeView } from './HomeParts'
import type { RuilaiHomeProps } from './model'
import { Tag } from './CatalogueParts'

export function appendParams(href?:string,values:Record<string,string|undefined>={}) {
  if (!isPublicPath(href) || !href.startsWith('/')) return
  const [path,query] = href.split('#')[0].split('?')
  const sp = new URLSearchParams(query)
  for (const [key,value] of Object.entries(values)) {
    if (value) sp.set(key,value)
    else sp.delete(key)
  }
  return path+(sp.size?'?'+sp:'')
}

export function corporateView(props:RuilaiHomeProps) {
  const base = homeView(props)
  function part(key:string) {
    const row = base.part(key)
    if (row?.block.type==='intro' && row.title) return row
  }
  function pageHref(scene:string) {
    if (!part(scene.toLowerCase()+'-lead')) return
    const about = scene==='RD30' || scene==='RD31'
    return appendParams(about ? props.links.about : props.links.research,{view:scene})
  }
  return {...base,part,pageHref,blocks:props.blocks,points:props.points,sp:props.sp ?? {},research:props.research}
}
export type CorporateView = ReturnType<typeof corporateView>
export type ViewProps = {data:CorporateView}

export const lines = (value?:string)=>(value ?? '').split(/\r?\n/).map(words).filter(Boolean)
export const cells = (value:string)=>value.split('|').map(words)

export function Break({text,width,words}:{text:string;width?:number;words?:number}) {
  const [first,last] = headlineParts(text,width,words)
  if (last) return <>{first}<br/>{last}</>
  const at = width == null ? text.indexOf('，') + 1 : 0
  return at && at<text.length ? <>{text.slice(0,at)}<br/>{text.slice(at)}</> : <>{text}</>
}

export function Label({a,b}:{a:string;b?:string}) {
  return <div className="cp-label"><Tag a={a} b={b}/></div>
}

export function Paths() {
  return <svg viewBox="0 0 820 600" className="cp-routes" fill="none" aria-hidden="true">
    {Array.from({length:14},(_,j)=><path key={j} d={'M'+(12+j*18)+' 620 Q '+(330+j*21)+' '+(310-j*10)+' 880 '+(88-j*8)}
      stroke="#aeb4bf" strokeWidth="1.2" opacity={.54-.023*j}/>)}
  </svg>
}
export function Back() {
  return <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12H2M10 4l-8 8 8 8"/></svg>
}
