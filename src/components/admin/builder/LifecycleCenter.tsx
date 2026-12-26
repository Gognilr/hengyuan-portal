'use client'

import React, { useState } from 'react'
import { Building2, Plus, Search } from 'lucide-react'
import { brandAssets } from '../../../lib/design/brand-assets'
import { brandKeys } from '../../../lib/design/brand-contract'
import type { BuilderAccess, BuilderRequest, Enterprise, ManagedSite } from './contracts'
import { enterpriseLabel, validEnterpriseName } from './starter'
import { api, failure, isObject, isRevision, issuesOf, numericId, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useOperation } from './ui'
import s from './studio.module.css'
import q from './provision.module.css'

type Props = BuilderAccess & {
  addEnterprise?: boolean
  onBack: () => void
  onRefresh: () => void
  onCreate?: (enterpriseId?: string) => void
}
type Change = { action: 'enterprise' } | { action: 'pause' | 'resume' | 'transfer' | 'brand'; site: ManagedSite }
const actions = { enterprise: '新增企业', transfer: '转交归属', pause: '暂停访问', resume: '恢复站点', brand: '指定品牌原件' }
const states = { active: '已开放', staging: '筹备中', paused: '已暂停' }
const pageSize = 12

// Platform operations use only the lifecycle projection. These rows convey
// neither permission to open a draft nor membership of the public directory.
export function LifecycleCenter(props: Props) {
  const { session, onCreate, onBack } = props
  const [search, setSearch] = useState('')
  const [enterprise, setEnterprise] = useState('')
  const [state, setState] = useState('')
  const [page, setPage] = useState(1)
  const [change, setChange] = useState<Change | undefined>(props.addEnterprise ? { action: 'enterprise' } : undefined)
  if (!session.platform?.lifecycle || !session.management) return <NoAccess />
  const { enterprises, managedSites } = session.management
  const labels = new Map(enterprises.map(row => [row.id, enterpriseLabel(row)]))
  const owner = (site: ManagedSite) => site.enterpriseId ? labels.get(site.enterpriseId) : '尚未归属企业'
  const query = search.trim().toLowerCase()
  const results = managedSites.filter(site => (!enterprise || enterprise === site.enterpriseId) &&
    (!state || state === site.state) && [site.name, '/sites/' + site.slug, site.id, owner(site)].join(' ').toLowerCase().includes(query))
  const total = Math.max(1, Math.ceil(results.length / pageSize))
  return <section className={s.studio + ' ' + q.shell} aria-label="企业与站点管理">
    <div className={s.content}>
      <div className={s.split}>
        <div><button type="button" className={s.action} onClick={onBack}>返回工作台</button><h1>企业与站点管理</h1></div>
        <div className={s.row}>
          <button type="button" onClick={() => setChange({ action: 'enterprise' })}><Building2 size={16} />新增企业</button>
          {session.platform.create && onCreate && <button type="button" className={s.primary}
            onClick={() => onCreate(enterprise || undefined)}><Plus size={16} />新建网站</button>}
        </div>
      </div>
      <section className={q.list}>
        <div className={s.split + ' ' + q.listHead}>
          <h2>管理列表</h2><small>{enterprises.length} 家企业　·　{managedSites.length} 个网站</small>
        </div>
        <div className={s.row + ' ' + q.filters} role="search" aria-label="筛选企业与站点">
          <label className={s.search}><Search size={17} />
            <input aria-label="搜索网站、企业或路径" placeholder="搜索网站、企业或路径" type="search"
              value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} />
          </label>
          <select aria-label="所属企业" value={enterprise} onChange={e => { setEnterprise(e.target.value); setPage(1) }}>
            <option value="">全部企业</option>
            {enterprises.map(row => <option key={row.id} value={row.id}>{enterpriseLabel(row)}</option>)}
          </select>
          <select aria-label="访问状态" value={state} onChange={e => { setState(e.target.value); setPage(1) }}>
            <option value="">所有访问状态</option>
            {Object.entries(states).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          </select>
        </div>
        <div className={q.columns} aria-hidden="true"><span>网站与企业</span><span>公开访问</span><span>版本</span><span>操作</span></div>
        {results.slice((page - 1) * pageSize, page * pageSize).map(site => <article className={q.site} key={site.id}>
          <div><h3>{site.name}</h3><small>{owner(site)}</small><small>站点编号 {site.id} · {site.slug ? '/sites/' + site.slug : '尚未配置路径'}</small></div>
          <div className={q.state} data-state={site.state}>{states[site.state]}</div>
          <span>v{site.revision}</span>
          <div className={s.row}>
            {site.brandPack !== undefined && <button type="button" onClick={() => setChange({ action:'brand', site })}>
              {site.brandPack ? brandAssets[site.brandPack].label + ' · 原件' : actions.brand}
            </button>}
            <button type="button" disabled={!enterprises.some(row => row.id !== site.enterpriseId)}
              onClick={() => setChange({ action: 'transfer', site })}>转交归属</button>
            <button type="button" onClick={() => setChange({ action: site.state === 'paused' ? 'resume' : 'pause', site })}>
              {site.state === 'paused' ? actions.resume : actions.pause}
            </button>
          </div>
        </article>)}
        {!results.length && <div className={s.empty}>{enterprise && !search && !state ?
          labels.get(enterprise) + ' 还没有网站。' : managedSites.length ? '没有符合筛选条件的网站。' : '尚未建立网站。'}</div>}
        <div className={s.split + ' ' + q.foot}>
          <small role="status">共 {results.length} 个网站 · 第 {page} / {total} 页</small>
          <div className={s.row}><button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</button>
            <button type="button" disabled={page >= total} onClick={() => setPage(page + 1)}>下一页</button></div>
        </div>
      </section>
      <small>同名企业按企业编号区分。企业归属不会自动共享人员、素材、草稿或来件。公开目录单独管理。</small>
      {change && <ChangeDialog {...props} change={change} enterprises={enterprises} close={() => setChange(undefined)} />}
    </div>
  </section>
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
            <Notice>保留站点编号与路径。转交后原标志和备案需重新核对，请按企业编号核对同名企业。</Notice>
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
