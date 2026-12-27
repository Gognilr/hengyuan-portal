import { sql } from '@payloadcms/db-sqlite'
import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { accountPolicy, can, hasPlatform } from '../../access/policy'
import { withScheduledExecution } from '../../access/scheduled'
import { localDomainMode } from '../site/domain-mode'
import { fail, signature } from './command-utils'
import { domainLedger, ownsDomain, simulatedHost } from './domain-store'
import { projectTransfer } from './project-store'
import { grantStamp, responsible } from './publication-access'
import { database, versionOfSite, withBuilderTransaction } from './store'
import { executeDueTls, suspendTls } from './tls-command'

type Due = {siteId:string; transfer:number; version:number; host:string; bindingId:string; wakeAt:number}

function enabled() {
  return process.env.PORTAL_BUILDER_V1 === '1' && localDomainMode()
}

async function dispatch(req:PayloadRequest,task:Due) {
  const {siteId,transfer,version,host,bindingId,wakeAt} = task
  if (!enabled() || !simulatedHost(host) || !Number.isSafeInteger(wakeAt) || wakeAt > Date.now() ||
      await projectTransfer(req,siteId) !== transfer || await versionOfSite(req,siteId) !== 'v1') return
  const ledger = await domainLedger(req,siteId,transfer)
  if (ledger.version !== version) return
  const row = ledger.book.entries.find(entry => entry.host === host && entry.bindingId === bindingId)
  if (!row?.tls || row.tls.wakeAt !== wakeAt || row.control !== 'verified' ||
      row.route === 'pending' || row.route === 'cooling' || row.coolingUntil !== null ||
      !await ownsDomain(await database(req),siteId,transfer,row)) return
  const {target,authority} = row.tls
  if (target.siteId !== siteId || target.transfer !== transfer || target.bindingId !== bindingId ||
      target.host !== host || target.mode !== row.mode) return

  const {actorId,grant} = authority
  function entitled(user:unknown) {
    return can(user,'configure',siteId,'sites',siteId) && hasPlatform(user,'site.lifecycle') &&
      grantStamp(user,siteId) === grant
  }
  const actor = await responsible(req,actorId)
  if (!enabled() || wakeAt > Date.now()) return
  if (actor && String(actor.id) === actorId && entitled(actor)) {
    req.user = {...actor,collection:'users'}
    // Keep this execution distinct from every publication confirmation.
    const key = 'tls/' + signature('tls-wake',{...task,actorId,grant})
    const executed = await withScheduledExecution(req,{
      actorId,siteId,version:accountPolicy(actor).version,transaction:req.transactionID,
      scheduleId:key,projection:key,commitment:key,
    },async () => {
      const account = await currentAccount(req)
      if (!account || !entitled(account)) return false
      req.user = account
      if (!enabled() || wakeAt > Date.now()) fail('STALE')
      await executeDueTls(req,ledger,row)
      if (!entitled(await currentAccount(req)) || !enabled()) fail('DENIED')
      return true
    })
    if (executed) return
  }
  // Record a system pause outside the revoked operator's execution context.
  req.user = null
  if (!enabled() || wakeAt > Date.now()) return
  await suspendTls(req,ledger,row)
  if (!enabled()) fail('DENIED')
}

export async function processDueTls(payload:Payload) {
  if (!enabled()) return
  // A successful wake advances the entire site's ledger. Pick its earliest
  // due binding and leave the full book inside SQLite until the write lock.
  const due = await payload.db.drizzle.all<Due>(sql`
    WITH pending AS (
      SELECT CAST(b.site_id AS TEXT) AS siteId,b.transfer_id AS transfer,b.version,
        c.host,c.binding_id AS bindingId,json_extract(e.value,'$.tls.wakeAt') AS wakeAt,
        ROW_NUMBER() OVER (PARTITION BY b.site_id ORDER BY json_extract(e.value,'$.tls.wakeAt'),c.host) AS position
      FROM domain_books b JOIN sites s ON s.id=b.site_id AND s.design_version='v1'
      CROSS JOIN json_each(b.content,'$.entries') e
      JOIN domain_claims c ON c.environment='local' AND c.site_id=b.site_id AND c.transfer_id=b.transfer_id
        AND c.host=json_extract(e.value,'$.host') AND c.binding_id=json_extract(e.value,'$.bindingId')
      WHERE b.transfer_id=(SELECT COALESCE(MAX(id),0) FROM builder_events
        WHERE site_id=CAST(b.site_id AS TEXT) AND object_kind='site' AND action='transfer' AND outcome='success')
        AND e.type='object' AND json_type(e.value,'$.tls.wakeAt')='integer'
        AND json_extract(e.value,'$.tls.wakeAt')<=${Date.now()}
        AND json_extract(e.value,'$.control')='verified'
        AND json_extract(e.value,'$.route') NOT IN ('pending','cooling')
        AND c.release_after IS NULL AND (c.host GLOB '*.test' OR c.host GLOB '*.invalid')
    )
    SELECT siteId,transfer,version,host,bindingId,wakeAt FROM pending
    WHERE position=1 ORDER BY wakeAt,siteId LIMIT 16`)
  for (const task of due) {
    if (!enabled()) return
    try {
      const local = await createLocalReq({fallbackLocale:false},payload)
      await withBuilderTransaction(local,req => dispatch(req,task))
    } catch {
      // Never infer a failed renewal from a lock or a lost commit reply.
      // The next tick reads durable state and checks authority again.
      console.error('PORTAL_TLS_WAKE_UNAVAILABLE')
    }
  }
}
