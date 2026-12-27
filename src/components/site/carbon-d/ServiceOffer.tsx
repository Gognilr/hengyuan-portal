'use client'

import React, { useEffect, useRef } from 'react'
import type { Branch } from './ServiceParts'

// Keep the originating card as the return fragment, including a full reload
// on Back. Do not change the destination or store any visitor information.
export function ServiceOffer({branch,href,title}:{branch:Branch;href:string;title:string}) {
  const link = useRef<HTMLAnchorElement>(null)
  const id = 'service-return-'+branch
  useEffect(() => {
    function focus() {
      if (window.location.hash === '#'+id) link.current?.focus({preventScroll:true})
    }
    focus()
    window.addEventListener('pageshow',focus)
    return () => window.removeEventListener('pageshow',focus)
  },[id])
  return <a ref={link} id={id} href={href} onClick={event => {
    if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
      window.history.replaceState(window.history.state,'','#'+id)
    }
  }}>{title}</a>
}
