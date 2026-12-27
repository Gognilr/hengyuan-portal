'use client'

import React, { useRef, useState } from 'react'
import { Monitor, Smartphone, Tablet } from 'lucide-react'
import {
  newsCategories, rankNews, type NewsEntry, type NewsLibrary, type NewsPreview, type NewsRules,
} from '../../../lib/builder/news-contract'
import { newsDate, newsLabel } from '../../../lib/site/news'
import { RuilaiSampleIssue } from '../../site/ruilai-d/NewsIssue'
import { newsExpired, statusOf, translationOf } from './news-reader'
import { Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import n from './news-desk.module.css'
import d from './news-display.module.css'

const variants = {lead:'主次图文',cards:'并排卡片',list:'标题列表'}
const modes = {draft:'含草稿',live:'仅已发布',empty:'无结果'}
const devices = {desktop:Monitor,tablet:Tablet,phone:Smartphone}
type Mode = keyof typeof modes
type Device = keyof typeof devices

export function newsRows(library:NewsLibrary,rules:NewsRules,mode:Mode) {
  if (mode === 'empty') return []
  const rows:NewsPreview[] = []
  for (const entry of library.entries) {
    if (entry.withdrawn) continue
    if (mode === 'live') {
      if (entry.live && !newsExpired(entry) && entry.published.includes('zh')) rows.push(entry.live)
    } else if (entry.draft.title.trim()) {
      const {title,summary,publishedAt,category,recommended} = entry.draft
      rows.push({id:entry.id,title,summary,publishedAt,category,recommended,coverUrl:entry.coverUrl})
    }
  }
  return rankNews(rows,rules)
}
function Story({row,rules,lead=false}:{row:NewsPreview;rules:NewsRules;lead?:boolean}) {
  const photo = rules.layout !== 'list' && row.coverUrl
  const meta = [rules.showCategory && newsLabel(row.category as keyof typeof newsCategories,'zh'),
    rules.showDate && newsDate(row.publishedAt)].filter(Boolean).join(' · ')
  return <div className={lead ? d.front : d.story} data-photo={!!photo}>
    {photo && <img alt="" src={photo} referrerPolicy="no-referrer"/>}
    <div>{meta && <small>{meta}</small>}<h3>{row.title}</h3></div>
  </div>
}
export function NewsShelf({rows,rules,device}:{rows:NewsPreview[];rules:NewsRules;device?:Device}) {
  const lead = rules.layout === 'lead'
  const items = rows.slice(0,rules.limit)
  return <div className={d.mat} data-device={device}>
    <section className={d.view}>
      {items.length ? <>
        <div className={s.split}><h2>新闻中心</h2><span>更多新闻</span></div>
        <div className={d.demo} data-layout={rules.layout} data-single={items.length === 1}>
          {lead ? <>
            <Story row={items[0]} rules={rules} lead/>
            {items.length > 1 && <aside>{items.slice(1).map(row => <Story row={row} rules={rules} key={row.id}/>)}</aside>}
          </> : items.map(row => <Story row={row} rules={rules} key={row.id}/>)}
        </div>
      </> : <small>没有可用稿件，访客页将收起整个楼层。</small>}
    </section>
  </div>
}

type Props = {
  library:NewsLibrary; value:NewsRules; locked:boolean; dirty:boolean
  change:(rules:NewsRules) => void; open:(row:NewsEntry) => void; publish:() => void
}
export function NewsDisplay({library,value,locked,dirty,change,open,publish}:Props) {
  const [mode,setMode] = useState<Mode>('draft')
  const [device,setDevice] = useState<Device>()
  const [choosing,choose] = useState(false)
  const selector = useRef<HTMLSelectElement>(null)
  const rows = newsRows(library,value,mode)
  const choices = newsRows(library,value,'draft')
  const first = rows[0]
  const entry = library.entries.find(row => row.id === first?.id)
  const writable = library.design && !locked
  const invalidLead = !!value.leadId && !choices.some(row => row.id === value.leadId)
  function patch(next:Partial<NewsRules>) { if (writable) change({...value,...next}) }
  return <div className={d.grid}>
    <div className={d.stack}>
      <section className={a.panel}>
        <div className={n.head}>
          <div className={s.row}><h2>首页预览</h2><span className={d.blue}>{modes[mode]}</span></div>
          <div className={d.segment} role="group" aria-label="预览设备">
            {(Object.keys(devices) as Device[]).map(key => {
              const Icon = devices[key]
              return <button type="button" key={key} aria-label={{desktop:'电脑',tablet:'平板',phone:'手机'}[key]}
                data-width={key} aria-pressed={device ? device === key : undefined} onClick={() => setDevice(key)}>
                <Icon size={16}/>
              </button>
            })}
          </div>
        </div>
        <NewsShelf rows={rows} rules={value} device={device}/>
        <div className={d.foot}><span>模拟展示</span>
          <div className={d.segment} role="group" aria-label="模拟展示">
            {(Object.keys(modes) as Mode[]).map(key => <button type="button" key={key} aria-pressed={mode === key}
              onClick={() => setMode(key)}>{modes[key]}</button>)}
          </div>
        </div>
      </section>
      {library.ruilaiDesign && library.design && <details className={a.panel}>
        <summary>瑞来 D · 内部样刊</summary>
        <RuilaiSampleIssue/>
      </details>}
      <section className={a.panel}>
        <div className={n.head}><h2>主推稿件</h2>
          {library.design && value.order === 'recommended' && <button type="button" className={s.action} disabled={locked}
            onClick={() => {choose(true);requestAnimationFrame(() => selector.current?.focus())}}>更换稿件</button>}
        </div>
        {first && entry && <div className={d.lead}>
          {first.coverUrl && <img src={first.coverUrl} alt="" referrerPolicy="no-referrer"/>}
          <div><h3>{first.title}</h3><small>
            {first.publishedAt.slice(0,10)}　{mode === 'draft' ? statusOf(entry) : '已发布'}
            {mode === 'draft' && entry.translationState && entry.translationState !== 'checked' &&
              <span className={n.tag} data-warning>{translationOf(entry)}</span>}
          </small></div>
          <button type="button" className={s.action} disabled={locked || dirty} onClick={() => open(entry)}>打开原稿</button>
        </div>}
        {value.order === 'recommended' && (choosing || invalidLead) && <label className={d.tip}>选择主推稿件
          <select ref={selector} value={value.leadId ?? ''} disabled={!writable} onChange={e => {
            patch({leadId:e.target.value || null});choose(false)
          }}>
            <option value="">按推荐与刊发日自动补位</option>
            {invalidLead && <option value={value.leadId!} disabled>原稿已不可用</option>}
            {choices.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}
          </select>
        </label>}
        <small className={d.tip}>{invalidLead ? '原主推稿件已不可用，请更换或选自动补位。' :
          !first ? '没有符合条件的稿件。' : mode === 'draft' ? '未发布稿件仅在内部预览中显示。' :
            '仅使用已发布的内容，撤稿后按排序补位。'}</small>
      </section>
    </div>
    <section className={a.panel}>
      <div className={n.head}><h2>展示规则</h2><span className={n.tag}>新闻中心</span></div>
      <fieldset className={d.rules} disabled={!writable}>
        <div className={d.source}>内容来源<span>新闻</span></div>
        <label>选择栏目<select value={value.category} onChange={e => {
          patch({category:e.target.value as NewsRules['category'],leadId:null});choose(false)
        }}>
          <option value="all">全部栏目</option>
          {Object.entries(newsCategories).map(([key,title]) => <option key={key} value={key}>{title}</option>)}
        </select></label>
        <div className={d.half}>
          <label>排序<select value={value.order} onChange={e => {
            patch({order:e.target.value as NewsRules['order'],leadId:null});choose(false)
          }}>
            <option value="recommended">手动推荐</option><option value="latest">最新刊发</option>
          </select></label>
          <label>展示数量<select value={value.limit} onChange={e => patch({limit:Number(e.target.value)})}>
            {Array.from({length:12},(_,i) => <option key={i} value={i+1}>{i+1} 篇</option>)}
          </select></label>
        </div>
        <div className={d.cut}/>
        <div className={d.variants}>版式
          <div role="group" aria-label="版式">
            {(Object.keys(variants) as NewsRules['layout'][]).map(key => <button type="button" key={key}
              aria-pressed={value.layout === key} onClick={() => patch({layout:key})}>
              <b aria-hidden><i/><i/><i/></b>{variants[key]}
            </button>)}
          </div>
        </div>
        <label className={d.toggle}>显示栏目名称<input type="checkbox" role="switch" checked={value.showCategory}
          onChange={e => patch({showCategory:e.target.checked})}/></label>
        <label className={d.toggle}>显示发布日期<input type="checkbox" role="switch" checked={value.showDate}
          onChange={e => patch({showDate:e.target.checked})}/></label>
        <label>没有可用稿件时<select disabled><option>收起整个楼层</option></select></label>
        <Notice>本页只保存展示规则。标题和正文请在内容列表修改。</Notice>
      </fieldset>
      {library.publishRules && library.rulesRevision > 0 && !dirty &&
        <div className={d.publish}><button type="button" disabled={locked || invalidLead} className={s.primary}
          onClick={publish}>检查并发布展示规则</button></div>}
    </section>
  </div>
}
