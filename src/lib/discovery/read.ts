import { sql } from '@payloadcms/db-sqlite'
import { can, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { signature } from '../builder/command-utils'
import { handlers } from '../intake/rules'
import { newsCategory } from '../site/news'
import { dedicated } from '../site/routes'
import type { DiscoveryScope } from './access'
import type { DiscoveryItem, DiscoverySettings, DiscoveryTarget, DiscoveryView } from './contract'
import { fixAllowed, inspectSources, type Finding } from './inspection'
import { matchIndex, publicIndex, type IndexEntry } from './projection'
import { readRedirects, redirectProblems } from './redirects'
import { includedEntries, readSettings } from './settings'
import { statistics } from './statistics'

type Review = {item:string;assignee:number|null;reviewAt:string|null;rationale:string|null;exception:string|null;evidence:string|null}
export const fingerprint = (kind:string,data:unknown) => signature('discovery/'+kind,{data:JSON.parse(JSON.stringify(data))})
export const reviewKey = (row:IndexEntry) => fingerprint('subject',[row.kind,row.id,row.href])
export const issueKey = (row:Finding) => fingerprint('issue',[row.code,row.target])
const locations:Record<DiscoveryTarget['kind'],string> = {edit:'页面',navigation:'站点导航',settings:'站点设置',
  news:'新闻原稿',products:'产品档案',technical:'技术指标',procurement:'招采与公示',redirect:'旧链接',
  links:'友情链接',routes:'受理渠道'}
function position(target:DiscoveryTarget) {
  if (target.kind==='redirect' && !target.id) return '同义词 · 第 '+(Number(target.path.split('/').at(-1))+1)+' 项'
  const block = target.path.match(/^\/blocks\/([^/]+)/)
  const nav = target.path.match(/^\/site\/navigation\/(\d+)(?:\/children\/(\d+))?/)
  if (nav) return '站点导航 · 第 '+(Number(nav[1])+1)+' 项'+(nav[2] ? ' · 子项 '+(Number(nav[2])+1) : '')
  return locations[target.kind]+' #'+target.id+(block ? ' · 区段 '+block[1] : '')
}
function languageKey(row:IndexEntry) {
  const [path,query] = row.href.split('?')
  return [row.kind,row.id,path,new URLSearchParams(query).get('form') ?? ''].join('/')
}

function source(ctx:DiscoveryScope,row:IndexEntry):DiscoveryTarget|undefined {
  const {site,actor,locale} = ctx
  const id = row.id
  switch (row.kind) {
    case 'product': return can(actor,'read',site.id,'products',id,locale) ? {kind:'products',id,path:'/name'} : undefined
    case 'page': return can(actor,'read',site.id,'pages',id,locale) ? {kind:'edit',id,path:'/title'} : undefined
    case 'post': {
      const news = newsCategory(row.category)
      if (!scopes(actor,'read','posts').some(s=>s.site===site.id && (!s.objectId || s.objectId===id) &&
          (!s.locale || s.locale===locale) && (!s.newsOnly || news))) return
      return news ? {kind:'news',id,path:'/title'} :
        {kind:'procurement',id,path:row.category==='disclosure' ? '/disclosure' : '/procurement'}
    }
    default: {
      if (!ctx.rights.navigation) return
      const section = row.href.split('?')[0].split('/').at(-1) ?? ''
      const modules = Object.hasOwn(dedicated,section) ? dedicated[section as keyof typeof dedicated] : []
      const active = modules.filter(key=>moduleEnabled(site,key))
      return {kind:'settings',id:site.id,path:row.kind==='home' ? '/site/name' :
        '/site/enabledModules'+(active.length===1 ? '/'+active[0] : '')}
    }
  }
}
export function indexVersion(rows:IndexEntry[],settings:DiscoverySettings,search:boolean) {
  return fingerprint('public',[search,includedEntries(rows,settings.excluded),search ? settings.aliases : [],settings.description])
}

async function inspect(ctx:DiscoveryScope,entries:IndexEntry[],settings:DiscoverySettings,view:DiscoveryView) {
  const {db,site,owner,locale,actor,rights,scope,req} = ctx
  const redirects = await readRedirects(ctx)
  const findings = await inspectSources(ctx,entries)
  const people = await handlers(req)
  const seePeople = can(actor,'people',site.id,'sites',site.id)
  const reviews = new Map((await db.all<Review>(sql`
    SELECT item,assignee,review_at AS reviewAt,rationale,exception,evidence FROM discovery_reviews
    WHERE site_id=${site.id} AND owner=${owner} AND locale=${locale}`)).map(row=>[row.item,row]))
  function assignment(target:DiscoveryTarget,review?:Review) {
    const edit = fixAllowed(actor,site.id,target)
    const possible = people.filter(p=>fixAllowed(p,site.id,target))
    const person = possible.find(p=>p.id===review?.assignee)
    const candidates = edit ? possible.filter(p=>seePeople || p.id===actor.id)
      .map(p=>({id:p.id,name:p.displayName})).sort((a,b)=>a.id-b.id) : []
    const assignee = person ? (seePeople || person.id===actor.id ? person.displayName : '已指派') : undefined
    return {candidates,assignee,edit}
  }
  if (rights.configure) {
    // Exclusions of withdrawn pages remain in storage but never disclose their URLs.
    const current = new Set(entries.map(row=>row.href))
    view.settings = {...settings,excluded:settings.excluded.filter(href=>current.has(href))}
    view.redirects = redirects
    view.withdraw = can(actor,'withdraw',site.id,'redirects')
  }
  if (rights.manage) {
    for (const row of redirectProblems(ctx,redirects,entries,settings.excluded)) {
      findings.push({code:'redirect',title:'旧地址无法到达当前公开版本',blocking:true,
        message:'核对站内去向、语言、停用模块、排除规则和循环跳转。',target:{kind:'redirect',id:row.id,path:'/redirects/'+row.id}})
    }
    const visible = includedEntries(entries,settings.excluded)
    if (view.search) settings.aliases.forEach((alias,i)=>{
      if (!matchIndex(visible,alias.target,[]).length) findings.push({code:'alias',blocking:false,
        title:'同义词没有公开匹配',message:'请更新对应词或补充当前语言的公开内容。',
        target:{kind:'redirect',id:0,path:'/aliases/'+i}})
    })
  }
  if (rights.navigation && !entries.some(row=>row.kind==='home')) findings.push({code:'home',blocking:true,
    title:'首页无法收录',message:'请核对本站名称、公开状态及当前语言的首页。',target:{kind:'settings',id:site.id,path:'/site/name'}})

  const indexed = new Set(includedEntries(entries,settings.excluded).map(row=>row.href))
  const accessible = entries.filter(row=>rights.manage || source(ctx,row))
  const versionSettings = rights.manage ? settings : {...settings,aliases:[],description:''}
  view.version = indexVersion(accessible,versionSettings,view.search)
  const titles = new Map<string,number>()
  const label = (row:IndexEntry)=>row.title.normalize('NFKC').trim().toLowerCase()
  for (const row of accessible) titles.set(label(row),(titles.get(label(row)) ?? 0)+1)
  // Report a missing translation against the authorized source only. Never
  // expose fallback-language text as part of the other language's index.
  const translations = locale==='zh' && view.bilingual
    ? await publicIndex(req.payload,site,'en',req) : undefined
  const translated = new Set(translations?.map(languageKey))
  view.items = accessible.map((row):DiscoveryItem=>{
    const target = source(ctx,row)
    const item:DiscoveryItem = {href:row.href,title:row.title,updatedAt:row.updatedAt,
      included:indexed.has(row.href),candidates:[]}
    if (!target) return item
    const review = reviews.get(reviewKey(row))
    const {assignee,candidates,edit} = assignment(target,review)
    item.candidates = candidates
    if (edit) item.target = target
    if (assignee) item.owner = assignee
    if (review?.reviewAt) item.reviewAt = review.reviewAt
    if (review?.rationale && edit) item.rationale = review.rationale
    function warn(code:string,title:string,message:string) {
      if (target) findings.push({code:code+'/'+reviewKey(row),title:title+' · '+row.title,message,target,blocking:false})
    }
    if ((titles.get(label(row)) ?? 0)>1) warn('title','标题重复','核对规范地址和标题，避免不同页面无法区分。')
    if (translations && !row.primaryOnly && !translated.has(languageKey(row))) {
      warn('language','英文版未公开','请回原稿核对英文内容、译校状态和公开条件。')
    }
    if (review?.reviewAt && review.reviewAt<view.checkedAt.slice(0,10)) warn('due','已到复核期限','请核对更新依据并安排下次复核。')
    if (review?.assignee && !assignee) warn('owner','原责任人权限已变更','请重新指派有该对象维护权的人员。')
    return item
  })
  const evidence = new Map<string,string>()
  view.issues = [...new Map(findings.map(finding=>[issueKey(finding),finding])).values()].map(finding=>{
    const {title,message,blocking,target} = finding
    const key = issueKey(finding)
    const stamp = fingerprint('finding',[finding,view.version])
    evidence.set(key,stamp)
    const review = reviews.get(key)
    const {assignee,candidates,edit} = assignment(target,review)
    return {key,title,message,blocking,location:position(target),
      ...(edit && {target}),candidates,...(assignee && {assignee}),
      ...(!blocking && review?.exception && review.evidence===stamp && {exception:review.exception})}
  })
  const events = await db.all<{time:string;action:string;version:string;indexed:number;closedKeys:string;remaining:number}>(sql`
    SELECT at AS time,action,version,indexed_count AS indexed,closed_keys AS closedKeys,json_array_length(open_keys) AS remaining
    FROM discovery_events WHERE site_id=${site.id} AND owner=${owner} AND locale=${locale}
      AND scope=${scope} ORDER BY id DESC LIMIT 30`)
  view.history = events.map(({closedKeys,...event})=>{
    const keys:unknown = JSON.parse(closedKeys)
    const closedRefs = Array.isArray(keys) ? keys.flatMap(key=>typeof key==='string' ? [key.slice(0,10)] : []) : []
    return {...event,closed:closedRefs.length,closedRefs}
  })
  return {evidence,redirects,indexed:includedEntries(accessible,settings.excluded).length}
}

export async function discoveryRead(ctx:DiscoveryScope,withStats=true) {
  const {site,locale,owner,scope,days,rights,db} = ctx
  const view:DiscoveryView = {siteId:String(site.id),locale,days,checkedAt:new Date().toISOString(),
    bilingual:moduleEnabled(site,'bilingual'),search:moduleEnabled(site,'search'),basis:''}
  const {revision,settings} = await readSettings(db,site.id,owner,locale)
  const entries = rights.health || rights.gaps ? await publicIndex(ctx.req.payload,site,locale,ctx.req) : []
  const report = rights.health ? await inspect(ctx,entries,settings,view) : undefined
  view.basis = fingerprint('review',[site.id,owner,scope,locale,days,site.updatedAt,revision,
    view.version,view.items,view.issues,view.redirects,view.history?.[0]])
  if (withStats) await statistics(ctx,view,entries,settings)
  return {view,report,entries,revision,settings}
}
