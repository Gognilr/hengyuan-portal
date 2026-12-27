'use client'

import React from 'react'
import type { ChannelChange, ChannelReview } from '../../../lib/builder/channels-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { NoAccess } from './ui'
import { ChannelLinks } from './ChannelLinks'
import { ChannelAccounts } from './ChannelAccounts'

export type ChannelEditorProps = BuilderAccess & {
  site: SiteContext
  focusId?: string
  view: ChannelReview
  locked: boolean
  onChange: (change: ChannelChange | null) => void
}

export function ChannelEditors(props: ChannelEditorProps) {
  const { site, view, session } = props
  if (site.id !== view.siteId) return <NoAccess />
  const Editor = view.kind === 'links' ? ChannelLinks : ChannelAccounts
  return <Editor key={JSON.stringify([session.scopeKey,site.id,view.revision])}
    {...props} locked={props.locked || !view.permissions.edit} />
}
