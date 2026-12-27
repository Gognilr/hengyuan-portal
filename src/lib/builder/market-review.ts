import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { privateMediaDir } from '../../access/mediaStorage'
import { moduleEnabled } from '../../access/publicSite'
import { scheduledExecution } from '../../access/scheduled'
import { routeCollisionKey } from '../site/routes'
import { readOriginalBytes } from '../trust/original-response'
import { quoteConflict, quoteKey } from '../trust/quotes'
import { fail, type Obj } from './command-utils'
import type { BulletinDraft, MarketCheck, MarketDraft, MarketOperation } from './market-contract'
import { checkBulletin, ends, starts } from './market-input'
import { marketRight, quoted, quoteProblem, visitorPath, type MarketContext, type MarketRow, type MarketWork } from './market-records'
import { ensureNewsPath } from './news-release'
import { grantStamp, responsible } from './publication-access'
import { releaseConfirmation, releaseDigest, type ReleaseCandidate } from './release-candidate'
import { database } from './store'

const labels:Record<string,string> = {
  noticeStage:'公告阶段',
  kind:'类别',product:'产品',productRevision:'核准产品版次',formKey:'交付形态',gradeCode:'牌号或规格编码',
  gradeName:'公开规格',unitCode:'计量单位',currency:'币种',quoteKind:'报价种类',taxBasis:'税费口径',
  deliveryPlace:'交付地点',deliveryTerm:'交付条件',price:'参考单价',quotedAt:'生效时间',validUntil:'报价截止',
  historyPublic:'到期后公开历史',sourceRef:'公开来源',note:'报价说明',title:'标题',code:'编号',slug:'网址',
  summary:'摘要',content:'正文',publishedAt:'发布时间',deadline:'业务截止',until:'公开截止',archive:'到期后',
  attachmentsUntil:'附件截止',originId:'原公告',originCode:'原公告编号',correctionOf:'更正原件',correction:'更正说明',
  reportCategory:'报告类别',mediaId:'原件',mediaRevision:'原件版次',revision:'核准版本',issuedAt:'签发时间',
}
const values:Record<string,string> = {
  bidding:'招标或询比中',closed:'已截止',
  quote:'价格',notice:'原公告',result:'结果',disclosure:'公示',report:'投资者报告',title:'保留标题与日期',
  hide:'停止展示',periodic:'定期报告',governance:'公司治理',hrc_filing:'海外上市公告',esg:'社会责任报告',
}
function display(ctx:MarketContext,key:string,v:unknown,product?:number) {
  if (v===null || v===undefined || v==='') return ''
  if (typeof v==='boolean') return v?'是':'否'
  if (key==='product') return (ctx.products.get(Number(v))?.name ?? '产品')+' #'+v
  if (key==='formKey' && product) return (ctx.products.get(product)?.forms.find(f=>f.key===v)?.name ?? '')+' '+v
  if (key==='kind' || key==='archive' || key==='reportCategory' || key==='noticeStage') return values[String(v)] ?? String(v)
  if (['quotedAt','publishedAt','until','validUntil','deadline','attachmentsUntil','issuedAt'].includes(key) &&
      Number.isFinite(Date.parse(String(v)))) return new Date(Date.parse(String(v))+28800000).toISOString().slice(0,19)
    .replace('T',' ')+' 北京时间'
  return String(v)
}
function compare(ctx:MarketContext,old:MarketDraft|null,next:MarketDraft|null) {
  const fields:MarketCheck['fields'] = []
  const append = (a:Obj,b:Obj,prefix='',label='') => {
    for (const key of new Set([...Object.keys(a),...Object.keys(b)])) {
      if (!Object.hasOwn(labels,key) || key==='reportCategory' && (old ?? next)?.kind!=='report') continue
      const before = display(ctx,key,a[key],Number(a.product)), after = display(ctx,key,b[key],Number(b.product))
      if (before || after) fields.push({path:prefix+'/'+key,label:label+labels[key],before,after})
    }
  }
  append(old ?? {},next ?? {})
  const left = old && old.kind!=='quote' ? old.attachments : []
  const right = next && next.kind!=='quote' ? next.attachments : []
  for (let i=0;i<Math.max(left.length,right.length);i++)
    append(left[i] ?? {},right[i] ?? {},'/attachments/'+i,'附件 '+(i+1)+' · ')
  return fields
}

export type Original = {mediaId:number;revision:string;issuedAt:string;sha256:string}
async function originals(ctx:MarketContext,draft:BulletinDraft,when:number) {
  if (!draft.attachments.length) return []
  if (!moduleEnabled(ctx.live,'downloads') || !(Date.parse(draft.attachmentsUntil || draft.until)>when ||
      !draft.attachmentsUntil && !draft.until)) fail('PUBLISH_BLOCKED','/attachments','附件下载已关闭或超过公开期限。')
  const result = []
  for (const item of draft.attachments) {
    const {mediaId,revision,issuedAt} = item
    const file = ctx.media.get(mediaId)
    if (!file || file.revision!==item.mediaRevision || file.expiresAt && !(Date.parse(file.expiresAt)>when))
      fail('PUBLISH_BLOCKED','/attachments','附件失效或不属于本站可用的公告原件，请重新选择。')
    const bytes = await readOriginalBytes(privateMediaDir(),file.filename)
    if (!bytes || file.fileDigest && file.fileDigest.toLowerCase()!==bytes.digest)
      fail('PUBLISH_BLOCKED','/attachments','找不到对应的正式 PDF 原件，或原件与登记摘要不符。')
    result.push({approval:{mediaId,revision,issuedAt,sha256:bytes.digest},updatedAt:file.updatedAt,expiresAt:file.expiresAt})
  }
  return result
}

async function reservations(req:PayloadRequest,ctx:MarketContext,row:MarketRow) {
  const pending = await (await database(req)).all<{content:string}>(sql`SELECT m.content FROM market_records m
    INNER JOIN release_schedules s ON s.site_id=m.site_id AND s.object_id=m.record_key AND s.scope='market'
    WHERE s.state='queued' AND m.site_id=${ctx.siteId} AND m.owner=${ctx.owner.owner}
      AND m.collection=${row.collection} AND m.record_key<>${row.id}`)
  return pending.map(p=>(JSON.parse(p.content) as MarketWork).draft)
}

async function related(req:PayloadRequest,ctx:MarketContext,row:MarketRow,draft:BulletinDraft,when:number) {
  const {siteId} = ctx
  if (draft.kind!=='report') {
    await ensureNewsPath(req,siteId,draft.slug,row.nativeId ?? undefined)
    if (row.native && row.native.slug!==draft.slug)
      fail('SCOPE_VIOLATION','/slug','原网址需保留，请用新稿发布更正。')
    // Numbers are editorial facts, not identifiers across notice, award
    // and correction documents. Only the routable URL must be unique.
    const queued = await reservations(req,ctx,row)
    if (queued.some(d=>d.kind!=='quote' && routeCollisionKey('/news/'+d.slug)===routeCollisionKey('/news/'+draft.slug)))
      fail('PATH_TAKEN','/slug','本站已有使用这个网址的计划，请核对。')
  }
  const relation = draft.originId ?? draft.correctionOf
  if (!relation) return
  const other = ctx.rows.find(r=>r.nativeId===relation && r.collection===row.collection && r.id!==row.id)
  const live = other?.work.live
  if (!other || !live || live.kind==='quote' || live.kind!==(draft.kind==='result'?'notice':draft.kind) ||
      !(Date.parse(live.publishedAt)<=when) || draft.kind==='result' && (draft.originCode!==live.code ||
      other.native?._status!=='published' || other.native.category!=='procurement' ||
      (other.native.procurementStage!=='bidding' && other.native.procurementStage!=='closed') ||
      !!live.until && !(Date.parse(live.until)>when)) || draft.kind!=='result' && live.archive==='hide' &&
      !!live.until && !(Date.parse(live.until)>when))
    fail('PUBLISH_BLOCKED','/originId','关联原文未公开、已失效或与编号不符，请重新核对。')
  const seen = new Set([row.nativeId])
  let source:BulletinDraft|undefined = live
  while (source?.correctionOf) {
    if (seen.has(source.correctionOf)) fail('INVALID_PLAN','/correctionOf','更正关系不能循环。')
    seen.add(source.correctionOf)
    const parent:MarketDraft|null|undefined = ctx.rows.find(r=>r.collection===row.collection &&
      r.nativeId===source?.correctionOf)?.work.live
    source = parent && parent.kind!=='quote' ? parent : undefined
  }
  return {id:other.nativeId,live,updatedAt:other.native?.updatedAt}
}

async function priceDependencies(req:PayloadRequest,ctx:MarketContext,row:MarketRow) {
  const {draft} = row.work
  if (draft.kind!=='quote') fail('FORMAT')
  const issue = quoteProblem(ctx,draft)
  if (issue) fail('INVALID_PLAN','/product',issue)
  const value = quoted(ctx.siteId,draft)
  const {docs} = await req.payload.db.find<Obj>({req,collection:'prices',limit:0,pagination:false,sort:'id',
    where:{site:{equals:+ctx.siteId},product:{equals:draft.product},publicationState:{equals:'approved'}}})
  const same = docs.filter(d=>d.id!==row.nativeId && quoteKey(d)===quoteKey(value))
  const queued = await reservations(req,ctx,row)
  const existing = [...docs.filter(d=>d.id!==row.nativeId),...queued.map(d=>quoted(ctx.siteId,d))]
  if (existing.some(d=>quoteConflict(d,value)))
    fail('PUBLISH_BLOCKED','/quotedAt','同口径报价已有相同来源或重叠时段，请先核对已核准记录和排期。')
  return {product:ctx.products.get(draft.product),series:same.map(r=>[r.id,r.updatedAt])}
}

export async function reviewMarket(req:PayloadRequest,ctx:MarketContext,row:MarketRow,op:MarketOperation,
  supplied?:Record<string,number>) {
  const {work,revision,id} = row, {siteId,siteRevision} = ctx
  const withdraw = op==='withdraw', draft = withdraw ? work.live : work.draft
  if (!draft || !ctx.owner.active || ctx.live._status!=='published' || ctx.live.siteStatus!=='active' ||
      ctx.site.siteStatus!=='active') fail('PUBLISH_BLOCKED','/site','请核对当前站点和公开状态。')
  const when = Math.max(Date.now(),Date.parse(starts(draft)))
  const impacts:string[] = []
  let refs:unknown
  let files:Awaited<ReturnType<typeof originals>> = []
  if (!withdraw) {
    if (!Number.isFinite(when) || ends(draft) && !(Date.parse(ends(draft))>when))
      fail('INVALID_PLAN','/until','请核对发布时间及尚未到期的公开范围。')
    if (draft.kind==='quote') {
      refs = await priceDependencies(req,ctx,row)
      impacts.push(draft.historyPublic ? '到期后仅留历史，不再列入当期。':'到期后不公开当期和历史。')
    } else {
      checkBulletin(draft)
      refs = await related(req,ctx,row,draft,when)
      files = await originals(ctx,draft,when)
      if (draft.attachments.length) impacts.push('按本次原件和版次核准，原版附件地址失效。')
      if (draft.kind==='result') impacts.push('结果关联原公告，原公告正文不变。')
      if (draft.archive==='title') impacts.push('到期仅保留标题、编号、日期和更正关系。')
    }
  } else if (draft.kind==='quote') impacts.push('当期、历史和趋势同时移除此条，其他记录独立。')
  else {
    impacts.push('撤回正文、专属附件与旧链接，独立资料不变。')
    if (draft.kind==='result') impacts.push('保留原公告及其附件。')
  }
  if (draft.kind==='notice') {
    const children = await (await database(req)).all<{id:number;updated_at:string}>(sql`
      SELECT id,updated_at FROM posts WHERE site_id=${+siteId} AND related_post_id=${row.nativeId ?? -1}
        AND category='procurement' AND procurement_stage='awarded' AND _status='published' ORDER BY id`)
    refs = {refs,children}
    if (children.length) impacts.push('关联结果及其附件随原公告可读性重新判定，失去关联时暂停公开。')
  }
  const fields = compare(ctx,work.live,withdraw ? null : draft)
  const path = visitorPath(ctx,draft,withdraw)
  const basis = releaseDigest(req,{siteId,siteRevision,id,owner:ctx.owner.owner,slug:ctx.owner.slug,
    native:row.native,draft,live:work.live,refs,files,fields,path})
  const submission = work.submission
  if (submission && op==='publish') {
    const actor = await responsible(req,submission.actor)
    if (!actor || submission.basis!==basis || submission.grant!==grantStamp(actor,siteId) ||
        !marketRight(actor,siteId,row.collection,'edit',row.nativeId))
      fail('STALE','/draft','送核后原文、依赖或编辑授权有变，请重新保存并核对。')
  }
  const runAt = !withdraw && Date.parse(starts(draft))>Date.now() ? starts(draft) : undefined
  const scheduled = op==='publish' && (!!runAt || !!scheduledExecution(req))
  const target = {kind:'market',id}
  const revisions = {['market/'+id]:revision}
  const dependencies = {['site/'+siteId]:siteRevision,['basis/'+basis]:1}
  const candidate:ReleaseCandidate<typeof target> = {siteId,scope:'market/'+draft.kind+'/'+op,targets:[target],
    revisions,dependencies,locales:['zh'],visitorPath:path,fields:fields.map(field=>({...target,...field,locale:'zh'})),
    basis:releaseDigest(req,{basis,op,revision,submission,scheduled,grant:grantStamp(req.user,siteId)})}
  const revisionSet = {...revisions,...dependencies}
  const confirmation = await releaseConfirmation(req,candidate,revisionSet,undefined,supplied)
  const expires = Math.min(confirmation.expiresAt,runAt ? Date.parse(runAt) : Infinity,
    !withdraw && ends(draft) ? Date.parse(ends(draft)) : Infinity)
  const check:MarketCheck = {fields,impacts,visitorPath:path,runAt,expiresAt:new Date(expires).toISOString(),
    revisionSet:{...revisionSet,[confirmation.key]:1}}
  return {basis,candidate,check,confirmation,revisionSet,approvals:files.map(f=>f.approval),
    assertFresh() {
      confirmation.assertFresh()
      if (!withdraw && (expires<=Date.now() ||
          files.some(f=>f.expiresAt && Date.parse(f.expiresAt)<=Date.now()) ||
          draft.kind!=='quote' && draft.attachmentsUntil && Date.parse(draft.attachmentsUntil)<=Date.now())) fail('STALE')
    }}
}
