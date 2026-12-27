import { sql } from '@payloadcms/db-sqlite'
import { can } from '../../access/policy'
import { fail, fields, scoped } from '../builder/command-utils'
import { decodeRoutePath, routeCollisionKey, validOrdinarySlug } from '../site/routes'
import type { DiscoveryScope } from './access'
import type { DiscoveryRedirect } from './contract'
import type { IndexEntry } from './projection'
import { redirectPath } from './seo-path'

export async function readRedirects(ctx:DiscoveryScope) {
  if (!ctx.rights.manage) return []
  const rows = await ctx.db.all<Omit<DiscoveryRedirect,'active'> & {active:number}>(sql`
    SELECT id,"from","to",status_code AS statusCode,active FROM redirects WHERE site_id=${ctx.site.id} ORDER BY id`)
  return rows.flatMap(row=>{
    // Unsafe historical destinations must not be echoed by the desk. The
    // original record can still be retired or corrected using its identifier.
    for (const raw of [row.from,row.to]) {
      let path:string
      try { path = decodeURIComponent(raw).normalize('NFKC') } catch { return [] }
      if (/(?:^|[/?#=&])(?:protected|complaint|report)(?:[/?#=&]|$)/i.test(path)) return []
    }
    const from = redirectPath(row.from,true) ? row.from : ''
    const to = redirectPath(row.to,false) ? row.to : ''
    return [{id:row.id,from,to,active:row.active===1,statusCode:row.statusCode}]
  })
}

// Compare exact spellings after one decode. The folded spelling is only for
// detecting collisions. A disabled or excluded target is not an alias endpoint.
export function redirectProblems(ctx:DiscoveryScope,rows:DiscoveryRedirect[],entries:IndexEntry[],excluded:string[]) {
  const aliases = new Map<string,DiscoveryRedirect[]>()
  const hidden = new Set(excluded)
  const known = new Set<string>(), occupied = new Set<string>()
  const root = '/sites/'+encodeURIComponent(ctx.site.slug)
  for (const item of entries) {
    const path = decodeRoutePath(item.href.slice(root.length).split('?')[0])
    if (!path) continue
    occupied.add(routeCollisionKey(path))
    if (!hidden.has(item.href) && !item.href.includes('form=')) known.add(path)
  }
  for (const row of rows) if (row.active) {
    const key = routeCollisionKey(row.from)
    aliases.set(key,[...(aliases.get(key) ?? []),row])
  }
  function valid(row:DiscoveryRedirect) {
    let path = redirectPath(row.from,true)
    const seen = new Set<string>()
    while (path) {
      const key = routeCollisionKey(path)
      const matches = aliases.get(key)
      if (!matches) return known.has(path)
      if (seen.size>=11 || seen.has(key) || occupied.has(key) || matches.length!==1 ||
          redirectPath(matches[0].from,true)!==path || !['301','302'].includes(matches[0].statusCode)) return false
      seen.add(key)
      path = redirectPath(matches[0].to,false)
    }
    return false
  }
  return rows.filter(row=>row.active && !valid(row))
}

export async function changeRedirect(ctx:DiscoveryScope,input:unknown,rows:DiscoveryRedirect[],entries:IndexEntry[],
  excluded:string[]) {
  const {actor,site,req,rights} = ctx
  if (!rights.configure) fail('DENIED')
  const {id,from,to,statusCode,active} = fields(input,['id','from','to','statusCode','active'])
  if (typeof id!=='number' || !Number.isSafeInteger(id) || id<0 || typeof active!=='boolean' ||
      typeof from!=='string' || typeof to!=='string' || (statusCode!=='301' && statusCode!=='302')) fail('FORMAT')
  const previous = rows.find(row=>row.id===id)
  if (id && !previous) fail('NOT_FOUND')
  if (!active) {
    if (!previous?.active || !can(actor,'withdraw',site.id,'redirects',id)) fail('DENIED')
    await req.payload.update({...scoped(req),locale:ctx.locale,collection:'redirects',id,data:{active:false},overrideLock:false})
    return
  }
  if (from.length>512 || to.length>2048 || redirectPath(from,true)!==from || !redirectPath(to,false) ||
      (!(previous?.active && previous.from===from) && !validOrdinarySlug(from.slice(1)))) {
    fail('INVALID_PLAN','/rule','请填写本站旧路径和可用目标，不含站点前缀、查询或片段。')
  }
  const next:DiscoveryRedirect = {id,from,to,statusCode,active}
  const other = rows.filter(row=>row.id!==id)
  const broken = new Set(redirectProblems(ctx,rows,entries,excluded).map(row=>row.id))
  if (redirectProblems(ctx,[...other,next],entries,excluded).some(row=>row.id===id || !broken.has(row.id))) {
    fail('INVALID_PLAN','/rule','目标未公开、已排除、地址冲突或跳转形成循环，请核对当前语言和最终去向。')
  }
  // Keep the existing route-claim hooks and publication ACL on every change.
  const data:Omit<DiscoveryRedirect,'id'> & {site:number} = {site:site.id,from,to,statusCode,active}
  if (id) await req.payload.update({...scoped(req),locale:ctx.locale,collection:'redirects',id,data,overrideLock:false})
  else await req.payload.create({...scoped(req),locale:ctx.locale,collection:'redirects',data})
}
