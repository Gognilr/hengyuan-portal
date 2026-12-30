'use client'
import React from 'react'
import type {ComparisonTable} from '../../../lib/design/showcase'
import s from './studio.module.css'

export function ComparisonFields({value={columns:['',''],rows:[]},change}:{
  value?:ComparisonTable;change:(table:ComparisonTable)=>void
}) {
  const {columns,rows}=value
  function col(i:number,label:string|null) {
    const edit=(v:string[],text:string)=>label===null?v.filter((_,j)=>i!==j):Object.assign([...v],{[i]:text})
    change({columns:edit(columns,label||''),rows:rows.map(r=>({...r,values:edit(r.values,r.values[i]||'')}))})
  }
  return <fieldset><legend>对比表</legend>
    <small>按原始资料填写用途和数值，保留单位、比较符号和试验条件。这张表独立于单品规格。</small>
    {columns.map((c,i)=><div key={i} className={s.row}>
      <label>第 {i+1} 列<input value={c} maxLength={120} onChange={e=>col(i,e.target.value)}/></label>
      <button type="button" disabled={columns.length<=2} onClick={()=>col(i,null)}>移除列</button>
    </div>)}
    <button type="button" disabled={columns.length>=6} onClick={()=>col(columns.length,'')}>增加一列</button>
    {rows.map((r,i)=>{
      function edit(fields:Partial<typeof r>){change({columns,rows:rows.map((row,j)=>i===j?{...row,...fields}:row)})}
      return <details key={i}><summary>{i+1}　{r.name||'新指标'}</summary>
        {(['name','unit','method','condition'] as const).map((key,k)=><label key={key}>{['指标名称','单位','方法','条件'][k]}
          <input maxLength={120} value={r[key]} onChange={e=>edit({[key]:e.target.value})}/></label>)}
        {r.values.map((v,j)=><label key={j}>{columns[j]||'第 '+(j+1)+' 列'}
          <input maxLength={120} value={v} onChange={e=>edit({values:r.values.map((x,k)=>k===j?e.target.value:x)})}/></label>)}
        <button type="button" onClick={()=>change({columns,rows:rows.filter((_,j)=>i!==j)})}>移除指标</button>
      </details>
    })}
    <button type="button" disabled={rows.length>=50} onClick={()=>change({columns,rows:[...rows,
      {name:'',method:'',condition:'',unit:'',values:columns.map(()=>'')}]})}>增加指标</button>
  </fieldset>
}
