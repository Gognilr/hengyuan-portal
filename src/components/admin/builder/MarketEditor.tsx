'use client'

import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type {
  MarketDraft, MarketEntry, MarketLibrary, MarketOperation, QuoteDraft,
} from '../../../lib/builder/market-contract'
import { duplicateSource, quoteIssue, quoteKey, quoteOverlap } from '../../../lib/trust/quotes'
import { ruilaiDisclosureDraft } from '../../../lib/site/ruilai-procurement-disclosure'
import type { SiteContext } from './contracts'
import { BulletinFields, marketSave, QuoteFields, type MarketInput } from './MarketFields'
import { editableMarket, marketKinds, marketStatus, marketTime, marketTitle, VisitorLink } from './MarketList'
import { Dialog, Notice } from './ui'
import a from './management.module.css'
import n from './news-desk.module.css'
import s from './studio.module.css'

type Props = {
  site:SiteContext; library:MarketLibrary; entry?:MarketEntry; draft:MarketInput; locked:boolean; dirty:boolean
  change:(draft:MarketInput)=>void; save:(draft:MarketDraft)=>void; back:()=>void
  renew:(source:QuoteDraft)=>void; review:(operation:MarketOperation)=>void; cancel:()=>void
}

function QuoteScope({draft,library,entry,dirty}:Pick<Props,'library'|'entry'|'dirty'> & {draft?:QuoteDraft}) {
  const target = draft && {...draft,site:library.siteId}
  const current = !target ? [] : library.entries.flatMap(row => {
    const quote = row.status === 'scheduled' ? row.draft : row.live
    if (row.id === entry?.id || quote?.kind !== 'quote' || row.status === 'withdrawn' ||
        quote.productRevision !== target.productRevision) return []
    const other = {...quote,site:library.siteId}
    if (quoteIssue(other) || quoteKey(other) !== quoteKey(target)) return []
    return [{
      id:row.id,label:quote.sourceRef + ' · ' + marketTime(quote.quotedAt),
      overlap:quoteOverlap(other,target),duplicate:duplicateSource(other,target),scheduled:row.status === 'scheduled',
    }]
  })
  return <details className={a.panel + ' ' + n.impact} open>
    <summary>可比报价</summary>
    <small>只比较本站同产品、形态、规格、币种、单位、税费、交付地、交付条件和报价种类的记录。</small>
    {current.length > 0 ? current.map(item => <div key={item.id}>
      <small>{item.label}{item.scheduled && ' · 已排期'}</small>
      {item.overlap && <Notice tone="warning">同口径时段重叠，请先核对有效期。</Notice>}
      {item.duplicate && <Notice tone="warning">同口径已有此来源，请核对本次独立依据。</Notice>}
    </div>) : !dirty && !!entry?.comparable.length ?
      entry.comparable.map((label,i) => <small key={i}>{label}</small>) :
      <small>{target ? '可见记录中暂无同口径报价。' : '补齐报价条件后可查看同口径记录。'}</small>}
    <small>以发布前检查为准。报价不能证明可供。</small>
  </details>
}

function Scope({library,entry,draft,site}:Pick<Props,'library'|'entry'|'draft'|'site'>) {
  const linked = draft.kind === 'notice' && entry?.nativeId && library.entries.flatMap(row =>
    row.live?.kind === 'result' && row.live.originId === entry.nativeId && row.status !== 'withdrawn'
      ? [row.live.code + ' · ' + row.live.title] : [])
  return <details className={a.panel + ' ' + n.impact} open>
    <summary>会影响哪里</summary>
    <small>{site.name} · {marketKinds[draft.kind]}</small>
    {draft.kind === 'quote' ? <>
      <small>当期报价 · 截止后退出当期</small>
      <small>历史报价 · {draft.historyPublic ? '核准后允许保留' : '不公开本条历史'}</small>
    </> : <>
      {draft.kind === 'notice' && <small>原公告和结果分别核准，撤回原公告会影响关联结果。</small>}
      {linked && linked.map((label,i) => <small key={i}>关联结果 · {label}</small>)}
      {draft.kind === 'result' && <small>只撤回结果时，结果正文、专有附件和旧链接一同失效，原公告保留。</small>}
      {draft.until && <small>到期后{draft.archive === 'hide' ? '全部隐藏' : '保留标题、编号、日期和更正关系'}。</small>}
      <small>公开附件 · {draft.attachments.length} 份{draft.attachmentsUntil && ' · 截止 ' + marketTime(draft.attachmentsUntil)}</small>
    </>}
    {site.published && site.state === 'active' && entry?.live && entry.status !== 'withdrawn' &&
      <VisitorLink slug={site.slug} path={entry.visitorPath}/>}
  </details>
}

export function MarketEditor(props:Props) {
  const {site,library,entry,draft,locked,dirty,change,save,back,review,cancel,renew} = props
  const [confirm,ask] = useState<'cancel'|'save'>()
  const editable = entry ? editableMarket(entry) : library.create.includes(draft.kind)
  const ready = entry && !entry.needsSave && (entry.status === 'draft' || entry.status === 'submitted' ||
    entry.status === 'paused' && (!entry.live || entry.canPublish))
  const resave = entry?.needsSave || entry?.status === 'withdrawn' || entry?.status === 'submitted'
  const live = entry?.live
  const source = live?.kind === 'quote' && entry?.status !== 'withdrawn' && library.create.includes('quote') &&
    library.products.some(row => row.id === live.product && row.revision === live.productRevision) &&
    !quoteIssue({...live,site:library.siteId}) ? live : undefined
  const candidate = marketSave(draft,library)
  const blocked = locked || dirty
  return <div className={s.stack}>
    {entry?.message && <Notice tone="warning">{entry.message}</Notice>}
    {entry?.needsSave && <Notice>原稿尚未在工作室保存，请先保存为待核稿。</Notice>}
    {entry?.status === 'scheduled' && <Notice>已排期。需要调整时，先取消本次计划。</Notice>}
    {entry?.status === 'submitted' && editable && <Notice>当前版本已送核。再次保存后需重新送核。</Notice>}
    {source && <Notice>续报只复制适用条件，请重新填写单价、独立依据、有效期和历史公开范围。</Notice>}
    <div className={a.layout}>
      <section className={a.panel}>
        <div className={a.head}><h2>{marketKinds[draft.kind]}</h2>
          <small>{entry && 'v' + entry.revision + ' · '}{dirty ? '尚未保存' : entry ? marketStatus[entry.status] : '新建'}</small>
        </div>
        <fieldset className={n.copy} disabled={locked || !editable}>
          <small>以下时间均为北京时间。生效时间在将来时，核准后按计划生效。</small>
          {library.ruilaiDesign && !entry && draft.kind==='disclosure' && editable &&
            !draft.title && !draft.content && !draft.summary && !draft.slug && !draft.correctionOf &&
            <button type="button" className={s.action} onClick={()=>{
              const {title,slug,summary,content} = ruilaiDisclosureDraft
              change({...draft,title,slug,summary,content})
            }}>从瑞来 D 环评公示原稿填写正文</button>}
          {draft.kind === 'quote' ? <QuoteFields {...{draft,library,change}}/> :
            <BulletinFields {...{draft,library,change,entry}}/>}
        </fieldset>
      </section>
      <aside className={s.stack}>
        <Scope {...{library,site,entry,draft}}/>
        {draft.kind === 'quote' && <QuoteScope {...{library,entry,dirty}}
          draft={typeof candidate !== 'string' && candidate.kind === 'quote' ? candidate : undefined}/>}
        {!!entry?.history.length && <details className={a.panel + ' ' + n.impact} open>
          <summary>操作记录</summary>
          {entry.history.map((item,i) => <small key={i}>v{item.revision} · {item.action} · {marketTime(item.time)}</small>)}
        </details>}
      </aside>
    </div>
    {editable && (dirty || resave) && typeof candidate === 'string' && <Notice tone="warning">{candidate}</Notice>}
    <div className={n.bar}>
      <button type="button" onClick={back} disabled={locked}>返回列表</button>
      {entry?.canCancel && <button type="button" disabled={blocked} onClick={() => ask('cancel')}>取消排期</button>}
      {entry?.canWithdraw && live && <button type="button" className={s.danger} disabled={blocked}
        onClick={() => review('withdraw')}>{live.kind === 'quote' ? '停报' : '撤回' + marketKinds[live.kind]}</button>}
      {source && <button type="button" className={s.primary} disabled={blocked} onClick={() => renew(source)}>续报</button>}
      {ready && editable && entry.status !== 'submitted' && <button type="button" disabled={blocked}
        onClick={() => review('submit')}>提交核对</button>}
      {ready && entry.canPublish && <button type="button" className={editable && (dirty || resave) ? undefined : s.primary} disabled={blocked}
        onClick={() => review('publish')}>检查并发布</button>}
      {editable && <button type="button" className={ready && entry.canPublish && !dirty && !resave ? undefined : s.primary}
        disabled={locked || !dirty && !resave || typeof candidate === 'string'} onClick={() => {
          if (typeof candidate !== 'string') {
            if (entry?.status === 'submitted') ask('save')
            else save(candidate)
          }
        }}><SymbolIcon name="save"/>{entry?.needsSave || entry?.status === 'withdrawn' ? '保存为待核稿' : '保存草稿'}</button>}
    </div>
    {confirm && entry && <Dialog title={confirm === 'cancel' ? '取消排期' : '保存并撤销送核'} close={() => ask(undefined)}>
      <strong>{site.name} · {marketTitle(entry.draft,library)} · v{entry.revision}</strong>
      <p>{confirm === 'cancel' ? '取消这条记录的发布计划，保留草稿。' : '保存更改后，原送核版本失效，公开版不变。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => ask(undefined)}>返回核对</button>
        <button type="button" disabled={locked} className={confirm === 'cancel' ? s.danger : s.primary} onClick={() => {
          ask(undefined)
          if (confirm === 'cancel') cancel()
          else if (typeof candidate !== 'string') save(candidate)
        }}>{confirm === 'cancel' ? '确认取消排期' : '确认保存草稿'}</button>
      </div>
    </Dialog>}
  </div>
}
