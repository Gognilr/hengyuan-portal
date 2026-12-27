import { sql } from '@payloadcms/db-sqlite'
import { can } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { fail, fields, positive, signature } from '../builder/command-utils'
import { database, firstRow } from '../builder/store'
import { visitorSite } from './placements'
import type { ProtectedSettings } from './protected-contract'
import { eligible, parseProtectedRoutes, protectedAudit, protectedRules } from './protected-rules'
import { protectedWrite, type ProtectedDesk } from './protected-scope'

async function review(desk:ProtectedDesk) {
  if (!desk.configure) fail('DENIED')
  const {req,actor,site,owner,queue} = desk
  const {revision,routes} = await protectedRules(req,site,queue)
  const current = await visitorSite(req,site,'zh')
  if (!current) fail('NOT_FOUND')
  const bilingual = moduleEnabled(current,'bilingual')
  const selfService = moduleEnabled(current,'selfService')
  const enabled = moduleEnabled(current,'inquiries')
  const recipients = (await eligible(req,site,queue)).sort((a,b) => a.id-b.id)
  const db = await database(req)
  const expired = can(actor,'receive',site,queue) ? await db.all<{id:number;version:number}>(sql`
    SELECT id,version FROM protected_cases WHERE site_id=${site} AND owner=${owner} AND queue=${queue}
      AND cleared_at IS NULL AND legacy_id IS NULL AND julianday(expires_at)<=julianday('now')
    ORDER BY id LIMIT 50`) : []
  const basis = signature('private-settings',{site,owner,queue,revision,recipients,enabled,bilingual,selfService,expired})
  const view:ProtectedSettings = {siteId:String(site),queue,revision,basis,routes,recipients,bilingual,selfService,enabled,
    expired:expired.length>0}
  return {view,expired,enabled}
}
export async function readProtectedSettings(desk:ProtectedDesk) {
  return (await review(desk)).view
}

export async function saveProtectedSettings(desk:ProtectedDesk,input:unknown) {
  if (!desk.configure) fail('DENIED')
  const {req,site,owner,queue,actor} = desk
  const body = fields(input,['requestId','action','revision','basis','routes'])
  if (body.action !== 'save' && body.action !== 'cleanup' ||
      body.action === 'cleanup' && body.routes !== undefined) fail('FORMAT')
  return protectedWrite(desk,'settings',body,async () => {
    const {view,expired,enabled} = await review(desk)
    if (positive(body.revision) !== view.revision || body.basis !== view.basis) fail('STALE')
    const db = await database(req)
    if (body.action === 'cleanup') {
      if (!expired.length) fail('STALE')
      for (const {id,version} of expired) {
        const cleared = await firstRow(db,sql`UPDATE protected_cases SET version=version+1,
          cleared_at=${new Date().toISOString()},receipt=NULL,input_hash=NULL,snapshot='{}',
          contact_name=NULL,phone=NULL,message=NULL,internal=NULL,proposed=NULL,proposed_by=NULL,
          reply=NULL,recipient_id=NULL,owner_id=NULL,first_by=NULL
          WHERE id=${id} AND owner=${owner} AND site_id=${site} AND queue=${queue}
            AND version=${version} AND legacy_id IS NULL AND cleared_at IS NULL
            AND julianday(expires_at)<=julianday('now') RETURNING id`)
        if (!cleared) fail('STALE')
        await db.run(sql`DELETE FROM protected_files WHERE case_id=${id}`)
        await protectedAudit(req,site,queue,id,actor.id,'cleanup')
      }
      return
    }
    const routes = parseProtectedRoutes(body.routes)
    for (const route of routes) {
      if (!route.open) continue
      if (route.locale === 'en' && !view.bilingual &&
          view.routes.some(saved => JSON.stringify(saved) === JSON.stringify(route))) continue
      if (!enabled || route.locale === 'en' && !view.bilingual || route.query && !view.selfService ||
          !view.recipients.some(candidate => candidate.id === route.recipientId)) fail('INVALID_PLAN')
    }
    const saved = await firstRow(db,sql`INSERT INTO protected_rules(site_id,owner,queue,version,content)
      VALUES(${site},${owner},${queue},${view.revision+1},${JSON.stringify(routes)})
      ON CONFLICT(site_id,owner,queue) DO UPDATE SET version=excluded.version,content=excluded.content
      WHERE version=${view.revision} RETURNING version`)
    if (!saved) fail('STALE')
    await protectedAudit(req,site,queue,null,actor.id,'settings')
  })
}
