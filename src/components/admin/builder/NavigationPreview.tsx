'use client'

import React from 'react'
import type { BuilderAccess, Locale, PageSummary, SiteContext } from './contracts'
import { DraftPreview } from './DraftPreview'
import { NoAccess } from './ui'

// A15 keeps the same device controls, anonymous comparison and five-minute
// preview window. Only the reviewed navigation replaces the public shell.
export function NavigationPreview({site,home,onBack,onPublish,initialLocale,...access}:BuilderAccess & {
  site:SiteContext;home?:PageSummary;initialLocale:Locale;onBack:()=>void;onPublish?:(candidateId:string)=>void
}) {
  if (!home || home.siteId !== site.id || home.role !== 'home' || home.slug !== 'home' ||
      !site.permissions.configure || !site.permissions.preview || !site.published || site.state !== 'active') return <NoAccess />
  const locales = site.locales.filter(lang => (lang === 'zh' || site.liveEnglish) &&
    home.permissions?.previewLocales.includes(lang) && home.permissions.readLocales.includes(lang))
  if (!locales.length) return <NoAccess />
  return <DraftPreview {...access} navigation site={{...site,locales}} page={{...home,title:'导航草稿 · 公开首页'}}
    initialLocale={locales.includes(initialLocale) ? initialLocale : locales[0]}
    returnLabel="返回页面与导航" onClose={onBack} onReviewNavigation={site.permissions.publish ? onPublish : undefined} />
}
