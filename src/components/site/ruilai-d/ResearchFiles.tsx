'use client'

import React, { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

const ReverseOrder = createContext(false)

// Both the no-script GET and Back read the same order. Reversing the actual
// children in place keeps Tab on the sorter, followed by the new first cover.
export function ResearchFiles({ascending,descending,reverse,en,count,children}:{
  ascending:string;descending:string;reverse:boolean;en:boolean;count:string;children:ReactNode
}) {
  const [reversed,setReversed] = useState(reverse)
  const next = reversed ? ascending : descending
  const cards = React.Children.toArray(children)
  return <>
    {reversed && <input type="hidden" name="order" value="desc" form="rd-file-search"/>}
    <div className="tx-count flex">
      <span>{count}</span>
      <a href={next} onClick={event=>{
        if (event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
        event.preventDefault()
        window.history.replaceState(window.history.state,'',next)
        setReversed(!reversed)
      }}>{en ? reversed?'Reverse name order':'Sorted by document name' : reversed?'按资料名称逆序':'按资料名称排序'}</a>
    </div>
    <ReverseOrder.Provider value={reversed}>{reversed ? cards.reverse() : cards}</ReverseOrder.Provider>
  </>
}

// Keep the explicit return link usable even in a separate tab. Only the
// presentation order and the kind of origin vary, never the file identity.
export function ResearchEntry({href,editionKey,coverLabel,children}:{
  href:string;editionKey:string;coverLabel?:string;children:ReactNode
}) {
  const reversed = useContext(ReverseOrder)
  const [path,query] = href.split('?')
  const params = new URLSearchParams(query)
  if (reversed) params.set('order','desc')
  else params.delete('order')
  if (!coverLabel) params.set('from','title')
  return <a id={'rd-file-'+(coverLabel?'cover-':'title-')+editionKey} className={coverLabel?'tx-cover':undefined}
    href={path+'?'+params} aria-label={coverLabel}>{children}</a>
}

// Go back only to a known link for this edition in this site's library.
// Direct visits and browsers without a readable previous entry use the
// server-built list address instead.
function fromLibrary(href:string,key:string) {
  const navigation = (window as Window & {navigation?:{
    currentEntry:NavigationHistoryEntry|null;entries:()=>NavigationHistoryEntry[]
  }}).navigation
  const current = navigation?.currentEntry
  if (!navigation || !current || current.index<1) return false
  const address = navigation.entries()[current.index-1]?.url
  if (!address) return false
  const previous = new URL(address)
  const list = new URL(href,window.location.origin)
  return previous.origin===list.origin && previous.pathname===list.pathname &&
    ['lang','view','product','form'].every(name=>previous.searchParams.get(name)===list.searchParams.get(name)) &&
    (previous.hash==='#rd-file-cover-'+key || previous.hash==='#rd-file-title-'+key)
}

export function ResearchBack({href,editionKey,label,button}:{href:string;editionKey:string;label:string;button?:boolean}) {
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(()=>{
    function close(event:KeyboardEvent) {
      if (event.key!=='Escape' || event.defaultPrevented || event.repeat || event.isComposing) return
      const menu = document.getElementById('rd-navigation')
      if (document.querySelector('dialog[open]') || (typeof menu?.showPopover==='function' && menu.matches(':popover-open'))) return
      event.preventDefault()
      link.current?.click()
    }
    document.addEventListener('keydown',close)
    return ()=>document.removeEventListener('keydown',close)
  },[])
  return <a ref={link} href={href} className={button?'cta red':'quiet'} aria-keyshortcuts="Escape" onKeyDown={event=>{
    if (event.key===' ' && !event.repeat) {
      event.preventDefault()
      event.currentTarget.click()
    }
  }} onClick={event=>{
    if (event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    if (fromLibrary(href,editionKey)) {
      event.preventDefault()
      window.history.back()
    }
  }}>{label}<Icon name="ar"/></a>
}
