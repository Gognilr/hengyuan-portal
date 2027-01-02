import React from 'react'
import s from './primitives.module.css'

export function FilterBar({ label, children }: { label: string; children: React.ReactNode }) {
  return <div role="search" aria-label={label} className={s.filters}>{children}</div>
}
