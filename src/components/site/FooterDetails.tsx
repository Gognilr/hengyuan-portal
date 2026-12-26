import React from 'react'
import type { Locale, PortalSite, PublicContact } from '../../lib/design/public-model'
import { isImagePath } from './links'
import { Logo } from './builder-primitives/enhancements'

export function FilingArea({ registration, filingPending, lang }: Pick<PortalSite, 'registration' | 'filingPending'> & {
  lang: Locale
}) {
  const en = lang === 'en'
  const { icp, police } = registration ?? {}
  const showPolice = police && isImagePath(police.icon) && (police.icon.startsWith('/api/media/file/') ||
    police.icon.startsWith('/api/site-preview/'))
  if (!icp && !showPolice && !filingPending) return null
  return <div className="hyb-filing" role="group" aria-label={en ? 'Website registration' : '网站备案'}>
    {icp && <div className="hyb-icp">
      <span lang="zh-CN">{icp.number}</span>
      <a href={icp.href} target="_blank" rel="noreferrer noopener">
        {en ? 'Check registration at MIIT' : '工信部备案管理系统查询'}
      </a>
    </div>}
    {showPolice && <a href={police.href} className="hyb-police" target="_blank" rel="noreferrer noopener">
      <Logo key={police.icon} src={police.icon} width={20} height={20} alt="" />
      <span lang="zh-CN">{police.number}</span>
    </a>}
    {filingPending && <span role="status">{en ? 'Registration pending review' : '备案待核'}</span>}
  </div>
}

export function contactLines(contact?: PublicContact) {
  const phone = contact?.phone?.trim(), email = contact?.email?.trim()
  const address = contact?.address?.trim(), hours = contact?.hours?.trim()
  const phoneLink = phone && /^\+?[\d ()-]+$/.test(phone) && /\d/.test(phone)
    ? 'tel:' + phone.replace(/[ ()-]/g,'') : undefined
  const emailLink = email && /^[^\s@<>?#%]+@[^\s@<>?#%]+\.[^\s@<>?#%]+$/u.test(email) ? 'mailto:' + email : undefined
  const actions = <>{phoneLink && <a href={phoneLink}>{phone}</a>}{emailLink && <a href={emailLink}>{email}</a>}</>
  return {
    hasActions: !!(phoneLink || emailLink), actions,
    address: phone || email || address || hours ? <address className="hyb-contacts">
      {actions}
      {phone && !phoneLink && <span>{phone}</span>}
      {email && !emailLink && <span>{email}</span>}
      {address && <span>{address}</span>}{hours && <span>{hours}</span>}
    </address> : null,
  }
}
