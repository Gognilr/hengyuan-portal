'use client'

import React from 'react'
import s from './primitives.module.css'

export function WorkspaceShell({ header, sidebar, children, onSave, onEscape }: {
  header: React.ReactNode
  sidebar?: React.ReactNode
  children: React.ReactNode
  onSave?: () => void
  onEscape?: () => void
}) {
  function keydown(event: React.KeyboardEvent) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 ||
        (event.target instanceof Element && event.target.closest('dialog'))) return
    if (event.key === 'Escape' && onEscape) {
      event.preventDefault()
      onEscape()
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
        event.key.toLowerCase() === 's' && onSave) {
      event.preventDefault()
      if (!event.repeat) onSave()
    }
  }

  return <div className={s.workspace} onKeyDown={keydown}>
    <div className={s.top}>{header}</div>
    <div className={s.body} data-sidebar={!!sidebar}>
      {sidebar && <aside className={s.side}>{sidebar}</aside>}
      <div className={s.content}>{children}</div>
    </div>
  </div>
}
