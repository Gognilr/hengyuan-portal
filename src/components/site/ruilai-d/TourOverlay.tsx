'use client'

import React, { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

// GET links preserve the selected stop without JavaScript. A native dialog
// keeps focus inside the enlarged view and restores the invoking control.
export function TourOverlay({href,back,label,close,children,zoom,open,preview}:{
  href?:string;back?:string;label:string;close:string;children:ReactNode;zoom?:boolean;open:boolean;preview:boolean
}) {
  const trigger = useRef<HTMLAnchorElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node = dialog.current
    if (!node || !open || preview || typeof node.showModal!=='function') return
    if (node.open) node.close()
    node.showModal()
  },[open,preview])
  function restore() {
    if (dialog.current?.open) return
    if (open && back && !preview) window.history.replaceState(window.history.state,'',back)
    trigger.current?.focus({preventScroll:true})
  }
  return <>
    <a className="row" ref={trigger} href={!preview?href:undefined} aria-haspopup="dialog"
      aria-disabled={preview || undefined} onClick={event=>{
        if (preview || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        const node = dialog.current
        if (!node || typeof node.showModal!=='function') return
        event.preventDefault()
        if (!node.open) node.showModal()
      }}>
      {zoom && <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>
      </svg>}
      {label}{!zoom && <Icon name="ne"/>}
    </a>
    <dialog open={open || undefined} aria-label={label} ref={dialog} onClose={restore}
      className={zoom?'cp-overlay cp-enlarged':'cp-overlay'}>
      <div className="cp-dialog">
        <a href={!preview?back:undefined} aria-label={close} className="cp-close" onClick={event=>{
          const node = dialog.current
          if (!node || typeof node.close!=='function') return
          event.preventDefault()
          node.close()
        }}><Icon name="close"/></a>
        {children}
      </div>
    </dialog>
  </>
}
