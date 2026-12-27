'use client'

import React from 'react'
import type {
  BulletinDraft, MarketDraft, MarketEntry, MarketFile, MarketKind, MarketLibrary, QuoteDraft,
} from '../../../lib/builder/market-contract'
import { quoteIssue } from '../../../lib/trust/quotes'
import { marketKinds } from './MarketList'
import { Notice } from './ui'
import s from './studio.module.css'
import n from './news-desk.module.css'

type QuoteInput = Omit<QuoteDraft,'price'|'currency'> & {price:string;currency:QuoteDraft['currency']|''}
export type MarketInput = QuoteInput | BulletinDraft

export function startMarketDraft(kind:MarketKind,renew?:QuoteDraft):MarketInput {
  if (kind === 'quote') return {
    kind,product:renew?.product ?? 0,productRevision:renew?.productRevision ?? '',formKey:renew?.formKey ?? '',
    gradeCode:renew?.gradeCode ?? '',gradeName:renew?.gradeName ?? '',unitCode:renew?.unitCode ?? '',unit:renew?.unit ?? '',
    currency:renew?.currency ?? '',quoteKind:renew?.quoteKind ?? '',taxBasis:renew?.taxBasis ?? '',
    deliveryPlace:renew?.deliveryPlace ?? '',deliveryTerm:renew?.deliveryTerm ?? '',
    price:'',quotedAt:'',validUntil:'',sourceRef:'',note:'',historyPublic:false,
  }
  return {kind,title:'',code:'',slug:'',summary:'',content:'',publishedAt:'',deadline:'',until:'',archive:'hide',
    attachmentsUntil:'',originId:null,originCode:'',correctionOf:null,correction:'',reportCategory:'periodic',attachments:[]}
}

export function editMarketDraft(draft:MarketDraft):MarketInput {
  return draft.kind === 'quote' ? {...draft,price:draft.price > 0 ? String(draft.price) : ''} : draft
}

// 比较十进制有效数字和小数点位置，避免金额在转成 JSON 数值时被静默舍入。
function decimal(value:string) {
  const [mantissa,exp] = value.split('e')
  const [whole,fraction=''] = mantissa.split('.')
  const digits = (whole + fraction).replace(/^0+/,'')
  return digits.replace(/0+$/,'') + 'e' + (digits.length - fraction.length + Number(exp ?? 0))
}

export function marketSave(input:MarketInput,library:MarketLibrary):MarketDraft|string {
  if (input.kind !== 'quote') {
    if (input.kind === 'notice' && !input.noticeStage) return '请选择原公告阶段。'
    if (input.attachments.some(file => !library.files.some(row => row.id === file.mediaId && row.revision === file.mediaRevision))) {
      return '附件已换版或不再可选，请移除旧附件后重新核对。'
    }
    return input
  }
  if (!input.currency) return '请选择报价币种。'
  const product = library.products.find(row => row.id === input.product)
  if (!product || product.revision !== input.productRevision) return '请选择本站当前公开的产品版本。'
  if (product.forms.length ? !product.forms.some(row => row.key === input.formKey) : !!input.formKey) return '请核对交付形态。'
  if (product.grades.length && !product.grades.some(row => row.code === input.gradeCode)) return '请选择产品牌号。'
  const price = Number(input.price)
  if (!/^([0-9]+(\.[0-9]*)?|\.[0-9]+)(e[+-]?[0-9]+)?$/.test(input.price) || !Number.isFinite(price) || price <= 0) {
    return '请填写大于零的参考单价。'
  }
  if (decimal(input.price) !== decimal(String(price))) return '当前精度无法原样保存单价，请核对金额。'
  const draft:QuoteDraft = {...input,currency:input.currency,price}
  return quoteIssue({...draft,site:library.siteId}) ?? draft
}

// 操作设备的系统时区可能不同。界面统一使用北京时间，提交 UTC 时间。
function MarketDate({label,value,change,day=false}:{label:string;value:string;change:(value:string)=>void;day?:boolean}) {
  const time = Date.parse(value)
  const local = Number.isFinite(time) ? new Date(time+8*3600000).toISOString().slice(0,day ? 10 : -1) : ''
  return <label>{label}
    <input type={day ? 'date' : 'datetime-local'} step={day ? undefined : 'any'} value={local} onChange={e => {
      const next = e.target.value ? Date.parse(e.target.value + (day ? 'T00:00:00' : '') + '+08:00') : NaN
      change(Number.isFinite(next) ? new Date(next).toISOString() : '')
    }}/>
  </label>
}

type Fields<T> = {draft:T;library:MarketLibrary;change:(draft:T)=>void}
export function QuoteFields({draft,library,change}:Fields<QuoteInput>) {
  const product = library.products.find(row => row.id === draft.product)
  const patch = (values:Partial<QuoteInput>) => change({...draft,...values})
  function selectProduct(id:number) {
    const next = library.products.find(row => row.id === id)
    patch({product:id,productRevision:next?.revision ?? '',formKey:'',gradeCode:'',gradeName:''})
  }
  return <>
    <div className={n.pair}>
      <label>本站产品<select value={draft.product} onChange={e => selectProduct(Number(e.target.value))}>
        <option value={0}>请选择产品</option>
        {!!draft.product && !product && <option value={draft.product} disabled>产品 #{draft.product} 已不可用</option>}
        {library.products.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>交付形态<select value={draft.formKey} disabled={!product?.forms.length}
        onChange={e => patch({formKey:e.target.value})}>
        <option value="">{product && !product.forms.length ? '该产品未分形态' : '请选择交付形态'}</option>
        {draft.formKey && !product?.forms.some(item => item.key === draft.formKey) &&
          <option disabled value={draft.formKey}>{draft.formKey} · 已不可用</option>}
        {product?.forms.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}
      </select></label>
    </div>
    {product && product.revision !== draft.productRevision && <Notice tone="warning">
      产品已换版，请重新核对形态和牌号。
      <button type="button" onClick={() => selectProduct(product.id)}>选用当前产品版本</button>
    </Notice>}
    <div className={n.pair}>
      {product?.grades.length ? <label>商业牌号<select value={draft.gradeCode} onChange={e => {
        const grade = product.grades.find(item => item.code === e.target.value)
        patch({gradeCode:grade?.code ?? '',gradeName:grade?.name ?? ''})
      }}>
        <option value="">请选择牌号</option>
        {draft.gradeCode && !product.grades.some(item => item.code === draft.gradeCode) &&
          <option value={draft.gradeCode} disabled>{draft.gradeCode} · 已不可用</option>}
        {product.grades.map(row => <option key={row.code} value={row.code}>{row.code}　{row.name}</option>)}
      </select></label> : <label>规格编码<input value={draft.gradeCode} onChange={e => patch({gradeCode:e.target.value})}/></label>}
      <label>牌号与规格名称<input value={draft.gradeName} onChange={e => patch({gradeName:e.target.value})}/></label>
      <label>报价种类<input value={draft.quoteKind} onChange={e => patch({quoteKind:e.target.value})}/></label>
      <label>税费口径<input value={draft.taxBasis} onChange={e => patch({taxBasis:e.target.value})}/></label>
      <label>交付地<input value={draft.deliveryPlace} onChange={e => patch({deliveryPlace:e.target.value})}/></label>
      <label>交付条件<input value={draft.deliveryTerm} onChange={e => patch({deliveryTerm:e.target.value})}/></label>
      <label>币种<select value={draft.currency} onChange={e => patch({currency:e.target.value as QuoteInput['currency']})}>
        <option value="">请选择币种</option><option value="CNY">人民币 CNY</option><option value="USD">美元 USD</option>
      </select></label>
      <label>计价单位<input value={draft.unit} onChange={e => patch({unit:e.target.value,unitCode:e.target.value})}/></label>
      <label>参考单价<input inputMode="decimal" value={draft.price} onChange={e => patch({price:e.target.value})}/></label>
      <label>公开来源单号<input value={draft.sourceRef} onChange={e => patch({sourceRef:e.target.value})}/>
        <small>只填允许公开的单号。</small></label>
      <MarketDate label="生效时间" value={draft.quotedAt} change={quotedAt => patch({quotedAt})}/>
      <MarketDate label="截止时间" value={draft.validUntil} change={validUntil => patch({validUntil})}/>
    </div>
    <label>报价说明（选填）<textarea value={draft.note} onChange={e => patch({note:e.target.value})}/></label>
    <label className={s.check}><input type="checkbox" checked={draft.historyPublic}
      onChange={e => patch({historyPublic:e.target.checked})}/>到期后允许在历史报价中公开本条记录</label>
  </>
}

const reportLabels = {periodic:'定期报告',governance:'公司治理与董事会制度',hrc_filing:'海外上市平台 HRC 重大公告',esg:'ESG 与社会责任报告'}
function Attachments({draft,library,change}:Fields<BulletinDraft>) {
  const files = draft.attachments
  const update = (file:MarketFile,patch:Partial<MarketFile>) =>
    change({...draft,attachments:files.map(item => item === file ? {...file,...patch} : item)})
  return <>
    <h3>{draft.kind === 'report' ? '报告原件' : '公开附件'}</h3>
    {files.map(file => {
      const source = library.files.find(row => row.id === file.mediaId && row.revision === file.mediaRevision)
      return <section key={file.mediaId} className={s.stack}>
        <div className={s.split}>
          <strong>{source?.name || '原件已换版或不可选'} · #{file.mediaId} · v{file.mediaRevision}</strong>
          <button type="button" onClick={() => change({...draft,attachments:files.filter(row => row !== file)})}>移除附件</button>
        </div>
        <label>公开文件名<input value={file.title} onChange={e => update(file,{title:e.target.value})}/></label>
        <div className={n.pair}>
          <label>核准版本<input value={file.revision} onChange={e => update(file,{revision:e.target.value})}/></label>
          <MarketDate label="签发日期" day value={file.issuedAt} change={issuedAt => update(file,{issuedAt})}/>
        </div>
      </section>
    })}
    {files.length < (draft.kind === 'report' ? 1 : 20) && <label>添加本站原件
      <select value="" disabled={!library.files.length} onChange={e => {
        const file = library.files.find(row => row.id === Number(e.target.value))
        if (!file || files.some(row => row.mediaId === file.id)) return
        change({...draft,attachments:[...files,{mediaId:file.id,mediaRevision:file.revision,title:'',revision:'',issuedAt:''}]})
      }}>
        <option value="">{library.files.length ? '请选择原件' : '本站暂无可选原件'}</option>
        {library.files.map(file => <option key={file.id} value={file.id} disabled={files.some(item => item.mediaId === file.id)}>
          {file.name} · #{file.id} · v{file.revision}
        </option>)}
      </select>
    </label>}
    {(!!files.length || draft.attachmentsUntil) && <MarketDate label="附件公开截止时间（选填）" value={draft.attachmentsUntil}
      change={attachmentsUntil => change({...draft,attachmentsUntil})}/>}
  </>
}

export function BulletinFields({draft,entry,library,change}:Fields<BulletinDraft> & {entry?:MarketEntry}) {
  const patch = (values:Partial<BulletinDraft>) => change({...draft,...values})
  const report = draft.kind === 'report'
  const result = draft.kind === 'result'
  const disclosure = report || draft.kind === 'disclosure'
  const related = library.entries.flatMap(row => {
    const live = row.live
    return live && live.kind !== 'quote' && live.kind === (result ? 'notice' : draft.kind) && row.nativeId && row.id !== entry?.id &&
      row.status !== 'withdrawn' && (row.status !== 'expired' || !result && live.archive === 'title')
      ? [{id:row.nativeId,code:live.code,title:live.title}] : []
  })
  const targetId = result ? draft.originId : draft.correctionOf
  const target = related.find(row => row.id === targetId)
  return <>
    {draft.kind === 'notice' && <label>原公告阶段<select value={draft.noticeStage ?? ''}
      onChange={e => patch({noticeStage:e.target.value === 'bidding' ? 'bidding' : e.target.value === 'closed' ? 'closed' : undefined})}>
      <option value="">请选择原公告阶段</option>
      <option value="bidding">招采中</option><option value="closed">已截止</option>
    </select></label>}
    {report && <label>披露类型<select value={draft.reportCategory}
      onChange={e => patch({reportCategory:e.target.value as BulletinDraft['reportCategory']})}>
      {Object.entries(reportLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>}
    <label>{marketKinds[draft.kind]}标题<input value={draft.title} onChange={e => patch({title:e.target.value})}/></label>
    <div className={n.pair}>
      <label>{marketKinds[draft.kind]}编号<input value={draft.code} onChange={e => patch({code:e.target.value})}/></label>
      {!report && <label>访问路径末段<input value={draft.slug} readOnly={!!entry?.nativeId} onChange={e => patch({slug:e.target.value})}/>
        <small>{entry?.nativeId ? '已发布原文保留原网址。' : '只填本文路径末段，不含斜线或查询参数。'}</small></label>}
    </div>
    {(result || disclosure) && <>
      <label>{result ? '关联原公告' : '更正对象（选填）'}
        <select value={targetId ?? ''} onChange={e => {
          const selected = related.find(row => row.id === Number(e.target.value))
          if (result) patch({originId:selected?.id ?? null,originCode:selected?.code ?? ''})
          else patch({correctionOf:selected?.id ?? null,correction:''})
        }}>
          <option value="">{result ? '请选择已公开的本站公告' : '无更正对象'}</option>
          {targetId && !target && <option disabled value={targetId}>#{targetId} · 原文不可用</option>}
          {related.map(row => <option key={row.id} value={row.id}>{row.code}　{row.title}</option>)}
        </select>
      </label>
      {result && draft.originCode && <small>原公告号　{draft.originCode}</small>}
      {targetId && (!target || result && target.code !== draft.originCode) &&
        <Notice tone="warning">原文或编号已变化，请重新选择并核对关联。</Notice>}
      {disclosure && !!draft.correctionOf && <label>更正说明<textarea value={draft.correction}
        onChange={e => patch({correction:e.target.value})}/></label>}
    </>}
    <label>摘要<textarea rows={3} value={draft.summary} onChange={e => patch({summary:e.target.value})}/></label>
    {!report && <label>正文<textarea rows={10} value={draft.content} onChange={e => patch({content:e.target.value})}/></label>}
    <div className={n.pair}>
      <MarketDate label="发布时间" value={draft.publishedAt} change={publishedAt => patch({publishedAt})}/>
      {!report && <MarketDate label="业务截止时间（选填）" value={draft.deadline} change={deadline => patch({deadline})}/>}
      <MarketDate label="公开截止时间（选填）" value={draft.until} change={until => patch({until})}/>
      {disclosure && <label>到期归档<select value={draft.archive} onChange={e => patch({archive:e.target.value as BulletinDraft['archive']})}>
        <option value="hide">全部隐藏</option><option value="title">保留标题、编号、日期和更正关系</option>
      </select></label>}
    </div>
    <Attachments {...{draft,library,change}}/>
  </>
}
