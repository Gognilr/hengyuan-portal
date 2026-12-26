import React from 'react'
import { language, type Locale } from './contracts'

export function ChannelLocale({ value, bilingual, change }: {
  value: Locale; bilingual: boolean; change: (locale: Locale) => void
}) {
  return <label>展示语言
    <select value={value} onChange={event => change(event.target.value as Locale)}>
      <option value="zh">{language('zh')}</option>
      {(bilingual || value === 'en') && <option value="en" disabled={!bilingual}>
        {bilingual ? language('en') : '英文（本站未启用）'}
      </option>}
    </select>
  </label>
}

export function ChannelDate({ label, value, change }: {
  label: string; value: string; change: (value: string) => void
}) {
  const date = value && new Date(value)
  const local = date && Number.isFinite(date.getTime()) ?
    new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16) : ''
  return <label>{label}
    <input type="datetime-local" value={local} onChange={event => {
      const next = new Date(event.target.value)
      change(Number.isFinite(next.getTime()) ? next.toISOString() : '')
    }} />
  </label>
}
