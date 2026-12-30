'use client'
import React,{useState} from 'react'
import type {ComparisonTable} from '../../../lib/design/showcase'

export function Comparison({table,title,en}:{table:ComparisonTable;title:string;en:boolean}){
  const [diff,filter]=useState(false)
  const [flipped,reverse]=useState(false)
  const order=table.columns.map((_,i)=>i)
  if(flipped)order.reverse()
  const rows=table.rows.filter(r=>!diff||new Set(r.values).size>1)
  const method=en?'Test method':'检测方法'
  function download(){
    const fields=[[en?'Property':'指标',en?'Unit':'单位',...order.map(i=>table.columns[i]),method,en?'Condition':'条件'],
      ...rows.map(r=>[r.name,r.unit,...order.map(i=>r.values[i]),r.method,r.condition])]
    const quote=(v:string)=>'"'+(/^\s*[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"'
    const url=URL.createObjectURL(new Blob(['\uFEFF',fields.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
    const link=document.createElement('a')
    link.href=url;link.download=title+'.csv';link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1500)
  }
  return <>
    <div className="ed-mtools">
      <label><input type="checkbox" checked={diff} onChange={()=>filter(!diff)}/>{en?'Differences only':'只看差异'}</label>
      <button type="button" onClick={()=>reverse(!flipped)}>{en?'Reverse columns':'交换列序'} ⇄</button>
      <button type="button" disabled={!rows.length} onClick={download}>{en?'Export':'导出当前表格'} ↓</button>
    </div>
    <div className="ed-scroll"><table className="ed-matrix" aria-label={title}>
      <thead><tr><th scope="col">{en?'Property':'检测指标'}</th>{order.map(i=><th scope="col" key={i}>{table.columns[i]}</th>)}<th scope="col">{method}</th></tr></thead>
      <tbody>{rows.map((r,i)=><tr key={i}><th scope="row">{r.name} <small>{r.unit}</small>
        <span className="ed-method">{r.method}</span>{r.condition&&<small>{r.condition}</small>}</th>
        {order.map(j=><td key={j}>{r.values[j]||'—'}</td>)}<td>{r.method}</td></tr>)}</tbody>
    </table></div>
    {!rows.length&&<p role="status">{en?'No matching rows':'没有符合条件的指标'}</p>}
  </>
}
