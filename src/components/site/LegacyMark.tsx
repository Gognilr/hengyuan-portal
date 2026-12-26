import React from 'react'
import { isPublicPath } from './links'
import { Logo } from './builder-primitives/enhancements'

export function LegacyMark({ logo }: { logo?: { url?: string; background?: string } | null }) {
  if (!logo || !logo.url || !isPublicPath(logo.url) || !logo.url.startsWith('/api/media/file/') ||
      (logo.background !== 'light' && logo.background !== 'dark')) return null
  return <span data-mark={logo.background}>
    <Logo key={logo.url} src={logo.url} alt="" />
  </span>
}
