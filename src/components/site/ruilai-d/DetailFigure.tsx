'use client'

import React, { useRef, useState } from 'react'
import { scenePoster } from '../../../lib/design/scene-posters'
import type { Locale } from '../../../lib/design/public-model'

export function DetailFigure({src,title,alt,caption,lang,formula,cas,molecule,maleic}:{
  src?:string; title:string; alt?:string; caption:string; lang:Locale
  formula?:string; cas?:string; molecule:boolean; maleic:boolean
}) {
  const en = lang==='en'
  const [failed,setFailed] = useState(false)
  const [zoom,setZoom] = useState(100)
  const trigger = useRef<HTMLAnchorElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const poster = maleic ? scenePoster('molecule','RD73',lang) : undefined
  if (!src || failed) return <figure className="p-simple">
    <div className="p-form">{formula || title}</div>
    {formula && <figcaption>{en?'Formula':'分子式'}</figcaption>}
  </figure>
  const expand = en?'Enlarge illustration':'放大示意图'
  const close = en?'Close':'关闭'
  return <>
    <figure>
      <img className="render" src={src} alt={alt || caption} onError={()=>setFailed(true)}
        ref={node=>{if (node?.complete && !node.naturalWidth) setFailed(true)}}/>
      <figcaption>{molecule ? <a className="rd-expand" ref={trigger} href={poster?.src || src}
        aria-label={caption+' · '+expand} aria-haspopup="dialog" onClick={event=>{
          if (event.ctrlKey || event.metaKey || event.shiftKey || !dialog.current?.showModal) return
          event.preventDefault()
          setZoom(100)
          dialog.current.showModal()
        }}>{caption}
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M3 9V3H9M21 9V3H15M3 15V21H9M21 15V21H15"/>
        </svg>
      </a> : caption}</figcaption>
    </figure>
    {molecule && <dialog className="p-expand pad" ref={dialog} aria-label={title+' · '+caption}
      onClose={()=>trigger.current?.focus()}>
      <div className="flex"><h2>{title}</h2>
        <button type="button" onClick={()=>dialog.current?.close()}>{close}　×</button>
      </div>
      <figure>
        <img src={poster?.src || src} alt={poster?.alt || alt || caption}
          style={{width:zoom+'%',height:zoom+'%',maxWidth:'none',margin:'auto'}}/>
      </figure>
      <div className="flex">
        <span>{[formula,cas].filter(Boolean).join('　/　')}</span>
        <div className="row">{en?'Ball-and-stick model':'球棍模型'}
          <button type="button" aria-label={en?'Zoom out':'缩小'} disabled={zoom<=50}
            onClick={()=>setZoom(value=>Math.max(50,value-25))}>−</button>
          <output aria-live="polite">{zoom}%</output>
          <button type="button" aria-label={en?'Zoom in':'放大'} disabled={zoom>=300}
            onClick={()=>setZoom(value=>Math.min(300,value+25))}>＋</button>
        </div>
      </div>
    </dialog>}
  </>
}
