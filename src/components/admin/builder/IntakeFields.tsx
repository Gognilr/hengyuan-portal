'use client'

import React from 'react'
import { allowedOptionalFields, type ContactEntry, type IntakePosition, type IntakeRoute } from '../../../lib/intake/contract'
import { modeLabels, optionalLabel } from './intake-view'
import { Notice } from './ui'
import a from './management.module.css'
import s from './studio.module.css'

export function ContactFields({ row, configure, change }: {
  row: ContactEntry; configure: boolean; change: (next: ContactEntry) => void
}) {
  const fields = [
    ['department','部门名称',100,'text'], ['purpose','业务分工',160,'text'],
    ['phone','公开电话',40,'tel'], ['fax','传真',40,'tel'], ['email','公开邮箱',254,'email'],
    ['hours','服务时间',120,'text'], ['address','联系地址',240,'text'], ['external','外部渠道',1024,'url'],
  ] as const
  return <>
    {fields.map(([key, label, maxLength, type]) => <label key={key}>{label}
      <input type={type} value={row[key] ?? ''} maxLength={maxLength} autoComplete="off"
        onChange={event => change({ ...row, [key]: event.target.value, verified: false })} />
      {key === 'external' && <small>仅填写已核准、无查询参数的 HTTPS 地址。</small>}
    </label>)}
    {configure ? <label className={a.switch}><input type="checkbox" checked={row.verified}
      onChange={event => change({ ...row, verified: event.target.checked })} />已核对并同意公开本条联系方式</label>
      : <small>保存修改后需由渠道管理员或本站设置负责人核准公开。</small>}
    <small>修改后须重新核对。未核准时收起本条操作，不会借用其他站点的号码或邮箱。</small>
  </>
}

export function RouteFields({ row, position, selfService, enabled, change }: {
  row: IntakeRoute; position?: IntakePosition; selfService: boolean; enabled: boolean
  change: (next: IntakeRoute) => void
}) {
  const update = (patch: Partial<IntakeRoute>) => change({
    ...row, approved: false, ...(position?.kind === 'form' && { optional: [] }), ...patch,
  })
  const selected = position?.recipients.find(person => person.id === row.recipientId)
  const optional = position ? allowedOptionalFields(position.kind) : []
  const acceptsFile = optional.includes('attachment') && row.optional.includes('attachment')
  const open = row.mode === 'open'
  return <>
    {!position && <Notice tone="warning">原位置已不可用。可移除规则或暂停受理，原有来件仍按原授权办理。</Notice>}
    {position?.stale && <Notice tone="warning">表单或收件条件有更新。请核对当前版本，重新确认后才能开放受理。</Notice>}
    <label>受理方式
      <select value={row.mode} onChange={event => {
        const mode = event.target.value
        if (mode === 'open' || mode === 'info' || mode === 'paused') {
          update({ mode, ...(mode !== 'paused' && { paused: '', alternative: '' }) })
        }
      }}>
        {(['info','open','paused'] as const).map(mode => <option key={mode} value={mode}
          disabled={mode === 'open' && (!enabled || !position || !position.recipients.length)}>{modeLabels[mode]}</option>)}
      </select>
    </label>
    <label>收件用途<input maxLength={160} value={row.purpose} onChange={event => update({ purpose: event.target.value })} /></label>
    {row.mode === 'paused' && <>
      <label>停收原因<textarea rows={3} maxLength={240} value={row.paused}
        onChange={event => update({ paused: event.target.value })} /></label>
      <label>已核准的替代方式<textarea rows={3} maxLength={300} value={row.alternative}
        onChange={event => update({ alternative: event.target.value })} /></label>
    </>}
    {position && !position.recipients.length && <Notice tone="warning">本站暂无获此类来件授权的经办人，不能开收。</Notice>}
    {open && <>
      <label>指定收件人
        <select value={row.recipientId ?? ''} onChange={event =>
          update({ recipientId: event.target.value ? Number(event.target.value) : null })}>
          <option value="">请选择经办人</option>
          {!selected && row.recipientId !== null && <option disabled value={row.recipientId}>原收件人已不可用</option>}
          {position?.recipients.map(person =>
            <option key={person.id} value={person.id}>{person.name} · #{person.id}</option>)}
        </select>
        <small>通知失败后留在本站重试，不转投默认邮箱。</small>
      </label>
      <div className={a.summary}><strong>收集字段</strong>{position?.fields.join('、') || '待核对'}
        <small>{acceptsFile ? '附件仅限获授权的经办人下载。' : '此入口不接收附件。'}</small></div>
      {position && optional.length > 0 && <fieldset><legend>额外选填项</legend>
        {optional.map(key => <label className={a.switch} key={key}>
          <input type="checkbox" checked={row.optional.includes(key)} onChange={event => update({
            optional: event.target.checked ? [...row.optional, key] : row.optional.filter(value => value !== key),
          })} />{key === 'attachment' ? '允许上传' + optionalLabel(position.kind, key) + '（仅 1 份 PDF，最大 2 MiB）' :
            optionalLabel(position.kind, key)}
        </label>)}
      </fieldset>}
      <label>必填理由<textarea maxLength={500} rows={3} value={row.reason}
        onChange={event => update({ reason: event.target.value })} /></label>
      <label>隐私告知<textarea maxLength={2000} rows={5} value={row.notice}
        onChange={event => update({ notice: event.target.value })} /></label>
      <label>告知版本<input maxLength={64} value={row.noticeVersion}
        onChange={event => update({ noticeVersion: event.target.value })} /></label>
      <label>保留天数<input type="number" min={1} max={3650} step={1} inputMode="numeric"
        value={row.retentionDays || ''} onChange={event => update({ retentionDays: Number(event.target.value) })} />
        <small>限 1 至 3650 天，到期后按本站规则清理。</small>
      </label>
      <label className={a.switch}><input type="checkbox" disabled={!selfService && !row.query} checked={row.query}
        onChange={event => update({ query: event.target.checked })} />允许凭回执查询公开进度</label>
      {!selfService && <small>须先启用本站自助服务。</small>}
      {position?.kind === 'supplier' && row.query && <small>仅显示固定的进度提示，审核备注不公开。</small>}
      <label className={s.check}><input type="checkbox" checked={row.approved}
        disabled={!enabled || !selected} onChange={event => update({ approved: event.target.checked })} />
        已核准以上收件人、字段、告知和保留规则</label>
    </>}
  </>
}
