'use client'

import React, { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'

// Plain links load a new document. Keep the keyboard origin on its own
// history entry so Back works with and without the browser's page cache.
export function StarterLinkReturn() {
  useEffect(() => {
    const root = document.getElementById('hyb-top')
    if (!root || new URLSearchParams(location.search).has('preview')) return
    const selector = 'header nav details[data-drawer] a[href], main .st-subject > a[href]'
    const links = () => Array.from(root.querySelectorAll<HTMLAnchorElement>(selector))
    function remember(event: MouseEvent) {
      if (event.defaultPrevented || event.detail !== 0 || event.button || event.metaKey || event.ctrlKey ||
          event.altKey || event.shiftKey || !(event.target instanceof Element)) return
      const link = event.target.closest<HTMLAnchorElement>(selector)
      if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin ||
          link.pathname === location.pathname) return
      const starterReturn = { index: links().indexOf(link), path: link.pathname }
      history.replaceState({ ...history.state, starterReturn }, '')
    }
    let frame = 0
    function restore() {
      if (!Number.isSafeInteger(history.state?.starterReturn?.index)) return
      frame = requestAnimationFrame(() => {
        const { starterReturn, ...rest } = history.state ?? {}
        if (!Number.isSafeInteger(starterReturn?.index)) return
        history.replaceState(rest, '')
        const link = links()[starterReturn.index]
        if (!link?.isConnected || link.pathname !== starterReturn.path || link.origin !== location.origin ||
            document.activeElement !== document.body) return
        const drawer = link.closest<HTMLDetailsElement>('details[data-drawer]')
        if (drawer) {
          if (!drawer.getClientRects().length) return
          drawer.open = true
        }
        link.focus({ preventScroll: true })
        link.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      })
    }
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (navigation?.type === 'back_forward') restore()
    const show = (event: PageTransitionEvent) => { if (event.persisted) restore() }
    root.addEventListener('click', remember)
    window.addEventListener('pageshow', show)
    return () => {
      cancelAnimationFrame(frame)
      root.removeEventListener('click', remember)
      window.removeEventListener('pageshow', show)
    }
  }, [])
  return null
}

/** Native details is usable without hydration. The mobile menu/filter stays in flow; enhance keyboard return. */
export function Disclosure({ label, children, group, drawer = false }: {
  label: string; children: ReactNode; group?: string; drawer?: boolean
}) {
  const host = useRef<HTMLDetailsElement>(null)
  const trigger = useRef<HTMLElement>(null)
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const el = host.current
      if (!el?.open || !(event.target instanceof Node) || el.contains(event.target)) return
      // A click on blank space has no focus target of its own. Do not leave focus
      // inside collapsed content; on a control, the pointer's default focus still wins.
      if (el.contains(document.activeElement)) trigger.current?.focus({ preventScroll: true })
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
        trigger.current?.focus({ preventScroll: true })
        event.currentTarget.open = false
      }}
      onKeyDown={event => {
        const owner = event.currentTarget
        if (event.isDefaultPrevented() || event.nativeEvent.isComposing) return
        if (event.key === 'Escape' && owner.open) {
          event.stopPropagation()
          event.preventDefault()
          owner.open = false
          trigger.current?.focus({ preventScroll: true })
          // A long drawer can put the trigger above the visible viewport.
          trigger.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
          return
        }
        if (event.target === trigger.current && owner.closest('nav') &&
            (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
            !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          event.preventDefault()
          owner.open = true
          const links = owner.querySelectorAll<HTMLAnchorElement>('a[href]')
          links[event.key === 'ArrowDown' ? 0 : links.length - 1]?.focus()
        }
        // This is in-flow content, not a modal. Tab and Shift+Tab may leave it.
      }}>
      <summary ref={trigger}>{label}</summary>
      {children}
    </details>
  )
}

type Pixels = { width: number; height: number }

type Screen = 'desk' | 'tablet' | 'phone'
type ApprovedView = Partial<Pixels> & { src: string; alt: string; position: string }
const desktop = '(min-width: 1200px)', tabletUp = '(min-width: 768px)'
function screen(): Screen {
  return window.matchMedia(desktop).matches ? 'desk' : window.matchMedia(tabletUp).matches ? 'tablet' : 'phone'
}
function watchScreen(update: () => void) {
  const triggers = [window.matchMedia(desktop), window.matchMedia(tabletUp)]
  for (const trigger of triggers) trigger.addEventListener('change', update)
  return () => { for (const trigger of triggers) trigger.removeEventListener('change', update) }
}

/** The server already applied all inheritance. Never retry another device's
 * image on a missing grant, a network failure or a revoked file. */
export function PlacedStill({ views, lead }: {
  views: Record<Screen, ApprovedView | undefined>; lead: boolean
}) {
  const device = useSyncExternalStore<Screen | undefined>(watchScreen, screen, () => undefined)
  const [failed, setFailed] = useState<string[]>([])
  const { desk, tablet, phone } = views
  const active = device ? views[device] : desk ?? tablet ?? phone
  if (!active || failed.includes(active.src)) return null
  function unavailable(node: HTMLImageElement) {
    const view = node.currentSrc
      ? Object.values(views).find(v => v && new URL(v.src, node.ownerDocument.baseURI).href === node.currentSrc)
      : views[screen()]
    if (view) setFailed(previous => previous.includes(view.src) ? previous : [...previous, view.src])
  }
  // With a partial set, an unconditional img URL would silently fill a gap.
  // Declare only the eligible sources, including the desktop source.
  const complete = !!(desk && tablet && phone)
  return <picture data-no-desk={!desk || undefined} data-no-tablet={!tablet || undefined} data-no-phone={!phone || undefined}>
    {phone && <source media="(width < 768px)" data-view-alt={phone.alt} srcSet={phone.src} width={phone.width} height={phone.height} />}
    {tablet && <source media="(768px <= width < 1200px)" data-view-alt={tablet.alt} srcSet={tablet.src} width={tablet.width} height={tablet.height} />}
    {!complete && desk && <source media={desktop} data-view-alt={desk.alt} srcSet={desk.src} width={desk.width} height={desk.height} />}
    <img src={complete ? desk?.src : undefined} data-view-alt={desk?.alt ?? ''} alt={active.alt} width={active.width} height={active.height}
      loading={lead ? 'eager' : 'lazy'} fetchPriority={lead ? 'high' : undefined} decoding={lead ? 'auto' : 'async'}
      style={{ '--hy-position': desk?.position, '--hy-tablet-position': tablet?.position,
        '--hy-phone-position': phone?.position } as React.CSSProperties}
      ref={node => { if (node?.currentSrc && node.complete && node.naturalWidth === 0) unavailable(node) }}
      onError={event => unavailable(event.currentTarget)} />
  </picture>
}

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

export function Logo({ src, alt, width, height }: { src: string; alt: string; width?: number; height?: number }) {
  const [failed, setFailed] = useState(false)
  return failed ? null : <img src={src} alt={alt} className="hyp-logo" width={width} height={height}
    onError={() => setFailed(true)} ref={node => {
      if (node?.complete && node.naturalWidth === 0) setFailed(true)
    }} />
}
