'use client'

import React, { useState, useSyncExternalStore } from 'react'

const subscribe = () => () => {}

// The address itself stays visible and selectable with scripts turned off.
export function CopyAddress({address,en}:{address:string;en:boolean}) {
  const ready = useSyncExternalStore(subscribe,() => true,() => false)
  const [message,setMessage] = useState('')
  if (!ready) return null
  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setMessage(en ? 'Copied' : '已复制')
    } catch {
      setMessage(en ? 'Select the address and copy it manually.' : '请选中地址手动复制。')
    }
  }
  return <>
    <button className="link" type="button" onClick={() => void copy()}>
      {en ? 'Copy address' : '复制地址'}
      <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"><path d="M8 8h13v14H8ZM5 17H3V2h12v3"/></svg>
    </button>
    <small role="status">{message}</small>
  </>
}
