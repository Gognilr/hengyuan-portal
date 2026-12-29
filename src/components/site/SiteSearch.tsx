'use client'

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { Locale, PortalMenu } from '../../lib/design/public-model'
import { RuilaiSearch } from './ruilai-d/Search'
import { Icon as RuilaiIcon } from './ruilai-d/Icon'
import type { RuilaiLinks } from './ruilai-d/model'
import { CarbonSearch } from './carbon-d/Search'
import type { CarbonLinks } from './carbon-d/model'
import { GroupSearch } from './group-d/GroupSearch'
import { searchInput, searchPage, searchPageSize, type MaterialGroup, type SearchFilter, type SearchPage } from './search-model'

type ResponseState = { key:string; kind:'loading'|'error' } | { key:string; kind:'ready'; value:SearchPage }
type Selection = {scope:string;lang:Locale;query:string;type:SearchFilter;page:number
  materialGroup?:MaterialGroup;dateOrder?:boolean;position?:number;target?:string;groupOrigin?:string
  ruilaiOrigin?:{url:string;entry?:'menu'|'page';scrollTop?:number}}

// Only the next Back within this document may reopen the search. Keep the
// pending selection in memory, never the results, URL parameters or history
// state. A new search, full navigation or different return discards it.
let returning:Selection | undefined
let clearReturn:(() => void) | undefined
const routeHeaders = new Set<() => void>()
function remember(selection:Selection) {
  clearReturn?.()
  const origin = selection.groupOrigin ?? selection.ruilaiOrigin?.url
  const capture = !!origin
  const from = origin ?? window.location.pathname
  const clear = () => {
    window.removeEventListener('popstate',back,capture)
    window.removeEventListener('pagehide',clear)
    clearReturn = undefined
    returning = undefined
  }
  function back() {
    const here = origin ? window.location.href : window.location.pathname
    if (here !== from || returning) return clear()
    returning = selection
    // A router may mount the new header during this very event. A listener
    // added then would miss it. Later mounts consume the same pending return.
    if (capture) routeHeaders.forEach(reopen => reopen())
  }
  clearReturn = clear
  // The router may commit the returning page in its own popstate handler.
  window.addEventListener('popstate',back,capture)
  window.addEventListener('pagehide',clear)
}

type SearchProps = {scope:string;lang:Locale;group?:readonly PortalMenu[];carbon?:CarbonLinks;ruilai?:RuilaiLinks;inline?:boolean;carbonMissing?:boolean}
export function SiteSearch(props:SearchProps) {
  const Control = (props.group || props.ruilai) && !props.inline ? RouteSearch : Search
  return <Control key={props.scope + ':' + props.lang} {...props} />
}

function RouteSearch(props:SearchProps) {
  // The public shell can survive client navigation between two pages.
  const path = usePathname()
  return <Search key={path} {...props} />
}

function Search({ scope, lang, group, carbon, ruilai, inline, carbonMissing }:SearchProps) {
  const en = lang === 'en'
  const title = en ? 'Search this site' : '站内搜索'
  const missingPrompt = carbon && inline && carbonMissing ? carbon.products
    ? (en ? 'Search products, applications or technical data' : '搜索产品、用途或技术资料')
    : (en ? 'Search this site' : '搜索站内内容') : undefined
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const returnLink = useRef<{link:HTMLAnchorElement;menu?:HTMLElement;scrollTop:number} | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | undefined>(undefined)
  const ime = useRef(false)
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState(false)
  const [composing, setComposing] = useState(false)
  const [query, setQuery] = useState('')
  const [type,setType] = useState<SearchFilter>('all')
  const [materialGroup,setMaterialGroup] = useState<MaterialGroup>('all')
  const [dateOrder,setDateOrder] = useState(false)
  const resume = useRef<Selection | undefined>(undefined)
  const [page,setPage] = useState(1)
  const [types,setTypes] = useState<SearchPage['types']>([])
  const [attempt, setAttempt] = useState(0)
  const [reply, setReply] = useState<ResponseState>()
  const term = query.trim()
  const params = searchInput(scope,lang,query)
  const body = params && JSON.stringify({...params,type,page,...(ruilai && {materialGroup}),...(group && dateOrder && {order:'date'})})
  const groupHeader = !!group && !inline
  const ruilaiHeader = !!ruilai && !inline

  useLayoutEffect(() => {
    const button = trigger.current
    const panel = dialog.current
    if (!groupHeader || !open || !button || !panel) return
    // Keep the working close button inside the modal, over the real trigger
    // even when a language switch or a resized header shifts that trigger.
    const align = () => {
      const box = button.getBoundingClientRect()
      panel.style.setProperty('--gd-search-x',box.left+'px')
      panel.style.setProperty('--gd-search-y',box.top+'px')
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(button.parentElement ?? button)
    window.addEventListener('resize',align)
    window.addEventListener('scroll',align)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize',align)
      window.removeEventListener('scroll',align)
    }
  },[groupHeader,open,ready])

  useEffect(() => {
    if (!dialog.current || typeof dialog.current.showModal !== 'function') return
    setReady(true)
    const mountedAt = groupHeader ? window.location.href : undefined
    const mountedPath = ruilaiHeader ? window.location.pathname : undefined
    function reopen() {
      if (inline || !returning || returning.scope !== scope || returning.lang !== lang ||
          !dialog.current?.isConnected || dialog.current.open) return
      if (returning.groupOrigin && (!groupHeader || returning.groupOrigin !== mountedAt || mountedAt !== window.location.href)) return
      // A home-page fragment can change without remounting the header. Match
      // the full originating address, but never let the outgoing detail
      // header consume the selection before Next has restored the home route.
      const origin = returning.ruilaiOrigin
      if (origin) {
        if (!ruilaiHeader || origin.url!==window.location.href || mountedPath!==window.location.pathname) return
        const link = origin.entry && dialog.current.closest('.rd-site')?.querySelector<HTMLAnchorElement>(
          origin.entry==='menu' ? '#rd-navigation a[href="#ruilai-search"]' : 'main a[href="#ruilai-search"]')
        returnLink.current = link ? {link,menu:link.closest<HTMLElement>('#rd-navigation') ?? undefined,
          scrollTop:origin.scrollTop ?? 0} : null
        setReply(undefined)
        setAttempt(n=>n+1)
      }
      setQuery(returning.query)
      setType(returning.type)
      setMaterialGroup(returning.materialGroup ?? 'all')
      setPage(returning.page)
      setDateOrder(!!returning.dateOrder)
      resume.current = returning
      clearReturn?.()
      dialog.current.showModal()
      setOpen(true)
      input.current?.focus({preventScroll:true})
    }
    reopen()
    if (groupHeader || ruilaiHeader) routeHeaders.add(reopen)
    function hide() {
      request.current?.abort()
      setReply(undefined)
      setTypes([])
    }
    function restore(event:PageTransitionEvent) {
      if (event.persisted && dialog.current?.open) {
        hide()
        setAttempt(n => n+1)
      }
    }
    window.addEventListener('pagehide',hide)
    window.addEventListener('pageshow',restore)
    return () => {
      if (groupHeader || ruilaiHeader) routeHeaders.delete(reopen)
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',restore)
    }
  },[scope,lang,inline,groupHeader,ruilaiHeader])
  useEffect(() => {
    if (!body || !open || composing) return
    const controller = new AbortController()
    request.current = controller
    let deadline: number | undefined
    setReply({key:body,kind:'loading'})
    async function search() {
      if (!body || controller.signal.aborted || !dialog.current?.open) return
      deadline = window.setTimeout(() => {
        if (controller.signal.aborted || !dialog.current?.open) return
        controller.abort()
        setReply({key:body,kind:'error'})
      }, 8000)
      try {
        const response = await fetch('/api/search', {
          method:'POST',body,signal:controller.signal,mode:'same-origin',
          credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
          headers: { Accept:'application/json','Content-Type':'application/json' },
        })
        if (controller.signal.aborted || !dialog.current?.open) return
        if (response.status === 404) {
          setReady(false)
          dialog.current.close()
          return
        }
        if (!response.ok) throw new Error('Search unavailable')
        const value = searchPage(scope,lang,await response.json())
        if (!value) throw new Error('Search returned an invalid response')
        if (controller.signal.aborted || !dialog.current?.open) return
        setTypes(value.types)
        setReply({key:body,kind:'ready',value})
      } catch {
        if (!controller.signal.aborted && dialog.current?.open) setReply({key:body,kind:'error'})
      } finally { window.clearTimeout(deadline) }
    }
    const timeout = window.setTimeout(() => { void search() }, 220)
    return () => {
      controller.abort()
      window.clearTimeout(timeout)
      window.clearTimeout(deadline)
      if (request.current === controller) request.current = undefined
    }
  }, [attempt,body,composing,lang,open,scope])

  function update(value: string) {
    resume.current = undefined
    if (value.trim() !== term) {
      request.current?.abort()
      setPage(1)
      setReply(undefined)
    }
    setQuery(value)
  }
  function show(event:React.MouseEvent<HTMLButtonElement>) {
    if (!ready || !dialog.current || dialog.current.open) return
    clearReturn?.()
    returnLink.current = null
    // MenuSearch forwards a click synchronously. Capture the link before
    // hiding the popover, which itself restores focus to the menu button.
    if (ruilai && !event.nativeEvent.isTrusted) {
      const button = event.currentTarget
      const link = button.ownerDocument.activeElement
      if (link instanceof HTMLAnchorElement && link.getAttribute('href')==='#'+button.id &&
          button.closest('.rd-site')?.contains(link)) {
        const menu = link.closest<HTMLElement>('#rd-navigation') ?? undefined
        returnLink.current = {link,menu,scrollTop:menu?.scrollTop ?? 0}
        menu?.hidePopover()
      }
    }
    dialog.current.showModal()
    setOpen(true)
    input.current?.focus({ preventScroll: true })
  }
  function dismiss() {
    request.current?.abort()
    if (!dialog.current?.open) return
    dialog.current.close()
    // Native close restores focus now. The queued close event may run
    // after the visitor has already pressed Tab to reach the next link.
    if (ruilai || carbonMissing || groupHeader) restoreTrigger()
  }
  function restoreTrigger() {
    const origin = returnLink.current
    returnLink.current = null
    if (origin?.link.isConnected && trigger.current?.closest('.rd-site')?.contains(origin.link)) {
      const {link,menu,scrollTop} = origin
      if (menu?.isConnected && !menu.matches(':popover-open')) {
        menu.showPopover()
        menu.scrollTop = scrollTop
      }
      link.focus({preventScroll:true})
      if (link.ownerDocument.activeElement===link) return
    }
    trigger.current?.focus({ preventScroll: true })
  }
  function closed() {
    if ((ruilai || carbonMissing || groupHeader) && dialog.current?.open) return
    request.current?.abort()
    ime.current = false
    setComposing(false)
    setOpen(false)
    setQuery('')
    setType('all')
    setDateOrder(false)
    setMaterialGroup('all')
    resume.current = undefined
    setPage(1)
    setTypes([])
    setReply(undefined)
    returnLink.current = null
    if (!ruilai && !carbonMissing && !groupHeader) trigger.current?.focus({ preventScroll: true })
  }

  function changePage(next:number) {
    request.current?.abort()
    setPage(next)
    dialog.current?.scrollTo({top:0})
    input.current?.focus({preventScroll:true})
  }
  const current = composing || reply?.key !== body ? undefined : reply
  const data = current?.kind === 'ready' ? current.value : undefined
  useEffect(() => {
    const previous = resume.current
    const panel = dialog.current
    if (!data || !panel?.open || !previous?.target) return
    const hit = Array.from(panel.querySelectorAll<HTMLAnchorElement>('a[href]'))
      .find(node => node.getAttribute('href') === previous.target)
    if (previous.ruilaiOrigin) {
      // Finish after the router's fragment focus, using only the new reply.
      const frame = requestAnimationFrame(()=>{
        if (resume.current!==previous || !panel.open || previous.ruilaiOrigin?.url!==window.location.href) return
        resume.current = undefined
        if (!hit?.isConnected) return input.current?.focus()
        panel.scrollTop = previous.position ?? 0
        hit.focus({preventScroll:true})
      })
      return ()=>cancelAnimationFrame(frame)
    }
    resume.current = undefined
    if (hit) {
      panel.scrollTop = previous.position ?? 0
      hit.focus({preventScroll:true})
    } else input.current?.focus()
  },[data])
  const hits = data?.results ?? []
  const totalPages = Math.ceil((data?.total ?? 0)/searchPageSize)
  const labels = en ? {product:'Products and services',post:'News and notices',page:'Pages and sections'}
    : {product:'产品与服务',post:'资讯与公告',page:'页面与栏目'}
  const status = composing ? '' : !term ? (en ? 'Enter a search term.' : '请输入关键词。') :
    !body ? (en ? 'Check the search term.' : '请检查关键词。') :
      current?.kind === 'error' ? (en ? 'Search is unavailable. Please try again.' : '暂时无法搜索，请重试。') :
        data ? hits.length > 0 ?
          (en ? 'Results: ' + data.total : '找到 ' + data.total + ' 条结果') :
          (en ? 'No matching results. Try another term.' : '未找到结果，可以换个关键词。') :
          (en ? 'Searching…' : '正在搜索…')
  return <>
    {ready && <button id={ruilai ? 'ruilai-search' : carbon && !inline ? 'carbon-search' : undefined}
      className={ruilai ? 'rd-search-open' : carbon && inline ? 'cd-search-inline xt-search flex' : 'hyp-search-open'} type="button" ref={trigger}
      aria-label={missingPrompt ?? title} aria-haspopup="dialog" aria-controls={id} onClick={show}>
      {ruilai ? <RuilaiIcon name="search"/> : <><svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="10" cy="10" r="7.2" /><path d="M15.2 15.2L21.5 21.5" />
      </svg>
      <span className="hyp-search-label">{missingPrompt ?? (inline ? (en ? 'Search this site' : carbon?'搜索品名、栏目或资料':'搜索站内内容') : title)}</span></>}
    </button>}
    <dialog ref={dialog} id={id} className={ruilai ? 'rd-search-dialog' : carbon ? 'cd-search-dialog' : group ? 'gd-search-dialog' : 'hyp-search-dialog'} aria-labelledby={id + '-title'}
      data-search-header={groupHeader ? 'group' : undefined}
      onCancel={event => {
        event.preventDefault()
        if (!ime.current) dismiss()
      }}
      onClose={closed}
      onClick={event => { if (event.target === event.currentTarget) dismiss() }}
      onKeyDown={event => {
        if (event.key !== 'Escape') return
        if (ime.current || event.nativeEvent.isComposing) event.preventDefault()
        else if (groupHeader) {
          event.preventDefault()
          dismiss()
        }
      }}>
      {ruilai ? <RuilaiSearch {...{lang,input,query,term,data,status,totalPages,dismiss,changePage,materialGroup}}
        links={ruilai} titleId={id+'-title'} submitEnabled={!!body && !composing} submit={()=>setAttempt(n=>n+1)}
        composition={active=>{ime.current=active;if (active) request.current?.abort();setComposing(active)}}
        update={value=>{update(value);if (!value.trim()) setMaterialGroup('all')}}
        filter={value=>{if (materialGroup!==value || page!==1) {
          request.current?.abort();setMaterialGroup(value);setPage(1)
        }}}
        navigate={href=>{
          const opener = returnLink.current
          returnLink.current = null
          if (href!==window.location.pathname+window.location.search+window.location.hash) remember({
            scope,lang,query:term,type,materialGroup,page:data?.page ?? page,target:href,position:dialog.current?.scrollTop,
            ruilaiOrigin:{url:window.location.href,entry:opener ? opener.menu?'menu':'page' : undefined,scrollTop:opener?.scrollTop}})
          dismiss()
        }}/> : carbon ? <CarbonSearch {...{lang,input,query,term,types,type,data,status,totalPages,dismiss,changePage}}
        titleId={id+'-title'} links={carbon} submitEnabled={!!body && !composing} submit={()=>setAttempt(n=>n+1)}
        composition={active=>{ime.current=active;if (active) request.current?.abort();setComposing(active)}}
        update={value=>{update(value);if (!value.trim()) setType('all')}}
        filter={value=>{if (type!==value || page!==1) {request.current?.abort();setType(value);setPage(1)}}}
        navigate={href=>{
          if (href!==window.location.pathname+window.location.search) remember({
            scope,lang,query:term,type,page:data?.page ?? page,target:href,position:dialog.current?.scrollTop})
          dismiss()
        }}/> : group ? <GroupSearch {...{lang,input,query,term,types,type,data,status,totalPages,dismiss,changePage}}
        header={groupHeader}
        dateOrder={dateOrder} changeOrder={next => {request.current?.abort();setDateOrder(next);setPage(1)}}
        titleId={id+'-title'} menu={group} submitEnabled={!!body && !composing}
        submit={() => setAttempt(n => n+1)}
        composition={active => {ime.current=active;if (active) request.current?.abort();setComposing(active)}}
        update={value => {update(value);if (!value.trim()) setType('all')}}
        filter={value => {if (type !== value || page !== 1) {request.current?.abort();setType(value);setPage(1)}}}
        navigate={href => {
          if (href !== window.location.pathname+window.location.search) remember({
            scope,lang,query:term,type,page:data?.page ?? page,dateOrder,target:href,position:dialog.current?.scrollTop,
            groupOrigin:window.location.href})
          dismiss()
        }}/> : <div>
        <header>
          <h2 id={id + '-title'}>{title}</h2>
          <button type="button" className="hyp-search-close" onClick={dismiss}>{en ? 'Close' : '关闭'}</button>
        </header>
        <form className="hyp-search" role="search" aria-label={title} onSubmit={event => {
          event.preventDefault()
          if (body && !composing) setAttempt(n => n + 1)
        }}>
          <label>
            <span>{en ? 'Search terms' : '搜索关键词'}</span>
            <input ref={input} value={query} type="search" maxLength={120} enterKeyHint="search" autoComplete="off"
              onChange={event => update(event.target.value)}
              onCompositionStart={() => { ime.current = true; request.current?.abort(); setComposing(true) }}
              onCompositionEnd={event => { ime.current = false; update(event.currentTarget.value); setComposing(false) }} />
          </label>
          <button type="submit" className="hyb-action" disabled={!body || composing}>{en ? 'Search' : '搜索'}</button>
        </form>
        {(types.length > 1 || type !== 'all') && <div className="hyp-tabs" role="group"
          aria-label={en ? 'Filter by type' : '按类型筛选'}>
          {(['all',...types] as const).map(key => <button type="button" key={key}
            aria-pressed={type === key} onClick={() => {
              if (type === key && page === 1) return
              request.current?.abort()
              setType(key)
              setPage(1)
            }}>{key === 'all' ? (en ? 'All' : '全部') : labels[key]}</button>)}
        </div>}
        <p role="status">{status}{data && totalPages > 1 &&
          (en ? ' · Page ' + data.page + ' of ' + totalPages : ' · 第 ' + data.page + ' / ' + totalPages + ' 页')}</p>
        {hits.length > 0 && <ul className="hyp-search-hits">
          {hits.map(row => <li key={row.href}><Link href={row.href} prefetch={false} onNavigate={() => {
            if (row.href !== window.location.pathname + window.location.search) {
              remember({scope,lang,query:term,type,page:data?.page ?? page})
            }
            dismiss()
          }}>
            <span><strong>{row.title}</strong>{row.badge && <small>{row.badge}</small>}</span>
            {row.subtitle && <span>{row.subtitle}</span>}
          </Link></li>)}
        </ul>}
        {data && totalPages > 1 && <nav aria-label={en ? 'Search results' : '搜索结果翻页'} className="hyp-pagination">
          <button type="button" disabled={data.page === 1} onClick={() => changePage(data.page-1)}>
            {en ? 'Previous page' : '上一页'}
          </button>
          <span aria-current="page">{data.page} / {totalPages}</span>
          <button type="button" disabled={data.page === totalPages} onClick={() => changePage(data.page+1)}>
            {en ? 'Next page' : '下一页'}
          </button>
        </nav>}
      </div>}
    </dialog>
  </>
}
