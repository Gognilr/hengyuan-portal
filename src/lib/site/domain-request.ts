import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import type { Payload } from 'payload'
import { cache } from 'react'
import { resolvePublicSite, type Module } from '../../access/publicSite'
import { resolveDomain, siteDomainOrigin } from '../builder/domain-public'
import { portalPublicOrigin } from '../server/publicOrigin'
import { domainEntrance, domainPageHeader, localDomainMode } from './domain-mode'
import { decodeRoutePath, validSlug } from './routes'

// Middleware only restricts the surface. Re-read the live owner on the
// server, including when the page, form or file URL is already bookmarked.
const owner = cache(async (payload:Payload, host:string) => {
  const binding = await resolveDomain(payload,host)
  if (!binding || !validSlug(binding.slug) || binding.alias !== (binding.primary !== host)) return null
  const primary = domainEntrance(binding.primary)
  return primary?.kind === 'domain' && primary.host === binding.primary ? binding : null
})

export async function requestDomain(payload:Payload, request?:Request) {
  if (!localDomainMode()) return 'platform' as const
  const entry = domainEntrance((request?.headers ?? await headers()).get('host'))
  if (!entry) return null
  return entry.kind === 'platform' ? 'platform' as const : owner(payload,entry.host)
}

export async function pageDomain(payload:Payload, slug?:string) {
  const entry = await requestDomain(payload)
  if (!entry || entry === 'platform') return entry
  if (slug !== undefined && slug !== entry.slug) return null
  if (!entry.alias && slug !== undefined) return entry
  const target = (await headers()).get(domainPageHeader)
  if (!target) return null
  const [path,query] = target.split('?')
  const root = '/sites/' + entry.slug
  if (!decodeRoutePath(path) || (slug === undefined ? path !== '/' : path !== root && !path.startsWith(root + '/'))) return null
  // Temporary redirects permit immediate rollback without a permanent
  // browser redirect surviving the loss of a domain or a later handover.
  redirect('https://' + entry.primary + (slug === undefined ? root : path) + (query ? '?' + query : ''))
}

type VisitorTarget = {siteSlug?:unknown;siteId?:unknown}

async function visitorTarget(payload:Payload, request:Request, target:VisitorTarget) {
  const entry = await requestDomain(payload,request)
  if (entry === 'platform') return target
  if (!entry || entry.alias || (target.siteSlug == null && target.siteId == null) ||
      (target.siteSlug !== undefined && target.siteSlug !== entry.slug) ||
      (target.siteId != null && String(target.siteId) !== String(entry.siteId))) return null
  return {siteSlug:target.siteSlug,siteId:entry.siteId}
}

export async function domainAllows(payload:Payload, request:Request, target:VisitorTarget) {
  return !!await visitorTarget(payload,request,target)
}

export async function resolveVisitorSite(request:Request, payload:Payload,
  target:VisitorTarget, module?:Module) {
  const scoped = await visitorTarget(payload,request,target)
  return scoped && resolvePublicSite(payload,scoped,module)
}

export async function visitorOrigin(payload:Payload, siteId:number) {
  return await siteDomainOrigin(payload,siteId) ?? portalPublicOrigin()
}
