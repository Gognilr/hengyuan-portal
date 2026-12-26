'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { readPreviewDocument } from './DraftPreview'
import type { WorkbenchSite } from './workbench-view'

/** Scale the same desktop viewport as A15, without letting the inner document
 * receive focus or clicks. An expired frame never falls back to a stock photo. */
export function PageThumbnail({site,className}:{site:WorkbenchSite;className?:string}) {
  const grant = site.thumbnail
  const root = useRef<HTMLElement>(null)
  const [width,setWidth] = useState(0)
  const [state,setState] = useState<'waiting'|'ready'|'expired'|'error'>('waiting')
  const expires = grant && Date.parse(grant.expiresAt)
  useLayoutEffect(() => {
    const node = root.current
    if (!node) return
    const fit = () => setWidth(node.clientWidth)
    const observer = new ResizeObserver(fit)
    observer.observe(node)
    fit()
    function expire() {
      if (expires && Date.now() >= expires) setState('expired')
    }
    const timer = expires ? setTimeout(expire,Math.max(0,expires-Date.now())) : undefined
    document.addEventListener('visibilitychange',expire)
    window.addEventListener('pageshow',expire)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',expire)
      window.removeEventListener('pageshow',expire)
    }
  },[expires])
  const label = site.name + (grant ? ' · 已保存草稿' : ' · 公开首页')
  return <figure className={className} ref={root} aria-label={label} data-candidate-id={grant?.candidateId}
    style={{position:'relative',overflow:'hidden',aspectRatio:'1.6',margin:0}}>
    {state === 'expired' || state === 'error'
      ? <small>{state === 'expired' ? '预览已到期' : '预览不可用'}</small>
      : width > 0 && <iframe width={1440} height={900} title={label} inert tabIndex={-1}
          src={grant?.path ?? '/sites/' + encodeURIComponent(site.slug)} loading="lazy"
          sandbox="allow-same-origin" referrerPolicy="no-referrer"
          style={{position:'absolute',left:0,top:0,width:1440,height:900,border:0,maxWidth:'none',
            pointerEvents:'none',visibility:state === 'ready' ? 'visible' : 'hidden',
            transform:'scale(' + width / 1440 + ')',transformOrigin:'top left'}}
          onLoad={event => {
            const frame = event.currentTarget
            const doc = grant ? readPreviewDocument(frame,{ ...grant,expiresAt:Date.parse(grant.expiresAt),issues:[] })
              : frame.contentDocument?.querySelector('[data-public-page]')?.ownerDocument
            if (doc) doc.documentElement.style.scrollbarWidth = 'none'
            setState(doc ? 'ready' : 'error')
          }} onError={() => setState('error')} />}
  </figure>
}
