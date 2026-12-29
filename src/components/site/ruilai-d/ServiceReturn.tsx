'use client'

import React, { useEffect, useRef } from 'react'
import type { HomePart } from './HomeParts'

function focusOrigin(target:HTMLElement) {
  target.setAttribute('data-rd-restored','')
  target.addEventListener('blur',()=>target.removeAttribute('data-rd-restored'),{once:true})
  target.focus({preventScroll:true})
}

// Keep the fragment on the originating history entry, as on carbon service
// cards. Only a marked row with its own native link can receive focus.
export function ServiceReturn(props:React.HTMLAttributes<HTMLDivElement>) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    let frame = 0
    function restore() {
      const id = window.location.hash.slice(1)
      if (!id) return
      const row = document.getElementById(id)
      if (!row?.hasAttribute('data-rd-return') || !root.current?.contains(row)) return
      const chapter = row.closest('details')
      if (chapter) chapter.open = true
      const link = row.matches('a[href]') ? row : row.querySelector<HTMLAnchorElement>('a[href]')
      const target = link ?? chapter?.querySelector('summary')
      if (!target) return
      const saved = window.history.state?.rdReturn
      focusOrigin(target)
      // Let native Back finish scrolling before restoring the old position.
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(()=>{
        if (document.activeElement!==target) return
        if (saved?.id===id && Number.isFinite(saved.y)) window.scrollTo({top:saved.y,behavior:'instant'})
        const box = target.getBoundingClientRect()
        const header = target.closest('.rd-site')?.querySelector('.rd-hd')?.getBoundingClientRect().bottom ?? 0
        if (box.top<header+6 || box.bottom>window.innerHeight-6) target.scrollIntoView({block:'center',behavior:'instant'})
      })
    }
    restore()
    window.addEventListener('pageshow',restore)
    return ()=>{
      cancelAnimationFrame(frame)
      window.removeEventListener('pageshow',restore)
    }
  },[])

  return <div {...props} ref={root} onClick={event=>{
    if (event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey ||
        event.altKey || !(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>('a[href]')
    const row = link?.closest<HTMLElement>('[data-rd-return]')
    if (!row?.id || !event.currentTarget.contains(row) || link?.target || link?.hasAttribute('download')) return
    const rdReturn = {id:row.id,y:window.scrollY}
    window.history.replaceState({...window.history.state,rdReturn},'','#'+row.id)
  }} onKeyDown={event=>{
    if (event.key!=='Escape' || event.defaultPrevented || !(event.target instanceof Element)) return
    const chapter = event.target.closest<HTMLDetailsElement>('details[open]')
    if (!chapter || !event.currentTarget.contains(chapter)) return
    event.preventDefault()
    chapter.open = false
    const summary = chapter.querySelector('summary')
    if (summary) focusOrigin(summary)
  }}/>
}

// The two informational topics leave the open safety/environment chapter in
// place. Without a native dialog the same text stays available in details.
export function ResponsibilityNote({name,attributes,title,text,back,children}:{
  name:string;attributes:HomePart['props'];title:string;text:string;back:string;children:React.ReactNode
}) {
  const trigger = useRef<HTMLElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  return <>
    <details name={name} {...attributes}>
      <summary className="row" ref={trigger} aria-haspopup="dialog" onClick={event=>{
        if (!dialog.current?.showModal) return
        event.preventDefault()
        dialog.current.showModal()
      }}>{children}</summary>
      <div className="cp-excerpt"><p>{text}</p></div>
    </details>
    <dialog ref={dialog} aria-label={title} className="r-dialog" onClose={()=>{
      if (trigger.current) focusOrigin(trigger.current)
    }}>
      <section className="r-body">
        <h2>{title}</h2><p>{text}</p>
        <div className="buttons"><button className="cta red" type="button" onClick={()=>dialog.current?.close()}>{back}</button></div>
      </section>
    </dialog>
  </>
}
