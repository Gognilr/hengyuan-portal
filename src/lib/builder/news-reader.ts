import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can, hasAction } from '../../access/policy'
import { fail, scoped } from './command-utils'
import { permittedPhotos } from './editorial-image'
import { readSiteImageMap } from './media-picker'
import { defaultNewsRules, newsCategories, type NewsLibrary, type NewsLocale, type NewsQueue, type NewsSummary } from './news-contract'
import { newsDisplay } from './news-display-store'
import { newsContext, newsEntry, taskOf, type NewsContext } from './news-state'
import { canSchedule, scheduleItem, type ScheduleRow } from './schedule-records'
import { database, firstRow } from './store'
import { assignedDesignPack } from './brand-identity'
import { groupStoryCover } from '../site/group-news'
import { carbonStoryCover } from '../site/carbon-stories'
import { ruilaiStoryCover } from '../site/ruilai-news'

function queue(req:PayloadRequest,ctx:NewsContext):NewsQueue {
  const {siteId,siteRevision,stories,bilingual} = ctx
  const translate = bilingual && hasAction(req.user,'translate',siteId,'posts') &&
    (can(req.user,'translate',siteId,'posts') || stories.some(r=>can(req.user,'translate',siteId,'posts',r.post.id)))
  const entries = stories.flatMap(row=>{
    const task = taskOf(req.user,String(req.user!.id),ctx,row)
    if (!task) return []
    // Only project the title of a readable story with an actionable task.
    const locale:NewsLocale = task.kind === 'translate' || task.path.startsWith('/en/') ? 'en' : 'zh'
    const heading = locale === 'en' ? row.work.translation.title.trim() : ''
    const title = (heading || row.draft.title.trim()).replace(/\s+/gu,' ') ||
      ['未命名' + newsCategories[row.draft.category],row.draft.publishedAt].filter(Boolean).join(' · ')
    return [{id:String(row.post.id),revision:row.revision,task:{...task,locale,title}}]
  })
  return {siteId,siteRevision,entries,translate}
}
export async function readNewsQueue(req:PayloadRequest,siteId:string) {
  const ctx = await newsContext(req,siteId)
  if (!ctx) fail('NOT_FOUND')
  return queue(req,ctx)
}
export async function newsSummary(req:PayloadRequest,siteId:string):Promise<NewsSummary|undefined> {
  const ctx = await newsContext(req,siteId)
  if (!ctx) return
  const {stories,create,design,publishRules} = ctx
  const {entries,translate} = queue(req,ctx)
  const times = new Map(stories.map(row=>[String(row.post.id),row.work.changedAt ?? row.post.updatedAt]))
  const tasks = entries.map(({id,task})=>({id,label:task.label,kind:task.kind,time:times.get(id),
    title:task.title,locale:task.locale}))
  return {create,translate,design:design || publishRules,tasks,
    drafts:stories.some(row=>newsEntry(req,ctx,row).pending)}
}

async function glossary(req:PayloadRequest,ctx:NewsContext):Promise<NewsLibrary['glossary']> {
  if (!ctx.bilingual || !hasAction(req.user,'translate',ctx.siteId,'posts')) return []
  const row = await firstRow<{terms:string}>(await database(req),
    sql`SELECT terms FROM site_preferences WHERE site_key=${ctx.siteId}`)
  const terms:unknown = row && JSON.parse(row.terms)
  if (!Array.isArray(terms)) return []
  return terms.flatMap(pair=>typeof pair?.zh === 'string' && typeof pair?.en === 'string' ?
    [{zh:pair.zh,en:pair.en}] : [])
}
export async function readNews(req:PayloadRequest,siteId:string):Promise<NewsLibrary> {
  const ctx = await newsContext(req,siteId)
  if (!ctx) fail('NOT_FOUND')
  const {siteRevision,bilingual,create,design,publishRules,stories} = ctx
  const entries = stories.map(row=>newsEntry(req,ctx,row))
  // Join only queued plans to readable, publishable stories in this same snapshot.
  // Never send the underlying release command, actor, or another scope's plans.
  const publishable = new Map(entries.filter(row=>row.publish).map(row=>[row.id,row]))
  if (publishable.size) {
    const plans = await (await database(req)).all<ScheduleRow>(sql`
      SELECT * FROM release_schedules WHERE site_id=${siteId} AND scope='news' AND state='queued'`)
    for (const plan of plans) {
      const entry = publishable.get(plan.object_id)
      if (!entry || !canSchedule(req.user,siteId,'news',entry.id)) continue
      const {runAt,baseRevision} = scheduleItem(req,plan)
      entry.schedule = {runAt,baseRevision}
    }
  }
  const ids = new Set<number>()
  for (const {post,live,work} of stories) {
    for (const image of [...work.body?.images ?? [],...work.liveBody?.images ?? []]) ids.add(image.id)
    if (typeof post.coverImage === 'number') ids.add(post.coverImage)
    if (typeof live?.coverImage === 'number') ids.add(live.coverImage)
  }
  if (create || entries.some(r=>r.edit)) {
    const available = await req.payload.find({...scoped(req),collection:'media',limit:0,pagination:false,sort:'-id',
      where:{and:[{site:{equals:+siteId}},permittedPhotos()]},select:{site:true}})
    for (const row of available.docs) if (row.site === +siteId) ids.add(row.id)
  }
  const images = await readSiteImageMap(req,siteId,'zh',ids)
  const pack = await assignedDesignPack(req,ctx.site)
  const artwork = pack==='group' ? groupStoryCover : pack==='carbon' ? carbonStoryCover :
    pack==='ruilai' ? ruilaiStoryCover : undefined
  const covers = [...images.values()].map(({id,revision,src,label})=>({id,revision,label,url:src}))
  for (const [index,entry] of entries.entries()) {
    const {live,liveEn,draft,post} = stories[index]
    if (draft.cover) {
      const choice = images.get(draft.cover.id)
      if (choice && choice.revision === draft.cover.revision) entry.coverUrl = choice.src
    } else if (artwork) entry.coverUrl = artwork(post,'zh')?.src
    if (entry.live && typeof live?.coverImage === 'number') {
      const choice = images.get(live.coverImage)
      if (choice && (live.coverRevision == null || choice.revision === live.coverRevision)) entry.live.coverUrl = choice.src
    } else if (artwork && entry.live && live) entry.live.coverUrl = artwork(live,'zh')?.src
    if (artwork && liveEn && entry.liveTranslation) {
      if (typeof liveEn.coverImage === 'number') {
        const choice = images.get(liveEn.coverImage)
        if (choice && (liveEn.coverRevision == null || choice.revision === liveEn.coverRevision)) {
          entry.liveEnglishCoverUrl = choice.src
        }
      } else entry.liveEnglishCoverUrl = artwork(liveEn,'en')?.src
    }
  }
  const display = design || publishRules ? await newsDisplay(req,siteId) : undefined
  return {siteId,siteRevision,bilingual,create,design,publishRules,entries,covers,
    ...(pack==='group' && {groupDesign:true as const}),...(pack==='carbon' && {carbonDesign:true as const}),
    ...(pack==='ruilai' && {ruilaiDesign:true as const}),
    glossary:await glossary(req,ctx),
    rules:display?.draft ?? defaultNewsRules,rulesRevision:display?.revision ?? 0,activeRules:display?.live}
}
