'use client'

import React, { useMemo, useState } from 'react'
import type { ReleaseField, ReleaseScope } from '../../../lib/builder/publication-contract'
import { language, themeNames } from './contracts'
import { fieldName } from './release-view'
import { targetKey } from './transport'
import s from './release-fields.module.css'

const size = 24
const edition = (locale:ReleaseField['locale']) => locale === 'shared' ? '共用' : language(locale)
function readable(field:ReleaseField,value:string) {
  if (field.path.endsWith('/theme') && Object.hasOwn(themeNames,value)) return themeNames[value as keyof typeof themeNames]
  if (field.path.endsWith('/colorMode') && value === 'inherit') return '沿用主题配色'
  if (field.path.includes('/motion/') && value === 'inherit') return '沿用上级设置'
  return value
}

// Filter only the display copy. Confirmation and returns always use the complete server check.
export function ReleaseFields({fields,scope,name,path,recorded=false}:{
  fields:ReleaseField[]; scope?:ReleaseScope; name:(field:ReleaseField)=>string; path?:string; recorded?:boolean
}) {
  const [target,setTarget] = useState('')
  const [locale,setLocale] = useState('')
  const [query,setQuery] = useState('')
  const [page,setPage] = useState(0)
  const [technical,setTechnical] = useState(false)
  const {objects,languages} = useMemo(() => {
    const objects = new Map<string,{field:ReleaseField;count:number}>()
    const languages = new Map<ReleaseField['locale'],number>()
    for (const field of fields) {
      const key = targetKey(field)
      const group = objects.get(key)
      if (group) group.count++
      else objects.set(key,{field,count:1})
      languages.set(field.locale,(languages.get(field.locale) ?? 0) + 1)
    }
    return {objects,languages}
  },[fields])
  const term = query.trim().toLowerCase()
  const matches = fields.filter(field => (!target || target === targetKey(field)) &&
    (!locale || locale === field.locale) && (!term || [fieldName(field),field.path,field.before,field.after,
      readable(field,field.before),readable(field,field.after),name(field)].some(text => text.toLowerCase().includes(term))))
  const total = Math.ceil(matches.length / size)
  const current = Math.max(0,Math.min(page,total-1))
  const start = current * size
  const large = fields.length > size
  const filtered = !!(target || locale || query)
  const returned = path && fields.find(field => field.path === path)
  return <div className={s.fields}>
    {large && <strong>{scope === 'first' ? '首次发布' : '本次变更'} · {objects.size} 个对象 · {fields.length} 处差异</strong>}
    {returned && <p>退回修改 · {name(returned)} · {fieldName(returned)}　{returned.before || '未填写'} → {returned.after || '清空'}</p>}
    <div className={s.tools}>
      {large && <>
        <label>范围<select value={target} onChange={e => { setTarget(e.target.value); setPage(0) }}>
          <option value="">全部页面与站点设置</option>
          {[...objects].map(([key,{field,count}]) => <option key={key} value={key}>{name(field)} · {count} 处</option>)}
        </select></label>
        <label>语言<select value={locale} onChange={e => { setLocale(e.target.value); setPage(0) }}>
          <option value="">全部语言</option>
          {[...languages].map(([key,count]) => <option key={key} value={key}>{edition(key)} · {count} 处</option>)}
        </select></label>
        <label>查找差异<input type="search" value={query} placeholder="字段、内容或路径"
          onChange={e => { setQuery(e.target.value); setPage(0) }}/></label>
        {filtered && <button type="button" onClick={() => {
          setTarget(''); setLocale(''); setQuery(''); setPage(0)
        }}>清除筛选</button>}
      </>}
      <label><input type="checkbox" checked={technical} onChange={e => setTechnical(e.target.checked)}/>显示路径和原值</label>
    </div>
    {large && <div className={s.pages}>
      <span role="status">{matches.length ? '第 ' + (start+1) + '–' + Math.min(start+size,matches.length) + ' 处，共 ' +
        matches.length + ' 处' : '没有匹配的差异'}{filtered && !recorded && ' · 筛选不改变发布范围'}</span>
      {total > 1 && <>
        <button type="button" disabled={!current} onClick={() => setPage(current-1)}>上一页</button>
        <button type="button" disabled={current+1 >= total} onClick={() => setPage(current+1)}>下一页</button>
      </>}
    </div>}
    {matches.length > 0 && <div role="table" aria-label="逐字段对比">
      <div className={s.row} role="row">
        <b role="columnheader">字段</b><b role="columnheader">{recorded ? '变更前' : '当前公开'}</b>
        <b role="columnheader">{recorded ? '变更后' : '本次草稿'}</b>
      </div>
      {matches.slice(start,start+size).map((field,index) => <div key={field.path + index} className={s.row} role="row">
        <div role="rowheader"><small>{name(field)}</small>{fieldName(field)}{technical && <code>{field.path}</code>}</div>
        <span role="cell">{(technical ? field.before : readable(field,field.before)) || '未填写'}</span>
        <strong role="cell">{(technical ? field.after : readable(field,field.after)) || '清空'}</strong>
      </div>)}
    </div>}
  </div>
}
