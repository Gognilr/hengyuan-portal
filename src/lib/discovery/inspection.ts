import type { Where } from 'payload'
import { can, intakeRights } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { linkIssues } from '../builder/channel-links'
import { publishedChannels } from '../builder/channel-records'
import { homeAnchors, linkedDestinations, moduleHref } from '../builder/navigation-destinations'
import { planLayout } from '../design/registry'
import { record, records, words } from '../design/text'
import { positions, targetBinding } from '../intake/placements'
import { activeRecipient, currentRules, routeKey } from '../intake/rules'
import { expandModules } from '../site/context'
import { technicalProjection } from '../site/materials/technical-access'
import { technicalTables } from '../site/materials/technical-projection'
import { technicalDraft } from '../site/materials/technical-validation'
import { dedicated } from '../site/routes'
import type { DiscoveryScope } from './access'
import type { DiscoveryTarget } from './contract'
import type { IndexEntry } from './projection'

export type Finding = {
  code:string; title:string; message:string; target:DiscoveryTarget; blocking:boolean
}
export function fixAllowed(user:unknown,site:number,target:DiscoveryTarget) {
  const {kind,id} = target
  switch (kind) {
    case 'edit': return can(user,'edit',site,'pages',id)
    case 'products': return can(user,'edit',site,'products',id)
    case 'news': return can(user,'edit',site,'posts',id) || can(user,'translate',site,'posts',id)
    case 'procurement': return can(user,'edit',site,'posts',id)
    case 'technical': return ['technical','products'].every(r=>can(user,'edit',site,r,id))
    case 'redirect': return can(user,'configure',site,'redirects') && can(user,'publish',site,'redirects')
    case 'routes': return intakeRights(user,site).routes
    case 'links': return can(user,'edit',site,'links') || can(user,'configure',site,'sites',site)
    default: return can(user,'configure',site,'sites',site)
  }
}

function published(ctx:DiscoveryScope) {
  const where:Where = {and:[{site:{equals:ctx.site.id}},{_status:{equals:'published'}}]}
  return {req:{transactionID:ctx.req.transactionID},locale:ctx.locale,fallbackLocale:false,
    draft:false,depth:0,limit:0,pagination:false,sort:'id',overrideAccess:false,
    context:{publicSiteScope:ctx.site.id},where} as const
}

async function inspectPages(ctx:DiscoveryScope,entries:IndexEntry[],results:Finding[]) {
  const {site,locale,req,rights,actor} = ctx
  if (site.designVersion!=='v1') return
  const {docs} = await req.payload.find({...published(ctx),collection:'pages',
    select:{site:true,slug:true,title:true,isHome:true,pageRole:true,leadMode:true,layout:true}})
  const ids = new Set(entries.filter(row=>row.kind==='page').map(row=>row.id))
  const pages = docs.filter(p=>p.site===site.id && (p.isHome ? p.slug==='home' && p.pageRole==='home' &&
    entries.some(row=>row.kind==='home') : ids.has(p.id)))
  const home = pages.find(p=>p.isHome)
  if (home) ids.add(home.id)
  const anchors = home ? homeAnchors({...site},{...home},locale) : new Map<string,string>()
  const root = '/sites/'+encodeURIComponent(site.slug)
  const paths = new Set(entries.map(e=>e.href.split('?')[0]))
  const incoming = new Set<number>()
  const navigation = records(site.navigation)
  const linked = rights.navigation && navigation.some(row=>[row,...records(row.children)]
    .some(item=>item.targetKind==='external' || item.targetKind==='site'))
    ? await linkedDestinations(req.payload,{...site},locale,req) : undefined
  function menu(row:Readonly<Record<string,unknown>>,path:string) {
    if (row.hidden===true) return
    const kind = row.targetKind
    let valid = !!words(row.label)
    if (kind==='page') {
      valid = valid && typeof row.pageId==='number' && ids.has(row.pageId)
      if (valid) incoming.add(Number(row.pageId))
    } else if (kind==='module') {
      const name = words(row.href).replace(/^\//,'')
      const relative = row.moduleKey!=null ? moduleHref({...site},row.moduleKey) :
        Object.hasOwn(dedicated,name) ? '/'+name : undefined
      valid = valid && !!relative && paths.has(root+relative.split(/[?#]/)[0])
    } else if (kind==='anchor') {
      valid = valid && anchors.has(words(row.anchorKey))
    } else {
      valid = valid && !!linked?.choices.some(c=>c.targetKind===kind && (kind==='external'
        ? c.linkId===row.linkId : kind==='site' && c.targetSiteId===row.targetSiteId))
    }
    if (rights.navigation && !valid) results.push({code:'navigation',blocking:true,title:'导航入口不可用',
      message:'核对当前语言的标题、已发布目标、模块和链接许可。',target:{kind:'navigation',id:site.id,path}})
    records(row.children).forEach((child,index)=>menu(child,path+'/children/'+index))
  }
  navigation.forEach((item,index)=>menu(item,'/site/navigation/'+index))
  for (const page of pages) {
    if (!page.pageRole) continue
    const allowed = can(actor,'read',site.id,'pages',page.id,locale)
    const plan = planLayout({layout:page.layout ?? [],pageRole:page.pageRole,leadMode:page.leadMode ?? 'auto',
      locale,enabledModules:expandModules(site)})
    function reference(id:unknown,path:string) {
      if (id==null) return
      if (typeof id==='number' && ids.has(id)) {
        if (id!==page.id) incoming.add(id)
      } else if (allowed) results.push({code:'missing-page',blocking:true,title:'页面引用失效',
        message:'目标已撤回、当前语言未公开或模块已停用，请在原区段重选。',target:{kind:'edit',id:page.id,path}})
    }
    for (const block of plan.blocks) {
      const f = block.fields, path = '/blocks/'+block.key
      if (block.type==='intro') {
        if (block.variant==='locations') records(f.locations).forEach(row=>{
          if ((row.key==='left' || row.key==='right') && words(record(row.title)?.[locale])) {
            reference(row.targetPageId,path+'/locations/'+row.key+'/targetPageId')
          }
        })
        else reference(f.targetPageId,path+'/targetPageId')
      }
      if (block.type!=='contentList') continue
      if (f.source==='manual') records(f.items).forEach(row=>{
        const key = words(row.id)
        reference(row.pageId,path+(key && !key.includes('/') ? '/items/'+key+'/pageId' : '/source'))
      })
      if (f.source==='pages') for (const other of pages.filter(p=>p.id!==page.id).slice(0,Number(f.limit))) incoming.add(other.id)
    }
  }
  for (const p of pages) if (!p.isHome && p.pageRole!=='feature' && !incoming.has(p.id) &&
      can(actor,'read',site.id,'pages',p.id,locale)) {
    results.push({code:'orphan/'+p.id,blocking:false,title:'未找到站内入口 · '+p.title,
      message:'在导航与已发布页面的引用中未找到此页。请核对是否有意单独使用。',
      target:rights.navigation ? {kind:'navigation',id:site.id,path:'/site/navigation'} : {kind:'edit',id:p.id,path:'/title'}})
  }
}

async function inspectTechnical(ctx:DiscoveryScope,entries:IndexEntry[],results:Finding[]) {
  const {req,site,locale,actor} = ctx
  const ids = new Set(entries.flatMap(row=>row.kind==='product' && can(actor,'read',site.id,'products',row.id) &&
    can(actor,'read',site.id,'technical',row.id) ? [row.id] : []))
  if (!ids.size || !moduleEnabled(site,'products')) return
  const {docs} = await req.payload.find({...published(ctx),collection:'products',
    context:{publicSiteScope:site.id,...technicalProjection},
    select:{site:true,entryKind:true,technicalData:true,grades:true,applications:true}})
  for (const row of docs) {
    if (row.site!==site.id || !ids.has(row.id) || row.entryKind==='service' || row.technicalData==null) continue
    const data:unknown = row.technicalData
    const sheets = technicalTables(row,locale)
    if (!technicalDraft(data) || data.sheets.some(sheet=>sheet.active && !sheets.some(s=>s.id===sheet.id &&
        s.columns.length===sheet.columns.length && s.rows.length===sheet.rows.length))) {
      results.push({code:'technical',title:'技术指标表未能完整展示',blocking:true,
        message:'请核对当前语种的表头、指标、适用对象和检测条件。',target:{kind:'technical',id:row.id,path:'/technicalData/sheets'}})
    }
  }
}

export async function inspectSources(ctx:DiscoveryScope,entries:IndexEntry[]) {
  const {rights,db,req,site,locale,company} = ctx
  const results:Finding[] = []
  await inspectPages(ctx,entries,results)
  await inspectTechnical(ctx,entries,results)
  if (rights.links) {
    const live = (await publishedChannels(db,company)).get('links')
    for (const group of live?.value.groups ?? []) for (const link of group.links) {
      if (link.locale!==locale || link.status==='paused' || link.status==='pending') continue
      if (link.status!=='verified' || linkIssues([{...group,links:[link]}],Date.now()).length) {
        results.push({code:'external',title:'友情链接需重新核对',blocking:link.status==='broken',
          message:'原有核对记录已失效或标明异常。未访问外部目标。',target:{kind:'links',id:site.id,path:'/links/'+link.id}})
      }
    }
  }
  if (rights.routes) {
    const state = await currentRules(req,site.id)
    const routes = state?.rules.routes.filter(r=>r.locale===locale && r.mode==='open') ?? []
    const targets = routes.length ? await positions(req,site,locale) : []
    for (const route of routes) {
      const target = targets.find(t=>t.placement===route.placement)
      if (!target || !route.approved || targetBinding(target)!==state?.rules.bindings[routeKey(route)] ||
          !await activeRecipient(req,route.recipientId,site.id,target.form?.id,target.kind)) {
        results.push({code:'intake',title:'受理路径不可用',blocking:true,
          message:'核对已开放的入口、表单版本及经办权限。未提交来件。',target:{kind:'routes',id:site.id,path:'/routes/'+route.placement}})
      }
    }
  }
  return results
}
