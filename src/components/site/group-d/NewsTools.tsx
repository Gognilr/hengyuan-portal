'use client'

import React, { useState, useSyncExternalStore } from 'react'
import type { Locale } from '../../../lib/design/public-model'

const subscribe = () => () => {}

// A copied address never carries a filter, preview parameter or referrer.
// Match the public version again even when this tab has been left open.
export function NewsTools({lang,site,article,id,version}:{
  lang:Locale;site:string;article:string;id:number;version:string
}) {
  const en = lang === 'en'
  const ready = useSyncExternalStore(subscribe,() => true,() => false)
  const [status,setStatus] = useState<'ready'|'checking'|'copied'|'unavailable'>('ready')
  const [manual,setManual] = useState('')
  if (!ready) return null
  async function copy() {
    setManual('')
    setStatus('checking')
    const query = new URLSearchParams({site,article,id:String(id),version,lang})
    try {
      const response = await fetch('/api/news-share?' + query,{method:'HEAD',cache:'no-store',redirect:'error'})
      if (response.status !== 204) {setStatus('unavailable');return}
    } catch {setStatus('unavailable');return}
    const href = window.location.origin + '/sites/' + encodeURIComponent(site) + '/news/' +
      encodeURIComponent(article) + (en ? '?lang=en' : '')
    try {
      await navigator.clipboard.writeText(href)
      setStatus('copied')
    } catch {
      setManual(href)
      setStatus('ready')
    }
  }
  const label = en ? 'Copy link' : '复制链接'
  return <>
    <div className="md-toolbar row">
      <button type="button" aria-live="polite" disabled={status === 'checking'} onClick={() => void copy()}>
        <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 8h13v14H8ZM5 17H3V2h12v3"/>
        </svg>
        {status === 'copied' ? en ? 'Copied' : '已复制' : label}
      </button>
      <button type="button" onClick={() => window.print()}>
        <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9V3h12v6M6 18H2v-8h20v8h-4M6 15h12v7H6zM18 12h1"/>
        </svg>
        {en ? 'Print' : '打印'}
      </button>
    </div>
    {status === 'unavailable' && <span role="status">{en ? 'This edition is unavailable. Refresh the article.' : '此版本暂不可用，请刷新正文。'}</span>}
    {manual && <input aria-label={label} readOnly value={manual} onFocus={event => event.currentTarget.select()}/>}
  </>
}
