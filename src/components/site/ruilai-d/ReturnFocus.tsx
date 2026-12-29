'use client'

import React, { useEffect, useRef, type ReactNode } from 'react'

const originId = /^(?:product-|rd-file-(?:cover-|title-|missing$)|rd-origin-)/

// Like the carbon catalogue, keep an addressable origin in the list entry.
// Only remember geometry. The returned page supplies all rows and permissions.
export function ReturnFocus({className,lang,children}:{className:string;lang?:string;children:ReactNode}) {
  const area = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    let frame = 0
    function restore() {
      const root = area.current
      const id = window.location.hash.slice(1)
      if (!root || !originId.test(id)) return
      const target = document.getElementById(id)
      const link = target instanceof HTMLAnchorElement && root.contains(target) ? target : null
      const clear = !link && id.startsWith('rd-file-') ? root.querySelector<HTMLAnchorElement>('.tx-select b a[href]') : null
      const current = link ?? clear
      if (!current) return
      const saved = window.history.state?.rdReturn
      current.focus({preventScroll:true})
      // Native history traversal finishes its own scroll after pageshow.
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(()=>{
        if (document.activeElement!==current) return
        if (clear) clear.scrollIntoView({block:'center',behavior:'instant'})
        else if (saved?.id===id && Number.isFinite(saved.y)) window.scrollTo({top:saved.y,behavior:'instant'})
        else current.scrollIntoView({block:'nearest',behavior:'instant'})
      })
    }
    restore()
    window.addEventListener('pageshow',restore)
    return ()=>{
      cancelAnimationFrame(frame)
      window.removeEventListener('pageshow',restore)
    }
  },[])
  return <div ref={area} className={className} lang={lang} onClick={event=>{
    if (event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.altKey ||
        event.shiftKey || !(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>('a[href][id]')
    if (!link || !originId.test(link.id) || link.target || link.hasAttribute('download')) return
    const rdReturn = {id:link.id,y:window.scrollY}
    window.history.replaceState({...window.history.state,rdReturn},'','#'+link.id)
  }}>{children}</div>
}
