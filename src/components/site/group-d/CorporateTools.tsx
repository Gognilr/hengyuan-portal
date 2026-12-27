'use client'

import React, { useState } from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { isPublicPath } from '../links'

// Only used by the public Page summary, never a preview, file or post.
export function CorporateTools({lang}:{lang:Locale}) {
  const en = lang === 'en'
  const [manual,setManual] = useState('')
  const [copied,setCopied] = useState(false)
  const label = en ? 'Copy link' : '复制链接'
  async function copy() {
    const {origin,pathname} = window.location
    if (!pathname.startsWith('/sites/') || !isPublicPath(pathname)) return
    const href = origin + pathname + (en ? '?lang=en' : '')
    try {
      await navigator.clipboard.writeText(href)
      setCopied(true)
      setManual('')
    } catch {
      setCopied(false)
      setManual(href)
    }
  }
  return <>
    <div className="md-toolbar row">
      <button type="button" aria-live="polite" onClick={() => void copy()}>
        <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 8h13v14H8ZM5 17H3V2h12v3"/>
        </svg>
        {copied ? en ? 'Copied' : '已复制' : label}
      </button>
      <button type="button" onClick={() => window.print()}>
        <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9V3h12v6M6 18H2v-8h20v8h-4M6 15h12v7H6zM18 12h1"/>
        </svg>
        {en ? 'Print' : '打印'}
      </button>
    </div>
    {manual && <input aria-label={label} readOnly value={manual} onFocus={event => event.currentTarget.select()}/>}
  </>
}
