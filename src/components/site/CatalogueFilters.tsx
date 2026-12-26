'use client'

import React, { useEffect, useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Locale } from '../../lib/design/public-model'
import { listingHref } from './operation-paths'

type Options = { value: string; label: string }[]
type Selection = { category: string; q: string; use: string; app?: string; grade?: readonly string[] }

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
  const initiallyFiltered = useRef(Boolean(initial.q || initial.use || initial.category))
  const clear = listingHref(path, lang)
  const search = hasSubstances ? (en ? 'Product name or CAS number' : '产品名称或 CAS 号')
    : compare ? (en ? 'Material or grade code' : '材料名称或牌号') : (en ? 'Product or grade code' : '产品名称或牌号')
  const filterLabel = compare ? (en ? 'Filter materials' : '筛选材料') : (en ? 'Filter products' : '筛选产品')

  function cancel() {
    clearTimeout(timer.current)
    timer.current = undefined
  }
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
  }, [compare, path])
  useEffect(() => {
    if (timer.current || composing.current || pending) return
    if (latest.current && latest.current !== listingHref(path, lang, initial)) return
    latest.current = ''
    setDraft(initial)
  }, [initial, lang, path, pending])

  function update(next: Selection, now = false) {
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
          update(draft, true)
        }}>
        {en && <input type="hidden" name="lang" value="en" />}
        {draft.grade?.map(code => <input key={code} type="hidden" name="grade" value={code} />)}
        {(compare || applications.length > 0 || draft.use) && <label>
          <span id={filterId + '-use'}>{en ? 'Application' : '应用用途'}</span>
          <select name="use" value={draft.use} aria-labelledby={filterId + '-use'}
            onChange={event => update({ ...draft, use: event.target.value, app: undefined }, true)}>
            <option value="">{en ? 'All applications' : '全部用途'}</option>
            {draft.use && !applications.some(option => option.value === draft.use) &&
              <option value={draft.use}>{en ? 'Unavailable application' : '此用途已不可用'}</option>}
            {applications.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>}
        {(categories.length > 0 || draft.category) && <label>
          <span id={filterId + '-category'}>{en ? 'Category' : '产品分类'}</span>
          <select name="category" value={draft.category} aria-labelledby={filterId + '-category'}
            onChange={event => update({ ...draft, category: event.target.value }, true)}>
            <option value="">{en ? 'All categories' : '全部分类'}</option>
            {draft.category && !categories.some(option => option.value === draft.category) &&
              <option value={draft.category}>{en ? 'Unavailable category' : '此分类已不可用'}</option>}
            {categories.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>}
        <label><span>{search}</span>
          <input name="q" type="search" enterKeyHint="search" value={draft.q} maxLength={128}
            onCompositionStart={() => { composing.current = true; cancel() }}
            onCompositionEnd={event => { composing.current = false; update({ ...draft, q: event.currentTarget.value }) }}
            onChange={event => update({ ...draft, q: event.target.value })} />
        </label>
        <div className="hyp-actions">
          <button type="submit" className="hyb-action">{en ? 'Search' : '查询'}</button>
          <a href={clear} onClick={cancel}>{en ? 'Clear filters' : '清除筛选'}</a>
        </div>
      </form>
    </details>
  </div>
}
