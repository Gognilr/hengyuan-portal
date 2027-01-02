'use client'

import React, { useEffect, useState } from 'react'
import { monitorCauses, monitorTitles } from '../../../lib/builder/monitor-contract'
import type { BuilderAccess } from './contracts'
import { stamp } from './domain-view'
import { monitorPath } from './monitor-view'
import { accessLost, isObject } from './transport'
import type { OpenWork } from './workbench-actions'
import { siteIdentity, type WorkbenchSite } from './workbench-view'
import s from './workbench-home.module.css'

type Reminder = {site:WorkbenchSite;section:'quality'|'incident';message:string;since:string|null;cause:keyof typeof monitorCauses}
export function MonitorSummary({sites,session,request,open}:BuilderAccess & {sites:WorkbenchSite[];open:OpenWork}) {
  const [result,setResult] = useState<{sites:WorkbenchSite[];rows:Reminder[]}>()
  useEffect(() => {
    const controller = new AbortController()
    const eligible = sites.filter(row => row.studio && (row.permissions.incident || row.permissions.quality))
    if (!eligible.length) return
    const timer = setTimeout(() => controller.abort(),15000)
    let obsolete = false
    async function read(site:WorkbenchSite):Promise<Reminder|null> {
      const unknown:Reminder = {site,section:site.permissions.incident ? 'incident' : 'quality',cause:'single',
        since:null,message:'当前状态未知，请打开详情重新读取。'}
      try {
        const reply = await request({method:'GET',path:monitorPath(site.id)+'/summary'},controller.signal)
        if (obsolete || controller.signal.aborted) return unknown
        if (accessLost(reply.status)) {
          obsolete = true
          session.onAccessLost()
          return null
        }
        const data = reply.body
        if (reply.status !== 200 || !isObject(data) || data.siteId !== site.id || data.revision !== site.revision ||
            (data.section !== 'quality' && data.section !== 'incident') || !site.permissions[data.section] ||
            (data.cause !== 'single' && data.cause !== 'sharedEdge' && data.cause !== 'sharedBackup') ||
            (data.since !== null && (typeof data.since !== 'string' || !Number.isFinite(Date.parse(data.since))))) return unknown
        if (data.message === null) return null
        if (typeof data.message !== 'string' || !data.message) return unknown
        return {site,section:data.section,cause:data.cause,since:data.since,message:data.message}
      } catch { return unknown }
    }
    async function readReminders() {
      const rows: Reminder[] = []
      for (const site of eligible) {
        if (obsolete) return
        const row = await read(site)
        if (row) rows.push(row)
      }
      clearTimeout(timer)
      if (!obsolete) setResult({sites,rows})
    }
    void readReminders()
    return () => { obsolete = true; clearTimeout(timer); controller.abort() }
  },[sites,request,session])
  if (!result || result.sites !== sites) return null
  const groups = new Map<string,Reminder[]>()
  for (const row of result.rows) {
    const key = row.cause === 'single' ? row.site.id : row.cause
    groups.set(key,[...(groups.get(key) ?? []),row])
  }
  return <>{Array.from(groups,([key,rows]) => <section key={key} className={s.notice+' '+s.running} aria-label="关键路径提醒">
    {rows.length > 1 && <strong>{monitorCauses[rows[0].cause]} · 受影响网站 {rows.length} 个</strong>}
    {rows.map(({site,section,message,since}) => <React.Fragment key={site.id}>
      <div><strong>{siteIdentity(site)}</strong>　<span>{message}</span>{since && <small>　{stamp(since)}</small>}</div>
      <button type="button" className={s.action} onClick={() => open(site.id,{kind:'monitor',section})}
        aria-label={siteIdentity(site)+' · '+monitorTitles[section]}>{monitorTitles[section]}</button>
    </React.Fragment>)}
  </section>)}</>
}
