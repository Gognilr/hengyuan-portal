'use client'

import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { maxNewsImages, newsCategories, type NewsBody, type NewsDraft, type NewsEntry, type NewsLibrary } from '../../../lib/builder/news-contract'
import type { Editing } from './NewsEditor'
import { textFields } from './news-reader'
import type { SaveState } from './news-save'
import { Dialog } from './ui'
import n from './news-desk.module.css'
import s from './studio.module.css'

export function NewsCoverPicker({covers,current,url,original,invalid,choose,addImage}:{
  covers:NewsLibrary['covers'];current:NewsDraft['cover'];url?:string;original?:string;invalid:boolean
  addImage?:boolean
  choose:(cover:NewsDraft['cover'])=>void
}) {
  const [open,setOpen] = useState(false)
  const [query,setQuery] = useState('')
  const options = open ? covers.filter(c=>c.label.toLowerCase().includes(query.trim().toLowerCase())) : []
  function select(cover:NewsDraft['cover']) {
    choose(cover)
    setOpen(false)
  }
  return <>
    {!addImage && (url ? <div className={n.crops}>
      <div><img src={url} referrerPolicy="no-referrer" alt="封面列表裁切示意"/><small>列表示意 · 16∶9</small></div>
      <div><img src={url} referrerPolicy="no-referrer" alt="封面手机裁切示意"/><small>手机示意 · 3∶2</small></div>
    </div> : <span className={n.noCover}><SymbolIcon name="description"/>{invalid ? '原封面不可用' : '未选封面'}</span>)}
    <button type="button" data-news-field={addImage ? undefined : '/cover'} aria-haspopup="dialog" onClick={()=>{setQuery('');setOpen(true)}}>
      <SymbolIcon name="photo_library"/>{addImage ? '添加正文配图' : url ? '更换封面图' : '选择封面图'}
    </button>
    {open && <Dialog title={addImage ? '选择正文配图' : '选择封面图'} size="wide" close={()=>setOpen(false)} cycleFocus>
      <label>搜索本站图片<input type="search" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <div className={n.gallery}>
        {!addImage && <button type="button" aria-pressed={!current} onClick={()=>select(null)}>
          {original ? <img src={original} alt="" referrerPolicy="no-referrer"/> : <SymbolIcon name="description"/>}
          {original ? '使用该报道的定稿原图' : '不使用封面图'}
        </button>}
        {options.map(c=><button key={c.id} type="button" aria-pressed={current?.id===c.id && !invalid}
          onClick={()=>select({id:c.id,revision:c.revision})}>
          <img src={c.url} loading="lazy" decoding="async" alt="" referrerPolicy="no-referrer"/>
          <span>{c.label}</span>
        </button>)}
      </div>
      {!options.length && <small>{query ? '没有匹配的图片。' : '本站暂无可选图片。'}</small>}
    </Dialog>}
  </>
}

export function NewsBodyEditor({body={kind:'article',images:[],originalUrl:''},covers,update}:{
  body?:NewsBody;covers:NewsLibrary['covers'];update:(body:NewsBody)=>void
}) {
  const {images}=body
  const remaining=covers.filter(row=>!images.some(img=>img.id===row.id))
  function move(from:number,to:number) {
    const copy=images.slice()
    const [image]=copy.splice(from,1)
    copy.splice(to,0,image)
    update({...body,images:copy})
  }
  return <>
    <label>稿件类型<select value={body.kind} data-news-field="/zh/body"
      onChange={e=>update({...body,kind:e.target.value==='poster' ? 'poster':'article'})}>
      <option value="article">图文稿</option><option value="poster">海报稿</option>
    </select></label>
    <small>{body.kind==='poster' ? '海报稿至少选择一张正文图片。没有文字时，正文和摘要留空。'
      : '正文配图按以下顺序展示在文字下方。摘要留空时，保存将自动提取正文前 120 个字。'}</small>
    {images.map((item,index)=>{
      const image=covers.find(row=>row.id===item.id && row.revision===item.revision)
      return <div className={n.bodyFigure} key={item.id}>
        {image ? <img src={image.url} alt={image.label} loading="lazy" referrerPolicy="no-referrer"/> :
          <small role="alert">配图已失效或换版，请移除后重选。</small>}
        <label>第 {index+1} 张图说明（选填）<input value={item.caption} maxLength={200}
          onChange={e=>update({...body,images:images.map(row=>row===item ? {...item,caption:e.target.value}:row)})}/></label>
        <div className={s.row}>
          <button type="button" disabled={!index} onClick={()=>move(index,index-1)}>上移</button>
          <button type="button" disabled={index===images.length-1} onClick={()=>move(index,index+1)}>下移</button>
          <button type="button" onClick={()=>update({...body,images:images.filter(row=>row!==item)})}>移除</button>
        </div>
      </div>
    })}
    {images.length<maxNewsImages && <NewsCoverPicker covers={remaining} current={null} invalid={false} addImage
      choose={item=>item && update({...body,images:[...images,{...item,caption:''}]})}/>}
    <label>原文链接（选填）<input type="url" value={body.originalUrl} maxLength={2048}
      placeholder="https://" onChange={e=>update({...body,originalUrl:e.target.value})}/></label>
  </>
}

function inputText({locale,draft,translation,terms}:Editing) {
  const en = locale === 'en'
  const text = en ? translation : draft
  const info = en ? ['锁定术语',terms] : [
    newsCategories[draft.category],'刊发日　'+draft.publishedAt,'发生日　'+draft.eventDate,'路径标识　'+draft.slug,
    draft.recommended ? '已推荐' : '未推荐',draft.cover ? '封面图　#'+draft.cover.id+' · v'+draft.cover.revision : '未另选封面',
    draft.body?.kind==='poster' ? '海报稿' : '图文稿','原文链接　'+(draft.body?.originalUrl ?? ''),
    ...(draft.body?.images ?? []).map((image,i)=>'配图 '+(i+1)+'　#'+image.id+' · v'+image.revision+'　'+image.caption),
  ]
  return [...Object.entries(textFields).map(([key,label])=>label+'\n'+text[key as keyof typeof text]),...info].join('\n\n')
}

const labels:Record<SaveState,string> = {
  saving:'正在保存…',saved:'已保存',failed:'保存失败，输入已保留',unknown:'保存结果待确认，输入已保留',
  conflict:'版本冲突，输入已保留',unverified:'保存未核实，输入已保留',
}
export function DraftStatus({value,state,dirty,editable,readLatest,entry}:{
  value:Editing;state?:SaveState;dirty:boolean;editable:boolean;entry?:NewsEntry;readLatest?:()=>Promise<NewsEntry|undefined>
}) {
  const [compare,setCompare] = useState(false)
  const [latest,setLatest] = useState<NewsEntry|null>()
  const warning = state && state !== 'saving' && state !== 'saved'
  const status = state ? labels[state] : dirty ? '尚未保存' : !editable ? '只读' : entry ? '暂无修改' : '新稿未保存'
  return <>
    <span role="status" className={n.saveStatus} data-warning={!!warning || dirty && !state}>{status}</span>
    {(warning || dirty && readLatest) && <button type="button" onClick={async()=>{
      setLatest(undefined)
      setCompare(true)
      if (readLatest) setLatest(await readLatest() ?? null)
    }}>{readLatest ? '对比最新稿' : '查看本次输入'}</button>}
    {compare && <Dialog title={readLatest ? '对比最新稿' : '查看本次输入'} size="wide" close={()=>setCompare(false)} cycleFocus>
      <p>本次输入保留在当前页面。重新读取前，可先选中并复制需要保留的内容。</p>
      <div className={readLatest ? n.pair : undefined}>
        <label>本次输入<textarea rows={13} readOnly value={inputText(value)}/></label>
        {readLatest && (latest ? <label>最新稿 · v{latest.revision}
          <textarea rows={13} readOnly value={inputText({...value,draft:latest.draft,
            translation:latest.translation ?? {title:'',summary:'',content:'',source:''},terms:latest.terms.join('\n')})}/>
        </label> : <p>{latest === null ? '无法读取最新稿。' : '正在核对最新稿…'}</p>)}
      </div>
    </Dialog>}
  </>
}
