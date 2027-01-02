import React from 'react'
import s from './primitives.module.css'

export function StatusBadge({ children, tone = 'neutral' }: {
  children: React.ReactNode; tone?: 'neutral' | 'verified' | 'warning' | 'error'
}) {
  return <span className={s.badge} data-tone={tone}>{children}</span>
}

const roles = {
  submitted: '我提交 · 待核',
  returned: '退回 · 待我改',
  reviewer: '待我核对',
} as const

export function ReviewRoleBadge({ role }: { role: keyof typeof roles }) {
  return <StatusBadge tone={role === 'submitted' ? 'neutral' : 'warning'}>{roles[role]}</StatusBadge>
}
