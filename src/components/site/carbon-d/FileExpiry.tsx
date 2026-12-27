'use client'

import React, { useEffect, useState, type ReactNode } from 'react'

export function FileExpiry({expiresAt,children}:{expiresAt?:string|null;children:ReactNode}) {
  const [expired,setExpired] = useState(false)
  useEffect(()=>{
    const deadline = Date.parse(expiresAt ?? '')
    let timer:ReturnType<typeof setTimeout>
    function tick() {
      clearTimeout(timer)
      if (!Number.isFinite(deadline)) return
      const remaining = deadline-Date.now()
      if (remaining<=0) setExpired(true)
      else timer = setTimeout(tick,Math.min(remaining,2_147_483_647))
    }
    function refresh(event:PageTransitionEvent) {
      if (event.persisted) window.location.reload()
    }
    tick()
    window.addEventListener('pageshow',refresh)
    return ()=>{clearTimeout(timer);window.removeEventListener('pageshow',refresh)}
  },[expiresAt])
  return expired ? null : <article>{children}</article>
}
