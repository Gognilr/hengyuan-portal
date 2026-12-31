'use client'

import React, { useEffect, useState } from 'react'
import { AccessChanged, readManagement } from './reader'
import { brandAssets } from '../../../lib/design/brand-assets'
import { brandKeys } from '../../../lib/design/brand-contract'
import type { BuilderAccess, BuilderRequest, Enterprise, ManagedSite } from './contracts'
import { enterpriseLabel, validEnterpriseName } from './starter'
import { api, failure, isObject, isRevision, issuesOf, numericId, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useOperation } from './ui'
import s from './studio.module.css'
import m from './platform-flow.module.css'

type Props = BuilderAccess & {
  siteId?: string
  viewSites?: (enterpriseId: string) => void
  onRefresh: () => void
  onCreate?: (enterpriseId: string) => void
}
type Change = { action: 'enterprise' } | { action: 'pause' | 'resume' | 'transfer' | 'brand'; site: ManagedSite }
const actions = { enterprise: '新增企业', transfer: '转交归属', pause: '暂停访问', resume: '恢复站点', brand: '指定品牌原件' }
// This endpoint only provides enterprise and lifecycle metadata. The website
// inventory itself comes from the one authorized workbench query.
export function LifecycleCenter(props: Props) {
  const { session, request, siteId, onCreate, viewSites } = props
  const [data, setData] = useState<Awaited<ReturnType<typeof readManagement>>>()
  const [change, setChange] = useState<Change>()
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [owner, setOwner] = useState('')
  useEffect(() => {
    if (!session.platform?.lifecycle) return
    const controller = new AbortController()
    setError(false)
    readManagement(request, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result)
    }).catch(reason => {
      if (controller.signal.aborted) return
      if (reason instanceof AccessChanged) session.onAccessLost()
      else setError(true)
    })
    return () => controller.abort()
  }, [session, request, retry])
  if (!session.platform?.lifecycle) return <NoAccess />
  if (error) return <div className={m.line} role="alert">企业资料暂时无法读取。<button type="button"
    onClick={() => setRetry(n => n + 1)}>重试</button></div>
  if (!data) return <div className={m.line} role="status">正在读取企业资料…</div>
  const { enterprises, managedSites } = data
  const site = managedSites.find(row => row.id === siteId)
  const selected = enterprises.find(row => row.id === (site ? site.enterpriseId : owner)) ?? (!siteId ? enterprises[0] : undefined)
  const count = selected && managedSites.filter(row => row.enterpriseId === selected.id).length
  return <>
    {siteId ? site ? <>
      <div className={m.line}><div><strong>{site.name}</strong><small>{selected ? enterpriseLabel(selected) : '尚未归属企业'}</small></div>
        <button type="button" disabled={!enterprises.some(row => row.id !== site.enterpriseId)}
          onClick={() => setChange({ action: 'transfer', site })}>转交归属</button>
      </div>
      {site.brandPack !== undefined && <div className={m.line}><div><strong>品牌原件</strong>
        <small>{site.brandPack ? brandAssets[site.brandPack].label : '尚未指定'}</small></div>
        <button type="button" onClick={() => setChange({ action:'brand', site })}>{actions.brand}</button>
      </div>}
      <div className={m.line}><strong>访客访问</strong>
        <button type="button" onClick={() => setChange({ action: site.state === 'paused' ? 'resume' : 'pause', site })}>
          {site.state === 'paused' ? actions.resume : actions.pause}
        </button>
      </div>
    </> : <div className={m.line}>站点范围已变化，请重新读取。</div> : <>
      {selected && <>
        <div className={m.line}>
          <strong>企业主体</strong>
          <select aria-label="企业主体" value={selected.id} onChange={event => setOwner(event.target.value)}>
            {enterprises.map(row => <option key={row.id} value={row.id}>{enterpriseLabel(row)}</option>)}
          </select>
        </div>
        <div className={m.line}><strong>所属网站（{count}）</strong>
          <div className={m.buttons}>
            {!!count && viewSites && <button type="button" onClick={() => viewSites(selected.id)}>查看所属网站</button>}
            {session.platform.create && onCreate && <button type="button" onClick={() => onCreate(selected.id)}>为该企业建站</button>}
          </div>
        </div>
      </>}
      <div className={m.line}><span>已登记 {enterprises.length} 家企业</span>
        <button type="button" className={m.primary} onClick={() => setChange({ action: 'enterprise' })}>新增企业</button>
      </div>
    </>}
    {change && <div className={s.studio}><ChangeDialog {...props} change={change} enterprises={enterprises}
      onRefresh={() => { setChange(undefined); setData(undefined); setRetry(n => n + 1); props.onRefresh() }}
      close={() => setChange(undefined)} /></div>}
  </>
}

function ChangeDialog(props: Props & { change: Change; enterprises: Enterprise[]; close: () => void }) {
  const { change, enterprises, close, onRefresh } = props
  const { busy, run, denied } = useOperation(props)
  const [name, setName] = useState('')
  const [target, setTarget] = useState(change.action === 'brand' ? change.site.brandPack ?? '' : '')
  const [problem, setProblem] = useState('')
  const [retry, setRetry] = useState<BuilderRequest>()
  const [refresh, setRefresh] = useState(false)
  const [created, setCreated] = useState('')
  const site = change.action !== 'enterprise' ? change.site : undefined
  const current = enterprises.find(row => row.id === site?.enterpriseId)
  const allowed = site ? change.action === 'brand' ? (target || null) !== site.brandPack :
    change.action !== 'transfer' || enterprises.some(row => row.id === target && row.id !== site.enterpriseId)
    : validEnterpriseName(name)
  const done = retry || refresh || created ? onRefresh : close
  async function confirm() {
    if (busy || !allowed || refresh || created) return
    const command: BuilderRequest = retry ?? (site ? {
      method: 'POST', path: api + '/sites/' + site.id + '/lifecycle',
      body: { requestId: requestKey(), action: change.action, baseRevision: site.revision,
        ...(change.action === 'brand' ? { brandPack: target || null } : {}),
        ...(change.action === 'transfer' ? { enterpriseId: target } : {}) },
    } : { method: 'POST', path: api + '/enterprises', body: { requestId: requestKey(), name: name.trim() } })
    setProblem('')
    const reply = await run(command, false, 20000)
    if (!reply) return
    const { status, body } = reply
    if ((status === 200 || status === 201) && isObject(body)) {
      if (!site && numericId(body.enterpriseId)) { setRetry(undefined); setCreated(body.enterpriseId); return }
      if (site && body.siteId === site.id && isRevision(body.revision) && body.revision > site.revision &&
        body.enterpriseId === (change.action === 'transfer' ? target : site.enterpriseId) &&
        (change.action === 'pause' ? body.state === 'paused' : change.action === 'resume'
          ? body.state === 'active' || body.state === 'staging' : body.state === site.state)) {
        onRefresh()
        return
      }
    }
    if (status < 400 || status >= 500) {
      setRetry(command)
      setProblem('结果尚未确认，请用原请求重试。关闭后将重新读取列表。')
    } else {
      setRetry(undefined)
      setRefresh(status === 409)
      setProblem(issuesOf(body)?.[0]?.message ?? failure(reply))
    }
  }
  if (denied) return null
  return <Dialog title={actions[change.action]} close={done} busy={busy}>
    {created ? <Notice tone="success">已新增企业，企业编号 {created}。</Notice> :
      <fieldset className={s.stack} disabled={busy || !!retry || refresh}>
        {site ? <>
          <strong>{site.name} · 站点编号 {site.id} · v{site.revision}</strong>
          <small>{site.slug ? '/sites/' + site.slug : '尚未配置路径'} · {current ? enterpriseLabel(current) : '尚未归属企业'}</small>
          {change.action === 'brand' ? <>
            <label>本站可用的品牌原件
              <select value={target} onChange={e => setTarget(e.target.value)}>
                <option value="">不使用预置原件</option>
                {brandKeys.map(key => <option key={key} value={key}>{brandAssets[key].label} · {brandAssets[key].version}</option>)}
              </select>
            </label>
            <Notice>仅指定本站可以选用的母版。撤回或改换后，旧标志立即回落为本站简称。新标志在品牌与页眉页脚中选择并发布。</Notice>
          </> : change.action === 'transfer' ? <>
            <label>转交给
              <select value={target} onChange={e => setTarget(e.target.value)}>
                <option value="">选择接收企业</option>
                {enterprises.filter(row => row.id !== site.enterpriseId).map(row =>
                  <option key={row.id} value={row.id}>{enterpriseLabel(row)}</option>)}
              </select>
            </label>
            <Notice>保留站点编号与路径。转交后原域名和证书托管将失效，标志和备案需重新核对，请按企业编号核对同名企业。</Notice>
          </> : change.action === 'pause' ?
            <Notice tone="warning">暂停后访客无法打开网站。保留原路径、草稿和已发版本。</Notice> :
            <Notice>已发布的网站恢复原已发版本，未首发的网站回到筹备中。草稿不会公开。</Notice>}
        </> : <>
          <label>企业名称<input value={name} autoComplete="off" onChange={e => setName(e.target.value)} />
            <small>请输入 1 至 120 字。同名企业将分别建档。</small></label>
          {enterprises.some(row => row.name === name.trim()) &&
            <Notice tone="warning">已有同名企业，继续新增将分配独立编号，不会合并。</Notice>}
        </>}
      </fieldset>}
    {problem && <Notice tone="warning">{problem}</Notice>}
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={done}>{created || refresh || retry ? '刷新列表' : '取消'}</button>
      {!created && !refresh && <button type="button" disabled={busy || !allowed} onClick={() => void confirm()}
        className={change.action === 'pause' ? s.danger : s.primary}>
        {busy ? '正在处理…' : retry ? '用原请求重试' : '确认' + actions[change.action]}
      </button>}
    </div>
  </Dialog>
}
