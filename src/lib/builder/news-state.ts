import { isDeepStrictEqual } from 'node:util'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import type { Post } from '../../payload-types'
import { can, positiveId, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { readableSegment } from '../site/routes'
import { documentById, fail, id, positive, scoped, type Obj } from './command-utils'
import { newsDay, newsTranslationLabels, type NewsBody, type NewsDraft, type NewsEntry, type NewsLocale,
  type NewsTask, type NewsText, type NewsTranslation } from './news-contract'
import { grantStamp, responsible } from './publication-access'
import { parseNewsBody } from './news-input'
import { database, getRevision } from './store'

type Signature = {actor:string;stamp:string}
export type Work = {
  body?:NewsBody; liveBody?:NewsBody; liveBodyAt?:string
  changedAt?:string
  source:number; liveSource?:number; original?:NewsText; translation:NewsText; terms:string[]; basedOn?:number
  proof?:Signature & {source:number}; withdrawn?:boolean; returned?:{path:string;reason:string}
  submission?:Signature & {locales:NewsLocale[];basis:string;right:'translate'|'edit'}
  claim?:Signature & {kind:NewsTask['kind'];until?:string;reason?:string;expires:number}
}
export type Story = {
  post:Post; live?:Post; liveEn?:Post; currentEn?:Post; draft:NewsDraft
  work:Work; revision:number; stored:boolean; state:NewsTranslation; published:NewsLocale[]; sameSource:boolean
}
export type NewsContext = {
  siteId:string; site:Obj; publicSite:Obj; bilingual:boolean; active:boolean; siteRevision:number
  create:boolean; design:boolean; publishRules:boolean; stories:Story[]
}
export const textOf = (row?:Post):NewsText => ({
  title:row?.title ?? '',summary:row?.summary ?? '',content:row?.content ?? '',source:row?.newsSource ?? '',
})
export function draftOf(row:Post,body?:NewsBody):NewsDraft {
  if (row.category !== 'company_news' && row.category !== 'industry_news') fail('NOT_FOUND')
  return {...textOf(row),...(body && {body}),category:row.category,slug:row.slug ?? '',publishedAt:row.publishedAt?.slice(0,10) ?? '',
    eventDate:row.eventDate?.slice(0,10) ?? '',recommended:row.recommended === true,
    cover:positiveId(row.coverImage) ? {id:row.coverImage,revision:row.coverRevision ?? 0} : null}
}
export function translator(user:unknown,site:string,post:string) {
  return can(user,'read',site,'posts',post) && can(user,'translate',site,'posts',post)
}
export function displayRights(user:unknown,site:string) {
  const read = scopes(user,'read','posts').some(g=>g.site === +site && !g.objectId && !g.locale && !g.newsOnly)
  return {design:read && can(user,'arrange',site,'pages') && can(user,'edit',site,'pages'),
    publishRules:read && can(user,'publish',site,'pages') && can(user,'publish',site,'posts')}
}
export const signer = (req:PayloadRequest,site:string):Signature => ({
  actor:String(req.user!.id),stamp:grantStamp(req.user,site),
})
type Actors = Map<string,ReturnType<typeof responsible>>
export async function stillAssigned(req:PayloadRequest,site:string,who:Signature,post:string,
  action:'translate'|'edit'|'publish',actors:Actors=new Map()) {
  const own = who.actor === String(req.user!.id)
  if (!own && !actors.has(who.actor)) actors.set(who.actor,responsible(req,who.actor))
  const actor = own ? req.user : await actors.get(who.actor)
  return !!actor && can(actor,action,site,'posts',post) && who.stamp === grantStamp(actor,site)
}
export function taskRight(kind:NewsTask['kind']) {
  return kind === 'review' ? 'publish' : kind
}
export function taskOf(user:unknown,actor:string,ctx:NewsContext,row:Story):NewsTask|undefined {
  const {siteId,bilingual} = ctx, {post,work,state} = row
  if (work.withdrawn) return
  const create = (kind:NewsTask['kind'],path:string,label:string):NewsTask|undefined => {
    if (!can(user,taskRight(kind),siteId,'posts',post.id) || kind === 'translate' && !bilingual) return
    const claim = work.claim
    if (claim && (claim.actor !== actor || claim.kind !== kind)) return
    return {kind,label,path,mine:!!claim,...(claim?.until && {until:claim.until,reason:claim.reason})}
  }
  if (work.submission) return create('review','/'+work.submission.locales[0]+'/title','核对待发新闻')
  if (work.returned) {
    const english = work.returned.path.startsWith('/en/')
    return create(english ? 'translate' : 'edit',work.returned.path,english ? '退回的英文稿' : '退回的新闻')
  }
  if (bilingual && state !== 'checked') {
    const translation = create('translate','/en/title','新闻译校 · '+newsTranslationLabels[state])
    if (translation) return translation
  }
  if (post._status === 'draft') return create('edit','/zh/title','继续编辑新闻草稿')
  if (bilingual && state === 'checked' && !isDeepStrictEqual(work.translation,textOf(row.liveEn))) {
    return create('translate','/en/title','提交已核英文稿')
  }
}

async function authorizedPosts(req:PayloadRequest,site:string,draft:boolean,locale:NewsLocale) {
  const {docs} = await req.payload.find({...scoped(req,locale),collection:'posts',draft,locale,
    limit:0,pagination:false,sort:'-id',where:{site:{equals:+site},category:{in:['company_news','industry_news']}}})
  return new Map(docs.filter(row => row.site === +site && can(req.user,'read',site,'posts',row.id) &&
    (row.category === 'company_news' || row.category === 'industry_news')).map(row => [row.id,row]))
}
export async function newsContext(req:PayloadRequest,siteId:string):Promise<NewsContext|undefined> {
  const read = scopes(req.user,'read','posts').filter(g=>g.site === +siteId && !g.locale)
  if (!read.length) return
  const site = await documentById(req,'site',siteId)
  const publicSite = await documentById(req,'site',siteId,'zh',false)
  const active = publicSite._status === 'published' && publicSite.siteStatus === 'active'
  if (publicSite.siteStatus === 'paused' || !moduleEnabled(site,'news') || active && !moduleEnabled(publicSite,'news')) return
  // A pending switch to Chinese alone cannot hide a still-public English edition.
  const bilingual = moduleEnabled(active ? publicSite : site,'bilingual')
  if (!bilingual && read.every(g=>g.newsOnly)) return
  const context:NewsContext = {siteId,site,publicSite,active,bilingual,siteRevision:await getRevision(req,'site',siteId),
    create:can(req.user,'edit',siteId,'posts'), ...displayRights(req.user,siteId),stories:[]}
  const drafts = await authorizedPosts(req,siteId,true,'zh')
  if (!drafts.size) return read.some(g=>!g.objectId) ? context : undefined
  const published = await authorizedPosts(req,siteId,false,'zh')
  const english = bilingual ? await authorizedPosts(req,siteId,false,'en') : undefined
  const translations = bilingual ? await authorizedPosts(req,siteId,true,'en') : undefined
  const db = await database(req)
  const rows = await db.all<{post:number;version:number|null;content:string|null;latest:number|null}>(sql`
    SELECT p.id post,r.version,r.content,
      (SELECT MAX(v.id) FROM _posts_v v WHERE v.parent_id=p.id AND v.version_site_id=p.site_id) latest
    FROM posts p LEFT JOIN news_records r ON r.record_key='post/'||p.id AND r.site_id=${siteId}
    WHERE p.site_id=${+siteId} AND p.id IN (SELECT value FROM json_each(${JSON.stringify([...drafts.keys()])}))`)
  const saved = new Map(rows.map(r=>[r.post,r]))
  const actors:Actors = new Map()
  for (const [postId,post] of drafts) {
    const key = String(postId), item = saved.get(postId)
    if (!item || !bilingual && !read.some(g=>!g.newsOnly && (!g.objectId || g.objectId===postId))) continue
    const current = published.get(postId), localized = english?.get(postId)
    if (!current || current.slug !== post.slug && current._status === 'published') continue
    const live = current._status === 'published' ? current : undefined
    const liveEn = live && localized?._status === 'published' && localized.englishReady !== false &&
      localized.title?.trim() ? localized : undefined
    const currentEn = translations?.get(postId)
    const work:Work = item.content ? JSON.parse(item.content) : {
      source:1,translation:textOf(currentEn),terms:[],...(currentEn?.title && {original:textOf(live ?? post),basedOn:1}),
    }
    if (!positiveId(work.source) || !Array.isArray(work.terms) || !work.translation) fail('RETRY_LATER')
    if (work.body) work.body=parseNewsBody(work.body)
    if (work.liveBody) work.liveBody=parseNewsBody(work.liveBody)
    const draft = draftOf(post,work.body)
    const sameSource = !!live && (live.publicUntil==null || Date.parse(live.publicUntil)>Date.now()) &&
      (work.liveSource ?? 1)===work.source &&
      isDeepStrictEqual(draft,draftOf(live,work.liveBody)) && (live.coverImageUrl ?? '') === (post.coverImageUrl ?? '') &&
      isDeepStrictEqual(live.attachments ?? [],post.attachments ?? []) && isDeepStrictEqual(live.seo,post.seo)
    const proof = work.proof
    const state:NewsTranslation = !Object.values(work.translation).some(v=>v.trim()) ? 'missing' :
      work.basedOn !== work.source || !isDeepStrictEqual(work.original,textOf(post)) ? 'changed' :
      proof?.source === work.source && await stillAssigned(req,siteId,proof,key,'translate',actors) ? 'checked' : 'pending'
    if (work.claim && (work.claim.expires <= Date.now() || work.claim.until && work.claim.until <= newsDay() ||
        !await stillAssigned(req,siteId,work.claim,key,taskRight(work.claim.kind),actors))) delete work.claim
    context.stories.push({post,live,liveEn,currentEn,draft,work,sameSource,state,stored:item.content !== null,
      revision:positive(item.version ?? item.latest ?? 1),published:liveEn ? ['zh','en'] : live ? ['zh'] : []})
  }
  if (!context.stories.length && !read.some(g=>!g.objectId)) return
  return context
}

export function storyById(ctx:NewsContext,postId:unknown) {
  const target = id(postId)
  const row = ctx.stories.find(r=>String(r.post.id)===target)
  if (!row) fail('NOT_FOUND')
  return row
}
export function visitorPath(ctx:NewsContext,row:Story,english=false) {
  if (!readableSegment(ctx.publicSite.slug) || !readableSegment(row.post.slug)) fail('INVALID_PLAN','/slug','请核对公开路径。')
  return '/sites/'+encodeURIComponent(ctx.publicSite.slug)+'/news/'+encodeURIComponent(row.post.slug)+(english?'?lang=en':'')
}
export function newsEntry(req:PayloadRequest,ctx:NewsContext,row:Story):NewsEntry {
  const {siteId,bilingual,active} = ctx, {post,draft,work,live,liveEn,state} = row
  const en = bilingual && {translation:work.translation,translationState:state,original:work.original,
    ...(liveEn && {liveTranslation:textOf(liveEn)})}
  return {id:String(post.id),revision:row.revision,draft, ...en,terms:bilingual ? work.terms : [],
    ...(live && {live:{id:String(post.id),...textOf(live),...(work.liveBody && {body:work.liveBody}),
      category:live.category,publishedAt:live.publishedAt ?? '',
      eventDate:live.eventDate?.slice(0,10),recommended:live.recommended,publicUntil:live.publicUntil ?? undefined},
      ...(active && (!live.publicUntil || Date.parse(live.publicUntil)>Date.now()) &&
        readableSegment(live.slug) && {visitorPath:visitorPath(ctx,row)})}),
    canExpire:active && can(req.user,'withdraw',siteId,'posts',post.id),
    publicUntil:live?.publicUntil ?? post.publicUntil ?? undefined,
    canPublishEnglish:bilingual && row.sameSource,submitted:work.submission?.locales ?? [],published:row.published,
    withdrawn:!!work.withdrawn,pending:!work.withdrawn && (post._status==='draft' || !!work.submission ||
      bilingual && !!work.basedOn && !isDeepStrictEqual(work.translation,textOf(liveEn))),
    returned:work.returned,task:taskOf(req.user,String(req.user!.id),ctx,row),
    edit:can(req.user,'edit',siteId,'posts',post.id),translate:bilingual && translator(req.user,siteId,String(post.id)),
    publish:active && can(req.user,'publish',siteId,'posts',post.id),
    withdraw:!!live && active && can(req.user,'withdraw',siteId,'posts',post.id),
    restore:!!work.withdrawn && can(req.user,'restore',siteId,'posts',post.id),
    canRestoreText:!work.submission && !work.claim && can(req.user,'restore',siteId,'posts',post.id),
    attachments:(post.attachments ?? []).map(a=>a.title || '未命名附件')}
}
