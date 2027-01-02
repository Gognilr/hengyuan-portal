import React from 'react'
import s from './primitives.module.css'

export function MasterDetail({ children, balanced = false }: {
  children: React.ReactNode; balanced?: boolean
}) {
  return <div className={s.split} data-balanced={balanced}>{children}</div>
}
