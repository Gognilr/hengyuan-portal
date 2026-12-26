'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { platformNames, type PublicAccount, type PublicChannels } from '../../lib/builder/channels-contract'
import type { BrandKey } from '../../lib/design/brand-assets'
import type { Locale } from '../../lib/design/public-model'
import { isImagePath } from './links'
import styles from './FooterChannels.module.css'

// The server has already selected usable records for this site, page and
// language. Long-lived tabs may only remove entries from that projection.
function useExpiry(deadlines: (string | undefined)[]) {
  const [now, setNow] = useState(0)
  let next = Infinity
  for (const value of deadlines) {
    const end = value && Date.parse(value)
    if (end && end > now && end < next) next = end
  }
  useEffect(() => {
    if (!Number.isFinite(next)) return
    function refresh() { setNow(last => Math.max(last, Date.now())) }
    const timer = window.setTimeout(refresh, Math.min(2_147_483_647, Math.max(0, next - Date.now())))
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [next, now])
  return now
}

function webLink(href: string) {
  if (!/^https?:\/\/[^/]/i.test(href) || /[\\\s\p{Cc}]/u.test(href)) return false
  try {
    const url = new URL(href)
    return !!url.hostname && !url.username && !url.password
  } catch { return false }
}

function collapse(event: React.KeyboardEvent<HTMLDetailsElement>) {
  const panel = event.currentTarget
  if (event.key !== 'Escape' || !panel.open || event.nativeEvent.isComposing) return
  event.preventDefault()
  event.stopPropagation()
  panel.open = false
  panel.querySelector('summary')?.focus()
}

export function PartnerLinks({ lang, groups, brand }: {
  lang: Locale; groups: PublicChannels['groups']; brand?: BrandKey
}) {
  const now = useExpiry(groups.flatMap(group => group.links.map(link => link.until)))
  const visible = groups.map((group, index) => ({
    key: index + ':' + group.name,
    name: group.name,
    links: group.links.filter(link => link.label.trim() && webLink(link.href) && Date.parse(link.until) > now),
  })).filter(group => group.links.length)
  if (!visible.length) return null
  const fold = brand === 'carbon' && (visible.length > 1 || visible[0].links.length > 5)
  return <nav className={styles.groups} aria-label={lang === 'en' ? 'Related links' : '友情链接'}>
    {visible.map(group => {
      const list = <ul>{group.links.map(link => <li key={link.href}>
        <a href={link.href} target="_blank" rel="noopener noreferrer"
          onClick={event => { if (Date.parse(link.until) <= Date.now()) event.preventDefault() }}>
          {link.label}
        </a>
      </li>)}</ul>
      return fold ? <details key={group.key} onKeyDown={collapse}>
        <summary>{group.name}</summary>{list}
      </details> : <div key={group.key}><strong>{group.name}</strong>{list}</div>
    })}
  </nav>
}

function scanHint(platform: string, en: boolean) {
  const language = en ? 1 : 0
  const app = platform === platformNames.wechat[language] || platform === platformNames.video[language]
    ? (en ? 'WeChat' : '微信')
    : platform === platformNames.douyin[language] ? (en ? 'Douyin' : '抖音')
      : platform === platformNames.work[language] ? (en ? 'WeCom' : '企业微信') : undefined
  if (!app) return en ? 'Scan the QR code in the corresponding app.' : '请使用对应的应用扫码。'
  return en ? 'Scan with ' + app + '. If supported, press and hold to save or recognise the code.'
    : '请使用' + app + '扫码。若应用支持，可长按保存或识别二维码。'
}

function CopyAccount({ item, lang }: { item: PublicAccount; lang: Locale }) {
  const en = lang === 'en'
  const [status, setStatus] = useState<'copied' | 'manual'>()
  const account = item.account
  if (!account) return null
  async function copy() {
    if (!account || Date.parse(item.until) <= Date.now()) return
    try {
      await navigator.clipboard.writeText(account)
      setStatus('copied')
    } catch { setStatus('manual') }
  }
  return <div className={styles.copy}>
    <bdi dir="auto">{account}</bdi>
    <button type="button" onClick={copy}>{en ? 'Copy account ID' : '复制账号'}</button>
    <span role="status">
      {status === 'copied' && (en ? 'Copied' : '已复制')}
      {status === 'manual' && (en ? 'Select the account ID and copy it manually.' : '请选中账号手动复制。')}
    </span>
  </div>
}

function OriginalCode({ src, alt, large, failed }: {
  src: string; alt: string; large?: boolean; failed: (src: string) => void
}) {
  const side = large ? 288 : 120
  // Keep the original file and quiet zone in both views. No derivative,
  // alternate account, automatic colour treatment or external decoder.
  return <img className={styles.code} src={src} alt={alt} width={side} height={side}
    loading={large ? 'eager' : 'lazy'} onError={() => failed(src)}
    ref={node => { if (node?.complete && !node.naturalWidth) failed(src) }} />
}

export function OfficialAccounts({ lang, accounts, placement }: {
  lang: Locale; accounts: PublicAccount[]; placement: 'footer' | 'contact' | 'sidebar'
}) {
  const en = lang === 'en'
  const label = en ? 'Official accounts' : '官方账号'
  const dialogId = useId()
  const modal = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const fallback = useRef<HTMLElement | null>(null)
  const [selection, setSelection] = useState<PublicAccount>()
  const [failed, setFailed] = useState<string[]>([])
  const now = useExpiry(accounts.flatMap(item => [item.until, item.codeUntil]))
  function source(item: PublicAccount) {
    return isImagePath(item.src) && (item.src.startsWith('/api/media/file/') ||
      item.src.startsWith('/api/site-preview/')) && !failed.includes(item.src) &&
      Date.parse(item.codeUntil ?? item.until) > now ? item.src : undefined
  }
  function unavailable(src: string) {
    setFailed(old => old.includes(src) ? old : [...old, src])
  }
  const visible = accounts.filter(item => Date.parse(item.until) > now && (item.account || source(item)))
  const active = selection && visible.includes(selection) ? selection : undefined
  const large = active && source(active)
  const caption = (item: PublicAccount) => item.platform + ' · ' + item.name

  function restore() {
    setSelection(undefined)
    const target = opener.current?.isConnected ? opener.current : fallback.current
    target?.focus({ preventScroll: true })
    opener.current = fallback.current = null
  }
  useEffect(() => {
    if (selection && !active) {
      modal.current?.close()
      restore()
    }
  }, [selection, active])
  if (!visible.length) return null

  function show(event: React.MouseEvent<HTMLAnchorElement>, item: PublicAccount) {
    if (Math.min(Date.parse(item.until), Date.parse(item.codeUntil ?? item.until)) <= Date.now()) {
      event.preventDefault()
      return
    }
    const dialog = modal.current
    if (!dialog?.showModal || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    opener.current = event.currentTarget
    fallback.current = event.currentTarget.closest<HTMLElement>('footer, main')
    setSelection(item)
    dialog.showModal()
  }
  function list(items: PublicAccount[]) {
    return <ul className={styles.accounts}>{items.map((item, index) => {
      const src = source(item)
      const preview = src?.startsWith('/api/site-preview/')
      const name = <><strong>{item.platform}</strong><span>{item.name}</span></>
      return <li key={[item.platform, item.name, item.account, index].join('|')}>
        {src ? <a className={styles.open} href={preview ? undefined : src}
          aria-disabled={preview || undefined} title={preview ? (en ? 'Read-only preview' : '仅供预览，不可打开原件。') : undefined}
          aria-haspopup={preview ? undefined : 'dialog'} aria-controls={preview ? undefined : dialogId}
          aria-label={preview ? caption(item) : caption(item) + (en ? ' · Enlarge QR code' : ' · 放大二维码')}
          onClick={preview ? undefined : event => show(event, item)}>
          <OriginalCode src={src} alt="" failed={unavailable} />
          {name}
          <span className={styles.view}>{en ? 'View QR code' : '查看二维码'}</span>
        </a> : <div className={styles.name}>{name}</div>}
        {item.account && <CopyAccount item={item} lang={lang} />}
      </li>
    })}</ul>
  }
  const Wrapper = placement === 'sidebar' ? 'aside' : 'section'
  return <Wrapper className={styles.channels + (placement === 'contact' ? ' hyb-wrap' : '')}
    data-position={placement} aria-label={label}>
    {placement !== 'footer' && <h2>{label}</h2>}
    {list(visible.slice(0, 2))}
    {visible.length > 2 && <details onKeyDown={collapse}>
      <summary>{en ? 'More official accounts' : '更多官方账号'}</summary>
      {list(visible.slice(2))}
    </details>}
    <dialog ref={modal} id={dialogId} className={styles.modal} aria-label={active ? caption(active) : label}
      onClose={restore} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <div>
        <button type="button" className={styles.close} onClick={() => modal.current?.close()}>{en ? 'Close' : '关闭'}</button>
        {active && <>
          <strong>{caption(active)}</strong>
          {large && <>
            <OriginalCode key={large} src={large} alt={caption(active) + (en ? ' QR code' : '二维码')}
              large failed={unavailable} />
            <p>{scanHint(active.platform, en)}</p>
          </>}
          <CopyAccount item={active} lang={lang} />
        </>}
      </div>
    </dialog>
  </Wrapper>
}
