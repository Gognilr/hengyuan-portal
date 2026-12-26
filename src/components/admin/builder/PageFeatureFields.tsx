'use client'

import React from 'react'
import { featureKinds, isFeatureKind, type FeatureOption } from '../../../lib/builder/feature-contract'
import type { PageFields, PageSnapshot } from './contracts'
import s from './studio.module.css'

function Relations({ field, options, selected, disabled, onChange }: {
  field: 'relatedProducts' | 'relatedDocuments'
  options: FeatureOption[] | null
  selected?: number[]
  disabled: boolean
  onChange: (ids: number[]) => void
}) {
  const title = field === 'relatedProducts' ? '产品' : '资料'
  const names = new Map(options?.map(item => [item.id, item.label] as const))
  if (!options || !selected || selected.some(id => !names.has(id))) {
    return <small>当前无法编辑关联{title}，原有选择已保留。</small>
  }
  const chosen = new Set(selected)
  const available = options.filter(item => !chosen.has(item.id))
  return <div className={s.stack}>
    <label>关联{title}
      <select data-field={field} value="" disabled={disabled || !available.length} onChange={event => {
        const id = Number(event.target.value)
        if (!disabled && names.has(id) && !chosen.has(id)) onChange([...selected, id])
      }}>
        <option value="">{disabled ? '已关联 ' + selected.length + ' 项' :
          available.length ? '选择本站' + title : selected.length ? '已选完' : '暂无可选' + title}</option>
        {available.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </label>
    {selected.map(id => <div className={s.split} key={id}>
      <span className={s.grow}>{names.get(id)}</span>
      <button type="button" className={s.action} disabled={disabled} aria-label={'移除关联' + title + ' ' + names.get(id)}
        onClick={() => onChange(selected.filter(value => value !== id))}>移除关联</button>
    </div>)}
  </div>
}

export function PageFeatureFields({ fields, choices, disabled, onChange }: {
  fields: PageFields
  choices: PageSnapshot['featureChoices']
  disabled: boolean
  onChange: (patch: Partial<PageFields>) => void
}) {
  const { pageRole, featureKind, relatedProducts, relatedDocuments } = fields
  if (!choices || (pageRole !== 'standard' && pageRole !== 'feature')) return null
  if (choices.mode === 'managed') {
    if (featureKind === 'application') return <small>请在「应用与选型指南」维护应用专题、选型说明和适用产品。</small>
    return <small>{featureKind ? featureKinds[featureKind] + '专题' : '原页面'}的类型和关联已保留，此处只编辑页面内容。</small>
  }
  const locked = disabled || choices.mode === 'translation'
  const fixed = locked || choices.mode === 'links'
  return <>
    <label>页面类型
      <select data-field="pageRole" value={pageRole} disabled={fixed} onChange={event => {
        const role = event.target.value
        if (role === 'standard' || role === 'feature') onChange({ pageRole: role, featureKind: null })
      }}>
        <option value="standard">普通页面</option>
        <option value="feature">专题页面</option>
      </select>
    </label>
    {choices.mode === 'translation' && <small>页面类型和关联由中英文共用，请在中文草稿中修改。</small>}
    <details open={pageRole === 'feature'} className={s.group}>
      <summary>{pageRole === 'feature' ? '专题信息' : '关联产品与资料'}</summary>
      {pageRole === 'feature' && <label>专题类型
        <select data-field="featureKind" value={featureKind ?? ''} disabled={fixed} onChange={event => {
          const value = event.target.value
          if (!value) onChange({ featureKind: null })
          else if (isFeatureKind(value) && value !== 'journalIssue' && value !== 'application') onChange({ featureKind: value })
        }}>
          <option value="">未分类</option>
          {Object.entries(featureKinds).map(([key, label]) =>
            <option key={key} value={key} disabled={key === 'journalIssue' || key === 'application'}>
              {key === 'journalIssue' ? '期刊（需填写年份和期号）' : key === 'application' ? '应用（在应用与选型指南中创建）' : label}
            </option>)}
        </select>
      </label>}
      <Relations field="relatedProducts" options={choices.products} selected={relatedProducts}
        disabled={locked} onChange={ids => onChange({ relatedProducts: ids })} />
      <Relations field="relatedDocuments" options={choices.documents} selected={relatedDocuments}
        disabled={locked} onChange={ids => onChange({ relatedDocuments: ids })} />
      {!fixed && pageRole === 'feature' && <small>改为普通页面会清除专题类型，保留已选关联。</small>}
    </details>
  </>
}
