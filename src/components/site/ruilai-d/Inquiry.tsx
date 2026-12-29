'use client'

import React, { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Locale } from '../../../lib/design/public-model'
import type { HomePart } from './HomeParts'
import { Icon } from './Icon'

export type InquiryChoice = {href:string;title:string;label:string;solid:boolean}
type Direction = 'product'|'tech'|'price'
const directions = {
  product:['产品咨询','Product enquiries'],
  tech:['技术咨询','Technical enquiries'],
  price:['价格咨询','Price enquiries'],
} as const
type Props = {
  lang:Locale; choices:InquiryChoice[]; initial:number; stale:boolean; direction:Direction
  type:''|'tds'|'msds'|'batch'; preview:boolean; artwork?:ReactNode
  before?:Pick<HomePart,'title'|'body'|'props'>
}
const requests = [
  ['tds','产品规格','Product specifications'],
  ['msds','安全技术说明书','Safety data sheet'],
  ['delivery','包装与交付','Packaging and delivery'],
  ['batch','批次验收资料','Batch acceptance documents'],
] as const

function Check() {
  return <svg className="ic" stroke="currentColor" strokeWidth="1.6" fill="none"
    strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 12l5 5L20 6"/>
  </svg>
}

function prepare(item:InquiryChoice,needs:string[],direction:Direction,en:boolean) {
  const topics = requests.filter(([key])=>needs.includes(key)).map(([,zh,english])=>en?english:zh)
  const title = item.title+(en?' enquiry':'咨询')
  // The approved RD79 solid product example has its own wording.
  if (!en && item.solid && direction==='product' && topics.length===2 && needs.includes('tds') && needs.includes('delivery')) {
    return {title,text:'希望了解固态顺酐的产品规格、包装与交付条件，请提供适用于'+item.title+'的现行规格书，并协助确认可供范围。'}
  }
  const subject = item.solid && !en ? item.title : item.label
  const text = en ? directions[direction][1]+' · '+subject+'. Please provide information about '+topics.join(', ')+
    '. Please confirm the document version and availability for this product and form.' :
    directions[direction][0]+' · '+subject+'。希望了解'+topics.join('、')+'。请按对应产品与形态核实文件版本和可供范围。'
  return {title,text}
}

// RD39, RD78 and RD79 are views of a single transient selection. No form,
// storage or request. Copying is possible only after an explicit user action.
export function Inquiry({choices,initial,stale,type,direction,preview,artwork,before,lang}:Props) {
  const en = lang==='en'
  const t = (zh:string,english:string)=>en?english:zh
  const [index,setIndex] = useState(initial)
  const [topic,setTopic] = useState(direction)
  const [needs,setNeeds] = useState<string[]>(initial>=0 && type?[type]:[])
  const [problem,setProblem] = useState<'product'|'needs'>()
  const [note,setNote] = useState('')
  const [ready,setReady] = useState(false)
  const [interactive,setInteractive] = useState(false)
  const product = useRef<HTMLSelectElement>(null)
  const first = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLElement>(null)
  const copyRequest = useRef(0)
  const errorId = useId()
  const questionId = useId()
  const selected = choices[index]
  const done = ready && selected && needs.length ? prepare(selected,needs,topic,en) : undefined
  const disabled = preview || choices.length===0
  useEffect(()=>{setInteractive(true)},[])
  useEffect(()=>{if (ready) result.current?.focus()},[ready])

  function resetResult() {
    ++copyRequest.current
    setNote('')
    setProblem(undefined)
    setReady(false)
  }
  function clear() {
    resetResult()
    setNeeds([])
    setIndex(-1)
    setTopic('product')
    product.current?.focus()
  }
  function generate() {
    if (disabled) return
    if (!selected) {
      setProblem('product')
      product.current?.focus()
      return
    }
    if (!needs.length) {
      setProblem('needs')
      first.current?.focus()
      return
    }
    resetResult()
    setReady(true)
  }

  async function copy() {
    if (!done || disabled) return
    const attempt = ++copyRequest.current
    try {
      await navigator.clipboard.writeText(done.title+'\n'+done.text)
      if (attempt===copyRequest.current) setNote(t('已复制，尚未发送。','Copied. Nothing was sent.'))
    } catch {
      if (attempt===copyRequest.current) setNote(t('请选中文字手动复制。','Select the text and copy it manually.'))
    }
  }

  return <section id="checklist" className="pad section sv-inq" data-rd-view={problem?'RD78':done?'RD79':'RD39'}>
    <div>
      <label className="sv-select">
        <small>{t('产品名称','Product name')}</small>
        <span className="flex">
          <select ref={product} disabled={disabled} value={index} autoComplete="off"
            aria-invalid={problem==='product'} aria-describedby={problem==='product'?errorId:undefined}
            onChange={event=>{
              resetResult()
              setIndex(Number(event.currentTarget.value))
            }}>
            {index<0 && <option value={-1} disabled>
              {preview?t('固酐　/　固态顺酐','Solid maleic anhydride'):t('请选择产品','Select a product')}
            </option>}
            {choices.map((choice,i)=><option key={choice.href} value={i}>{choice.label}</option>)}
          </select>
          <Icon name="chev"/>
        </span>
      </label>
      {!preview && !selected && !problem && (stale || !choices.length) && <p role="status" className="sv-error">
        {stale?t('原产品或形态已失效，请重新选择。','The original product or form is unavailable. Select another.'):
          t('暂无可选产品。','No products are available.')}
      </p>}
      <label className="sv-select">
        <small>{t('咨询方向','Topic')}</small>
        <span className="flex">
          <select disabled={disabled} value={topic} autoComplete="off"
            onChange={event=>{
              resetResult()
              const value = event.currentTarget.value
              setTopic(value==='tech' || value==='price' ? value : 'product')
            }}>
            {Object.entries(directions).map(([key,[zh,english]])=>
              <option key={key} value={key}>{t(zh,english)}</option>)}
          </select>
          <Icon name="chev"/>
        </span>
      </label>
      <div className="sv-opt" role="group" aria-labelledby={questionId}
        aria-describedby={problem==='needs'?errorId:undefined}>
        <h3 id={questionId}>{t('希望了解哪些信息？','What would you like to know?')}</h3>
        {requests.map(([key,zh,english],i)=>{
          const checked = needs.includes(key)
          return <label className="row" key={key}>
            <input type="checkbox" checked={checked} ref={i===0?first:undefined} disabled={disabled}
              autoComplete="off" onChange={event=>{
                resetResult()
                setNeeds(event.currentTarget.checked?[...needs,key]:needs.filter(value=>value!==key))
              }}/>
            <i aria-hidden="true"><Check/></i>{t(zh,english)}
          </label>
        })}
      </div>
      {problem && <p role="alert" id={errorId} className="sv-error">
        {problem==='product'?t('请选择产品。','Select a product.'):
          t('请至少选择一项需要了解的信息。','Select at least one item.')}
      </p>}
      <div className="buttons">
        <button className="cta red" type="button" disabled={disabled || !interactive} onClick={generate}>
          {done?t('更新清单','Update checklist'):t('生成本地清单','Create local checklist')}<Icon name="ar"/>
        </button>
        {(selected || preview) && <a className="quiet" href={preview?undefined:selected?.href}
          aria-disabled={preview || undefined}>
          {t('返回','Back to ')}{selected?.title ?? t('固酐','Solid maleic anhydride')}<Icon name="ne"/>
        </a>}
      </div>
      <noscript><p>{t('可按上列项目自行整理。生成和复制清单需要启用 JavaScript。此页不发送消息。',
        'Use the items above as a guide. Enable JavaScript to prepare and copy a checklist. Nothing is sent.')}</p></noscript>
    </div>
    <aside className={done?'done':undefined} ref={result} tabIndex={-1} aria-live="polite"
      {...(!done ? before?.props : undefined)}>
      {done ? <>
        <div className="row sv-status"><Check/>{t('清单已在本机生成，尚未发送','Created on this device. Nothing was sent.')}</div>
        <h2>{done.title}</h2><p>{done.text}</p>
        <div className="buttons">
          <button className="quiet" type="button" onClick={copy}>{t('复制清单','Copy checklist')}<Icon name="doc"/></button>
        </div>
        <button className="r-clear" type="button" onClick={clear}>{t('清空清单','Clear checklist')}</button>
        {note && <div role="status">{note}</div>}
      </> : before && <>
        {(selected?.solid || preview) && artwork}
        <h2>{before.title}</h2>{before.body && <p>{before.body}</p>}
      </>}
    </aside>
  </section>
}
