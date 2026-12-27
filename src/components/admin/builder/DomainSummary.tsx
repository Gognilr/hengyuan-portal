'use client'

import React, { useEffect, useState } from 'react'
import type { BuilderAccess } from './contracts'
import type { WorkbenchSite } from './workbench-view'
import { domainPath, validDomainView } from './domain-view'
import { accessLost } from './transport'
import s from './workbench-home.module.css'

export function DomainSummary({ site, session, request, open }: BuilderAccess & {
  site: WorkbenchSite; open: () => void
}) {
  const [status, setStatus] = useState('正在读取域名和证书状态…')
  useEffect(() => {
    if (!site.studio || !site.permissions.configure) return
    const controller = new AbortController()
    const unknown = '域名与证书状态未知，请打开详情重新读取。'
    const timeout = setTimeout(() => { controller.abort(); setStatus(unknown) }, 15000)
    void request({ method:'GET', path:domainPath(site.id) }, controller.signal).then(reply => {
      if (controller.signal.aborted) return
      if (accessLost(reply.status)) return session.onAccessLost()
      if (reply.status !== 200 || !validDomainView(reply.body, site.id)) return setStatus(unknown)
      const view = reply.body
      const primary = view.rows.find(row => row.host === view.primary)
      const expiry = primary ? ' · 域名注册到期日 ' + (primary.expiresOn || '未知') : ''
      setStatus(view.summary + expiry)
    }).catch(() => {
      if (!controller.signal.aborted) setStatus(unknown)
    }).finally(() => clearTimeout(timeout))
    return () => { clearTimeout(timeout); controller.abort() }
  }, [site.id, site.studio, site.permissions.configure, session, request])
  if (!site.studio || !site.permissions.configure) return null
  return <section className={s.notice + ' ' + s.running} aria-label="网站运行概况">
    <div><strong>{site.shortName || site.name}</strong>　<span role="status">{status}</span></div>
    <button type="button" className={s.action} onClick={open}>本站域名与证书</button>
  </section>
}
