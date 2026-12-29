'use client'

import React, { useState } from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { isPublicPath } from '../links'
import { Icon } from './Icon'

export function ResearchFilter({name,label,value,options,disabled}:{
  name:string;label:string;value:string;options:[string,string][];disabled:boolean
}) {
  return <span data-label={options.find(([key])=>key===value)?.[1] ?? label}>
    <select aria-label={label} name={name} form="rd-file-search" defaultValue={value} disabled={disabled} autoComplete="off"
      onChange={event=>event.currentTarget.form?.requestSubmit()}>
      <option value="">{label}</option>
      {options.map(([id,text])=><option value={id} key={id}>{text}</option>)}
    </select><Icon name="chev"/>
  </span>
}

export function ResearchTools({lang,href}:{lang:Locale;href?:string}) {
  const en = lang==='en'
  const [address,setAddress] = useState('')
  const [copied,setCopied] = useState(false)
  async function copy() {
    if (!isPublicPath(href)) return
    const target = new URL(href,window.location.origin)
    const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    const canonical = link?.href ? new URL(link.href) : null
    // Keep the approved RD92 view on the canonical address of this page.
    const origin = canonical?.pathname === target.pathname && canonical.protocol === 'https:'
      ? canonical.origin : window.location.origin
    const url = new URL(href,origin).href
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setAddress('')
    } catch {
      setAddress(url)
      setCopied(false)
    }
  }
  return <div className="row">
    <button type="button" className="desk" onClick={()=>window.print()} disabled={!href}>
      <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="1.6">
        <path d="M6 6V2h12v4M6 18H2V8h20v10h-4M6 15h12v7H6ZM5 11h2"/>
      </svg>{en?'Print':'打印'}
    </button>
    <button type="button" onClick={copy} disabled={!href}>
      <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="1.6">
        <path d="M12 16V2M6 8l6-6 6 6M4 12V22H20V12"/>
      </svg>{copied?(en?'Copied':'已复制'):(en?'Share':'分享')}
    </button>
    {address && <input readOnly value={address} aria-label={en?'Link':'链接'} onFocus={event=>event.currentTarget.select()}/>}
  </div>
}
