'use client'
import React, {useState, useEffect, type ReactNode} from 'react'
import { ArrowLeft, ArrowDownRight } from 'lucide-react'
import { InquirySection } from '../InquirySection'
import type { LocaleCode } from '../../lib/format'
import { catalogueHref, gradeChoices, gradeValue, type Material } from './materials'
import s from './pilot.module.css'

interface Props {industry?:ReactNode; controlledGrades?:string[]; backHref?:string; site:React.ComponentProps<typeof InquirySection>['site']; lang:LocaleCode; product:Material; document:ReactNode; approvedPrices?:ReactNode; initialUse?:string; applicationId?:string; initialQuery?:string; initialGrades?:string[]}
export function MaterialWorkbench({industry,controlledGrades,backHref,site,lang,product:p,document:doc,approvedPrices,initialUse='',applicationId='',initialQuery='',initialGrades=[]}:Props) {
  const en=lang==='en', grades=p.grades||[],rows=p.specMatrix||[]
  const [ready,setReady]=useState(false)
  useEffect(()=>setReady(true),[])
  const [legacyPicked,setPicked]=useState(()=>initialGrades.length?gradeChoices(p,initialGrades):gradeChoices(p,grades.map(g=>g.gradeCode)))
  // Never allow an independent client picker to diverge from the keyed
  // SSR comparison, the back link or the inquiry selection.
  const picked=controlledGrades ?? legacyPicked
  const legacyColumns=controlledGrades ? grades.map(g=>g.gradeCode).filter(code=>picked.includes(code)) : picked
  const [changed,setChanged]=useState(false)
  const [destination,anchor='material-finder']=(backHref ?? catalogueHref(site.slug,lang,initialUse,initialQuery)).split('#')
  const [base,query]=destination.split('?')
  const filters=new URLSearchParams(query)
  if(changed && !controlledGrades){
    filters.delete('grade')
    for(const code of picked) if(code.length<=128 && !/[\x00-\x1f\x7f]/.test(code)) filters.append('grade',code)
  }
  const back=base+(filters.size?'?'+filters.toString():'')+'#'+anchor
  const use=(p.applications||[]).find(a=>a.id===applicationId)
  const select=(i:number,code:string)=>{
    const next=gradeChoices(p,i===0?[code,picked[1]]:[picked[0],code])
    setPicked(next)
    setChanged(true)
    const u=new URL(window.location.href);u.searchParams.delete('grade');next.forEach(c=>u.searchParams.append('grade',c));window.history.replaceState(window.history.state,'',u)
  }
  const interest=[p.name,...picked].join(' · ')
  const selection=picked.length?{productId:String(p.id),gradeCodes:picked,...(use?.id?{applicationId:use.id}:{}),locale:lang}:undefined
  return <div lang={en?'en':'zh-CN'}>
    <article className={s.light}><div className={s.shell}>
      <a className={s.back} href={back}><ArrowLeft size={16} aria-hidden="true"/>{en?'Back to filtered materials':'返回当前选材结果'}</a>
      <div className={s.eyebrow}>{en?'Technical file':'技术档案'} / {p.seriesCode}</div>
      <h1>{p.name}</h1><p className={s.lede}>{p.summary}</p>
      {use&&<p className={s.context}>{en?'Selected application: ':'当前用途：'}{use.label}</p>}
      {industry}
      {controlledGrades && p.standardCode && <p>{en?'Standard: ':'执行标准：'}{p.standardCode}</p>}
      {(!controlledGrades || rows.length>0) && <>
      {controlledGrades ? <p role="status">{en?'Legacy rows use the original column order. Grade-code mapping is pending review.':'历史指标沿用原有列序，牌号编码映射待核实。'}</p> : <div className={s.workhead}><div><span className={s.kicker}>01 / {en?'Comparison':'参数核对'}</span><h2>{en?'Compare grades':'牌号对照'}</h2></div>{p.standardCode&&<p>{en?'Standard: ':'执行标准：'}{p.standardCode}</p>}</div>}
      {grades.length>0?<>{!controlledGrades && <div className={s.filters}>{[0,1].map((i)=><label key={i}><span id={'hy-grade-label-'+i}>{i===0?(en?'First grade':'第一牌号'):(en?'Compare with (optional)':'对照牌号（可不选）')}</span>
        <select aria-labelledby={'hy-grade-label-'+i} disabled={!ready || (i===1&&grades.length<2)} value={picked[i]||''} onChange={e=>select(i,e.target.value)}>{(i===1||!picked[i])&&<option value="">{en?'No grade selected':'未选择'}</option>}
        {grades.map(g=><option key={g.gradeCode} disabled={g.gradeCode===picked[1-i]}>{g.gradeCode}</option>)}</select></label>)}</div>}
      {picked.length>0&&rows.length>0?<table className={s.matrix}><caption>{en?'Published specifications; a dash means not supplied, not zero.':'已发布的规格参数；横线表示未提供，不代表零。'}</caption>
        <thead><tr><th scope="col">{en?'Parameter / unit':'指标 / 单位'}</th>{legacyColumns.map(code=><th scope="col" key={code}>{code}</th>)}</tr></thead>
        <tbody>{rows.map((r,i)=><tr key={i}><th scope="row">{r.indicator}{r.unit&&<small>{r.unit}</small>}{r.method&&<small>{r.method}</small>}</th>{legacyColumns.map(c=><td key={c}>{gradeValue(p,r,c)??'—'}</td>)}</tr>)}</tbody></table>:<p className={s.empty}>{en?'No comparable specifications are published for this selection.':'此选择暂无可对照的已发布规格。'}</p>}</>:<p className={s.empty}>{en?'No grades published.':'暂未发布牌号。'}</p>}
      </>}
      {doc && <div className={s.document}><div><span className={s.kicker}>02 / {en?'Controlled document':'受控资料'}</span><h2>{en?'Technical data sheet':'技术数据表（TDS）'}</h2></div><div>{doc}</div></div>}
      {approvedPrices}
      {p.packaging&&<details className={s.fold}><summary>{en?'Packaging and handling':'包装与储运'}</summary><p>{p.packaging}</p></details>}
      {site.enabledModules?.inquiries!==false&&<a className={s.action} href="#inquiry">{en?'Enquire about this selection':'带当前选择询价'} <ArrowDownRight size={16} aria-hidden="true"/></a>}
    </div></article>
    {site.enabledModules?.inquiries!==false&&<InquirySection site={site} lang={lang} defaultProductInterest={interest} selection={selection} sourcePage={'/sites/'+site.slug+'/products/'+p.slug}/>}
  </div>
}
