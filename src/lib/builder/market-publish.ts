import { randomBytes } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { withStudioAction } from '../../access/tenantAccess'
import { records } from '../design/text'
import { relId } from '../trust/records'
import { fail, positive, record, scoped } from './command-utils'
import type { BulletinDraft, BulletinPolicy } from './market-contract'
import { withMarketWrite } from './market-guard'
import type { MarketContext, MarketRow } from './market-records'
import type { Original } from './market-review'

function policy(draft:BulletinDraft,revision:number,withdrawn:boolean):BulletinPolicy {
  const {until,archive,attachmentsUntil,correctionOf,correction,originId,originCode} = draft
  return {revision,until,archive,attachmentsUntil,correctionOf,correction,originId,originCode,withdrawn}
}

// Keep the original notice untouched when adding or withdrawing a result.
// Native IDs, file digests and the approved revision are server-owned.
export async function publishMarket(req:PayloadRequest,ctx:MarketContext,row:MarketRow,
  approvals:Original[],withdraw:boolean) {
  const site = +ctx.siteId
  const {collection,nativeId,work} = row
  const draft = withdraw ? work.live : work.draft
  if (!draft || withdraw && !nativeId) fail('STALE')
  const action = withdraw ? 'withdraw' : 'publish'
  const base = {...scoped(req),locale:'zh',draft:false,overrideLock:false} as const
  const revision = row.revision+1
  const result = await withMarketWrite(req,{site,id:nativeId,collection,action},()=>
    withStudioAction(req,action,async()=>{
      if (withdraw && nativeId) {
        if (draft.kind==='quote') return req.payload.update({...base,collection:'prices',id:nativeId,
          data:{publicationState:'pending',archived:true}})
        const bulletin = policy(draft,revision,true)
        if (draft.kind==='report') return req.payload.update({...base,collection:'ir-reports',id:nativeId,data:{bulletin}})
        return req.payload.update({...base,collection:'posts',id:nativeId,unpublishAllLocales:true,data:{_status:'draft',bulletin}})
      }
      if (draft.kind==='quote') {
        const {kind:_kind,...quote} = draft
        const data = {...quote,site,tradeTerm:null,archived:false,publicationState:'approved' as const}
        return nativeId ? req.payload.update({...base,collection:'prices',id:nativeId,data}) :
          req.payload.create({...base,collection:'prices',data})
      }
      const {title,summary,publishedAt,code} = draft
      const bulletin = policy(draft,revision,false)
      if (draft.kind==='report') {
        const data = {site,title,summary,publishedAt,reportCode:code,category:draft.reportCategory,bulletin,
          file:approvals[0]?.mediaId ?? null,originalApproval:approvals[0] ?? {revision:null,issuedAt:null,mediaId:null,sha256:null}}
        return nativeId ? req.payload.update({...base,collection:'ir-reports',id:nativeId,data}) :
          req.payload.create({...base,collection:'ir-reports',data})
      }
      const stage = draft.kind==='result' ? 'awarded' : draft.kind==='notice' ? draft.noticeStage : 'compliance'
      const data = {site,title,summary,publishedAt,noticeCode:code,slug:draft.slug,content:draft.content,bulletin,
        _status:'published',englishReady:false,category:draft.kind==='disclosure'?'disclosure':'procurement',
        deadline:draft.deadline || null,procurementStage:stage,relatedPost:draft.originId,
        attachments:draft.attachments.map((a,i)=>({id:randomBytes(12).toString('hex'),title:a.title,
          file:a.mediaId,originalApproval:approvals[i]}))} as const
      return nativeId ? req.payload.update({...base,collection:'posts',id:nativeId,data}) :
        req.payload.create({...base,collection:'posts',data})
    }))
  const id = positive(result.id)
  if (nativeId && nativeId!==id) fail('RETRY_LATER')
  const saved = record(await req.payload.findByID({...scoped(req),collection,id,draft:false,disableErrors:true}))
  if (saved.id!==id || relId(saved.site)!==site) fail('RETRY_LATER')
  if (draft.kind==='quote') {
    if (saved.publicationState!==(withdraw?'pending':'approved') || saved.archived!==withdraw) fail('RETRY_LATER')
    if (!withdraw) {
      for (const [k,v] of Object.entries(draft)) {
        if (k==='kind') continue
        const actual = k==='product' ? relId(saved.product) : saved[k]
        if ((actual ?? '')!==v) fail('STALE','/'+k,'核准记录与本次报价不一致。')
      }
    }
  } else {
    if (!isDeepStrictEqual(saved.bulletin,policy(draft,revision,withdraw)) ||
        collection==='posts' && saved._status!==(withdraw?'draft':'published')) fail('RETRY_LATER')
    if (!withdraw) {
      if (saved.title!==draft.title || (saved.summary ?? '')!==draft.summary || saved.publishedAt!==draft.publishedAt)
        fail('STALE')
      if (draft.kind==='report') {
        if (saved.reportCode!==draft.code || saved.category!==draft.reportCategory ||
            (relId(saved.file) ?? null)!==(approvals[0]?.mediaId ?? null) ||
            approvals.length && !isDeepStrictEqual(saved.originalApproval,approvals[0])) fail('STALE')
      } else {
        const files = records(saved.attachments)
        const stage = draft.kind==='result' ? 'awarded' : draft.kind==='notice' ? draft.noticeStage : 'compliance'
        if (saved.category!==(draft.kind==='disclosure'?'disclosure':'procurement') || saved.procurementStage!==stage ||
            saved.slug!==draft.slug || saved.content!==draft.content || saved.noticeCode!==draft.code ||
            saved.englishReady!==false || (saved.deadline ?? '')!==draft.deadline ||
            (relId(saved.relatedPost) ?? null)!==draft.originId || files.length!==approvals.length ||
            files.some((file,i)=>!file.id || file.title!==draft.attachments[i].title ||
              relId(file.file)!==approvals[i].mediaId || !isDeepStrictEqual(file.originalApproval,approvals[i]))) fail('STALE')
      }
    }
  }
  return id
}
