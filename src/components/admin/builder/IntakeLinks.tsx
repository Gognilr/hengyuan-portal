'use client'

import React, { useEffect, useState } from 'react'
import type { WorkbenchSite } from '../../../lib/builder/workbench-contract'
import type { BuilderAccess, Locale, PageSummary } from './contracts'
import { AccessChanged, readSite } from './reader'
import s from './studio.module.css'

export type IntakeProps = BuilderAccess & {
  site: WorkbenchSite; view: 'contacts' | 'routes'; onBack: () => void; backLabel: string
  focus?: { placement:string; locale:Locale }
  onProfile: () => void; onPage: (id: string, locale: Locale) => void
}

export function IntakeLinks({ site, request, session, view, locked, onProfile, onPage }: IntakeProps & { locked: boolean }) {
  const [pages, setPages] = useState<PageSummary[]>()
  const [failed, setFailed] = useState(false)
  const editable = site.studio && site.permissions.edit && site.readLocale
  useEffect(() => {
    if (!editable) return
    const signal = new AbortController()
    readSite(request, site.id, editable, signal.signal).then(book => {
      if (signal.signal.aborted) return
      setPages(book.pages.filter(row => row.role === 'contact' && row.permissions?.readable && row.permissions.edit))
    }).catch(error => {
      if (signal.signal.aborted) return
      if (error instanceof AccessChanged) session.onAccessLost()
      else setFailed(true)
    })
    return () => signal.abort()
  }, [site.id, editable, request, session])
  function collection(slug: string) {
    window.location.assign('/admin/collections/' + slug + '?where[site][equals]=' + site.id)
  }
  const profile = site.studio && site.permissions.configure ? onProfile :
    site.native.site && site.intake?.routes ? () => window.location.assign('/admin/collections/sites/' + site.id) : undefined
  return <div className={s.row}>
    {view === 'contacts' && profile && <button type="button" disabled={locked} onClick={profile}>本站电话与服务时间</button>}
    {view === 'contacts' && site.intake?.faqs && <button type="button" disabled={locked}
      onClick={() => collection('faqs')}>常见问题与答复</button>}
    {view === 'routes' && site.intake?.definitions && <button type="button" disabled={locked}
      onClick={() => collection('custom-forms')}>维护自定义表单</button>}
    {site.native.pages && <button type="button" disabled={locked}
      onClick={() => collection('pages')}>维护本站页面</button>}
    {editable && pages?.map(page => <button type="button" disabled={locked} key={page.id}
      onClick={() => onPage(page.id, editable)}>受理入口 · {page.title || page.slug}</button>)}
    {failed && <small>暂时无法读取联系页。可从工作台进入页面编辑。</small>}
  </div>
}
