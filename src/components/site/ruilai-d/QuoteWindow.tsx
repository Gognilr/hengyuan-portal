'use client'

import React, { useEffect, useState, type ReactNode } from 'react'
import type { Locale } from '../../../lib/design/public-model'

// The server alone decides whether an expired record can appear in history.
// Without JS the SSR table still includes each exact validity interval.
export function QuoteWindow({until,serverTime,href,standalone,lang,children}:{
  until?:string;serverTime:number;href?:string;standalone?:boolean;lang:Locale;children:ReactNode
}) {
  const [expired,hide] = useState(false)
  useEffect(()=>{
    const lifetime = Date.parse(until ?? '')-serverTime
    if (!Number.isFinite(lifetime)) return
    // Local clock skew must never trigger a reload loop.
    const deadline = Date.now()+lifetime
    let timer:ReturnType<typeof setTimeout>
    function refresh() {
      hide(true)
      // The compatibility ledger can be hidden under a product listing.
      if (!standalone && !['#prices','#pricing'].includes(window.location.hash)) return
      const target = href && new URL(href,window.location.href)
      if (target && target.origin===window.location.origin && target.search!==window.location.search) {
        window.location.replace(target.href)
      } else window.location.reload()
    }
    function tick() {
      clearTimeout(timer)
      const remaining = deadline-Date.now()
      if (remaining>0) timer = setTimeout(tick,Math.min(remaining,2_147_483_647))
      else refresh()
    }
    function restored(event:PageTransitionEvent) {
      if (event.persisted) refresh()
    }
    tick()
    window.addEventListener('pageshow',restored)
    document.addEventListener('visibilitychange',tick)
    return ()=>{
      clearTimeout(timer)
      window.removeEventListener('pageshow',restored)
      document.removeEventListener('visibilitychange',tick)
    }
  },[until,serverTime,href,standalone])
  return expired ? <p className="section" role="status">
    {href ? <a href={href}>{lang==='en'?'Product prices':'产品价格'}</a> : (lang==='en'?'Price expired':'报价已过期')}
  </p> : <>{children}</>
}
