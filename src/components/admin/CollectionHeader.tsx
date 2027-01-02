import React from 'react'
import type { Payload } from 'payload'
import { siteIds, type TenantUser } from '../../access/policy'
import { studioAccount } from './builderAccess'
import { AdminLogo, SymbolIcon } from './AdminBrand'

type Props = {
  collectionSlug?: string
  payload: Payload
  user?: TenantUser | null
  searchParams?: Record<string, string | string[] | undefined>
}

/** Only resolve an explicitly scoped, readable site. Keep Payload's own document breadcrumbs. */
export async function CollectionHeader({ collectionSlug, payload, user, searchParams }: Props) {
  if (!collectionSlug || !user) return null
  const id = searchParams?.['where[site][equals]']
  const actor = typeof id === 'string' && await studioAccount(payload, user)
  const site = actor && typeof id === 'string' && siteIds(actor).some(allowed => String(allowed) === id)
    ? await payload.findByID({ collection: 'sites', id, locale: 'zh', depth: 0, disableErrors: true,
        overrideAccess: false, user: actor, select: { name: true, shortName: true } })
    : null
  const label = payload.config.collections.find(collection => collection.slug === collectionSlug)?.labels.plural
  const title = typeof label === 'string' ? label : typeof label === 'object' && label?.zh
  return <header className="qy-collection-header">
    <a href="/admin?overview=1" aria-label="千屿，多站总览"><AdminLogo /></a>
    <nav aria-label="站点导航">
      <a href="/admin?overview=1">多站总览</a>
      {site && <><SymbolIcon name="chevron_right" />
        <a href={'/admin?studioSite=' + site.id + '&studioAction=content'}>{site.shortName || site.name}</a></>}
      <SymbolIcon name="chevron_right" />
      <span aria-current="page">{title || collectionSlug}</span>
    </nav>
    <a href={site ? '/admin?studioSite=' + site.id + '&studioAction=content' : '/admin?overview=1'}>
      <SymbolIcon name="arrow_back" />返回工作室
    </a>
  </header>
}
