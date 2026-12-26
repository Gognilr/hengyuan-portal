'use client'

import React, { useState } from 'react'
import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { emptyStop, specialLimits, type IssueDraft, type SpecialDraft, type SpecialImage, type SpecialLibrary,
  type SpecialOption, type SpecialStop } from '../../../lib/builder/special-contract'
import type { BuilderAccess, Locale, SiteContext } from './contracts'
import { ImageLibrary } from './ImageLibrary'
import { Notice } from './ui'
import a from './management.module.css'
import s from './studio.module.css'
import d from './documents.module.css'

type Props = BuilderAccess & {
  site:SiteContext;library:SpecialLibrary;locale:Locale;draft:SpecialDraft
  disabled:boolean; revision:number; change:(value:SpecialDraft) => void
}

function Pick({title,selected,options,change,max}:{
  title:string;selected:number[];options:SpecialOption[];change:(ids:number[])=>void;max:number
}) {
  const rest = options.filter(row => !selected.includes(row.id))
  return <div className={d.group}>
    <label>{title}
      <select disabled={selected.length >= max || !rest.length} value="" onChange={e => change([...selected,Number(e.target.value)])}>
        <option value="" disabled>{rest.length ? '选择本站已核准的记录' : '暂无其他可选记录'}</option>
        {rest.map(row => <option key={row.id} value={row.id}>{row.label} · #{row.id}</option>)}
      </select>
    </label>
    {selected.map(id => <div className={s.split} key={id}>
      <span>{options.find(o => o.id === id)?.label || '已失效或无权查看'} · #{id}</span>
      <button type="button" onClick={() => change(selected.filter(value => value !== id))}>解除关联</button>
    </div>)}
  </div>
}

function Photo({image,title,change,select}:{
  image:SpecialImage|null;title:string;change:()=>void;select:()=>void
}) {
  return <div className={s.row}>
    <span>{title} · {image ? '#'+image.id+' / 版本 '+image.revision : '未选用'}</span>
    <button type="button" onClick={select}>{image ? '更换图片' : '选择图片'}</button>
    {image && <button type="button" onClick={change}>移除图片</button>}
  </div>
}

export function SpecialFields(props:Props) {
  const {site,session,request,library,locale,draft,disabled,revision,change} = props
  const translating = locale === 'en'
  const [place,setPlace] = useState<number>()
  const issue = draft.type === 'issue' ? draft : undefined
  const stops = draft.type === 'tour' ? draft.stops : []
  const update = (patch:Partial<IssueDraft>) => { if (issue) change({...issue,...patch}) }
  const route = (value:SpecialStop[]) => { if (draft.type === 'tour') change({...draft,stops:value}) }
  const point = (index:number,patch:Partial<SpecialStop>) =>
    route(stops.map((p,i) => i === index ? {...p,...patch} : p))
  const move = (i:number,delta:number) => {
    const ordered = [...stops]
    const [stop] = ordered.splice(i,1)
    ordered.splice(i+delta,0,stop)
    route(ordered)
  }
  const image = place === undefined ? undefined : issue?.cover ?? stops[place]?.image
  return <>
    <fieldset disabled={disabled} className={s.stack}>
      {translating && <Notice>只维护英文文字。期号、地址、点位次序、图片和关联由中文稿管理。</Notice>}
      <label>标题<input required maxLength={120} value={draft.title} onChange={e => change({...draft,title:e.target.value})}/></label>
      <label>摘要<textarea rows={3} maxLength={600} value={draft.summary} onChange={e => change({...draft,summary:e.target.value})}/></label>
      {issue && <>
        <label>刊物名称<input required maxLength={100} value={issue.journalName}
          onChange={e => update({journalName:e.target.value})}/></label>
        <fieldset className={s.stack} disabled={translating}>
          <label>刊物标识<input disabled={!!revision} required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={48}
            value={issue.journalKey} onChange={e => update({journalKey:e.target.value})}/></label>
          <small>同一刊物沿用同一标识。新刊物请使用不同的英文小写字母或数字组合。</small>
          <label>单期地址 /journal/<input required disabled={!!revision} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={48}
            value={issue.slug} onChange={e => update({slug:e.target.value})}/></label>
          <small>录入总期号或完整的年度期号。资料未核实可留空，补录时保留原地址。</small>
          <div className={d.targets}>
            {([['issueTotal','总期号'],['issueYear','年份'],['issueNumber','当年期号']] as const).map(([key,label]) =>
              <label key={key}>{label}<input type="number" min={1} step={1} max={Number.MAX_SAFE_INTEGER}
                value={issue[key] ?? ''} onChange={e => update({[key]:e.target.value ? Number(e.target.value) : null})}/></label>)}
            <label>已核实出版日期<input type="date" value={issue.issueDate} onChange={e => update({issueDate:e.target.value})}/></label>
          </div>
          <Photo title="本期封面" image={issue.cover} select={() => setPlace(-1)} change={() => update({cover:null})}/>
          <Pick title="期刊原件 · 按语种和版次选用" max={specialLimits.documents} options={library.documents}
            selected={issue.documents} change={documents => update({documents})}/>
          <Pick title="往期报道 · 报道日期独立保留" max={specialLimits.reports} options={library.reports}
            selected={issue.reports} change={reports => update({reports})}/>
        </fieldset>
        <label>本期目录 · 每行一项<textarea rows={6} maxLength={6000} value={issue.issueContents}
          onChange={e => update({issueContents:e.target.value})}/></label>
      </>}
      {draft.type === 'tour' && <>
        <p>按参观顺序填写各点位的文字说明。图片和延伸阅读可选。</p>
        {stops.map((stop,index) => <fieldset className={a.panel} key={stop.key ?? 'new-'+index}>
          <div className={a.head}>
            <h3>第 {index+1} 站</h3>
            {!translating && <div className={s.row}>
              <button type="button" disabled={index === 0} onClick={() => move(index,-1)}><ArrowUp size={16}/>上移</button>
              <button type="button" disabled={index === stops.length-1} onClick={() => move(index,1)}><ArrowDown size={16}/>下移</button>
              <button type="button" disabled={stops.length === 1} onClick={() => route(stops.filter((_,i) => i !== index))}>移除点位</button>
            </div>}
          </div>
          <div className={a.body}>
            <label>地点或工序<input required maxLength={120} value={stop.title} onChange={e => point(index,{title:e.target.value})}/></label>
            <label>文字说明<textarea required maxLength={5000} rows={4} value={stop.body} onChange={e => point(index,{body:e.target.value})}/></label>
            <fieldset disabled={translating} className={s.stack}>
              <Photo title="点位图片" image={stop.image} select={() => setPlace(index)} change={() => point(index,{image:null})}/>
              <label>延伸阅读<select value={stop.readingPageId ?? ''} onChange={e => point(index,{readingPageId:Number(e.target.value)||null})}>
                <option value="">不关联页面</option>
                {stop.readingPageId && !library.pages.some(row => row.id === stop.readingPageId) &&
                  <option value={stop.readingPageId}>原页面已失效或无权查看</option>}
                {library.pages.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}
              </select></label>
            </fieldset>
          </div>
        </fieldset>)}
        {!translating && <button type="button" onClick={() => route([...stops,emptyStop()])}
          disabled={stops.length >= specialLimits.stops}><Plus size={16}/>添加文字点位</button>}
      </>}
    </fieldset>
    {place !== undefined && !disabled && !translating && <ImageLibrary {...{site,session,request,locale}}
      shared figure={false} position={image ? 'default' : 'insert'} basis={revision} current={image?.id}
      positionLabel={issue ? '本期封面' : '第 '+(place+1)+' 站图片'} pageTitle={draft.title}
      close={() => setPlace(undefined)} apply={({id,revision}) => {
        if (issue) update({cover:{id,revision}})
        else point(place,{image:{id,revision}})
        setPlace(undefined)
      }}/>}
  </>
}
