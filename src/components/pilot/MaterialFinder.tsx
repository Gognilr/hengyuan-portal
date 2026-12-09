'use client'
import React, {useState} from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { LocaleCode } from '../../lib/format'
import { applications, catalogueHref, materialFilter, materialHref, type Material } from './materials'
import s from './pilot.module.css'
export function MaterialFinder({site,products,lang,initialUse='',initialQuery=''}:{site:string;products:Material[];lang:LocaleCode;initialUse?:string;initialQuery?:string}) {
  const en=lang==='en', uses=applications(products)
  const [use,setUse]=useState(initialUse),[q,setQ]=useState(initialQuery)
  const update=(u:string,k:string)=>{setUse(u);setQ(k);window.history.replaceState(window.history.state,'',catalogueHref(site,lang,u,k)+'#material-finder')}
  const visible=materialFilter(products,use,q)
  return <section id="material-finder" className={s.light} lang={en?'en':'zh-CN'} aria-labelledby="material-finder-title">
    <div className={s.shell}><div className={s.eyebrow}>{en?'Materials / Catalogue':'碳材料 / 产品目录'}</div>
    <h1 id="material-finder-title">{en?'Find a material':'按用途选材'}</h1>
    <p className={s.lede}>{en?'Select the application you are specifying. Open a material to compare its grades side by side.':'选择所需用途，再进入材料档案并排核对牌号。'}</p>
    <div className={s.filters}><label>{en?'Application':'应用用途'}<select value={use} onChange={e=>update(e.target.value,q)}><option value="">{en?'All applications':'全部用途'}</option>{use&&!uses.includes(use)&&<option value={use}>{use}</option>}{uses.map(a=><option key={a}>{a}</option>)}</select></label>
    <label>{en?'Material or grade code':'材料名称或牌号'}<input type="search" value={q} onChange={e=>update(use,e.target.value)}/></label>
    <button type="button" onClick={()=>update('','')}>{en?'Clear filters':'清除筛选'}</button></div>
    <p role="status" className={s.kicker}>{en?'Matching materials: ':'符合条件的材料：'}{visible.length}</p>
    {visible.length===0?<p className={s.empty}>{en?'No matching materials. Clear a filter or change the search term.':'暂无符合条件的材料，请清除筛选或更换关键词。'}</p>:
    <ul className={s.results}>{visible.map(p=><li key={p.id}>
      <div><span className={s.kicker}>{p.seriesCode}</span><h2><a href={materialHref(site,p,lang,use,q)}>{p.name} <ArrowUpRight aria-hidden="true" size={22}/></a></h2><p>{p.subtitle||p.summary}</p></div>
      <dl className={s.mini}><div><dt>{en?'Applications':'应用'}</dt><dd>{applications([p]).join(' / ')||'—'}</dd></div><div><dt>{en?'Grades':'牌号'}</dt><dd>{p.grades?.map(g=>g.gradeCode).join(' / ')||'—'}</dd></div></dl>
    </li>)}</ul>}</div>
  </section>
}
