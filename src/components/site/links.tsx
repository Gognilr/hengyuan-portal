import React from 'react'
import type { PortalLink } from '../../lib/design/public-model'

/** Shape check only, never a substitute for server-side eligibility/tenant checks. */
export function isPublicPath(href: unknown): href is string {
  if (typeof href !== 'string' || /[\\\s\u0000-\u001f\u007f]/.test(href)) return false
  if (/^#[a-zA-Z][\w-]*$/.test(href)) return true
  if (!/^\/(?!\/)/.test(href)) return false
  const path = href.split(/[?#]/, 1)[0]
  if (/(?:^|\/)\.{1,2}(?:\/|$)|%(?:2f|5c|2e|00|0a|0d)/i.test(path)) return false
  try {
    const url = new URL(href, 'https://local.invalid')
    if (url.origin !== 'https://local.invalid' || /^\/admin(?:\/|$)/i.test(url.pathname)) return false
    for (const key of url.searchParams.keys()) {
      if (/^(?:preview|previewToken|token|secret|signature|sig|draft|accessToken)$/i.test(key)) return false
    }
    return true
  } catch { return false }
}

export function validLink(item?: PortalLink | null): item is PortalLink {
  return !!item && !!item.label.trim() && isPublicPath(item.href)
}

export function RouteLink({ link, action = false, back = false }: {
  link?: PortalLink | null; action?: boolean; back?: boolean
}) {
  if (!validLink(link)) return null
  return <a href={link.href} className={action ? 'hyb-action hyp-next' : 'hyp-next'}
    aria-current={link.current ? 'page' : undefined}>
    {back && <span aria-hidden="true">←</span>}
    <span>{link.label}</span>
    {!back && <span aria-hidden="true">→</span>}
  </a>
}
