'use client'

import React, { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import type { BuilderAccess, BuilderRequest, Issue } from './contracts'
import { accessLost } from './transport'
import s from './studio.module.css'

export function Notice({ children, tone = 'info' }: {
  children: ReactNode; tone?: 'danger' | 'warning' | 'info' | 'success'
}) {
  const Icon = tone === 'success' ? CheckCircle2 : AlertCircle
  return <div className={s.notice} data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'}>
    <Icon size={18} aria-hidden="true" /><div>{children}</div>
  </div>
}

export type IssueDestination = { hint: string; action?: string; open?: () => void }
export function IssueList({ issues, onLocate, describe }: {
  issues: Issue[]
  onLocate?: (issue: Issue) => void
  describe?: (issue: Issue) => IssueDestination
}) {
  if (!issues.length) return null
  return <ul className={s.issues}>
    {issues.map((issue, i) => {
      const destination = describe?.(issue)
      const hint = destination?.hint ?? issue.path
      const action = destination ? destination.open : onLocate && (() => onLocate(issue))
      return <li key={issue.path + ':' + i} data-tone={issue.severity === 'error' ? 'danger' : 'warning'}>
        <strong>{issue.severity === 'error' ? '阻断' : '提示'}</strong>
        <span>{issue.message}{hint && <small>{hint}</small>}</span>
        {action && <button type="button" onClick={action}>{destination?.action ?? '定位问题'}</button>}
      </li>
    })}
  </ul>
}

export function NoAccess() {
  return <div className={s.studio}>
    <Notice tone="warning">当前权限已变更或页面不可用，请返回可管理的站点。</Notice>
  </div>
}

/** Only the mounted caller may continue an operation after explicit confirmation. */
export function useConfirmation() {
  const [message, setMessage] = useState('')
  const resolve = useRef<((approved: boolean) => void) | null>(null)
  useLayoutEffect(() => () => {
    resolve.current?.(false)
    resolve.current = null
  }, [])
  function ask(question: string) {
    if (resolve.current) return Promise.resolve(false)
    return new Promise<boolean>(done => {
      resolve.current = done
      setMessage(question)
    })
  }
  function finish(approved: boolean) {
    const done = resolve.current
    resolve.current = null
    setMessage('')
    done?.(approved)
  }
  const confirmation = message && <div className={s.studio}>
    <Dialog title="确认操作" close={() => finish(false)}>
      <p>{message}</p>
      <div className={s.row}>
        <button type="button" onClick={() => finish(false)}>取消</button>
        <button type="button" className={s.primary} onClick={() => finish(true)}>确认</button>
      </div>
    </Dialog>
  </div>
  return { ask, confirmation }
}

/** Native modality: inert background, standard keyboard traversal, no focusable backdrop. */
export function Dialog({ title, children, close, size = 'standard', busy = false, actions, cycleFocus }: {
  title: string; children: ReactNode; close: () => void; actions?: ReactNode
  size?: 'standard' | 'wide' | 'preview' | 'start' | 'end'; busy?: boolean; cycleFocus?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const label = useId()
  const composing = useRef(false)
  useLayoutEffect(() => {
    const el = dialog.current!
    const caller = document.activeElement
    el.showModal()
    heading.current?.focus({ preventScroll: true })
    return () => {
      el.close()
      if (caller instanceof HTMLElement && caller.isConnected) caller.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    if (cycleFocus && busy) heading.current?.focus({ preventScroll: true })
  }, [cycleFocus, busy])
  return <dialog ref={dialog} aria-labelledby={label} className={s.dialog} data-size={size}
    onCompositionStart={() => { composing.current = true }}
    onCompositionEnd={() => { composing.current = false }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.key === 'Escape' && (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229 || composing.current)) e.preventDefault()
      if (!cycleFocus || e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return
      // Restore confirmations gain an enabled button when both previews finish.
      // Resolve the current endpoints on each keypress, leaving inner traversal native.
      const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(
        'button, select, input, textarea, a[href], [tabindex]',
      )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length && !el.closest('[inert]'))
      const first = controls[0], last = controls.at(-1)
      if (!first || (e.shiftKey ? e.target === first || e.target === heading.current : e.target === last)) {
        e.preventDefault()
        const target = (e.shiftKey ? last : first) ?? heading.current
        target?.focus()
      }
    }}
    onCancel={e => { e.preventDefault(); if (!busy && !composing.current) close() }}>
    <header className={s.dialogHeading}>
      <h2 tabIndex={-1} id={label} ref={heading}>{title}</h2>
      {actions}
      <button type="button" className={s.icon} aria-label="关闭" disabled={busy} onClick={close}>
        <X size={20} aria-hidden="true" />
      </button>
    </header>
    <div className={s.dialogContent}>{children}</div>
  </dialog>
}

// Used only for a single active operation (wizard, appearance, release, restore).
// The editor has its own serialized queue. Every owner remounts on scope change.
export function useOperation({ request, session }: BuilderAccess) {
  const pending = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  useLayoutEffect(() => () => { pending.current?.abort(); pending.current = null }, [])
  function cancel() {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
  }
  async function run(command: BuilderRequest, missingAllowed = false, timeoutMs?: number) {
    if (pending.current || denied) return
    const controller = new AbortController()
    pending.current = controller
    let timedOut = false
    const timeout = timeoutMs ? setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs) : undefined
    const timeoutReply = () => pending.current === controller && timedOut ? { status: 0, body: { code: 'TIMEOUT' } } : undefined
    setBusy(true)
    try {
      const response = await request(command, controller.signal)
      if (controller.signal.aborted) return timeoutReply()
      if (accessLost(response.status) && !(missingAllowed && response.status === 404)) {
        setDenied(true)
        session.onAccessLost()
        return
      }
      return response
    } catch {
      if (controller.signal.aborted) return timeoutReply()
      return { status: 0, body: null }
    } finally {
      clearTimeout(timeout)
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }
  return { run, busy, denied, cancel }
}

export function useLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    function beforeClose(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', beforeClose)
    return () => window.removeEventListener('beforeunload', beforeClose)
  }, [dirty])
}

export function DeviceSize({ value, onChange, label = '预览宽度' }: {
  value: number; onChange: (width: number) => void; label?: string
}) {
  const [custom, setCustom] = useState(false)
  const [raw, setRaw] = useState(String(value))
  const named = [1440, 1280, 768, 390]
  const invalid = !/^[0-9]{3,4}$/.test(raw) || Number(raw) < 320 || Number(raw) > 3840
  return <div className={s.row}>
    <select aria-label={label} value={custom || !named.includes(value) ? '' : value}
      onChange={e => {
        setCustom(!e.target.value)
        if (e.target.value) onChange(Number(e.target.value))
        else setRaw(String(value))
      }}>
      {named.map(n => <option key={n} value={n}>{n} px</option>)}
      <option value="">自定义宽度</option>
    </select>
    {(custom || !named.includes(value)) && <>
      <input className={s.numberInput} aria-label="自定义宽度（像素）" inputMode="numeric"
        value={custom ? raw : String(value)} aria-invalid={invalid} onChange={e => {
          const n = e.target.value
          setCustom(true)
          setRaw(n)
          if (/^[0-9]{3,4}$/.test(n) && Number(n) >= 320 && Number(n) <= 3840) onChange(Number(n))
        }} />
      {invalid && <small role="alert">请输入 320 至 3840 像素</small>}
    </>}
  </div>
}

/** Layout the content at the chosen size. Scale its box as well as its paint. */
export function Viewport({ width, actual, children, height, label, onScale }: {
  width: number; actual: boolean; children: ReactNode; height?: number; label: string
  onScale?: (scale:number) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(0)
  const [natural, setNatural] = useState(height ?? 0)
  useLayoutEffect(() => {
    const frame = host.current!
    const inner = content.current!
    const update = () => {
      setAvailable(frame.clientWidth)
      setNatural(height ?? inner.offsetHeight)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    observer.observe(inner)
    return () => observer.disconnect()
  }, [width, height])
  const scale = actual || !available ? 1 : Math.min(1, available / width)
  useLayoutEffect(() => {
    if (available) onScale?.(scale)
  }, [scale, available, onScale])
  return <div ref={host} className={s.viewport} aria-label={label} role="region" tabIndex={0}>
    <div style={{ width: Math.ceil(width * scale), height: Math.ceil(natural * scale) }} className={s.viewportBox}>
      <div ref={content} className={s.viewportContent} style={{
        width, height, transform: 'scale(' + scale + ')', '--studio-tap': Math.ceil(44 / scale) + 'px',
      } as React.CSSProperties}>
        {children}
      </div>
    </div>
  </div>
}
