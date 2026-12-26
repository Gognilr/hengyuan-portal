'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import type { Locale } from '../../lib/design/public-model'
import { searchRequest, searchResults, type SearchHit } from './search-model'

type ResponseState = { term: string; kind: 'loading' | 'error' } |
  { term: string; kind: 'ready'; results: SearchHit[] }

export function SiteSearch({ scope, lang }: { scope: string; lang: Locale }) {
  return <Search key={scope + ':' + lang} scope={scope} lang={lang} />
}

function Search({ scope, lang }: { scope: string; lang: Locale }) {
  const en = lang === 'en'
  const title = en ? 'Search this site' : '站内搜索'
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | undefined>(undefined)
  const ime = useRef(false)
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState(false)
  const [composing, setComposing] = useState(false)
  const [query, setQuery] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [reply, setReply] = useState<ResponseState>()
  const term = query.trim()
  const path = searchRequest(scope, lang, term)

  useEffect(() => { setReady(typeof dialog.current?.showModal === 'function') }, [])
  useEffect(() => {
    if (!path || !open || composing) return
    const controller = new AbortController()
    request.current = controller
    let deadline: number | undefined
    setReply({ term, kind: 'loading' })
    async function search() {
      if (!path || controller.signal.aborted || !dialog.current?.open) return
      deadline = window.setTimeout(() => {
        if (controller.signal.aborted || !dialog.current?.open) return
        controller.abort()
        setReply({ term, kind: 'error' })
      }, 8000)
      try {
        const response = await fetch(path, {
          method: 'GET', signal: controller.signal, mode: 'same-origin',
          credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
          headers: { Accept: 'application/json' },
        })
        if (!response.ok) throw new Error('Search unavailable')
        const results = searchResults(scope, lang, await response.json())
        if (!results) throw new Error('Search returned an invalid response')
        if (!controller.signal.aborted && dialog.current?.open) setReply({ term, kind: 'ready', results })
      } catch {
        if (!controller.signal.aborted && dialog.current?.open) setReply({ term, kind: 'error' })
      } finally { window.clearTimeout(deadline) }
    }
    const timeout = window.setTimeout(() => { void search() }, 220)
    return () => {
      controller.abort()
      window.clearTimeout(timeout)
      window.clearTimeout(deadline)
      if (request.current === controller) request.current = undefined
    }
  }, [attempt, composing, lang, open, path, scope, term])

  function update(value: string) {
    if (value.trim() !== term) {
      request.current?.abort()
      setReply(undefined)
    }
    setQuery(value)
  }
  function show() {
    if (!ready || !dialog.current || dialog.current.open) return
    dialog.current.showModal()
    setOpen(true)
    input.current?.focus({ preventScroll: true })
  }
  function dismiss() {
    request.current?.abort()
    dialog.current?.close()
  }
  function closed() {
    request.current?.abort()
    ime.current = false
    setComposing(false)
    setOpen(false)
    setQuery('')
    setReply(undefined)
    trigger.current?.focus({ preventScroll: true })
  }

  const current = composing || reply?.term !== term ? undefined : reply
  const hits = current?.kind === 'ready' ? current.results : []
  const status = composing ? '' : !term ? (en ? 'Enter a search term.' : '请输入关键词。') :
    !path ? (en ? 'Check the search term.' : '请检查关键词。') :
      current?.kind === 'error' ? (en ? 'Search is unavailable. Please try again.' : '暂时无法搜索，请重试。') :
        current?.kind === 'ready' ? hits.length > 0 ?
          (en ? 'Results: ' + hits.length : '找到 ' + hits.length + ' 条结果') :
          (en ? 'No matching results. Try another term.' : '未找到结果，可以换个关键词。') :
          (en ? 'Searching…' : '正在搜索…')
  return <>
    {ready && <button className="hyp-search-open" type="button" ref={trigger}
      aria-label={title} aria-haspopup="dialog" aria-controls={id} onClick={show}>
      <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="10" cy="10" r="7.2" /><path d="M15.2 15.2L21.5 21.5" />
      </svg>
      <span className="hyp-search-label">{title}</span>
    </button>}
    <dialog ref={dialog} id={id} className="hyp-search-dialog" aria-labelledby={id + '-title'}
      onCancel={event => {
        event.preventDefault()
        if (!ime.current) dismiss()
      }}
      onClose={closed}
      onClick={event => { if (event.target === event.currentTarget) dismiss() }}
      onKeyDown={event => {
        if (event.key === 'Escape' && (ime.current || event.nativeEvent.isComposing)) event.preventDefault()
      }}>
      <div>
        <header>
          <h2 id={id + '-title'}>{title}</h2>
          <button type="button" className="hyp-search-close" onClick={dismiss}>{en ? 'Close' : '关闭'}</button>
        </header>
        <form className="hyp-search" role="search" aria-label={title} onSubmit={event => {
          event.preventDefault()
          if (path && !composing) setAttempt(n => n + 1)
        }}>
          <label>
            <span>{en ? 'Search terms' : '搜索关键词'}</span>
            <input ref={input} value={query} type="search" maxLength={120} enterKeyHint="search"
              onChange={event => update(event.target.value)}
              onCompositionStart={() => { ime.current = true; request.current?.abort(); setComposing(true) }}
              onCompositionEnd={event => { ime.current = false; update(event.currentTarget.value); setComposing(false) }} />
          </label>
          <button type="submit" className="hyb-action" disabled={!path || composing}>{en ? 'Search' : '搜索'}</button>
        </form>
        <p role="status">{status}</p>
        {hits.length > 0 && <ul className="hyp-search-hits">
          {hits.map(row => <li key={row.href}><a href={row.href}>
            <span><strong>{row.title}</strong>{row.badge && <small>{row.badge}</small>}</span>
            {row.subtitle && <span>{row.subtitle}</span>}
          </a></li>)}
        </ul>}
      </div>
    </dialog>
  </>
}
