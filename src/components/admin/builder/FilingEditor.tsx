'use client'

import React, { useState } from 'react'
import { emptyFiling, filingChoices, filingStates, miitQuery,
  type Filing, type FilingContext } from '../../../lib/builder/filing-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { ImageLibrary } from './ImageLibrary'
import { Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type Props = BuilderAccess & {
  site: SiteContext
  value: Filing
  saved: Filing
  context: FilingContext
  candidate?: boolean
  locked: boolean
  change: (value: Filing) => void
}

export function FilingEditor({ site, session, request, value, saved, context, locked, change, candidate }: Props) {
  const [picking,setPicking] = useState(false)
  const [selected,setSelected] = useState<FilingContext['icon']>()
  const binding = { organizer:context.organizer, domain:context.domain }
  const icon = [selected,context.icon].find(item => item && String(item.id) === value.iconId &&
    item.revision === value.iconRevision)
  const withdrawing = value.state === 'withdrawn' && saved.state !== 'withdrawn'
  const different = !!value.organizer && (value.organizer !== binding.organizer || value.domain !== binding.domain)
  const editing = !locked && !withdrawing && !different
  const confirming = value.state === 'reviewed' && !value.reviewedAt
  const savedReview = !!value.reviewedAt && value.state === 'reviewed'
  const edit = (next: Partial<Filing>) => change({ ...value,...binding,state:'draft',reviewedAt:'',...next })
  const options = Object.entries(filingChoices).map(([key,title]) => <option key={key} value={key}>{title}</option>)
  return <>
    <div className={a.body}>
      <h3>核对备案资料</h3>
      <p>当前主办者　{context.organizer || '待核实'}<br />适用域名　{context.domain || '未绑定'}</p>
      {candidate ? <small>按拟接入域名重新核对主办者、编号、适用性和查询去向。复核后仍需另行切换主域名。</small> : <>
        <small>以主办单位登记结果为准。域名申请不会变更当前绑定。未绑域名时可先建稿，正式开通前另行复核。</small>
        <p>已保存　{filingStates[saved.state]}{saved.reviewedAt &&
          ' · ' + new Date(saved.reviewedAt).toLocaleString('zh-CN')}</p>
      </>}
      {!!context.reasons.length && <Notice tone="warning">{context.reasons.join(' ')}</Notice>}
      {different && <>
        <p>原记录　{value.organizer} · {value.domain || '未绑定'}</p>
        <button type="button" disabled={locked} onClick={() => change({ ...emptyFiling,...binding })}>按当前资料重新填写</button>
      </>}
      {withdrawing && <Notice tone="warning">保存撤回草稿后仍需发布。发布后两项备案将一起停止展示。</Notice>}
    </div>
    <fieldset className={a.filing} disabled={!editing}>
      <div className={a.fields}>
        <label className={a.full}>ICP备案适用性
          <select value={value.icp} onChange={event => {
            const icp = event.target.value as Filing['icp']
            edit({ icp,icpNumber:'',icpHref:icp === 'required' ? miitQuery : '' })
          }}>{options}</select>
        </label>
        {value.icp === 'required' && <>
          <label>ICP备案号原文<input value={value.icpNumber} maxLength={80}
            onChange={event => edit({ icpNumber:event.target.value })} /></label>
          <label>工信部查询地址<input type="url" value={value.icpHref} maxLength={240}
            onChange={event => edit({ icpHref:event.target.value })} /></label>
        </>}
        <label className={a.full}>公安备案适用性
          <select value={value.police} onChange={event => {
            const police = event.target.value as Filing['police']
            edit({ police,policeNumber:'',policeHref:'',iconId:'',iconRevision:null })
          }}>{options}</select>
        </label>
        {value.police === 'required' && <>
          <label>公安备案号原文<input value={value.policeNumber} maxLength={80}
            onChange={event => edit({ policeNumber:event.target.value })} /></label>
          <label>公安核准查询地址<input type="url" value={value.policeHref} maxLength={240}
            onChange={event => edit({ policeHref:event.target.value })} /></label>
          <div className={a.full}>
            <div className={s.row}>
              <label>公安图标素材编号<input inputMode="numeric" value={value.iconId} maxLength={16}
                onChange={event => edit({ iconId:event.target.value,iconRevision:null })} /></label>
              {site.permissions.edit && <button type="button" onClick={() => setPicking(true)}>从本站素材选择</button>}
              {icon && <><img width={32} height={32} src={icon.src} alt="公安备案图标" />
                <span>{icon.label} · 版本 {icon.revision}</span></>}
            </div>
            <small>只使用主办单位取得的官方图标。{candidate ? '请从本站素材选择核准图标。' :
              '按编号填写时请先保存草稿，再核对本站授权原图。'}核准查询地址须包含相同的公安备案号。</small>
          </div>
        </>}
        <label className={a.full}>核对依据
          <input value={value.basis} maxLength={500} onChange={event => edit({ basis:event.target.value })} />
          <small>记录核准来源、登记结果或不适用的依据。仅本站管理人员可见，请勿粘贴脚本、证件或登录信息。</small>
        </label>
        {savedReview ? <div className={a.full}><button type="button" onClick={() => edit({})}>重新核对备案</button></div> :
          <label className={a.switch + ' ' + a.full}>
            <input type="checkbox" checked={confirming}
              disabled={value.icp === 'unknown' || value.police === 'unknown' || !value.basis.trim() ||
                value.police === 'required' && !icon}
              onChange={event => edit({ state:event.target.checked ? 'reviewed' : 'draft' })} />
            已按主办者和{candidate ? '拟接入' : '绑定'}域名核实适用性、编号原文、官方去向及适用图标
          </label>}
      </div>
    </fieldset>
    {!candidate && saved.organizer && saved.state !== 'withdrawn' && !withdrawing && <div className={a.body}>
      <div className={s.row}><button type="button" disabled={locked}
        onClick={() => change({ ...emptyFiling,...binding,state:'withdrawn' })}>撤回备案</button>
        <small>在下一次发布时停止展示两项备案，不影响版权。</small>
      </div>
    </div>}
    {picking && editing && <ImageLibrary {...{ site, session, request }} locale="zh" pageTitle="备案与版权"
      position="default" positionLabel="页脚公安备案图标" current={Number(value.iconId) || null}
      basis={saved.reviewedAt} shared figure={false} close={() => setPicking(false)}
      apply={image => {
        setSelected({ id:image.id,revision:image.revision,label:image.label,src:image.src })
        edit({ iconId:String(image.id),iconRevision:image.revision })
        setPicking(false)
      }} />}
  </>
}
