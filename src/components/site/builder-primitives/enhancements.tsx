'use client'

import React, { useEffect, useRef, useState, type ReactNode } from 'react'

/** Native details is usable without hydration. The mobile menu/filter stays in flow; enhance keyboard return. */
export function Disclosure({ label, children, group, drawer = false }: {
  label: string; children: ReactNode; group?: string; drawer?: boolean
}) {
  const host = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const el = host.current
      if (!el?.open || !(event.target instanceof Node) || el.contains(event.target)) return
      // A click on blank space has no focus target of its own. Do not leave focus
      // inside collapsed content; on a control, the pointer's default focus still wins.
      if (el.contains(document.activeElement)) el.querySelector('summary')?.focus({ preventScroll: true })
      el.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])
  return (
    <details ref={host} name={group} data-drawer={drawer || undefined}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
      }}
      onClick={event => {
        if (!(event.target instanceof Element) || !event.target.closest('a')?.getAttribute('href')?.startsWith('#')) return
        event.currentTarget.querySelector('summary')?.focus({ preventScroll: true })
        event.currentTarget.open = false
      }}
      onKeyDown={event => {
        const owner = event.currentTarget
        if (!owner.open || event.isDefaultPrevented() || event.nativeEvent.isComposing) return
        if (event.key === 'Escape') {
          event.stopPropagation()
          event.preventDefault()
          owner.querySelector('summary')?.focus({ preventScroll: true })
          owner.open = false
        }
        // This is in-flow content, not a modal. Tab and Shift+Tab may leave it.
      }}>
      <summary>{label}</summary>
      {children}
    </details>
  )
}

type Pixels = { width: number; height: number }

export function Still({ src, phoneSrc, alt, position, mobilePosition, lead, sourceSize, phoneSize }: {
  src: string
  phoneSrc?: string
  sourceSize?: Pixels
  phoneSize?: Pixels
  alt: string
  position: string
  mobilePosition: string
  lead: boolean
}) {
  const [phoneFailed, setPhoneFailed] = useState(false)
  const [primaryFailed, setPrimaryFailed] = useState(false)
  if (primaryFailed) return null
  const alternate = phoneFailed || phoneSrc === src ? undefined : phoneSrc
  function recover(node: HTMLImageElement) {
    // An approved crop is optional. Retry only the already-approved primary.
    // currentSrc normally identifies the failed resource; some engines clear it on error.
    if (alternate && (node.currentSrc
      ? node.currentSrc === new URL(alternate, node.ownerDocument.baseURI).href
      : window.matchMedia('(max-width: 767px)').matches)) {
      setPhoneFailed(true)
    } else setPrimaryFailed(true)
  }
  const image = <img
    src={src} alt={alt} width={sourceSize?.width} height={sourceSize?.height}
    loading={lead ? 'eager' : 'lazy'} fetchPriority={lead ? 'high' : undefined} decoding={lead ? 'auto' : 'async'}
    style={{ '--hy-position': position,
      '--hy-phone-position': phoneFailed ? position : mobilePosition } as React.CSSProperties}
    ref={node => {
      // A broken SSR image may have already finished before hydration.
      if (node?.currentSrc && node.complete && node.naturalWidth === 0) recover(node)
    }}
    onError={event => recover(event.currentTarget)}
  />
  // A separate approved mobile original is art direction, not a generated size candidate.
  // No sizes/srcset widths until the backend actually has approved renditions.
  return alternate ? <picture><source media="(max-width: 767px)" srcSet={alternate}
    width={phoneSize?.width} height={phoneSize?.height} />{image}</picture> : image
}

export function Logo({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  return failed ? null : <img src={src} alt={alt} className="hyp-logo"
    onError={() => setFailed(true)} ref={node => {
      if (node?.complete && node.naturalWidth === 0) setFailed(true)
    }} />
}
