import { hasAsciiControl } from '../ascii-controls'
import { isoExpiry } from './editorial-image'
import { readableSegment } from '../site/routes'
import { fail, fields, key, positive, record, type Obj } from './command-utils'
import type { BulletinDraft, MarketCommand, MarketDraft, MarketFile, QuoteDraft } from './market-contract'
import { hasVisiblePublicationText } from './publication-language'

function text(input:unknown,length=200,multi=false) {
  if (typeof input!=='string' || input.length>length || hasAsciiControl(input,multi?'TAB+LF':undefined)) fail('FORMAT')
  return input.trim()
}
function date(value:unknown) {
  const raw = text(value,40)
  if (raw && !isoExpiry(raw))
    fail('INVALID_PLAN','/date','请填写有效的日期、时间和时区。')
  return raw
}
function file(value:unknown):MarketFile {
  const item = fields(value,['mediaId','mediaRevision','title','revision','issuedAt'])
  return {mediaId:positive(item.mediaId),mediaRevision:positive(item.mediaRevision),title:text(item.title),
    revision:text(item.revision),issuedAt:date(item.issuedAt)}
}

function quote(row:Obj):QuoteDraft {
  fields(row,['kind','product','productRevision','formKey','gradeCode','gradeName','unitCode','unit','currency',
    'quoteKind','taxBasis','deliveryPlace','deliveryTerm','price','quotedAt','validUntil','historyPublic','sourceRef','note'])
  if (row.currency!=='CNY' && row.currency!=='USD' || typeof row.historyPublic!=='boolean' ||
      typeof row.price!=='number' || !Number.isFinite(row.price) || row.price<=0 || row.unit!==row.unitCode) fail('FORMAT')
  return {kind:'quote',product:positive(row.product),productRevision:date(row.productRevision),
    formKey:text(row.formKey),gradeCode:text(row.gradeCode),gradeName:text(row.gradeName),unitCode:text(row.unitCode),
    unit:text(row.unit),currency:row.currency,quoteKind:text(row.quoteKind),taxBasis:text(row.taxBasis),
    deliveryPlace:text(row.deliveryPlace),deliveryTerm:text(row.deliveryTerm),price:row.price,
    quotedAt:date(row.quotedAt),validUntil:date(row.validUntil),historyPublic:row.historyPublic,
    sourceRef:text(row.sourceRef),note:text(row.note,1000,true)}
}
function bulletin(row:Obj):BulletinDraft {
  fields(row,['kind','noticeStage','title','code','slug','summary','content','publishedAt','deadline','until','archive',
    'attachmentsUntil','originId','originCode','correctionOf','correction','reportCategory','attachments'])
  const {kind,archive,reportCategory,attachments} = row
  if (kind!=='notice' && kind!=='result' && kind!=='disclosure' && kind!=='report' ||
      archive!=='hide' && archive!=='title' || !Array.isArray(attachments) || attachments.length>20 ||
      reportCategory!=='periodic' && reportCategory!=='governance' && reportCategory!=='hrc_filing' && reportCategory!=='esg')
    fail('FORMAT')
  const draft:BulletinDraft = {kind,title:text(row.title,300),code:text(row.code),slug:text(row.slug),
    summary:text(row.summary,3000,true),content:text(row.content,100000,true),publishedAt:date(row.publishedAt),
    deadline:date(row.deadline),until:date(row.until),archive,attachmentsUntil:date(row.attachmentsUntil),
    originId:row.originId===null ? null : positive(row.originId),originCode:text(row.originCode),
    correctionOf:row.correctionOf===null ? null : positive(row.correctionOf),correction:text(row.correction,2000,true),
    reportCategory,attachments:attachments.map(file)}
  if (kind==='notice' && (row.noticeStage==='bidding' || row.noticeStage==='closed')) draft.noticeStage=row.noticeStage
  else if (kind==='notice' || row.noticeStage!=null) fail('INVALID_PLAN','/noticeStage','请选择本站原公告的实际阶段。')
  if (kind!=='result' && (draft.originId || draft.originCode) ||
      (kind==='notice' || kind==='result') && (draft.correctionOf || draft.correction || archive!=='hide') ||
      kind==='report' && (draft.slug || draft.content || draft.deadline || attachments.length>1) ||
      kind!=='report' && reportCategory!=='periodic' ||
      new Set(draft.attachments.map(f=>f.mediaId)).size!==attachments.length) fail('SCOPE_VIOLATION')
  return draft
}

export function parseMarket(input:Obj):MarketCommand {
  const {action,id,baseRevision,operation} = input
  const common = ['siteRevision','id','baseRevision','action']
  const base = {siteRevision:positive(input.siteRevision),id:id===null ? null : text(id,100),
    baseRevision:baseRevision===0 ? 0 : positive(baseRevision)}
  if (!base.id && (action!=='save' || id!==null || baseRevision!==0)) fail('FORMAT')
  if (action==='check') {
    fields(input,[...common,'operation'])
    if (operation!=='submit' && operation!=='publish' && operation!=='withdraw') fail('FORMAT')
    return {...base,action,operation}
  }
  const requestId = key(input.requestId)
  common.push('requestId')
  if (action==='save') {
    fields(input,[...common,'draft'])
    const row = record(input.draft)
    return {...base,action,requestId,draft:row.kind==='quote' ? quote(row) : bulletin(row)}
  }
  if (action==='cancel') {
    fields(input,common)
    return {...base,action,requestId}
  }
  if (action!=='publish' && action!=='submit' && action!=='withdraw') fail('FORMAT')
  fields(input,[...common,'revisionSet'])
  const revisionSet = record(input.revisionSet)
  if (Object.values(revisionSet).some(v=>typeof v!=='number' || !Number.isSafeInteger(v))) fail('FORMAT')
  return {...base,action,requestId,revisionSet:revisionSet as Record<string,number>}
}

export const starts = (draft:MarketDraft) => draft.kind==='quote' ? draft.quotedAt : draft.publishedAt
export const ends = (draft:MarketDraft) => draft.kind==='quote' ? draft.validUntil : draft.until
export function checkBulletin(draft:BulletinDraft) {
  const {kind,publishedAt,deadline,until,attachmentsUntil,correctionOf,correction} = draft
  if (![draft.code,draft.title,publishedAt].every(hasVisiblePublicationText) ||
      kind!=='report' && (!readableSegment(draft.slug) || ![draft.content,draft.summary].every(hasVisiblePublicationText)))
    fail('INVALID_PLAN','/title','请补齐编号、标题、发布时间和公开正文，核对网址。')
  if (kind==='result' && (!draft.originId || !draft.originCode) || !!correctionOf!==hasVisiblePublicationText(correction))
    fail('INVALID_PLAN','/originId','请完整填写关联原文及其编号或更正说明。')
  if (until && until<=publishedAt || kind==='notice' && draft.noticeStage==='bidding' && deadline && deadline<=publishedAt ||
      attachmentsUntil && (attachmentsUntil<=publishedAt || until && attachmentsUntil>until || !draft.attachments.length))
    fail('INVALID_PLAN','/until','请分别核对业务截止时间、公开期限和附件期限。')
  if (draft.attachments.some(a=>![a.title,a.revision,a.issuedAt].every(hasVisiblePublicationText) ||
      Date.parse(a.issuedAt)>Date.now())) fail('INVALID_PLAN','/attachments','请补齐附件名称、核准版本及实际签发时间。')
}
