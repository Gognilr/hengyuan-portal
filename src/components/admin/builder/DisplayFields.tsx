'use client'
import {ComparisonFields} from './ComparisonFields'
import React from 'react'
import { editorial, displays, hasItems, usesContacts, destinations, type Display, type Showcase, type DisplayChoices } from '../../../lib/design/showcase'
import type { EditableBlock } from './contracts'
import s from './studio.module.css'

type Props={
  part?:'layout'|'content'|'all'
  block:EditableBlock
  layout:EditableBlock[]
  choices?:DisplayChoices
  modules:readonly string[]
  patch:(patch:Partial<EditableBlock>,group?:string)=>void
}
type Option={key:string;label:string}
function References({title,available,selected=[],apply}:{title:string;available:Option[];selected?:string[];apply:(keys:string[])=>void}) {
  function move(i:number,d:number) {
    const copy=[...selected]
    copy.splice(i+d,0,...copy.splice(i,1))
    apply(copy)
  }
  return <fieldset><legend>{title}</legend>
    {selected.map((key,i)=><div key={key}>
      <span>{available.find(x=>x.key===key)?.label ?? '引用已不可用'}</span>
      <div className={s.row}>
        <button type="button" disabled={!i} onClick={()=>move(i,-1)}>上移</button>
        <button type="button" disabled={i+1===selected.length} onClick={()=>move(i,1)}>下移</button>
        <button type="button" onClick={()=>apply(selected.filter(k=>k!==key))}>移除</button>
      </div></div>)}
    <select aria-label={'添加'+title} disabled={selected.length>=8} value=""
      onChange={e=>e.target.value && apply([...selected,e.target.value])}>
      <option value="">{available.length?'选择要引用的内容':'暂无可引用的内容'}</option>
      {available.filter(x=>!selected.includes(x.key)).map(x=><option key={x.key} value={x.key}>{x.label}</option>)}
    </select>
  </fieldset>
}
export function DisplayFields({block,layout,choices,modules,patch,part='all'}:Props) {
  const view=block.showcase
  const parents=layout.filter(b=>b.blockKey!==block.blockKey && hasItems(b.showcase?.kind))
  function set(next:Partial<Showcase>,name?:string) {
    if (!view) return
    patch({showcase:{...view,...next}},name && 'showcase/'+name)
  }
  return <>
    {part !== 'content' && <>
    <label>展示方式<select data-field="showcase" value={view?.kind ?? ''}
      onChange={e=>{
        const kind=e.target.value as Display
        patch({showcase:kind ? {kind,...(kind==='item' && {parent:parents[0]?.blockKey})} : null})
      }}>
      <option value="">普通图文</option>
      {(Object.keys(displays) as Display[]).map(k=><option key={k} value={k}
        disabled={k==='samples'&&!modules.includes('products') || k==='item'&&!parents.length}>{displays[k]}</option>)}
    </select></label>
    {view && hasItems(view.kind) && <label>默认显示第几项<input type="number" min={1} max={24} value={view.initial ?? ''}
      onChange={e=>set({initial:Number(e.target.value)||undefined})}/></label>}
    {view?.kind==='cover' && <label>标题在第几个字后换行<input type="number" min={1} max={119}
      value={view.splitAt ?? ''} onChange={e=>set({splitAt:Number(e.target.value)||undefined})}/></label>}
    </>}
    {part !== 'layout' && view && <>
      {editorial(view.kind)&&<label>原文与资料来源<select value={view.citation??''} onChange={e=>set({citation:e.target.value||undefined})}>
        <option value="">不显示原文入口</option>
        {view.citation&&!choices?.citations?.some(c=>c.key===view.citation)&&<option disabled value={view.citation}>原链接不可用</option>}
        {choices?.citations?.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}
      </select><small>仅能引用本站已核准且生效的友情链接。</small></label>}
      {view.kind==='matrix'&&<ComparisonFields value={view.matrix} change={matrix=>set({matrix})}/>}
      {view.kind==='item' && <label>所属区段<select value={view.parent ?? ''} onChange={e=>set({parent:e.target.value})}>
        {!parents.some(p=>p.blockKey===view.parent) && <option value="">请选择所属区段</option>}
        {parents.map(p=><option key={p.blockKey} value={p.blockKey}>{p.title}</option>)}
      </select></label>}
      {hasItems(view.kind) && <>
        <small>新增图文区块，选择“所属区段的子项”并关联到这里。按页面中的先后顺序展示。</small>
      </>}
      {view.kind==='samples' && <>
        <label>精选产品数量<select value={view.sampleLimit ?? 5} onChange={e=>set({sampleLimit:Number(e.target.value)})}>
          {Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1} 条</option>)}
        </select></label>
        <small>引用产品档案中按展示顺序排列的精选产品。请在产品与服务中修改图片和样品。</small>
      </>}
      {view.kind==='aside' && <small>把此区段放在新闻列表后面，即可左右并排展示。</small>}
      <label>眉标<input value={view.eyebrow ?? ''} maxLength={40} onChange={e=>set({eyebrow:e.target.value},'eyebrow')}/></label>
      <label>图片说明<input value={view.caption ?? ''} maxLength={100} onChange={e=>set({caption:e.target.value},'caption')}/></label>
      <label>按钮文字<input value={view.button ?? ''} maxLength={40} placeholder="默认使用目标标题"
        onChange={e=>set({button:e.target.value},'button')}/></label>
      <label>业务入口<select value={view.destination??''} onChange={e=>set({
        destination:(e.target.value||undefined) as Showcase['destination'],article:undefined})}>
        <option value="">使用站内页面或关联报道</option>
        {Object.entries(destinations).map(([id,label])=><option key={id} value={id}
          disabled={!modules.includes(id)}>{label}</option>)}
      </select></label>
      {(modules.includes('news') || view.article) && <label>关联已发布报道<select value={view.article ?? ''}
        onChange={e=>set({article:Number(e.target.value)||undefined,destination:undefined})}>
        <option value="">不关联，使用站内目标</option>
        {view.article && !choices?.articles.some(a=>a.id===view.article) && <option disabled value={view.article}>原报道不可用</option>}
        {choices?.articles.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}
      </select></label>}
      {usesContacts(view.kind) && <>
        <References title="联系部门" selected={view.contacts} available={(choices?.contacts??[]).map(c=>({key:c.key,label:c.department}))}
          apply={contacts=>set({contacts})}/>
        <small>未指定时展示本站当前语言已核准的普通联系部门。投诉和举报渠道独立管理。</small>
      </>}
      <References title="共享企业数据" selected={view.facts}
        available={(choices?.facts??[]).map(f=>({key:f.key,label:f.title+' · '+f.display}))} apply={facts=>set({facts})}/>
      <small>从企业资料与文化中引用已发布数据。撤下后同步收起，正文无需重复录入数字。</small>
    </>}
  </>
}
