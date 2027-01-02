import React from 'react'
import s from './primitives.module.css'

export function PageHeader({ title, actions, children }: {
  title: string; actions?: React.ReactNode; children?: React.ReactNode
}) {
  return <header className={s.heading}>
    <div><h1>{title}</h1>{actions && <div className={s.actions}>{actions}</div>}</div>
    {children}
  </header>
}
