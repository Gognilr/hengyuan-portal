import React from 'react'
import s from './primitives.module.css'

export function DataTable({ label, columns, children, empty }: {
  label: string; columns: readonly string[]; children: React.ReactNode; empty?: React.ReactNode
}) {
  return <table className={s.table} aria-label={label}>
    <thead><tr>{columns.map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
    <tbody>{empty != null ? <tr><td colSpan={columns.length} className={s.empty}>{empty}</td></tr> : children}</tbody>
  </table>
}
