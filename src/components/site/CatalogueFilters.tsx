'use client'

import React, { useCallback, useEffect, useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Locale } from '../../lib/design/public-model'
import { listingHref } from './operation-paths'

type Options = { value: string; label: string }[]
type Selection = { category: string; q: string; use: string; app?: string; grade?: readonly string[] }

// A native edit can precede hydration or the render for another control.
// Take one snapshot of the visible fields, retaining the product-specific
// application only while its catalogue facet is unchanged.
function formSelection(form: HTMLFormElement, current: Selection): Selection {
  const fields = new FormData(form)
  const use = String(fields.get('use') ?? current.use)
  return {
    ...current, use, app: use === current.use ? current.app : undefined,
    category: String(fields.get('category') ?? current.category),
    q: String(fields.get('q') ?? current.q),
  }
}

/** Only facet labels/keys reach this island. The results, total and every page remain server-owned. */
export function CatalogueFilters({ lang, path, compare, categories, applications, initial, hasSubstances }: {
  lang: Locale; path: string; compare: boolean; categories: Options; applications: Options; initial: Selection
  hasSubstances?: boolean
}) {
  const en = lang === 'en'
  const router = useRouter()
  const filterId = useId()
  const [draft, setDraft] = useState(initial)
  const [pending, startTransition] = useTransition()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const owner = useRef<HTMLDetailsElement>(null)
  const composing = useRef(false)
  const latest = useRef('')
  const hydrated = useRef(false)
  const initiallyFiltered = useRef(Boolean(initial.q || initial.use || initial.category))
  const clear = listingHref(path, lang)
  const search = hasSubstances ? (en ? 'Product name or CAS number' : '产品名称或 CAS 号')
    : compare ? (en ? 'Material or grade code' : '材料名称或牌号') : (en ? 'Product or grade code' : '产品名称或牌号')
  const filterLabel = compare ? (en ? 'Filter materials' : '筛选材料') : (en ? 'Filter products' : '筛选产品')

  const cancel = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
  }, [])
  const update = useCallback((next: Selection, now = false) => {
    setDraft(next)
    cancel()
    if (composing.current) return
    const url = listingHref(path, lang, next)
    latest.current = url
    function navigate() {
      timer.current = undefined
      startTransition(() => router.replace(url, { scroll: false }))
    }
    if (now) navigate()
    else timer.current = setTimeout(navigate, 220)
  }, [cancel, lang, path, router, startTransition])

  // Adopt edits made on the SSR form once. Later route changes must still
  // restore the server's filters, not resubmit the outgoing page's controls.
  useEffect(() => {
    if (hydrated.current) return
    hydrated.current = true
    const form = owner.current?.querySelector('form')
    if (!form || latest.current || composing.current) return
    const edited = formSelection(form, initial)
    if (edited.use === initial.use && edited.category === initial.category && edited.q === initial.q) return
    initiallyFiltered.current = true
    update(edited, true)
  }, [initial, update])

  useEffect(() => {
    // A single form and a single focus order at every width. Open in SSR so GET works without JS.
    // The comparison pilot keeps its primary finder open on mobile as well.
    const wide = matchMedia('(min-width: 768px)')
    const el = owner.current
    if (!el) return
    if (!wide.matches && !compare && !initiallyFiltered.current && !el.contains(document.activeElement)) el.open = false
    function expand() { if (wide.matches && owner.current) owner.current.open = true }
    function history() { cancel(); latest.current = '' }
    wide.addEventListener('change', expand)
    window.addEventListener('popstate', history)
    return () => {
      cancel()
      wide.removeEventListener('change', expand)
      window.removeEventListener('popstate', history)
    }
  }, [cancel, compare, path])
  useEffect(() => {
    if (timer.current || composing.current || pending) return
    if (latest.current && latest.current !== listingHref(path, lang, initial)) return
    latest.current = ''
    setDraft(initial)
  }, [initial, lang, path, pending])

  function edit(control: HTMLInputElement | HTMLSelectElement, now = false) {
    if (control.form) update(formSelection(control.form, draft), now)
  }

  return <div className="hyp-product-controls">
    <details open ref={owner} onKeyDown={event => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing || matchMedia('(min-width: 768px)').matches) return
      event.preventDefault()
      event.currentTarget.open = false
      event.currentTarget.querySelector('summary')?.focus()
    }}>
      <summary>{en ? 'Filter results' : '筛选结果'}</summary>
      <form className="hyp-search" role="search" aria-label={filterLabel} aria-busy={pending}
        method="get" action={path} onSubmit={event => {
          event.preventDefault()
          update(formSelection(event.currentTarget, draft), true)
        }}>
        {en && <input type="hidden" name="lang" value="en" />}
        {draft.grade?.map(code => <input key={code} type="hidden" name="grade" value={code} />)}
        {(compare || applications.length > 0 || draft.use) && <label>
          <span id={filterId + '-use'}>{en ? 'Application' : '应用用途'}</span>
          <select name="use" value={draft.use} aria-labelledby={filterId + '-use'}
            onChange={event => edit(event.currentTarget, true)}>
            <option value="">{en ? 'All applications' : '全部用途'}</option>
            {draft.use && !applications.some(option => option.value === draft.use) &&
              <option value={draft.use}>{en ? 'Unavailable application' : '此用途已不可用'}</option>}
            {applications.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>}
        {(categories.length > 0 || draft.category) && <label>
          <span id={filterId + '-category'}>{en ? 'Category' : '产品分类'}</span>
          <select name="category" value={draft.category} aria-labelledby={filterId + '-category'}
            onChange={event => edit(event.currentTarget, true)}>
            <option value="">{en ? 'All categories' : '全部分类'}</option>
            {draft.category && !categories.some(option => option.value === draft.category) &&
              <option value={draft.category}>{en ? 'Unavailable category' : '此分类已不可用'}</option>}
            {categories.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>}
        <label><span>{search}</span>
          <input name="q" type="search" enterKeyHint="search" value={draft.q} maxLength={128}
            onCompositionStart={() => { composing.current = true; cancel() }}
            onCompositionEnd={event => { composing.current = false; edit(event.currentTarget) }}
            onChange={event => edit(event.currentTarget)} />
        </label>
        <div className="hyp-actions">
          <button type="submit" className="hyb-action">{en ? 'Search' : '查询'}</button>
          <a href={clear} onClick={cancel}>{en ? 'Clear filters' : '清除筛选'}</a>
        </div>
      </form>
    </details>
  </div>
}
