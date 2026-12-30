import { isDeepStrictEqual } from 'node:util'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { editorialMediaFilter } from '../../access/inbox'
import { privateMediaDir } from '../../access/mediaStorage'
import { can } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { planLayout } from '../design/registry'
import { postIdentity, visiblePost } from '../site/news'
import { groupStoryCover } from '../site/group-news'
import { carbonStoryCover } from '../site/carbon-stories'
import { ruilaiStoryCover } from '../site/ruilai-news'
import { assignedDesignPack } from './brand-identity'
import { routeCollisionKey } from '../site/routes'
import { readOriginalBytes } from '../trust/original-response'
import { hasOriginal } from '../trust/records'
import { fail, record } from './command-utils'
import { publicImages } from './footage-public'
import { validPhotoText } from './editorial-image'
import { newsCategories, rankNews, type NewsCheck, type NewsCommand,
  type NewsLocale, type NewsRules, type NewsText } from './news-contract'
import { newsDisplay } from './news-display-store'
import { completeText } from './news-input'
import { stillAssigned, textOf, visitorPath, type NewsContext, type Story } from './news-state'
import { releaseConfirmation, releaseDigest, type ReleaseCandidate } from './release-candidate'
import { database } from './store'

export async function ensureNewsPath(req:PayloadRequest,site:string,slug:string,exclude?:number) {
  const key = routeCollisionKey('/news/'+slug)
  const paths = await (await database(req)).all<{id:number;slug:string}>(sql`
    SELECT id,slug FROM posts WHERE site_id=${+site}
    UNION SELECT parent_id id,version_slug slug FROM _posts_v
      WHERE version_site_id=${+site} AND latest=1 AND parent_id IS NOT NULL`)
  if (!key || paths.some(row=>row.id!==exclude && row.slug && routeCollisionKey('/news/'+row.slug)===key))
    fail('PATH_TAKEN','/slug','该网址已用于本站的另一篇稿件或公告。')
}

export function proofread(row:Story) {
  const {work} = row
  completeText(work.translation,'en',work.body)
  if (work.basedOn!==work.source || !isDeepStrictEqual(work.original,textOf(row.post)))
    fail('STALE','/en/title','原文有变化，请逐项对照并保存译文。')
  for (const term of work.terms) {
    if (!Object.values(work.translation).some(v=>v.includes(term)))
      fail('PUBLISH_BLOCKED','/terms','请在译文中保留已锁定的术语。')
  }
}

async function references(req:PayloadRequest,ctx:NewsContext,row:Story,locales:NewsLocale[]) {
  const {post,draft} = row
  const {siteId} = ctx
  await ensureNewsPath(req,siteId,draft.slug,post.id)
  const refs:unknown[] = []
  let expiry = Infinity
  const photos = [...draft.cover ? [draft.cover] : [],...draft.body?.images ?? []]
  for (const locale of locales) {
    const images = await publicImages(req.payload,+siteId,locale,[...new Set(photos.map(item=>item.id))],req)
    for (const photo of photos) {
      const {id,revision} = photo
      const image = images.get(id)
      if (!image || image.revision !== revision || !validPhotoText(image.alt,160)) {
        if (photo===draft.cover) fail('PUBLISH_BLOCKED','/cover','封面不可用、缺少对应语言的说明或已换版，请重选或使用无图稿。')
        fail('PUBLISH_BLOCKED','/zh/body','正文配图不可用、缺少对应语言的说明或已换版，请重新选择。')
      }
      if (image.expiresAt) expiry = Math.min(expiry,Date.parse(image.expiresAt))
      refs.push([locale,id,revision,image.alt,image.expiresAt])
    }
  }
  for (const attachment of post.attachments ?? []) {
    const approval = attachment.originalApproval
    const blocked = ():never => fail('PUBLISH_BLOCKED','/attachments','旧稿附件缺少有效的核准原件，请先核对版本和使用许可。')
    if (!hasOriginal(approval) || !approval?.mediaId || approval.mediaId!==attachment.file ||
        !moduleEnabled(ctx.publicSite,'downloads') || !attachment.id || !attachment.title?.trim() ||
        locales.includes('en') && !row.currentEn?.attachments?.some(a=>a.id===attachment.id && a.title?.trim()))
      return blocked()
    const mediaId = approval.mediaId
    const editorial = await editorialMediaFilter(req,mediaId)
    const file = await req.payload.db.findOne<{id:number;site:number;filename:string;category:string;
      visibility:string;mimeType:string;purpose:string;expiresAt?:string}>({req,collection:'media',
      where:{and:[editorial,{id:{equals:mediaId}},{site:{equals:+siteId}}]}})
    if (!file || file.site!==+siteId || file.purpose!=='editorial' || file.category==='document' ||
        file.visibility!=='private' || file.mimeType!=='application/pdf' ||
        file.expiresAt && !(Date.parse(file.expiresAt)>Date.now())) return blocked()
    const bytes = await readOriginalBytes(privateMediaDir(),file.filename)
    if (!bytes || bytes.digest!==approval.sha256?.toLowerCase()) return blocked()
    if (file.expiresAt) expiry = Math.min(expiry,Date.parse(file.expiresAt))
    refs.push([attachment.id,approval,file.expiresAt])
  }
  return {refs,expiry}
}

type ReleaseInput = Extract<NewsCommand,{locales:NewsLocale[]}>
type Target = {kind:'post'|'news-display';id:string}
type Field = NewsCheck['fields'][number]
const yes = (v?:boolean|null) => v ? '是' : '否'
const layouts = {lead:'主次图文',cards:'并排卡片',list:'标题列表'}
function displayFields(old:NewsRules|undefined,next:NewsRules):Field[] {
  const show = (r:NewsRules) => ({
    category:r.category==='all' ? '全部新闻' : newsCategories[r.category],
    layout:layouts[r.layout],order:r.order==='latest' ? '最新在前' : '手动推荐',
    limit:String(r.limit),showCategory:yes(r.showCategory),showDate:yes(r.showDate),leadId:r.leadId ?? '自动补位',
  })
  const labels = {category:'栏目',order:'排序',limit:'展示数量',layout:'版式',showCategory:'显示栏目',
    showDate:'显示刊发日',leadId:'主推稿件'}
  const before = old && show(old), after = show(next)
  return (Object.keys(labels) as (keyof NewsRules)[]).map(key=>({path:'/'+key,locale:'shared',
    label:labels[key],before:before?.[key] ?? '跟随页面',after:after[key]}))
}

function postFields(row:Story,locales:NewsLocale[],withdraw:boolean,keepEnglish:boolean,
  pack:Awaited<ReturnType<typeof assignedDesignPack>>) {
  const artwork = pack==='group' ? groupStoryCover : pack==='carbon' ? carbonStoryCover :
    pack==='ruilai' ? ruilaiStoryCover : undefined
  const fields:Field[] = []
  const {live,liveEn,draft,work,post} = row
  const field = (path:string,label:string,before:string,after:string,locale:Field['locale']='shared') =>
    fields.push({path,label,before,after,locale})
  const ended = live?.publicUntil!=null && !(Date.parse(live.publicUntil)>Date.now())
  field('/_status','公开状态',ended ? '已到期' : live ? '已发布' : '未公开',withdraw ? '撤回' : '已发布')
  const labels = {title:'标题',summary:'摘要',content:'正文',source:'来源'}
  function cover(p:typeof post|undefined,locale:NewsLocale,newsSource = p?.newsSource) {
    if (p?.coverImage) return '#'+p.coverImage+' · '+(p.coverRevision ?? '原版')
    const image = p && artwork?.({...p,newsSource},locale)
    return image ? (pack==='ruilai'?'瑞来':pack==='carbon'?'碳材':'股份')+' D · '+image.src.split('/').pop() : '无图'
  }
  for (const locale of locales) {
    const before = textOf(locale==='zh' ? live : liveEn)
    const after = locale==='zh' ? draft : work.translation
    for (const key of Object.keys(labels) as (keyof NewsText)[])
      field('/'+locale+'/'+key,labels[key],before[key],withdraw ? '' : after[key],locale)
    if (artwork && locale === 'en') field('/cover','英文封面',cover(liveEn,locale),
      withdraw ? '' : cover(post,locale,after.source),locale)
  }
  if (!withdraw && liveEn && !keepEnglish && !locales.includes('en'))
    field('/englishReady','英文入口',ended ? '已到期' : '已发布','停止展示，等待重新校对','en')
  if (locales.includes('zh')) {
    const category = live?.category
    field('/category','栏目',category==='company_news' || category==='industry_news' ? newsCategories[category] : '',
      withdraw ? '' : newsCategories[draft.category])
    field('/publishedAt','刊发日',live?.publishedAt?.slice(0,10) ?? '',withdraw ? '' : draft.publishedAt)
    field('/eventDate','发生日',live?.eventDate?.slice(0,10) ?? '',withdraw ? '' : draft.eventDate)
    field('/recommended','推荐',yes(live?.recommended),yes(!withdraw && draft.recommended))
    field('/cover','封面',cover(live,'zh'),withdraw ? '' : cover(post,'zh'))
    if (work.liveBody || draft.body) {
      const describe = (body:typeof draft.body)=>body?.images.map((row,i)=>
        [String(i+1)+'. #'+row.id+' · v'+row.revision,row.caption].filter(Boolean).join('　')).join('\n') ?? ''
      const kind = (body:typeof draft.body)=>body?.kind==='poster' ? '海报稿' : '图文稿'
      field('/body/kind','稿件类型',live ? kind(work.liveBody) : '',withdraw ? '' : kind(draft.body))
      field('/zh/body','正文配图',describe(work.liveBody),withdraw ? '' : describe(draft.body))
      field('/body/originalUrl','原文链接',work.liveBody?.originalUrl ?? '',withdraw ? '' : draft.body?.originalUrl ?? '')
    }
    field('/slug','网址标识',live?.slug ?? '',withdraw ? '' : draft.slug)
  }
  const attachments = (p?:typeof post)=>(p?.attachments ?? []).map(a=>[a.title,a.originalApproval?.revision].join(' · ')).join('\n')
  if (post.attachments?.length || live?.attachments?.length)
    field('/attachments','核准附件',attachments(live),withdraw?'':attachments(post))
  return fields
}

// Public dependencies use a separate anonymous request on the same transaction.
// The studio user never grants access to drafts through the visitor query.
export async function newsIndex(req:PayloadRequest,site:string,locale:NewsLocale) {
  const result = await req.payload.find({req:{transactionID:req.transactionID},collection:'posts',
    overrideAccess:false,locale,fallbackLocale:false,draft:false,depth:0,limit:0,pagination:false,
    context:{publicSiteScope:+site},sort:'id',select:{...postIdentity,publishedAt:true,recommended:true,updatedAt:true},
    where:{site:{equals:+site},category:{in:['company_news','industry_news']},_status:{equals:'published'}}})
  return result.docs.filter(row=>visiblePost(row,site,locale)).map(row=>({id:row.id,title:row.title,
    category:row.category,publishedAt:row.publishedAt ?? '',recommended:row.recommended,updatedAt:row.updatedAt}))
}

// A site can have a two-story home section or no news section at all.
// An unpublished display draft does not change the live section's size.
async function homeSection(req:PayloadRequest,ctx:NewsContext,locale:NewsLocale) {
  const result = await req.payload.find({req:{transactionID:req.transactionID},collection:'pages',locale,
    fallbackLocale:false,overrideAccess:false,depth:0,draft:false,limit:2,context:{publicSiteScope:+ctx.siteId},
    where:{site:{equals:+ctx.siteId},isHome:{equals:true},_status:{equals:'published'}},
    select:{layout:true,leadMode:true,title:true,site:true}})
  const home = result.docs[0]
  if (result.docs.length!==1 || home?.site!==+ctx.siteId || locale==='en' && !home.title?.trim()) return []
  const plan = planLayout({layout:home.layout ?? [],pageRole:'home',leadMode:home.leadMode ?? 'auto',locale,
    enabledModules:record(ctx.publicSite.enabledModules)})
  return plan.blocks.flatMap(block=>block.type==='contentList' && block.fields.source==='news'
    ? [{key:block.key,limit:Number(block.fields.limit)}] : [])
}

export async function reviewNews(req:PayloadRequest,ctx:NewsContext,cmd:ReleaseInput,row?:Story) {
  const op = cmd.action==='check' ? cmd.operation : cmd.action
  const {siteId,siteRevision} = ctx, {locales,baseRevision} = cmd
  if (!ctx.active || ctx.site.siteStatus!=='active') fail('PUBLISH_BLOCKED','/site','仅运行中的网站可发布或撤稿。')
  const display = await newsDisplay(req,siteId)
  const withdraw = op==='withdraw'
  const target:Target = row ? {kind:'post',id:String(row.post.id)} : {kind:'news-display',id:siteId}
  let fields:Field[], path:string, keepEnglish=false, expiry=Infinity
  let refs:unknown[]=[]
  if (row) {
    const {work,draft,post} = row
    if (work.withdrawn || op==='publishRules') fail('STALE')
    if (withdraw) {
      if (!row.live || !isDeepStrictEqual(locales,row.published)) fail('STALE','/locales','请确认撤回全部已公开语言。')
    } else {
      if (work.submission && (op!=='publish' || !isDeepStrictEqual(locales,work.submission.locales))) fail('STALE')
      if (work.returned && locales.some(l=>work.returned?.path.startsWith('/'+l+'/')))
        fail('PUBLISH_BLOCKED',work.returned.path,'请先处理退回的字段。')
      completeText(draft,'zh',draft.body)
      if (!draft.publishedAt) fail('PUBLISH_BLOCKED','/publishedAt','请填写刊发日期。')
      if (!locales.includes('zh') && !row.sameSource)
        fail('PUBLISH_BLOCKED','/locales','中文稿尚未公开或有更改，请先核对中文。')
      if (locales.includes('en')) {
        if (!ctx.bilingual || row.state!=='checked') fail('PUBLISH_BLOCKED','/en/title','请按当前原文完成英文校对。')
        proofread(row)
      }
      if (post.noticeCode || post.relatedPost || post.deadline || post.procurementStage)
        fail('SCOPE_VIOLATION','/category','含招采或披露属性的稿件请回原栏目处理。')
      keepEnglish = !locales.includes('en') && row.sameSource && !!row.liveEn
      const checked = await references(req,ctx,row,locales)
      expiry = checked.expiry
      refs = checked.refs
    }
    fields = postFields(row,locales,withdraw,keepEnglish,await assignedDesignPack(req,ctx.site))
    path = withdraw ? '/sites/'+ctx.publicSite.slug+'/news' : visitorPath(ctx,row,locales[0]==='en')
  } else {
    if (op!=='publishRules' || !ctx.publishRules || !display.revision || display.revision!==baseRevision) fail('STALE')
    fields = displayFields(display.live,display.draft)
    path = '/sites/'+ctx.publicSite.slug
  }
  const lang = locales[0] ?? 'zh'
  const index = await newsIndex(req,siteId,lang)
  const home = await homeSection(req,ctx,lang)
  const limit = (rules?:NewsRules) => home.length ? rules?.limit ?? Math.max(...home.map(section=>section.limit)) : 0
  const next = row ? index.filter(p=>p.id!==row.post.id) : [...index]
  if (row && !withdraw) next.push({id:row.post.id,title:lang==='zh' ? row.draft.title : row.work.translation.title,
    publishedAt:row.post.publishedAt,category:row.post.category,recommended:row.post.recommended,updatedAt:row.post.updatedAt})
  const projected = (items:typeof index,rules?:NewsRules) => rankNews(items,rules).slice(0,limit(rules))
  const prior = projected(index,display.live), after = projected(next,row ? display.live : display.draft)
  const titles = (items:typeof index) => items.map(p=>can(req.user,'read',siteId,'posts',p.id) ? p.title : '其他已公开稿件')
  const query = {home,index,rules:row ? display.live : display,
    ...(ctx.bilingual && {other:await newsIndex(req,siteId,lang==='zh'?'en':'zh')})}
  const basis = releaseDigest(req,{siteId,siteRevision,target,locales,fields,refs,query,
    ...(row && {post:row.post,live:row.live,liveEn:row.liveEn,currentEn:row.currentEn,source:row.work.source,
      ...(row.work.body && {body:row.work.body}),...(row.work.liveBody && {liveBody:row.work.liveBody}),
      ...(locales.includes('en') && {proof:row.work.proof,terms:row.work.terms})})})
  const submission = row?.work.submission
  const proof = row?.work.proof
  if (!withdraw && submission && (submission.basis!==basis ||
      !await stillAssigned(req,siteId,submission,target.id,submission.right)))
    fail('STALE','/revisionSet','送核后的授权、稿件或依赖已变化，请退回重新提交。')
  const revisions = {[target.kind+'/'+target.id]:baseRevision}
  const dependencies = {['site/'+siteId]:siteRevision,['query/news/'+releaseDigest(req,query)]:1}
  const candidate:ReleaseCandidate<Target> = {siteId,scope:'news/'+op,targets:[target],locales,revisions,dependencies,
    fields:fields.map(f=>({...f,...target})),visitorPath:path,basis:releaseDigest(req,{op,basis,baseRevision,submission})}
  const revisionSet = {...revisions,...dependencies}
  const confirmation = await releaseConfirmation(req,candidate,revisionSet,undefined,
    'revisionSet' in cmd ? cmd.revisionSet : undefined)
  const check:NewsCheck = {fields,before:titles(prior),after:titles(after),visitorPath:path,
    expiresAt:new Date(confirmation.expiresAt).toISOString(),revisionSet:{...revisionSet,[confirmation.key]:1}}
  return {check,candidate,basis,keepEnglish,display,confirmation,revisionSet,expiry,
    after:after.map(p=>p.id),lang,limit:limit(row ? display.live : display.draft),
    async checkSigners() {
      if (op!=='publish') return
      if (submission && !await stillAssigned(req,siteId,submission,target.id,submission.right) ||
          locales.includes('en') && (!proof || !await stillAssigned(req,siteId,proof,target.id,'translate')))
        fail('STALE','/revisionSet','送核人或译校人授权已变化，请重新检查。')
    },
    assertFresh:()=>{confirmation.assertFresh();if (Date.now()>=expiry) fail('STALE','/cover','素材许可已到期。')}}
}
