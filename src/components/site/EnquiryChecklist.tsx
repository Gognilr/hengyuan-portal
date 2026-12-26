'use client'

import React, { useEffect, useRef, useState } from 'react'
import type { Locale } from '@/lib/design/public-model'
import s from './ContactDetails.module.css'

export type ChecklistChoice = { title: string; href: string }

const topics = {
  carbon: [
    ['技术指标与规格', 'Limits and specifications'], ['批次报告', 'Batch reports'],
    ['供货与交付', 'Supply and delivery'], ['电极与接头用途对比', 'Electrode and nipple comparison'],
  ],
  ruilai: [['产品信息', 'Product information'], ['技术资料', 'Documentation']],
}
const details = [
  ['可售状态', 'Availability'], ['规格与方法', 'Properties and methods'],
  ['文件版本', 'Document revision'], ['报价口径', 'Pricing terms'],
]

// R14 · collection/carbon/site/pages.js#contact and collection/ruilai/site/stories.js#ask.
// No form action, intake request, analytics or persistence. Copy is an explicit visitor action.
export function EnquiryChecklist({ lang, variant, choices, initial, stale, topic }: {
  lang: Locale; variant: 'carbon' | 'ruilai'; choices: ChecklistChoice[]
  initial: number; stale: boolean; topic: number
}) {
  const en = lang === 'en'
  const carbon = variant === 'carbon'
  const emptyIndex = carbon || stale ? -1 : 0
  const [index, setIndex] = useState(initial >= 0 ? initial : emptyIndex)
  const [direction, setDirection] = useState(topic)
  const [needs, setNeeds] = useState<number[]>([])
  const [text, setText] = useState('')
  const [list, setList] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const output = useRef<HTMLDivElement>(null)
  const product = useRef<HTMLSelectElement>(null)
  const requirement = useRef<HTMLTextAreaElement>(null)
  const first = useRef<HTMLInputElement>(null)
  const options = topics[variant].map(item => item[en ? 1 : 0])
  const items = details.map(item => item[en ? 1 : 0])
  const other = en ? 'Other enquiries' : '其他咨询'

  useEffect(() => { if (list) output.current?.focus() }, [list])

  function update() {
    setList('')
    setMessage('')
    setError('')
  }

  function clear() {
    update()
    setIndex(emptyIndex)
    setDirection(0)
    setNeeds([])
    setText('')
    product.current?.focus()
  }

  function prepare() {
    setMessage('')
    if (!carbon && !choices[index]) {
      setError(en ? 'Select a product.' : '请选择产品。')
      product.current?.focus()
      return
    }
    if (carbon && !text.trim()) {
      setError(en ? 'Enter a requirement.' : '请填写需求说明。')
      requirement.current?.focus()
      return
    }
    if (!carbon && !needs.length) {
      setError(en ? 'Select at least one item.' : '至少选择一项需要确认的信息。')
      first.current?.focus()
      return
    }
    setError('')
    const lines = carbon ? [text.trim()] : items.flatMap((item, i) => needs.includes(i) ? ['□ ' + item] : [])
    const title = [choices[index]?.title ?? other, options[direction]].join(carbon ? ' / ' : ' · ')
    setList([title, ...lines].join('\n'))
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(list)
      setMessage(en ? 'Copied. Nothing was sent.' : '已复制，尚未发送。')
    } catch {
      setMessage(en ? 'Select the text and copy it manually.' : '请选中文字手动复制。')
    }
  }

  const summary = <div aria-live="polite" ref={output} tabIndex={-1} className={carbon ? s.output : s.preview}>
    {list ? <>
      {!carbon && <h2>{en ? 'Local checklist' : '本地清单'}</h2>}
      <p><b>{en ? 'Created on this device. Nothing was sent.' : '清单已在本机生成，尚未发送。'}</b></p>
      {carbon ? <p className={s.text}>{list}</p>
        : <textarea aria-label={en ? 'Enquiry checklist' : '咨询清单'} readOnly value={list} />}
      <button type="button" className={carbon ? s.plain : s.primary} onClick={copy}>
        {en ? 'Copy list' : '复制清单'}
      </button>
      <p role="status">{message}</p>
    </> : !carbon && <>
      <h2>{en ? 'Before contact' : '咨询前'}</h2>
      <p>{en ? 'Choose at least one item, then copy your list. Nothing is sent to a company.'
        : '至少选一项，生成后可复制或直接选取文字。清单不会发送给企业。'}</p>
    </>}
  </div>

  return <div id="checklist" className={carbon ? s.inquiry : s.ruilai} data-contextual={initial >= 0 || undefined}>
    <h2>{carbon ? (en ? 'Enquiry checklist' : '业务咨询清单') : (en ? 'Enquiry planner' : '咨询清单')}</h2>
    <p>{carbon ? (en ? 'Prepare a note to share with Sales. It stays on this page and is never sent.'
      : '整理需求，复制后与业务部门沟通。信息只在本页处理，不会发送。')
      : (en ? 'Prepare questions locally. Do not include personal or confidential information.'
        : '仅在本页整理问题。请勿填写个人信息或商业机密。')}</p>
    {stale && index < 0 && <p role="status">
      {en ? 'The original product is unavailable. Select another.' : '原产品或形态已失效，请重新选择。'}
    </p>}
    <div className={carbon ? undefined : s.planner}>
      <div>
        <label className={s.field}>{carbon ? (en ? 'Product' : '产品') : (en ? 'Product file' : '产品档案')}
          <select ref={product} value={index} onChange={event => { update(); setIndex(Number(event.target.value)) }}>
            {carbon && <option value={-1}>{other}</option>}
            {!carbon && stale && <option value={-1}>{en ? 'Select product' : '请选择产品'}</option>}
            {choices.map((choice, i) => <option key={choice.href} value={i}>{choice.title}</option>)}
          </select>
        </label>
        <label className={s.field}>{en ? 'Topic' : '咨询方向'}
          <select value={direction} onChange={event => { update(); setDirection(Number(event.target.value)) }}>
            {options.map((option, i) => <option key={option} value={i}>{option}</option>)}
          </select>
        </label>
        {carbon ? <label className={s.field}>{en ? 'Requirements' : '需求说明'}
          <textarea ref={requirement} maxLength={600} rows={3} autoComplete="off" spellCheck={false}
            value={text} onChange={event => { update(); setText(event.target.value) }}
            placeholder={en ? 'Application or tests of interest. No personal information needed.'
              : '填写用途、关注指标或交付要求，无需个人信息'} />
        </label> : <fieldset>
          <legend>{en ? 'What do you need to confirm?' : '希望确认哪些信息？'}</legend>
          {items.map((item, i) => <label className={s.check} key={item}>
            <input type="checkbox" ref={i === 0 ? first : undefined} checked={needs.includes(i)}
              onChange={event => { update(); setNeeds(event.target.checked ? [...needs, i] : needs.filter(v => v !== i)) }} />
            {item}
          </label>)}
        </fieldset>}
        {error && <p role="alert">{error}</p>}
        <button type="button" className={s.primary} onClick={prepare}>
          {carbon ? (en ? 'Prepare checklist' : '生成咨询清单') : (en ? 'Create local checklist' : '生成本地清单')}
        </button>
        <button type="button" className={s.plain} onClick={clear}>{en ? 'Clear' : '清空'}</button>
      </div>
      {summary}
    </div>
    {!carbon && choices[index] && <a href={choices[index].href}>{en ? 'Back to file' : '回到档案'}</a>}
  </div>
}
