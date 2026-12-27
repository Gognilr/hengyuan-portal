'use client'

import React, { useRef } from 'react'

// With scripts disabled the card is still a direct link. On a touch screen
// the first tap exposes exactly the same state as keyboard focus (RD72).
export function CatalogueCard({href,className,id,children}:{
  href:string;className:string;id:string;children:React.ReactNode
}) {
  const firstTap = useRef(false)
  return <a className={className} id={id} href={href}
    onPointerDown={event=>{firstTap.current = event.pointerType==='touch' && event.currentTarget!==document.activeElement}}
    onPointerCancel={()=>{firstTap.current=false}}
    onClick={event=>{
      if (firstTap.current && event.detail) {
        event.preventDefault()
        event.currentTarget.focus()
      }
      firstTap.current=false
    }}>{children}</a>
}
