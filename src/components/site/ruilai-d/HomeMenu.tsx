'use client'

import React, { useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

// The native popover works even if scripts are blocked. The enhancement adds
// per-column keyboard entry and closes the menu before opening the search.
export function MenuTrigger({label,group,children}:{label?:string;group?:number;children:ReactNode}) {
  return <button type="button" className={group == null ? 'rd-burger' : undefined}
    aria-label={label} popoverTarget="rd-navigation" onKeyDown={event=>{
      if (!['ArrowUp','ArrowDown'].includes(event.key) || event.nativeEvent.isComposing) return
      const panel = event.currentTarget.ownerDocument.getElementById('rd-navigation')
      if (!panel || !panel.showPopover) return
      event.preventDefault()
      if (!panel.matches(':popover-open')) panel.showPopover()
      const links = panel.querySelectorAll<HTMLAnchorElement>(group == null
        ? '.sv-mapgrid a[href]' : '[data-group="'+group+'"] a[href]')
      links[event.key==='ArrowDown' ? 0 : links.length-1]?.focus()
    }}>{children}</button>
}

export function MenuPanel({title,close,peek,children}:{title:string;close:string;peek?:string;children:ReactNode}) {
  const trigger = useRef<HTMLElement | null>(null)
  return <div className="rd-navigation" id="rd-navigation" role="dialog" aria-label={title} popover="auto"
    onBeforeToggle={event=>{
      const node = event.currentTarget.ownerDocument.activeElement
      if (event.newState==='open' && node instanceof HTMLElement) trigger.current = node
    }}
    onKeyDown={event=>{
      if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
      event.preventDefault()
      event.currentTarget.hidePopover()
      trigger.current?.focus({preventScroll:true})
    }}
    onClick={event=>{
      if (!event.defaultPrevented && event.target instanceof Element && event.target.closest('a[href]')) event.currentTarget.hidePopover()
    }}>
    <section className="sv-map pad opened">
      <div className="sv-menu-title flex">
        <h2>{title}</h2>
        <button type="button" popoverTarget="rd-navigation" popoverTargetAction="hide"
          onClick={()=>trigger.current?.focus({preventScroll:true})}>{close}<Icon name="close"/></button>
      </div>
      {children}
    </section>
    <button type="button" tabIndex={-1} className="sv-peek fit" popoverTarget="rd-navigation"
      popoverTargetAction="hide" aria-label={close}>{peek && <img className="shot bleed" src={peek} alt="" loading="lazy"/>}</button>
  </div>
}

export function MenuSearch({label,inline=false}:{label:string;inline?:boolean}) {
  return <a className={inline?'quiet':'row'} href="#ruilai-search" onClick={event=>{
    const target = event.currentTarget.ownerDocument.getElementById('ruilai-search')
    if (!target) return
    event.preventDefault()
    const panel = event.currentTarget.closest<HTMLElement>('[popover]')
    if (panel?.hidePopover) panel.hidePopover()
    target.focus({preventScroll:true})
    target.click()
  }}>{inline ? <>{label}<Icon name="search"/></> : <><Icon name="search"/>{label}</>}</a>
}
