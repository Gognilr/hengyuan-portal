import React from 'react'
import { hasAsciiControl } from '../../lib/ascii-controls'
import type { PortalLink } from '../../lib/design/public-model'

/** Shape check only, never a substitute for server-side eligibility/tenant checks. */
export function isPublicPath(href: unknown): href is string {
  if (typeof href !== 'string' || /[\\\s]/.test(href) || hasAsciiControl(href)) return false
  if (/^#[a-zA-Z][\w-]*$/.test(href)) return true
  if (!/^\/(?!\/)/.test(href)) return false
  const path = href.split(/[?#]/, 1)[0]
  if (/(?:^|\/)\.{1,2}(?:\/|$)|%(?:2f|5c|2e|00|0a|0d)/i.test(path)) return false
  try {
    const url = new URL(href, 'https://local.invalid')
    if (url.origin !== 'https://local.invalid' || /^\/(?:admin|api\/site-preview)(?:\/|$)/i.test(url.pathname)) return false
    for (const key of url.searchParams.keys()) {
      if (/^(?:grant|preview|previewToken|token|secret|signature|sig|draft|accessToken)$/i.test(key)) return false
    }
    return true
  } catch { return false }
}

// A scoped image capability is never a valid link, form action or redirect.
export function isImagePath(src:unknown): src is string {
  return typeof src === 'string' && src.startsWith('/') && (isPublicPath(src) ||
    /^\/api\/site-preview\/[1-9]\d*\?grant=[\w-]+\.[\w-]+$/.test(src))
}

export function validLink(item?: PortalLink | null): item is PortalLink {
  return !!item && !item.disabledReason && !!item.label.trim() && isPublicPath(item.href)
}

export function visibleLink(item?: PortalLink | null): item is PortalLink {
  return !!item && (item.disabledReason?.trim() ? !!item.label.trim() : validLink(item))
}

// Keep the same label, wrapping and position on the staged site. No href,
// fallback slug or preview credential is emitted for an unavailable target.
export function linkAttributes(link: PortalLink, named = false) {
  return link.disabledReason || !isPublicPath(link.href)
    ? { role:'link', 'aria-disabled':true, 'aria-label':link.disabledReason ? link.label + ' · ' + link.disabledReason : link.label,
        title:link.disabledReason, tabIndex:0 }
    : { href:link.href, ...(named && {'aria-label':link.label}) }
}

export function RouteLink({ link, action = false, back = false }: {
  link?: PortalLink | null; action?: boolean; back?: boolean
}) {
  if (!visibleLink(link)) return null
  return <a {...linkAttributes(link)} className={action ? 'hyb-action hyp-next' : 'hyp-next'}
    aria-current={link.current ? 'page' : undefined}>
    {back && <span aria-hidden="true">←</span>}
    <span>{link.label}</span>
    {!back && <span aria-hidden="true">→</span>}
  </a>
}
