import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { formLimit, newDeliveryForm, type DeliveryDraft, type DeliveryForm, type DeliveryLibrary,
  type DeliveryText, type SubstanceDraft } from '../../../lib/builder/delivery-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { ImageLibrary } from './ImageLibrary'
import { Notice } from './ui'
import s from './studio.module.css'
import e from './enterprise.module.css'

function LocalText({value,label,change,long,english}:{
  value:DeliveryText;label:string;change:(v:DeliveryText)=>void;long?:boolean;english:boolean
}) {
  return <div className={e.fields}>
    {(['zh','en'] as const).map(lang => lang === 'en' && !english ? null :
      <label key={lang}>{label} · {lang === 'zh' ? '中文' : '英文'}
        {long ? <textarea rows={3} maxLength={2000} value={value[lang]}
          onChange={event => change({...value,[lang]:event.target.value})}/> :
          <input maxLength={120} value={value[lang]} onChange={event => change({...value,[lang]:event.target.value})}/>}
      </label>)}
  </div>
}

export function SubstanceFields({draft,change,disabled,english}:{
  draft:SubstanceDraft; change:(draft:SubstanceDraft)=>void;disabled:boolean;english:boolean
}) {
  return <fieldset disabled={disabled} className={s.stack}>
    <LocalText value={draft.name} english={english} label="物质名称" change={name => change({...draft,name})}/>
    <div className={e.fields}>
      <label>身份类型<select value={draft.kind} onChange={event => change({...draft,
        kind:event.target.value === 'single' ? 'single' : 'mixture'})}>
        <option value="single">单一物质</option><option value="mixture">混合物或组成待核</option>
      </select></label>
      <label>CAS 登记号<input value={draft.cas} maxLength={12} placeholder="未知留空"
        onChange={event => change({...draft,cas:event.target.value})}/></label>
      <label>分子式<input value={draft.formula} maxLength={100}
        onChange={event => change({...draft,formula:event.target.value})}/></label>
      <label>依据版次<input value={draft.edition} maxLength={80}
        onChange={event => change({...draft,edition:event.target.value})}/></label>
    </div>
    <label>核准依据或记录编号<input value={draft.sourceRef} maxLength={240}
      onChange={event => change({...draft,sourceRef:event.target.value})}/></label>
    <Notice>只登记已有依据的标识。混合物和组成待核的产品请留空单一 CAS 与分子式。</Notice>
  </fieldset>
}

type FormProps = BuilderAccess & {site:SiteContext;library:DeliveryLibrary;title:string;draft:DeliveryDraft
  disabled:boolean; change:(value:DeliveryDraft)=>void}
export function FormFields({site,session,request,library,title,draft,disabled,change}:FormProps) {
  const [picker,select] = useState<number>()
  const {substanceId,forms} = draft
  const english = site.locales.includes('en')
  const update = (i:number,patch:Partial<DeliveryForm>) =>
    change({...draft,forms:forms.map((f,n) => i === n ? {...f,...patch} : f)})
  function move(i:number,step:number) {
    const list = [...forms]
    const [row] = list.splice(i,1)
    list.splice(i+step,0,row)
    change({...draft,forms:list})
  }
  const selected = picker === undefined ? undefined : forms[picker]
  return <>
    <fieldset disabled={disabled} className={s.stack}>
      <label>共用物质身份<select value={substanceId ?? ''} onChange={event => change({...draft,
        substanceId:event.target.value ? Number(event.target.value) : null})}>
        <option value="">暂未关联</option>
        {substanceId && !library.choices.some(c=>c.id === substanceId) &&
          <option disabled value={substanceId}>#{substanceId} · 已撤回或待核</option>}
        {library.choices.map(c => <option value={c.id} key={c.id}>
          {c.name}　{c.cas} · #{c.id} · 版本 {c.version}</option>)}
      </select></label>
      <Notice>每种形态单独维护包装、图片和询问事项。产出记录只说明生产事实。发布后在“资料与文件版本”核对适用原件，在“生产与供应状态”核实供应依据。</Notice>
      {forms.map((form,i) => <fieldset key={form.key ?? 'new-'+i} className={e.original}>
        <div className={s.stack}>
          <div className={s.split}>
            <strong>{form.name.zh || '新形态'}　<small>{form.key || '保存后分配标识'}</small></strong>
            <div className={s.row}>
              <button type="button" aria-label={'上移第 '+(i+1)+' 个形态'} disabled={!i} onClick={() => move(i,-1)}><SymbolIcon name="arrow_upward"/></button>
              <button type="button" aria-label={'下移第 '+(i+1)+' 个形态'} disabled={i+1 === forms.length} onClick={() => move(i,1)}><SymbolIcon name="arrow_downward"/></button>
              <button type="button" onClick={() => change({...draft,forms:forms.filter((_,n) => i !== n)})}>移除形态</button>
            </div>
          </div>
          <LocalText value={form.name} label="形态名称" english={english} change={name => update(i,{name})}/>
          <LocalText value={form.packaging} label="包装与交付条件" long english={english} change={packaging => update(i,{packaging})}/>
          {!form.packaging.zh.trim() && <small>包装待核对，公开时不会借用其他形态的说明。</small>}
          <LocalText value={form.inquiry} label="询问事项" long english={english} change={inquiry => update(i,{inquiry})}/>
          <div className={e.fields}>
            <label>实际产出日期<input type="date" value={form.producedAt} max={new Date().toISOString().slice(0,10)}
              onChange={event => update(i,{producedAt:event.target.value})}/></label>
            <label>生产记录依据<input value={form.productionRef} maxLength={240}
              onChange={event => update(i,{productionRef:event.target.value})}/></label>
          </div>
          <div className={s.row}>
            <span>形态图片　{form.image ? '#'+form.image+' · 版本 '+form.imageRevision : '未选择'}</span>
            <button type="button" onClick={() => select(i)}>{form.image ? '更换图片' : '选择图片'}</button>
            {form.image && <button type="button" onClick={() => update(i,{image:null,imageRevision:null})}>移除图片</button>}
          </div>
        </div>
      </fieldset>)}
      <button type="button" disabled={forms.length >= formLimit} onClick={() => change({...draft,forms:[...forms,newDeliveryForm()]})}>
        <SymbolIcon name="add"/>添加交付形态</button>
    </fieldset>
    {selected && picker !== undefined && !disabled && <ImageLibrary {...{site,session,request}} locale="zh"
      shared figure={false} position={selected.image ? 'default' : 'insert'} basis={library.siteRevision} current={selected.image ?? undefined}
      positionLabel={(selected.name.zh || '新形态')+' · 形态图片'} pageTitle={title} close={() => select(undefined)}
      apply={({id,revision}) => { update(picker,{image:id,imageRevision:revision}); select(undefined) }}/>}
  </>
}
