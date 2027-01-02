'use client'

import React, { useEffect, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type { MarketCheck, MarketDraft, MarketEntry, MarketLibrary, MarketOperation } from '../../../lib/builder/market-contract'
import type { SiteContext } from './contracts'
import { marketKinds, marketTime, marketTitle, VisitorLink } from './MarketList'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import c from './candidate-comparison.module.css'
import n from './news-desk.module.css'
import r from './news-review.module.css'

type Props = {
  site:SiteContext; library:MarketLibrary; entry:MarketEntry; locked:boolean
  operation:MarketOperation; back:()=>void; check:()=>Promise<MarketCheck|undefined>
  submit:(revisionSet:MarketCheck['revisionSet'])=>void
}

function Summary({draft,library,expired,current}:{
  draft:MarketDraft;library:MarketLibrary;expired:boolean;current:boolean
}) {
  const title = marketTitle(draft,library)
  if (draft.kind === 'quote') return <article className={n.visitor}>
    <header><p>{expired ? '历史报价' : draft.quoteKind}</p><h3>{title}</h3></header>
    <section>
      <p>{draft.price > 0 ? draft.price + ' ' + draft.currency + '/' + draft.unit : '未填写单价'} · {draft.taxBasis}</p>
      <p>{draft.deliveryPlace} · {draft.deliveryTerm}</p>
      <p>{marketTime(draft.quotedAt)} 至 {marketTime(draft.validUntil)}</p>
      <p>来源　{draft.sourceRef}</p>{draft.note && <p>{draft.note}</p>}
    </section>
  </article>
  return <article className={n.visitor}>
    <header><p>{marketKinds[draft.kind]}</p><h3>{title}</h3></header>
    <section><p>{draft.code} · {marketTime(draft.publishedAt)}</p></section>
    {!expired && <section>
      {draft.noticeStage && <p>{draft.noticeStage === 'bidding' ? '招采中' : '已截止'}</p>}
      {draft.originCode && <p>原公告　{draft.originCode}</p>}
      {draft.deadline && <p>业务截止　{marketTime(draft.deadline)}</p>}
      {draft.correction && <p>更正说明　{draft.correction}</p>}
      {draft.summary && <p>{draft.summary}</p>}
      {draft.content && <p>{draft.content}</p>}
      {(!draft.attachmentsUntil || Date.parse(draft.attachmentsUntil) > Date.now()) &&
        draft.attachments.map(file => !current || library.files.some(row => row.id === file.mediaId && row.revision === file.mediaRevision)
          ? <p key={file.mediaId}>{file.title} · {file.revision}</p> : null)}
    </section>}
  </article>
}

export function MarketReview({site,library,entry,locked,operation,back,check,submit}:Props) {
  const [candidate,setCandidate] = useState<MarketCheck>()
  const [expired,setExpired] = useState(false)
  const [confirm,ask] = useState(false)
  const [phone,setPhone] = useState(false)
  const [expanded,show] = useState<'before'|'after'>()
  const withdrawal = operation === 'withdraw'
  const submitting = operation === 'submit'
  const {draft,live} = entry
  const subject = withdrawal && live ? live : draft
  const elapsed = entry.status === 'expired' || !!live && Date.parse(live.kind === 'quote' ? live.validUntil : live.until) <= Date.now()
  const paused = entry.status === 'paused' && live?.kind === 'result' && !entry.canPublish
  const before = !paused && live && (!elapsed || (live.kind === 'quote' ? live.historyPublic : live.archive === 'title')) ? live : undefined
  const after = withdrawal ? undefined : draft
  const details = expanded === 'before' ? before : after
  const action = submitting ? '提交核对' : withdrawal ? subject.kind === 'quote' ? '停报' : '撤回' + marketKinds[subject.kind] :
    candidate?.runAt ? '核准排期' : '核准发布'
  const until = candidate ? Math.min(Date.parse(candidate.expiresAt),candidate.runAt ? Date.parse(candidate.runAt) : Infinity) : 0
  const message = submitting ? '只提交当前保存的版本，公开版不变。' : withdrawal ?
    subject.kind === 'result' ? '撤回结果、结果专有附件和旧链接，原公告保留。' :
    subject.kind === 'notice' ? '撤回原公告和专有附件，关联结果将受影响。' :
    subject.kind === 'quote' ? '停止这条报价，撤销其当期和历史公开范围。' : '撤回这条披露及其公开附件。' :
    '只核准本次所列内容。请核对有效期、依据和公开范围。'
  useEffect(() => {
    if (!candidate) return
    function expire() {
      if (Date.now() >= until) {setExpired(true);ask(false)}
    }
    const timeout = setTimeout(expire,Math.max(0,until - Date.now()))
    document.addEventListener('visibilitychange',expire)
    return () => {clearTimeout(timeout);document.removeEventListener('visibilitychange',expire)}
  },[candidate,until])
  async function prepare() {
    setCandidate(undefined);setExpired(false)
    const result = await check()
    if (result) setCandidate(result)
  }
  function commit() {
    if (locked || !candidate || expired || !confirm) return
    ask(false)
    if (Date.now() >= until) {setExpired(true);return}
    setCandidate(undefined)
    submit(candidate.revisionSet)
  }
  function frame(value:MarketDraft|undefined,current:boolean) {
    if (!value) return <span className={c.empty}>{current ? paused ? '已暂停公开' : elapsed ? '已到期，停止公开' : '尚未公开' : '撤回后停止展示'}</span>
    return <div className={r.mini} data-phone={phone}>
      <Summary draft={value} library={library} current={current} expired={current && elapsed}/>
    </div>
  }
  return <div className={r.grid}>
    <section className={c.compare} aria-label="公开前后对比">
      <header className={c.heading}>
        <div><h2>{marketTitle(subject,library)}</h2>
          {candidate && <span className={c.count}>{candidate.fields.filter(row => row.before !== row.after).length} 处修改</span>}
        </div>
        <div className={c.switcher} role="group" aria-label="对比设备">
          <button type="button" aria-label="电脑" aria-pressed={!phone} onClick={() => setPhone(false)}><SymbolIcon name="desktop_windows"/><span>电脑</span></button>
          <button type="button" aria-label="手机" aria-pressed={phone} onClick={() => setPhone(true)}><SymbolIcon name="smartphone"/><span>手机</span></button>
        </div>
      </header>
      <div className={c.pair}>
        <section><div className={c.caption}><b>当前公开</b>
          {before && <button type="button" aria-label="展开当前公开内容" onClick={() => show('before')}><SymbolIcon name="visibility"/></button>}
        </div><div className={c.shot}>{frame(before,true)}</div></section>
        <section data-version="draft"><div className={c.caption}>
          <b>{withdrawal ? '撤回后' : '本次草稿'}<span className={c.version}>v{entry.revision}</span></b>
          {after && <button type="button" aria-label="展开本次草稿" onClick={() => show('after')}><SymbolIcon name="visibility"/></button>}
        </div><div className={c.shot}>{frame(after,false)}</div></section>
      </div>
      {candidate ? <div className={c.matrix} role="table" aria-label="逐字段核对">
        {candidate.fields.map(field => <div className={c.record + ' ' + r.record} role="row" key={field.path}>
          <div role="rowheader"><SymbolIcon name="format_align_left"/>{field.label}</div>
          <span role="cell" aria-label={'当前公开，' + (field.before || '空')}>{field.before || '（空）'}</span>
          <strong role="cell" data-unchanged={field.before === field.after} aria-label={'本次内容，' + (field.after || '空')}>
            {field.after || '（空）'}
          </strong>
        </div>)}
      </div> : <p className={c.pending}>开始检查后，逐字段核对公开前后的差异。</p>}
      <footer className={c.footer}>
        <span><SymbolIcon name="check_circle"/>已保存</span>
        <div><button type="button" className={c.edit} disabled={locked} onClick={back}>返回编辑</button>
          {after && <button type="button" onClick={() => show('after')}><SymbolIcon name="visibility"/>文字预览</button>}
        </div>
      </footer>
    </section>
    <div className={r.side}>
      <section className={a.panel}>
        <div className={n.head}><h2>{submitting ? '提交范围' : withdrawal ? '撤回范围' : '发布范围'}</h2></div>
        <div className={r.scope}>
          <div className={r.identity}><b>{site.name}</b><small>/sites/{site.slug}</small></div>
          <div className={r.key}><span>操作对象</span><b>本条{marketKinds[subject.kind]}</b></div>
          <div className={r.key}><span>涉及语言</span><b>中文</b></div>
          <div className={r.key}><span>保留原样</span><b>站点外观、导航</b></div>
          {candidate && <div className={r.ranking}>
            {candidate.impacts.map((text,i) => <small key={i}>{text}</small>)}
            <small>访客位置　{candidate.visitorPath}</small>
          </div>}
          {site.published && site.state === 'active' && before && <VisitorLink path={entry.visitorPath} slug={site.slug}/>}
        </div>
      </section>
      <section className={a.panel}>
        <div className={n.head}><h2>{action}前核对</h2></div>
        <div className={r.checks}>
          <Notice tone={expired || withdrawal ? 'warning' : 'info'}>{expired ? '检查已到期，请重新检查。' : message}</Notice>
          {candidate?.runAt && <small>计划生效　{marketTime(candidate.runAt)}（北京时间）</small>}
          {candidate && !expired ?
            <button type="button" className={withdrawal ? s.danger : s.primary} disabled={locked} onClick={() => ask(true)}>{action}</button> :
            <button type="button" className={s.primary} disabled={locked} onClick={() => void prepare()}>
              {expired ? '重新检查' : submitting ? '开始提交检查' : withdrawal ? '开始撤回检查' : '开始发布检查'}
            </button>}
        </div>
      </section>
    </div>
    {expanded && details && <Dialog title={expanded === 'before' ? '当前公开内容' : '本次草稿'} size="wide" close={() => show(undefined)}>
      <Summary draft={details} library={library} current={expanded === 'before'} expired={expanded === 'before' && elapsed}/>
    </Dialog>}
    {confirm && candidate && !expired && <Dialog title={'确认' + action} close={() => ask(false)}>
      <strong>{site.name} · {marketTitle(subject,library)} · v{entry.revision}</strong>
      <Notice tone={withdrawal ? 'warning' : 'info'}>{message}</Notice>
      {candidate.runAt && <p>计划生效　{marketTime(candidate.runAt)}（北京时间）</p>}
      <div className={s.row}>
        <button type="button" onClick={() => ask(false)}>返回核对</button>
        <button type="button" disabled={locked} className={withdrawal ? s.danger : s.primary} onClick={commit}>确认{action}</button>
      </div>
    </Dialog>}
  </div>
}
