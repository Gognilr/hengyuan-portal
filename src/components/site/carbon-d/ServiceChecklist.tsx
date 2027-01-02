'use client'

import React, { type ReactNode, useRef, useState, useSyncExternalStore } from 'react'
import type { CarbonChecklist } from '../../../lib/site/carbon-services'
import { Icon } from './Icon'

const subscribe = () => () => {}
const topics = ['技术指标与规格','批次报告','供货与交付','电极与接头用途对比']
const example = '拟用于石墨电极螺纹接头。希望核对氮含量上限、适用的检验方法和批次报告要求。'
type Copy = {title:string; body:string; props:Record<string,string|undefined>}
type Props = {
  intro:ReactNode
  related:ReactNode
  privacy:ReactNode
  list?:Copy
  summary?:Copy
  data?:CarbonChecklist
  preview:boolean
  exampleOnly:boolean
}

// CD17/18 is not a form. Nothing typed here has a name, a submission
// handler, a URL, persistent storage, an analytics event or an intake token.
export function ServiceChecklist({intro,related,privacy,list,summary,data,preview,exampleOnly}:Props) {
  const interactive = useSyncExternalStore(subscribe,() => true,() => false) && !preview
  const choices = preview ? [{title:'接头焦',href:''}] : data?.choices ?? []
  const [index,choose] = useState(preview ? 0 : data?.initial ?? -1)
  const [direction,change] = useState(data?.compare ? 3 : 0)
  const [text,write] = useState(exampleOnly ? example : '')
  const [done,finish] = useState(exampleOnly)
  const [stale,warn] = useState(!!data?.stale)
  const [message,report] = useState('')
  const output = useRef<HTMLElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const product = useRef<HTMLSelectElement>(null)
  const choice = choices[index]
  const title = (choice?.title ?? '其他咨询')+'　/　'+topics[direction]
  const instructions = list?.body.split(/(?<=。)|\r?\n/u).filter(Boolean)
  function edit() {
    finish(false)
    report('')
  }
  function clear() {
    edit()
    write('')
    change(0)
    choose(-1)
    warn(false)
    product.current?.focus()
  }
  function generate() {
    if (stale) {
      product.current?.focus()
      return
    }
    if (!text.trim()) {
      report('请填写需求说明。')
      input.current?.focus()
      return
    }
    report('')
    finish(true)
    requestAnimationFrame(() => output.current?.focus())
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(title+'\n'+text.trim())
      report('已复制，尚未发送。')
    } catch {
      report('请选中文字手动复制。')
    }
  }
  return <>
    {done && <div className="xt-demo pad" role="status">
      {exampleOnly ? '内部演练' : '咨询清单'}
      <span>{exampleOnly ? '清单内容为本机演示，未发送给业务部门。' : '清单已在本机生成，尚未发送。'}</span>
    </div>}
    <section className="xt-contact pad xt-sec">
      {intro}
      {list && <article className="xt-form" {...list.props}>
        <div className="xt-formhd flex"><h2>{list.title}</h2><Icon name="file"/></div>
        <p data-field="body">{instructions?.map((line,i) =>
          <React.Fragment key={i}>{i>0 && <br className="mob"/>}{line}</React.Fragment>)}</p>
        <label>产品
          <select ref={product} value={index} disabled={preview} onChange={e => {
            edit()
            choose(Math.max(-1,Number(e.target.value)))
            warn(false)
          }}>
            {stale && <option value={-1} disabled>请选择产品</option>}
            <option value={stale ? -2 : -1}>其他咨询</option>
            {choices.map((item,i) => <option key={item.href} value={i}>{item.title}</option>)}
          </select>
        </label>
        {stale && <p role="status">原产品、形态或牌号已失效，请重新选择。</p>}
        <label>咨询方向
          <select value={direction} disabled={preview} onChange={e => {edit(); change(Number(e.target.value))}}>
            {topics.map((topic,i) => <option key={topic} value={i}>{topic}</option>)}
          </select>
        </label>
        <label>需求说明
          <textarea ref={input} placeholder="请说明产品用途、关注的指标或需要的资料" autoComplete="off"
            readOnly={preview} maxLength={600} rows={3} spellCheck={false} value={text}
            onChange={e => {edit(); write(e.target.value)}}/>
        </label>
        {!done && message && <p role="alert">{message}</p>}
        <div className="xt-act">
          <button type="button" className="btn" disabled={!interactive} onClick={generate}>
            {done ? '重新生成清单' : '生成咨询清单'}<Icon name="next"/>
          </button>
          {privacy}
          {choice?.href && <a className="link" href={choice.href} aria-label={'返回产品 '+choice.title}>返回产品</a>}
          {interactive && (text || index >= 0 || direction !== 0 || stale) &&
            <button className="link" type="button" onClick={clear}>清空</button>}
        </div>
        {!preview && <noscript><p>请手动整理并复制需求说明。内容不会自动发送。</p></noscript>}
      </article>}
    </section>
    {done ? <section className="pad xt-sec xt-receipt white" {...summary?.props} ref={output} tabIndex={-1}>
      <article><div className="route">Enquiry Summary</div>
        <h2>{summary?.title || '清单已生成'}</h2><p>仅在本机展示　/　尚未发送</p>
        <button type="button" className="btn" disabled={!interactive} onClick={copy}>
          复制清单<svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
            strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M9 8h12v14H9ZM5 17H3V2h12v3"/></svg>
        </button>
        {message && <p role="status">{message}</p>}
      </article>
      <aside><h3>{title}</h3><p>{text.trim()}</p>
        <div className="xt-act"><button type="button" className="link" disabled={!interactive}
          onClick={() => {edit(); input.current?.focus()}}>返回修改<Icon name="go"/></button></div>
      </aside>
    </section> : related}
  </>
}
