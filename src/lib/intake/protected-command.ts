import { sql } from '@payloadcms/db-sqlite'
import { can, positiveId } from '../../access/policy'
import { fail, fields, positive, record } from '../builder/command-utils'
import { database, firstRow } from '../builder/store'
import { protectedActions, type ProtectedAction } from './protected-contract'
import { caseRights, protectedRecord } from './protected-read'
import { handlesProtected, protectedAudit, protectedText } from './protected-rules'
import { handlers } from './rules'
import { protectedWhere, protectedWrite, type ProtectedDesk } from './protected-scope'

const common = ['requestId','revision','action']
export async function protectedCommand(desk:ProtectedDesk,id:number,input:unknown) {
  const body = record(input)
  if (typeof body.action !== 'string' || !Object.hasOwn(protectedActions,body.action)) fail('FORMAT')
  const action = body.action as ProtectedAction
  const {req,actor,site,queue} = desk
  if (!can(actor,'receive',site,queue,id)) fail('NOT_FOUND')
  if (action!=='assign') fields(body,action==='note' ? [...common,'note'] :
    action==='propose' ? [...common,'reply'] : common)
  const version = positive(body.revision)

  return protectedWrite(desk,String(id),body,async ():Promise<false|void> => {
    const row = await protectedRecord(desk,id)
    if (row.version!==version) fail('STALE')
    const {actions,candidates} = await caseRights(desk,row)
    let to:number|null = null
    if (action==='assign') {
      // There is no "destination inbox" parameter. Even a dual-role handler
      // can only change the individual assignee within this original queue.
      if (!actions.includes(action) || Object.keys(body).some(k => k!=='to' && !common.includes(k)) ||
          !positiveId(body.to) || !candidates.some(person => person.id===body.to)) {
        await protectedAudit(req,site,queue,id,actor.id,'blocked')
        return false
      }
      to = body.to
    } else if (!actions.includes(action)) fail('DENIED')

    const update = () => {
      switch (action) {
        case 'claim':
          to = actor.id
          return sql`state='working',first_by=COALESCE(first_by,${actor.id}),owner_id=${actor.id},recipient_id=NULL`
        case 'assign':
          return sql`owner_id=${to},recipient_id=${to},proposed=NULL,proposed_by=NULL`
        case 'seal':
          return sql`state='sealed',owner_id=NULL,recipient_id=NULL,proposed=NULL,proposed_by=NULL,reply=NULL`
        case 'note': {
          const note = protectedText(body.note,2000)
          const text = [row.internal,note].filter(Boolean).join('\n')
          if (text.length>64000) fail('FORMAT')
          return sql`internal=${text},recipient_id=NULL`
        }
        case 'propose':
          return sql`proposed=${protectedText(body.reply,1000)},proposed_by=${actor.id},recipient_id=NULL`
        case 'approve':
          return sql`state='resolved',reply=proposed,proposed=NULL,proposed_by=NULL,recipient_id=NULL`
        case 'resolve':
          return sql`state='resolved',proposed=NULL,proposed_by=NULL,recipient_id=NULL`
      }
    }
    const changes = update()
    const db = await database(req)
    const changed = await firstRow(db,sql`UPDATE protected_cases AS c SET ${changes},
      version=version+1,updated_at=${new Date().toISOString()}
      WHERE c.id=${id} AND c.version=${version} AND c.state=${row.state}
        AND ${protectedWhere(desk)} RETURNING id`)
    if (!changed) fail('STALE')
    if (action==='assign' && !handlesProtected((await handlers(req)).find(person => person.id===to),site,queue,id)) {
      fail('STALE')
    }
    await protectedAudit(req,site,queue,id,actor.id,action,to)
  })
}
