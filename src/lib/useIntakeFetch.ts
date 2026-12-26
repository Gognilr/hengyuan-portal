'use client'
import { useRef } from 'react'
// Keep only the active attempt in memory. A retry after a dropped response reuses its key.
export function useIntakeFetch() {
  return useIntakeRequest().send
}

export function useIntakeRequest() {
  const attempt = useRef<{ body: string; url: string; key: string } | null>(null)
  const send = async (url: string, options: RequestInit) => {
    const body = String(options.body || '')
    if (attempt.current?.body !== body || attempt.current.url !== url) {
      const bytes = crypto.getRandomValues(new Uint8Array(16))
      bytes[6] = (bytes[6] & 15) | 64
      bytes[8] = (bytes[8] & 63) | 128
      const hex = Array.from(bytes, (v) => v.toString(16).padStart(2, '0')).join('')
      const key =
        new Date().toISOString().slice(0, 10).replaceAll('-', '') +
        '-' +
        [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join(
          '-',
        )
      attempt.current = { body, url, key }
    }
    const current = attempt.current
    const headers = new Headers(options.headers)
    headers.set('Idempotency-Key', current.key)
    return fetch(url, { ...options, headers })
  }
  return { send, clear: () => { attempt.current = null } }
}
