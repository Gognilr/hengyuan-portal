import React, { useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import {
  platformNames, type AccountInput, type ChannelAccount, type ChannelChange, type ChannelReview,
} from '../../../lib/builder/channels-contract'
import type { ChannelEditorProps } from './ChannelEditors'
import { ChannelDate, ChannelLocale } from './ChannelFields'
import { ChannelCode } from './ChannelCode'
import { language } from './contracts'
import { Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import c from './channels.module.css'

type Change = Exclude<ChannelChange,{ type:'links' }>

function blank(subject: string): AccountInput {
  return {
    platform:'wechat', customPlatform:'', name:'', locale:'zh', subject, purpose:'', basis:'', until:'',
    account:'', accountApproved:false, mediaId:null, mediaRevision:null, codeUntil:'', destination:'',
    originalChecked:false, displayChecked:false,
  }
}

const platform = (row: AccountInput) => row.customPlatform || platformNames[row.platform][0]
function status(row: ChannelAccount, view: ChannelReview) {
  if (row.subject !== view.subject) return '主体不符'
  if (Date.parse(row.until) <= Date.now()) return '账号授权已到期'
  if (!row.mediaId) return row.accountApproved ? '已核准公开账号' : '待核准'
  const image = view.images.find(item => item.id === row.mediaId && item.revision === row.mediaRevision)
  if (!image || image.brandBackground || Date.parse(row.codeUntil) <= Date.now() ||
    (image.expiresAt && Date.parse(image.expiresAt) <= Date.now())) {
    return row.accountApproved ? '原码无效 · 保留账号' : '原码无效'
  }
  return row.originalChecked && row.displayChecked ? '已核对原码及展示成品' : '码图待核对'
}

export function ChannelAccounts(props: ChannelEditorProps) {
  const { view, locked, onChange } = props
  const accounts = view.draft.accounts
  const [selected,select] = useState<string | null>(accounts[0]?.id ?? null)
  const [pending,setPending] = useState<Change>()
  const [removing,setRemoving] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const current = accounts.find(row => row.id === selected)
  const { id, positions:existing, ...saved } = current ?? { id:null, positions:[] as string[], ...blank(view.subject) }
  const data = pending?.type === 'account' ? pending.data : saved
  const chosen = pending?.positions ?? []
  const remaining = existing.filter(key => !chosen.includes(key))
  const label = (key: string) => view.positions.find(row => row.id === key)?.label ?? '已失效的位置 ' + key
  const allowed = removing ? existing : view.positions.map(row => row.id)
  const currentPositions = existing.filter(key => allowed.includes(key))
  const changedSubject = !!current && current.subject !== view.subject
  const cannotUpdate = locked || !view.subject || changedSubject

  function choose(key: string | null) {
    if (pending) return
    select(key)
    setRemoving(false)
    heading.current?.focus()
  }
  function update(next?: Change) {
    if (locked) return
    setPending(next)
    // Unconfirmed account text stays in this form, including during a retry.
    onChange(next?.type === 'account' && !next.data.accountApproved ?
      { ...next,data:{ ...next.data,account:'' } } : next ?? null)
  }
  function edit(patch: Partial<AccountInput>, positions = chosen) {
    if (cannotUpdate || removing) return
    const next = { ...data,...patch }
    if (!positions.length && JSON.stringify(next) === JSON.stringify(saved)) update()
    else update({ type:'account', id, positions, data:next })
  }
  function pick(positions: string[]) {
    if (removing && id) update(positions.length ? { type:'remove', id, positions } : undefined)
    else edit({ displayChecked:false },positions)
  }
  function cancel() {
    update()
    setRemoving(false)
  }

  return <div className={c.grid}>
    <section className={a.panel}>
      <header className={a.head}>
        <h2>本站官方账号 · {accounts.length}</h2>
        <button type="button" disabled={locked || !!pending || accounts.length >= 32} onClick={() => choose(null)}>
          <Plus size={16} />另建独立渠道
        </button>
      </header>
      <div className={a.body}>
        <div className={a.summary}>
          <strong>{view.subject || '所属主体待核实'}</strong>
          <small>按主体和平台核对，不能用个人客服码代替官方码。</small>
        </div>
        {accounts.length ? <div className={c.records} role="group" aria-label="账号及引用位置">
          {accounts.map(row => <button key={row.id} type="button" aria-pressed={current === row} disabled={!!pending}
            onClick={() => choose(row.id)}>
            <strong>{platform(row)} · {row.name}</strong>
            <small>{language(row.locale)} · {status(row,view)}</small>
            {row.mediaId && row.accountApproved && <small>已单独核准公开账号</small>}
            <small>{row.mediaId && '原码 #' + row.mediaId + ' · 版本 ' + row.mediaRevision + ' · '}
              {row.positions.length} 处　{row.positions.map(label).join('、')}</small>
          </button>)}
        </div> : <small>暂无账号。先核对官方主体和授权，再选择展示位置。</small>}
        {pending && <small>切换账号前，请先保存或放弃当前输入。</small>}
        {current && !removing && <button type="button" className={s.danger}
          disabled={locked || !!pending} onClick={() => setRemoving(true)}>按位置撤下</button>}
        {(pending || removing) && <button type="button" disabled={locked} onClick={cancel}>
          {removing ? '取消撤下' : '放弃本次输入'}
        </button>}
      </div>
    </section>
    <section className={a.panel}>
      <header className={a.head}><h2 tabIndex={-1} ref={heading}>
        {removing ? '撤下账号' : current ? '维护官方账号' : '新增官方账号'}
      </h2>{current && <small>{platform(current)} · {current.name}</small>}</header>
      {current && <div className={a.body}>
        <strong>{current.subject}</strong>
        <small>当前版本　{current.positions.map(label).join('、')}</small>
        {!view.permissions.edit && <>
          <small>用途　{current.purpose}</small>
          <small>授权依据　{current.basis}</small>
          {current.accountApproved && <small>已单独核准公开　{current.account}</small>}
        </>}
        {changedSubject && <Notice tone="warning">主体与本站不符。请撤下原记录，按当前主体另建渠道。</Notice>}
      </div>}
      <fieldset disabled={locked || (!removing && cannotUpdate)}>
        <div className={a.body + ' ' + c.divider}>
          <div className={s.split}>
            <h3>{removing ? '选择撤下位置' : '选择展示位置'} · 已选 {chosen.length} 处</h3>
            {!!currentPositions.length && <button type="button" disabled={currentPositions.length > 24}
              onClick={() => pick(currentPositions)}>{removing ? '选择全部引用' : '更新这个版本的所有引用'}</button>}
          </div>
          {!allowed.length && <small>暂无可用位置，请先在本站设置展示位置。</small>}
          <div className={c.positions}>
            {allowed.map(key => <label key={key} className={a.switch} data-picked={chosen.includes(key)}>
              <input type="checkbox" checked={chosen.includes(key)} disabled={chosen.length >= 24 && !chosen.includes(key)}
                onChange={e => pick(e.target.checked ? [...chosen,key] : chosen.filter(item => item !== key))} />
              <span>{label(key)}<small>{existing.includes(key) ? '当前引用' : '申请新增'}</small></span>
            </label>)}
          </div>
          {!chosen.length ? <small>请明确勾选本次位置。其他账号和站点保持不变。</small> : <>
            <strong>{removing ? '撤下' : '本次更新'}　{chosen.map(label).join('、')}</strong>
            {!!remaining.length && <small>保留当前版本　{remaining.map(label).join('、')}</small>}
            {removing && <Notice tone="warning">发布后，所选位置将同时撤下此账号的文字和码图。</Notice>}
          </>}
        </div>
        {!removing && <div className={a.fields + ' ' + c.divider}>
          <label>平台
            <select value={data.platform} disabled={!!current} onChange={e => edit({
              platform:e.target.value as AccountInput['platform'], customPlatform:'', accountApproved:false,
              originalChecked:false, displayChecked:false,
            })}>
              {Object.entries(platformNames).map(([key,[name]]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <ChannelLocale value={data.locale} bilingual={view.bilingual} change={locale => edit({ locale,displayChecked:false })} />
          {data.platform === 'other' && <label className={a.full}>平台名称
            <input maxLength={32} value={data.customPlatform} disabled={!!current}
              onChange={e => edit({ customPlatform:e.target.value,accountApproved:false,originalChecked:false,displayChecked:false })} />
          </label>}
          <label>官方账号名称<input maxLength={80} value={data.name} onChange={e =>
            edit({ name:e.target.value,accountApproved:false,originalChecked:false,displayChecked:false })} /></label>
          <ChannelDate label="账号授权失效时间（本地）" value={data.until}
            change={until => edit({ until,accountApproved:false,originalChecked:false,displayChecked:false })} />
          <label className={a.full}>用途<input maxLength={160} value={data.purpose} onChange={e =>
            edit({ purpose:e.target.value,originalChecked:false,displayChecked:false })} /></label>
          <label className={a.full}>授权依据<input maxLength={300} value={data.basis} onChange={e =>
            edit({ basis:e.target.value,accountApproved:false,originalChecked:false,displayChecked:false })} /></label>
          <label className={a.full}>可公开账号（仅展示码图时留空）
            <input maxLength={100} value={data.account} onChange={e =>
              edit({ account:e.target.value,accountApproved:false,originalChecked:false,displayChecked:false })} />
          </label>
          <label className={a.switch + ' ' + a.full}>
            <input type="checkbox" checked={data.accountApproved} disabled={!data.account.trim() || !data.basis.trim()}
              onChange={e => edit({ accountApproved:e.target.checked })} />
            已单独核准该账号可公开并供访客复制，码图到期后仍可在授权期内显示
          </label>
          {data.account && !data.accountApproved && <div className={a.full}><Notice tone="warning">
            未单独核准，账号文字不会送核。可清空此项，或核对授权后勾选确认。
          </Notice></div>}
        </div>}
      </fieldset>
      {!removing && <ChannelCode key={id ?? 'new'} {...props} data={data} locked={cannotUpdate}
        positions={chosen.map(label)} edit={edit} />}
    </section>
  </div>
}
