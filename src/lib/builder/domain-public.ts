import { sql } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'
import { positiveId } from '../../access/policy'
import { localDomainMode, managedDomains } from '../site/domain-mode'
import { activeRoute } from '../ingress/ledger'
import { privateCA } from '../ingress/evidence'
import { validSlug } from '../site/routes'
import { matchesDomainFiling, publicDomainFiling } from './filing'
import { domainHost, parseBook, simulatedHost, type Binding } from './domain-store'
import { firstRow } from './store'
import { tlsUsable } from './tls-state'

export function registrationDate(value:unknown):value is string {
  return typeof value === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value
}

export function expiryState(row:Binding,now:number) {
  if (!registrationDate(row.expiresOn) || !row.source || !row.checkedAt ||
      !(Date.parse(row.checkedAt) <= now)) return 'unknown'
  const remaining = Date.parse(row.expiresOn) - now
  return remaining <= 0 ? 'expired' : remaining <= 30 * 86400000 ? 'soon' : 'current'
}

export function entranceReady(row:Binding,now:number) {
  const expiry = expiryState(row,now)
  return simulatedHost(row.host) && row.control === 'verified' && row.dns === 'resolved' &&
    row.coverage === 'covered' && tlsUsable(row,now) && row.coolingUntil === null &&
    (expiry === 'current' || expiry === 'soon')
}

export function usableRoute(row:Binding,filing:unknown,now:number) {
  return entranceReady(row,now) && row.trial?.passed === true &&
    !!row.filing && matchesDomainFiling(row.filing,filing)
}

type Target = {siteId:number;slug:string;primary:string;alias:boolean}
type Snapshot = {
  id:number; slug:string; domain:string; filing:string; content:string; version:number
  entrance:string; entranceId:string; primaryId:string; updatedAt:string; transfer:number
}

// Both the inbound name and its one-hop destination must still belong to
// this same enterprise epoch. A request can never supply a redirect target.
async function snapshot(payload:Payload,target:{siteId:number}|{host:string}) {
  return firstRow<Snapshot>(payload.db.drizzle,sql`
    SELECT s.id,s.slug,s.domain,s.filing,s.updated_at AS updatedAt,b.content,b.version,b.transfer_id AS transfer,
      c.host AS entrance,c.binding_id AS entranceId,p.binding_id AS primaryId
    FROM domain_claims c
    JOIN sites s ON s.id=c.site_id
    JOIN domain_books b ON b.site_id=s.id AND b.transfer_id=c.transfer_id
    JOIN domain_claims p ON p.host=s.domain AND p.environment=c.environment AND p.site_id=s.id
      AND p.transfer_id=b.transfer_id AND p.release_after IS NULL
    WHERE c.environment='local' AND c.release_after IS NULL
      AND ${'host' in target ? sql`c.host=${target.host}` : sql`s.id=${target.siteId} AND c.host=s.domain`}
      AND s.design_version='v1' AND s.site_status='active' AND s._status='published'
      AND b.transfer_id=(SELECT COALESCE(MAX(id),0) FROM builder_events
        WHERE site_id=CAST(s.id AS TEXT) AND object_kind='site' AND action='transfer' AND outcome='success')`)
}

async function routing(payload:Payload,target:{siteId:number}|{host:string}):Promise<Target|null> {
  if (!localDomainMode()) return null
  const live = await snapshot(payload,target)
  if (!live || !validSlug(live.slug) || !live.filing || !simulatedHost(live.domain)) return null
  const {entries} = parseBook(live.content,String(live.id),live.transfer)
  const primary = entries.find(row => row.route === 'primary')
  const entrance = entries.find(row => row.host === live.entrance)
  const filing:unknown = JSON.parse(live.filing)
  if (!primary || primary.host !== live.domain || primary.bindingId !== live.primaryId ||
      !entrance || entrance.bindingId !== live.entranceId ||
      (entrance !== primary && entrance.route !== 'alias') ||
      !usableRoute(primary,filing,Date.now()) || !usableRoute(entrance,filing,Date.now()) ||
      !await publicDomainFiling(payload,live.id,live.domain)) return null
  // Filing inspection can await a media read. Reject a concurrent pause,
  // ownership change, publication, or unbind across that await.
  const current = await snapshot(payload,target)
  if (!current || current.id !== live.id || current.version !== live.version ||
      current.updatedAt !== live.updatedAt || current.transfer !== live.transfer ||
      current.entranceId !== live.entranceId || current.primaryId !== live.primaryId ||
      current.domain !== live.domain || current.slug !== live.slug ||
      !entranceReady(primary,Date.now()) || !entranceReady(entrance,Date.now())) return null
  return {siteId:live.id,slug:live.slug,primary:primary.host,alias:entrance !== primary}
}

export async function resolveDomain(payload:Payload,host:string):Promise<Target|null> {
  if (managedDomains()) return activeRoute(payload,{host})
  const name = domainHost(host)
  if (!simulatedHost(name)) return null
  return routing(payload,{host:name})
}

export class DomainUnavailable extends Error {}

export async function siteDomainOrigin(payload:Payload,siteId:number):Promise<string|null> {
  if (managedDomains() && !privateCA() && positiveId(siteId)) {
    const route=await activeRoute(payload,{siteId})
    return route ? 'https://'+route.primary : null
  }
  if (!positiveId(siteId) || !localDomainMode()) return null
  const active = await routing(payload,{siteId})
  if (active) return 'https://' + active.primary
  // An isolated published domain must not silently advertise the loopback
  // HTTP origin through sharing, canonical metadata or the platform sitemap.
  const site = await firstRow<{domain:string|null}>(payload.db.drizzle,
    sql`SELECT domain FROM sites WHERE id=${siteId} AND design_version='v1'`)
  if (site?.domain && simulatedHost(site.domain)) throw new DomainUnavailable('LOCAL_HTTPS_UNAVAILABLE')
  return null
}
