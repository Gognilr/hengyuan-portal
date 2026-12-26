import { createHmac, randomBytes } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { scheduledExecution } from '../../access/scheduled'
import { canonical, fail, record, type Language } from './command-utils'
import { builderSessionScope } from './session'
import { database, firstRow } from './store'

// Business adapters use the same boundary as a page. Resolve and authorize
// targets on the server, rebuild this projection inside write(), then verify
// only those targets advanced. An adapter supplies its own public eligibility,
// dependency reads, write and readback. Never register a client-selected writer.
type ObjectRef = {kind:string;id:string}
export type ReleaseCandidate<T extends ObjectRef> = {
  siteId:string; scope:string; targets:T[]; locales:Language[]
  revisions:Record<string,number>; dependencies:Record<string,number>
  fields:(T & {path:string;label:string;locale:Language|'shared';before:string;after:string})[]
  visitorPath:string; basis:string
}
export const objectKey = (target:ObjectRef) => target.kind+'/'+target.id

export function releaseDigest(req:PayloadRequest, input:unknown) {
  return createHmac('sha256',req.payload.secret).update('qy/release/v1\0')
    .update(canonical(JSON.parse(JSON.stringify(input)))).digest('hex')
}
export function verifyWriteSet<T extends ObjectRef>(candidate:ReleaseCandidate<T>,objects:(T & {revision:number})[]) {
  const pending = new Set(candidate.targets.map(objectKey))
  if (candidate.targets.length !== pending.size || objects.length !== pending.size) fail('RETRY_LATER')
  for (const object of objects) {
    const key = objectKey(object)
    if (!pending.delete(key) || object.revision !== candidate.revisions[key] + 1) fail('RETRY_LATER')
  }
}

const timeout = 10 * 60 * 1000
const stale = ():never => fail('STALE','/revisionSet','确认已过期，或核对范围、权限与版本已变化。请重新检查。')
export type Decision = {changeId:string;version:number;state:string}

// Only reuse the original still-live challenge. Refreshing the panel never
// prolongs its lifetime or resurrects an expired request in another session.
export async function releaseConfirmation<T extends ObjectRef>(req:PayloadRequest,candidate:ReleaseCandidate<T>,
  revisionSet:Record<string,number>,decision:Decision|undefined,supplied?:unknown) {
  const actor = req.user
  if (!actor) fail('LOGIN')
  const actorId = String(actor.id)
  const {siteId,basis} = candidate
  const commitment = releaseDigest(req,{purpose:'scheduled',actorId,candidate,revisionSet,decision})
  const job = scheduledExecution(req)
  if (job) {
    // Scheduling consumed the interactive confirmation in its original session.
    // Only the reconstructed candidate can match. Never extend a browser check.
    if (job.siteId!==siteId || commitment!==job.commitment || supplied===undefined) stale()
    const input = record(supplied)
    if (Object.keys(input).length!==Object.keys(revisionSet).length ||
        !Object.entries(revisionSet).every(([k,v])=>input[k]===v)) stale()
    const expiresAt = Math.min(Date.now()+timeout,job.expiresAt ? Date.parse(job.expiresAt) : Infinity)
    const assertFresh = () => {if (!(Date.now()<expiresAt) || scheduledExecution(req)!==job) stale()}
    assertFresh()
    return {key:'schedule/'+job.scheduleId,commitment,expiresAt,assertFresh}
  }
  if (!('_sid' in actor) || typeof actor._sid !== 'string' || !actor._sid) fail('LOGIN')
  const session = builderSessionScope(req.payload.secret,actor,actor._sid)
  const binding = releaseDigest(req,{session,siteId,basis,revisionSet,decision:decision ?
    [decision.changeId,decision.version,decision.state] : null})
  const db = await database(req)
  const now = Date.now()
  const visible = await firstRow<{digest:string;expires_at:number}>(db,sql`
    SELECT digest,expires_at FROM release_checks WHERE binding=${binding} AND actor_id=${actorId}
      AND site_id=${siteId} AND expires_at>${now} ORDER BY id DESC LIMIT 1`)
  const expiresAt = visible?.expires_at ?? now+timeout
  const digest = visible?.digest ?? randomBytes(32).toString('hex')
  const key = 'confirmation/'+digest
  if (supplied !== undefined) {
    const input = record(supplied)
    if (!visible || input[key] !== 1 || Object.keys(input).length !== Object.keys(revisionSet).length+1 ||
        !Object.entries(revisionSet).every(([k,v]) => input[k] === v)) stale()
  } else if (!visible) {
    await db.run(sql`DELETE FROM release_checks WHERE expires_at<=${now}`)
    await db.run(sql`INSERT INTO release_checks(digest,binding,site_id,actor_id,expires_at)
      VALUES(${digest},${binding},${siteId},${actorId},${expiresAt})`)
  }
  return {key,commitment,expiresAt,assertFresh:()=>{ if (Date.now() >= expiresAt) stale() }}
}
