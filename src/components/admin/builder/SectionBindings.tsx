import React from 'react'
import type { CatalogueDisplay } from './catalogue-source'
import { fileCategories } from '../../../lib/trust/document-policy'
import type { DocumentCategory, Specification } from '../../../lib/design/portable-sections'

export function SpecificationFields({ catalogue, value, apply }: {
  catalogue?: CatalogueDisplay | null; value?: Specification; apply: (next: Specification) => void
}) {
  const choices = catalogue?.rows.flatMap(product => (product.technical ?? []).flatMap(sheet =>
    sheet.columns.length >= 2 ? [{product, sheet}] : [])) ?? []
  const index = choices.findIndex(({product, sheet}) => String(product.id) === value?.productId && sheet.id === value.sheetId)
  const selected = choices[index]
  const columns = selected?.sheet.columns ?? []
  return <fieldset>
    <legend>核准指标表</legend>
    <label>本站产品与指标表
      <select value={index < 0 ? '' : index} onChange={e=>{
        const {product, sheet} = choices[Number(e.target.value)]
        apply({productId:String(product.id),sheetId:sheet.id,columnIds:sheet.columns.slice(0,2).map(c=>c.id)})
      }}>
        <option disabled value="">{value ? '原表不可用，请重新选择' : '选择已发布的指标表'}</option>
        {choices.map(({product,sheet},i)=><option key={i} value={i}>{product.name} · {sheet.title} · {sheet.version}</option>)}
      </select>
    </label>
    {!choices.length && <small>请先在本站发布含至少两列的技术指标表，或核对读取权限。</small>}
    {selected && value && <>
      <small>选择 2 至 4 列。按勾选顺序展示前 6 项，空值保留为破折号。</small>
      {columns.map(column=>{
        const position = value.columnIds.indexOf(column.id)
        return <label key={column.id}>
          <input type="checkbox" checked={position>=0}
            disabled={position<0 ? value.columnIds.length===4 : value.columnIds.length<=2}
            onChange={e=>apply({...value,columnIds:e.target.checked ? [...value.columnIds,column.id] :
              value.columnIds.filter(id=>id!==column.id)})}/>
          {position>=0 && <span>{position+1} · </span>}{column.label}
        </label>
      })}
      <button type="button" onClick={()=>apply({...value,columnIds:[...value.columnIds].reverse()})}>反转列顺序</button>
      {value.columnIds.some(id=>!columns.some(c=>c.id===id)) &&
        <button type="button" onClick={()=>apply({...value,columnIds:columns.slice(0,2).map(c=>c.id)})}>重新选取当前表前两列</button>}
    </>}
  </fieldset>
}

export function DocumentFields({value,apply}:{value:DocumentCategory[];apply:(next:DocumentCategory[])=>void}) {
  return <fieldset>
    <legend>资料分类入口</legend>
    {(Object.keys(fileCategories) as DocumentCategory[]).map(key=><label key={key}>
      <input type="checkbox" checked={value.includes(key)} disabled={value.includes(key) && value.length===1}
        onChange={e=>apply(e.target.checked ? [...value,key] : value.filter(c=>c!==key))}/>
      {fileCategories[key]}
    </label>)}
    <small>检索本站资料中心已核准公开的资料，至少保留一个分类入口。</small>
  </fieldset>
}
