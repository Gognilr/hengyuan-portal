'use client'

import React, { useRef, useState } from 'react'
import { Copy, FileText, Printer, Share, X } from 'lucide-react'
import type { Locale } from '../../lib/design/public-model'

export function ReadingSize({lang}:{lang:Locale}) {
  const [size,setSize] = useState(1)
  const en = lang === 'en'
  return <div className="hyn-size" role="group" aria-label={en ? 'Text size' : '正文字号'}>
    {(en ? ['Small','Standard','Large'] : ['小','标准','大']).map((label,index) => <button key={label}
      aria-pressed={size === index} type="button" onClick={() => setSize(index)}>{label}</button>)}
  </div>
}

export function NewsShare({lang,site,article,version,id,title,company}:{
  lang:Locale;site:string;article:string;version:string;id:number;title:string;company:string
}) {
  const en = lang === 'en'
  const dialog = useRef<HTMLDialogElement>(null)
  const generation = useRef(0)
  const [state,setState] = useState<'ready'|'checking'|'unavailable'|'manual'|'copied'>('checking')
  const href = '/sites/' + encodeURIComponent(site) + '/news/' + encodeURIComponent(article) + (en ? '?lang=en' : '')
  const label = en ? 'Share this story' : '分享这篇报道'
  async function check(copy:boolean) {
    const current = ++generation.current
    const active = () => generation.current === current && dialog.current?.open
    setState('checking')
    const query = new URLSearchParams({site,article,id:String(id),version,lang})
    try {
      const response = await fetch('/api/news-share?' + query,{method:'HEAD',cache:'no-store',redirect:'error'})
      if (!active()) return
      if (response.status !== 204) {setState('unavailable');return}
    } catch {
      if (active()) setState('unavailable')
      return
    }
    if (!copy) {setState('ready');return}
    try {
      await navigator.clipboard.writeText(new URL(href,window.location.origin).href)
      if (active()) setState('copied')
    } catch { if (active()) setState('manual') }
  }
  return <div className="hyn-share">
    <button type="button" onClick={() => window.print()}><Printer size={17} aria-hidden />{en ? 'Print' : '打印'}</button>
    <button type="button" onClick={() => {dialog.current?.showModal();void check(false)}}>
      <Share size={17} aria-hidden />{en ? 'Share' : '分享'}
    </button>
    <dialog ref={dialog} aria-label={label} onClose={() => {generation.current++;setState('checking')}}>
      <div className="hyn-bar">
        <span className="hyn-meta">{company}</span>
        <button type="button" aria-label={en ? 'Close' : '关闭'} onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
      </div>
      <h2>{label}</h2>
      <p role="status">
        {state === 'checking' ? (en ? 'Checking availability…' : '正在核对公开版本…')
          : state === 'unavailable' ? (en ? 'This edition is unavailable. Refresh the article.' : '此版本暂不可用，请刷新正文。')
          : state === 'copied' ? (en ? 'Link copied.' : '已复制链接。')
            : state === 'manual' ? (en ? 'Select and copy the link below.' : '请选择并复制下方链接。')
              : (en ? 'Copy the public link to this article.' : '复制此篇报道的公开链接。')}
      </p>
      {state !== 'checking' && state !== 'unavailable' &&
        <div className="hyn-share-title"><FileText size={19} aria-hidden />{title}</div>}
      {state === 'manual' && <input readOnly aria-label={en ? 'Link' : '链接'}
        value={new URL(href,window.location.origin).href} onFocus={event => event.target.select()} />}
      <div>
        <button type="button" onClick={() => void check(true)} disabled={state === 'checking' || state === 'unavailable'}>
          {en ? 'Copy link' : '复制链接'}<Copy size={16} aria-hidden />
        </button>
        <button type="button" onClick={() => dialog.current?.close()}>{en ? 'Back to article' : '返回正文'} <span aria-hidden>←</span></button>
      </div>
    </dialog>
  </div>
}
