import type { PayloadRequest } from 'payload'
import { currentAccount, type Actor } from '../../access/current'
import { accountPolicy, active, can, hasAction, intakeRights } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import type { Site } from '../../payload-types'
import { channelOwner } from '../builder/channel-access'
import { fail, signature } from '../builder/command-utils'
import { builderSessionScope, sessionMatches } from '../builder/session'
import { database } from '../builder/store'
import { deskQueues } from '../builder/workbench-contract'
import { visitorSite } from '../intake/placements'
import type { DiscoveryDays, DiscoveryLocale } from './contract'

type PublicSite = Pick<Site,'id'|'designVersion'|'siteStatus'|'_status'|'enabledModules'>
export function discoveryRights(user:unknown,site:PublicSite) {
  const id = site.id
  const manage = can(user,'configure',id,'redirects')
  const configure = manage && can(user,'publish',id,'redirects')
  const links = can(user,'edit',id,'links') || can(user,'configure',id,'sites',id)
  const navigation = can(user,'configure',id,'sites',id)
  const routes = intakeRights(user,id).routes
  const health = manage || links || navigation || routes || ['pages','posts','products'].some(r=>hasAction(user,'read',id,r) ||
    hasAction(user,'edit',id,r) || hasAction(user,'publish',id,r)) || hasAction(user,'translate',id,'posts')
  const traffic = can(user,'statistics',id,'traffic')
  const gaps = moduleEnabled(site,'search') && can(user,'statistics',id,'searchGaps')
  const queues = deskQueues.filter(queue=>can(user,'statistics',id,queue))
  return {health,configure,manage,links,navigation,routes,traffic,gaps,queues}
}

export function discoveryVisible(user:unknown,site:PublicSite) {
  if (site.siteStatus!=='active' || site._status!=='published') return false
  const rights = discoveryRights(user,site)
  return rights.health || rights.traffic || rights.gaps || rights.queues.length>0
}

export async function discoveryActor(req:PayloadRequest,binding:string|null) {
  const actor = await currentAccount(req)
  if (!actor?._sid) fail('LOGIN')
  const sessionScope = builderSessionScope(req.payload.secret,actor,actor._sid)
  if (!sessionMatches(sessionScope,binding,false)) fail('DENIED')
  return {actor,sessionScope}
}

export async function discoveryScope(req:PayloadRequest,actor:Actor,id:number,locale:DiscoveryLocale,days:DiscoveryDays) {
  const site = await visitorSite(req,id,locale)
  if (!site || !discoveryVisible(actor,site)) fail('NOT_FOUND')
  const db = await database(req)
  const company = await channelOwner(db,String(id))
  if (!company?.active || company.slug!==site.slug) fail('NOT_FOUND')
  const rights = discoveryRights(actor,site)
  const policy = accountPolicy(actor)
  const grants = policy.grants.filter(g=>g.site===id && active(g)).map(g=>g.id).sort()
  const scope = signature('discovery-visibility',{actor:actor.id,grants,version:policy.version})
  return {actor,req,db,site,company,owner:company.owner,locale,days,rights,scope}
}
export type DiscoveryScope = Awaited<ReturnType<typeof discoveryScope>>
