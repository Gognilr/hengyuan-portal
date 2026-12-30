import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { withStudioAction } from '../../access/tenantAccess'
import { scheduledExecution } from '../../access/scheduled'
import { fail, scoped, type Obj } from './command-utils'
import { readSiteImage, readSiteImageMap } from './media-picker'
import { withPosterText } from './news-poster'
import { emptyNewsText, type NewsDraft, type NewsLocale, type NewsText, type NewsVersion } from './news-contract'
import { ensureNewsPath } from './news-release'
import { draftOf, newsContext, storyById, textOf, type NewsContext, type Story } from './news-state'

function localized(text:NewsText) {
  return {title:text.title,summary:text.summary,content:text.content,newsSource:text.source}
}
function date(value:string) {
  return value ? value+'T00:00:00.000Z' : null
}
async function getPost(req:PayloadRequest,siteId:string,postId:number,locale:NewsLocale,draft:boolean) {
  const doc = await req.payload.findByID({...scoped(req,locale),locale,collection:'posts',id:postId,draft,disableErrors:true})
  if (!doc || doc.id!==postId || doc.site!==+siteId ||
      (doc.category!=='company_news' && doc.category!=='industry_news')) fail('NOT_FOUND')
  return doc
}
export async function saveNewsDraft(req:PayloadRequest,ctx:NewsContext,draft:NewsDraft,row?:Story) {
  const {siteId} = ctx
  if (row && row.draft.slug!==draft.slug) fail('SCOPE_VIOLATION','/slug','已有新闻的网址不可在正文编辑中更改。')
  await ensureNewsPath(req,siteId,draft.slug,row?.post.id)
  if (draft.cover && (await readSiteImage(req,siteId,'zh',draft.cover.id))?.revision!==draft.cover.revision)
    fail('INVALID_PLAN','/cover','封面已失效或版本变化，请重新选择，也可改用无图稿。')
  if (draft.body?.images.length) {
    const choices = await readSiteImageMap(req,siteId,'zh',new Set(draft.body.images.map(item=>item.id)))
    if (draft.body.images.some(item=>choices.get(item.id)?.revision!==item.revision))
      fail('INVALID_PLAN','/zh/body','正文配图已失效或更换版本，请重新选择。')
  }
  const changes:Obj = {...localized(draft),category:draft.category,slug:draft.slug,
    publishedAt:date(draft.publishedAt),eventDate:date(draft.eventDate),recommended:draft.recommended,
    coverImage:draft.cover?.id ?? null,coverRevision:draft.cover?.revision ?? null,
    coverImageUrl:null,_status:'draft'}
  const base = {...scoped(req),locale:'zh',collection:'posts',draft:true} as const
  const result = row
    ? await req.payload.update({...base,id:row.post.id,overrideLock:false,data:changes})
    : await req.payload.create({...base,data:{...changes,site:+siteId,_status:'draft'}})
  const saved = await getPost(req,siteId,result.id,'zh',true)
  const live = await getPost(req,siteId,result.id,'zh',false)
  if (row && row.post.id!==result.id || saved._status!=='draft' || !isDeepStrictEqual(draftOf(saved,draft.body),draft) ||
      (row?.live ? !isDeepStrictEqual(live,row.live) : live._status==='published'))
    fail('STALE','/draft','保存后的稿件与本次修改不一致，已取消。')
  return String(saved.id)
}
// Select the original text from the same post on the server. A historical
// attachment is never a grant to put that file or its approval back.
async function newsVersions(req:PayloadRequest,ctx:NewsContext,row:Story,versionId?:string):Promise<NewsVersion[]> {
  const {post,work}=row
  if (!can(req.user,'read',ctx.siteId,'posts',post.id) ||
      !can(req.user,'restore',ctx.siteId,'posts',post.id)) fail('DENIED')
  if (work.submission || work.claim) fail('STALE')
  const versions=await req.payload.findVersions({...scoped(req),collection:'posts',locale:'zh',sort:'-id',
    limit:versionId ? 1 : 20,where:{parent:{equals:post.id},...(versionId && {id:{equals:+versionId}})}})
  return versions.docs.flatMap(item=>{
    const v=item.version
    if (item.latest || item.parent!==post.id || v.site!==+ctx.siteId ||
        (v.category!=='company_news' && v.category!=='industry_news') || !v.title?.trim()) return []
    const text=textOf(v)
    if (isDeepStrictEqual(text,textOf(post))) return []
    return [{id:String(item.id),createdAt:item.createdAt,text,
      omittedAttachments:(v.attachments ?? []).map(a=>a.title || '未命名附件')}]
  })
}

export async function readNewsHistory(req:PayloadRequest,siteId:string,postId:string) {
  const ctx=await newsContext(req,siteId)
  if (!ctx) fail('NOT_FOUND')
  const row=storyById(ctx,postId)
  return {siteId,postId,siteRevision:ctx.siteRevision,baseRevision:row.revision,versions:await newsVersions(req,ctx,row)}
}

export async function restorePost(req:PayloadRequest,ctx:NewsContext,row:Story,versionId?:string) {
  if (!versionId && (!row.work.withdrawn || row.live)) fail('STALE')
  const selected=versionId ? (await newsVersions(req,ctx,row,versionId))[0] : undefined
  if (versionId && selected?.id!==versionId) fail('STALE','/versionId','该历史版本已不可用，请重新选择。')
  await withStudioAction(req,'restore',()=>req.payload.update({...scoped(req),locale:'zh',collection:'posts',
    id:row.post.id,overrideLock:false,draft:true,data:{...(selected && localized(selected.text)),_status:'draft'}}))
  const restored = await getPost(req,ctx.siteId,row.post.id,'zh',true)
  const live=await getPost(req,ctx.siteId,row.post.id,'zh',false)
  if (restored._status!=='draft' || !isDeepStrictEqual(draftOf(restored,row.work.body),{...row.draft,...selected?.text}) ||
      !isDeepStrictEqual(restored.attachments ?? [],row.post.attachments ?? []) ||
      (row.live ? !isDeepStrictEqual(live,row.live) : live._status==='published')) fail('RETRY_LATER')
  delete row.work.withdrawn
  delete row.work.proof
  row.work.source++
}

export async function releasePost(req:PayloadRequest,ctx:NewsContext,row:Story,locales:NewsLocale[],
  withdraw:boolean,keepEnglish:boolean) {
  const {post,work} = row, {siteId} = ctx
  const english = locales.includes('en')
  const base = {...scoped(req),collection:'posts',id:post.id,overrideLock:false} as const
  if (withdraw) {
    // In Payload, saving a draft alone leaves the public document in place.
    await withStudioAction(req,'withdraw',()=>req.payload.update({...base,locale:'zh',draft:false,
      unpublishAllLocales:true,data:{_status:'draft'}}))
    const saved = await getPost(req,siteId,post.id,'zh',false)
    if (saved._status!=='draft' || !isDeepStrictEqual(draftOf(saved,work.body),row.draft)) fail('RETRY_LATER')
    delete work.liveBody
    delete work.liveBodyAt
    work.withdrawn = true
    delete work.proof
  } else {
    const publicUntil = scheduledExecution(req)?.expiresAt ?? row.live?.publicUntil ?? post.publicUntil ?? null
    if (publicUntil!=null && !(Date.parse(publicUntil)>Date.now()))
      fail('PUBLISH_BLOCKED','/expiresLocal','公开期限已过，请重新核对中文原稿与截止时间。')
    await withStudioAction(req,'publish',async()=>{
      // A Payload status change publishes all localized columns. Unapproved
      // translation work stays only in the private record, never in this write.
      if (!english && ctx.bilingual) {
        const retained = keepEnglish ? textOf(row.liveEn) : emptyNewsText()
        if (!isDeepStrictEqual(textOf(row.currentEn),retained)) {
          await req.payload.update({...base,locale:'en',draft:true,data:{...localized(retained),_status:'draft'}})
        }
      }
      const publish = () => req.payload.update({...base,locale:english?'en':'zh',draft:false,data:{
        ...(english && localized(work.translation)),englishReady:english || keepEnglish,publicUntil,_status:'published',
      }})
      if (work.body?.kind==='poster' && work.body.images.length) await withPosterText(req,post.id,publish)
      else await publish()
    })
    const zh = await getPost(req,siteId,post.id,'zh',false)
    if (zh._status!=='published' || (zh.publicUntil ?? null)!==publicUntil || !isDeepStrictEqual(draftOf(zh,work.body),row.draft) ||
        zh.englishReady!==(english || keepEnglish) || !isDeepStrictEqual(zh.attachments ?? [],post.attachments ?? []))
      fail('STALE','/draft','发布后的中文或共享字段与核对内容不一致。')
    if (locales.includes('zh')) work.liveSource = work.source
    if (work.body) {
      work.liveBody=work.body
      work.liveBodyAt=zh.updatedAt
    }
    if (ctx.bilingual) {
      const en = await getPost(req,siteId,post.id,'en',false)
      const expected = english ? work.translation : keepEnglish ? textOf(row.liveEn) : emptyNewsText()
      if (en._status!=='published' || !isDeepStrictEqual(textOf(en),expected))
        fail('STALE','/en','公开英文与本次确认范围不一致。')
    }
  }
  delete work.submission
  if (withdraw || locales.includes('en') || work.returned?.path.startsWith('/zh/')) delete work.returned
  delete work.claim
}
