'use client'

import React, { useState, type ReactNode } from 'react'

/** Keep the existing dashboard usable, and don't fetch workspace data before opening. */
export function BuilderEntry({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState(false)
  return <details className="hy-section-block"
    onToggle={event => { if (event.currentTarget.open) setOpened(true) }}>
    <summary>打开网站工作室</summary>
    {opened && children}
  </details>
}
