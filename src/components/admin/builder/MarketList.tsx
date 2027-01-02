'use client'

import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type { MarketDraft, MarketEntry, MarketKind, MarketLibrary, MarketView } from '../../../lib/builder/market-contract'
import { decodeRoutePath } from '../../../lib/site/routes'
import { scheduleTime } from './ReleaseSchedule'
import s from './studio.module.css'
import a from './management.module.css'
import h from './product-header.module.css'
import n from './news-desk.module.css'

export const marketViews:Record<MarketView,{title:string;kinds:MarketKind[]}> = {
  prices:{title:'价格与有效期',kinds:['quote']},
  procurement:{title:'招采公告与结果',kinds:['notice','result']},
  disclosures:{title:'公示与披露',kinds:['disclosure','report']},
}
export const marketKinds:Record<MarketKind,string> = {
  quote:'报价',notice:'采购公告',result:'采购结果',disclosure:'公示披露',report:'披露报告',
}
export const marketStatus:Record<MarketEntry['status'],string> = {
  draft:'草稿',submitted:'待核准',scheduled:'已排期',published:'已发布',expired:'已到期',withdrawn:'已撤回',paused:'暂停待核',
}
export const marketTime = (time:string) => Number.isFinite(Date.parse(time)) ? scheduleTime(time) : '未填写'
export const editableMarket = (row:MarketEntry) => row.canEdit && row.status !== 'scheduled' &&
  !(row.draft.kind === 'quote' && (row.live || row.status === 'withdrawn' || row.status === 'expired'))
export function marketTitle(draft:MarketDraft,library:MarketLibrary) {
  if (draft.kind !== 'quote') return draft.title || marketKinds[draft.kind]
  const product = library.products.find(row => row.id === draft.product)
  const form = product?.forms.find(item => item.key === draft.formKey)
  return [product?.name || '产品 #' + draft.product,form?.name || draft.formKey,draft.gradeName].filter(Boolean).join(' · ')
}

export function VisitorLink({slug,path}:{slug:string;path?:string}) {
  if (!path || !decodeRoutePath(path.split(/[?#]/,1)[0])?.startsWith('/sites/' + slug + '/')) return null
  return <a target="_blank" rel="noopener noreferrer" href={path}>查看本站访客页</a>
}

const menus = [
  {key:'all',label:'全部记录',icon:'assignment'},
  {key:'pending',label:'待核队列',icon:'checklist'},
  {key:'term',label:'计划与到期',icon:'calendar_month'},
  {key:'withdrawn',label:'撤回记录',icon:'undo'},
] as const
type Menu = typeof menus[number]['key']
const matches = (row:MarketEntry,menu:Menu) => {
  switch (menu) {
    case 'all':return true
    case 'pending':return row.status === 'submitted' || row.status === 'paused'
    case 'term':return row.status === 'scheduled' || row.status === 'expired' ||
      !!(row.live && (row.live.kind === 'quote' ? row.live.validUntil : row.live.until || row.live.attachmentsUntil))
    case 'withdrawn':return row.status === 'withdrawn' || row.history.some(item => item.action === '撤回公开')
  }
}

type Props = {initialProductId?:string;library:MarketLibrary;kind:MarketView;locked:boolean;open:(entry:MarketEntry)=>void}
export function MarketList({library,kind,locked,open,initialProductId}:Props) {
  const [menu,setMenu] = useState<Menu>('all')
  const [search,query] = useState('')
  const [category,filter] = useState(initialProductId ?? '')
  const [drafts,setDrafts] = useState(false)
  const term = search.trim().toLowerCase()
  const {title,kinds} = marketViews[kind]
  const all = library.entries.filter(row => kinds.includes(row.draft.kind))
  const pending = all.filter(row => matches(row,'pending')).length
  const prices = kind === 'prices'
  const rows = all.filter(row => {
    const draft = row.draft
    if (!matches(row,menu) || drafts && row.status !== 'draft' ||
        category && category !== (draft.kind === 'quote' ? String(draft.product) : draft.kind)) return false
    const fields = draft.kind === 'quote' ? [draft.gradeCode,draft.unit,draft.currency,draft.deliveryPlace,draft.quoteKind] :
      [draft.code,draft.originCode,...draft.attachments.map(file => file.title)]
    return !term || [marketTitle(draft,library),...fields].some(field => field.toLowerCase().includes(term))
  })
  function navigate(next:Menu) {setMenu(next);setDrafts(false)}
  const placeholder = prices ? '搜索产品、牌号或单位' : '搜索标题、编号或附件'
  return <div className={n.layout}>
    <nav className={a.panel + ' ' + n.nav} aria-label={title}>
      <h2>{prices ? '报价管理' : '内容管理'}</h2>
      <div className={n.modes}>
        {menus.map(({key,label,icon}) => <button type="button" key={key} aria-pressed={menu === key} disabled={locked}
          onClick={() => navigate(key)}><SymbolIcon name={icon}/>{label}
          {key === 'pending' && pending > 0 && <strong>{pending}</strong>}
        </button>)}
      </div>
      <select aria-label="记录范围" value={menu} disabled={locked} onChange={e => navigate(e.target.value as Menu)}>
        {menus.map(({key,label}) => <option key={key} value={key}>{label}{key === 'pending' && pending ? ' · ' + pending : ''}</option>)}
      </select>
    </nav>
    <section className={a.panel + ' ' + n.list} aria-label={title}>
      <div className={n.tools}>
        <div className={n.query}><span className={h.searchIcon}><SymbolIcon name="search"/></span>
          <input type="search" aria-label={placeholder} placeholder={placeholder} value={search} onChange={e => query(e.target.value)}/>
        </div>
        <select value={category} aria-label={prices ? '选择产品' : '选择栏目'} onChange={e => filter(e.target.value)}>
          <option value="">{prices ? '全部产品' : '全部栏目'}</option>
          {prices && category && !library.products.some(item => String(item.id) === category) &&
            <option value={category} disabled>原产品不可用</option>}
          {prices ? library.products.map(item => <option key={item.id} value={item.id}>{item.name}</option>) :
            kinds.filter(key => library.create.includes(key) || all.some(row => row.draft.kind === key))
              .map(key => <option key={key} value={key}>{marketKinds[key]}</option>)}
        </select>
        {menu === 'all' && <label className={s.check}><input type="checkbox" checked={drafts}
          onChange={e => setDrafts(e.target.checked)}/>仅看草稿</label>}
      </div>
      <div className={n.entry + ' ' + n.labels}>
        <span>{prices ? '产品与报价' : '标题与栏目'}</span><span>{prices ? '计价口径' : '编号'}</span><span>状态</span><span>操作</span>
      </div>
      {rows.map(row => {
        const draft = row.draft
        const quote = draft.kind === 'quote'
        const icon = quote ? 'receipt_long' : draft.kind === 'notice' || draft.kind === 'result' ? 'campaign' : 'file_copy'
        const time = quote ? draft.quotedAt : draft.publishedAt
        const end = quote ? draft.validUntil : draft.until
        const waiting = matches(row,'pending')
        return <article key={row.id} className={n.entry}>
          <div className={n.info}>
            <div className={n.art}><SymbolIcon name={icon}/></div>
            <div><h3><button type="button" disabled={locked} onClick={() => open(row)}>{marketTitle(draft,library)}</button></h3>
              <small>{quote ? draft.quoteKind : marketKinds[draft.kind]} · {marketTime(time)}{end && ' 至 ' + marketTime(end)}</small>
              {!quote && draft.kind === 'result' && <small>原公告　{draft.originCode}</small>}
            </div>
          </div>
          <span className={n.language}>{quote ? draft.price > 0 ? draft.price + ' ' + draft.currency + '/' + draft.unit : '未填写' : draft.code}</span>
          <div className={n.status}><span className={n.tag} data-warning={waiting || row.status === 'draft'}>
            {marketStatus[row.status]}
          </span></div>
          <div className={n.actions}><button type="button" className={s.action} disabled={locked} onClick={() => open(row)}>
            {waiting && row.canPublish ? '去核对' : editableMarket(row) ? '编辑' : '查看'}
          </button></div>
        </article>
      })}
      {!rows.length && <div className={a.body} role="status">
        {term || category || drafts || menu !== 'all' ? '没有符合筛选条件的记录。' : prices ? '本站暂无报价。' : '本站暂无可查看的记录。'}
      </div>}
      <footer className={n.foot}><small>时间均为北京时间。草稿和待核修改不会替换公开版。</small><small>共 {rows.length} 条</small></footer>
    </section>
  </div>
}
