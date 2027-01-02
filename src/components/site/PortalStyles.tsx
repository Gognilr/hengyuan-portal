import React from 'react'
import type { PortalSite } from '../../lib/design/public-model'
import { portalStyles, type PortalSurface } from '../../lib/design/portal-styles'

// React hoists these links into the initial document and waits for newly
// selected sheets on client navigation. No effect or browser script is needed.
export function PortalStyles({ site, surface, starter }: {
  site: Pick<PortalSite, 'identity' | 'displayMode' | 'fullCover' | 'enabledModules'>
  surface: PortalSurface
  starter?: PortalSite['starterKey']
}) {
  return portalStyles(site, surface, starter).map(sheet =>
    <link key={sheet} rel="stylesheet" precedence="portal" href={'/qianyu/styles/' + sheet + '.css'} />)
}
