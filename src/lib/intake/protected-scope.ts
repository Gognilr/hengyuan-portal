import { createHmac } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { currentAccount, type Actor } from '../../access/current'
import { can, hasAction, scopes } from '../../access/policy'
import { channelOwner } from '../builder/channel-access'
import { canonical, fail, key, type Obj } from '../builder/command-utils'
import { builderSessionScope, sessionMatches } from '../builder/session'
import { beginRequest, completeRequest, database } from '../builder/store'
import type { ProtectedQueue } from './protected-contract'
import { liveProtected } from './protected-rules'

export type ProtectedDesk = {
  req:PayloadRequest; actor:Actor; sessionScope:string; site:number; queue:ProtectedQueue; owner:string
  configure:boolean; receive:boolean
}

export async function protectedScope(req:PayloadRequest,site:number,queue:ProtectedQueue,
  binding:string|null,file=false):Promise<ProtectedDesk> {
  const actor = await currentAccount(req)
  if (!actor?._sid) fail('LOGIN')
  const sessionScope = builderSessionScope(req.payload.secret,actor,actor._sid)
  if (!file && !sessionMatches(sessionScope,binding,false)) fail('DENIED')
  const receive = hasAction(actor,'receive',site,queue)
  const configure = can(actor,'manageChannel',site,queue)
  if (!receive && (!configure || file)) fail('DENIED')
  const company = await channelOwner(await database(req),String(site))
  if (!company?.active) fail('NOT_FOUND')
  return {req,actor,site,queue,sessionScope,owner:company.owner,configure,receive}
}

function allowed(desk:ProtectedDesk,action:'receive'|'inspectSealed') {
  const grants = scopes(desk.actor,action,desk.queue).filter(g => g.site === desk.site && !g.locale)
  if (!grants.length) return sql`0`
  if (grants.some(g => !g.objectId)) return sql`1`
  return sql`c.id IN (SELECT value FROM json_each(${JSON.stringify(grants.map(g => g.objectId))}))`
}

export function protectedWhere(desk:ProtectedDesk) {
  return sql`c.site_id=${desk.site} AND c.owner=${desk.owner} AND c.queue=${desk.queue}
    AND ${liveProtected} AND ${allowed(desk,'receive')}
    AND (c.state<>'sealed' OR ${allowed(desk,'inspectSealed')})`
}

// Reuse the transaction's idempotency store. A generic request lookup must
// never return the channel, case identifier, a short guessable note or a count.
export async function protectedWrite(desk:ProtectedDesk,target:string,body:Obj,run:()=>Promise<void|false>) {
  const {req,actor,site,queue,owner} = desk
  const request = {actorId:actor.id,requestId:key(body.requestId)}
  const inputHash = createHmac('sha256',req.payload.secret)
    .update(canonical({site,queue,owner,target,body})).digest('hex')
  const claim = await beginRequest(req,{...request,operation:'private-command',inputHash})
  if (claim.state === 'ready') return {ok:!!claim.result && 'ok' in claim.result && claim.result.ok === true}
  if (claim.state !== 'claimed') fail('KEY_REUSED')
  const result = {ok:await run() !== false}
  await completeRequest(req,{...request,siteId:site,result})
  return result
}
