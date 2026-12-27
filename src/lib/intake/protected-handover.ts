import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import type { Actor } from '../../access/current'
import { can, type Grant } from '../../access/policy'
import { database, firstRow } from '../builder/store'
import { handlesProtected, liveProtected, protectedAudit, protectedRules } from './protected-rules'

// Called inside the account change transaction. A grant never carries a case
// or a notification to a different site, enterprise or queue.
export async function handoverProtected(req:PayloadRequest, actorId:number, previous:Actor, after:Actor,
  grant:Grant, successor?:Actor) {
  const site = grant.site
  if (!site || grant.duty !== 'reporter' && grant.duty !== 'compliance') return true
  const queue = grant.duty === 'reporter' ? 'report' : 'complaint'
  const {owner,routes,revision} = await protectedRules(req,site,queue)
  const db = await database(req)
  const receiver = (user:Actor) => handlesProtected(user,site,queue) && can(user,'claim',site,queue)
  const changeRecipient = !grant.objectId && (!!successor || !receiver(after))
  if (changeRecipient && routes.some(r => r.recipientId === previous.id)) {
    const replacement = routes.map(route => route.recipientId !== previous.id ? route :
      successor && receiver(successor) ? {...route,recipientId:successor.id} : {...route,recipientId:null,open:false})
    const saved = await firstRow(db,sql`UPDATE protected_rules SET version=version+1,content=${JSON.stringify(replacement)}
      WHERE site_id=${site} AND owner=${owner} AND queue=${queue} AND version=${revision} RETURNING version`)
    if (!saved) return false
    await protectedAudit(req,site,queue,null,actorId,'recipient',successor && receiver(successor) ? successor.id : null)
  }
  const pending = await db.all<{id:number;version:number;handler:number|null;recipient:number|null}>(sql`
    SELECT c.id,c.version,c.owner_id AS handler,c.recipient_id AS recipient FROM protected_cases c
    WHERE c.site_id=${site} AND c.owner=${owner} AND c.queue=${queue}
      AND c.state IN ('new','working') AND ${liveProtected}
      AND (c.owner_id=${previous.id} OR c.recipient_id=${previous.id})
      ${grant.objectId ? sql`AND c.id=${grant.objectId}` : sql``}`)
  for (const row of pending) {
    const assigned = row.handler === previous.id && (!!successor || !handlesProtected(after,site,queue,row.id))
    const notified = assigned || row.recipient === previous.id && changeRecipient
    if (!notified) continue
    if (successor && !handlesProtected(successor,site,queue,row.id)) return false
    const target = successor?.id ?? null
    const changed = await firstRow(db,sql`UPDATE protected_cases AS c SET
      owner_id=${assigned ? target : row.handler}, recipient_id=${target},
      version=version+1,updated_at=${new Date().toISOString()}
      WHERE c.id=${row.id} AND c.site_id=${site} AND c.queue=${queue} AND c.owner=${owner}
        AND c.version=${row.version} AND ${liveProtected} RETURNING id`)
    if (!changed) return false
    await protectedAudit(req,site,queue,row.id,actorId,'handover',target)
  }
  return true
}
