import { domainToASCII } from 'node:url'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { hasAsciiControl } from '../ascii-controls'
import { fail, positive, record, type Obj } from './command-utils'
import { domainModes, domainRoles, type DomainRow, type DomainView } from './domain-contract'
import { database, firstRow } from './store'
import type { TlsState } from './tls-state'
import { tlsLayouts } from './tls-contract'

export type Binding = Pick<DomainRow,'host'|'role'|'mode'|'contact'|'route'|'request'|'control'|'dns'|
  'coverage'|'expiresOn'|'checkedAt'|'source'|'observedAt'|'coolingUntil'> & {
  bindingId:string
  tls?:TlsState
  applicant:{actorId:string; grant:string}|null
  filing:Obj|null
  trial:{revision:number; until:string; passed:boolean}|null
}
export type Book = {
  previous:string|null
  entries:Binding[]
  history:DomainView['history']
}
export type Ledger = {siteId:string; transfer:number; version:number; book:Book}
type DB = Awaited<ReturnType<typeof database>>
type Stored = {version:number; content:string}

// DNS wire identity is the ASCII name, including the exact www/subdomain
// label. No URL, port, wildcard, IP literal or inferred parent ownership.
export function domainHost(value:unknown) {
  if (typeof value !== 'string' || hasAsciiControl(value) || value.length > 512) return ''
  const name = value.normalize('NFC').toLowerCase().replace(/[。．｡]/gu,'.').replace(/\.$/,'')
  if (!/^[\p{L}\p{M}\p{N}.-]+$/u.test(name)) return ''
  const host = domainToASCII(name)
  if (!host.includes('.') || host.length > 253 || /\.\d+$/.test(host) ||
      !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return ''
  return host
}

export function simulatedHost(host:string) {
  return /\.(test|invalid)$/.test(host) && domainHost(host) === host
}

// This is a local fixture interval only. There is no live registrar clock.
export const quarantineEnd = (now:number) => new Date(now + 24 * 60 * 60 * 1000).toISOString()

export function parseBook(content:string,siteId:string,transfer:number):Book {
  const value = record(JSON.parse(content))
  if (!Array.isArray(value.entries) || !Array.isArray(value.history) ||
      (value.previous !== null && typeof value.previous !== 'string')) fail('RETRY_LATER')
  const names = new Set<string>()
  let primary = false
  for (const raw of value.entries) {
    const row = record(raw)
    if (typeof row.host !== 'string' || !row.host || domainHost(row.host) !== row.host ||
        names.has(row.host) || typeof row.bindingId !== 'string' || !row.bindingId ||
        typeof row.mode !== 'string' || !Object.hasOwn(domainModes,row.mode) ||
        typeof row.role !== 'string' || !Object.hasOwn(domainRoles,row.role) ||
        !['pending','reserved','primary','alias','inactive','cooling'].includes(String(row.route)) ||
        (row.route === 'primary' && primary)) fail('RETRY_LATER')
    if (row.route === 'primary') primary = true
    if (row.tls !== undefined) {
      const tls = record(row.tls)
      const target = record(tls.target)
      const authority = record(tls.authority)
      if (target.siteId !== siteId || target.transfer !== transfer || target.host !== row.host ||
          target.bindingId !== row.bindingId || target.mode !== row.mode || row.control !== 'verified' ||
          row.route === 'pending' || row.route === 'cooling' ||
          typeof tls.layout !== 'string' || !Object.hasOwn(tlsLayouts,tls.layout) ||
          typeof authority.actorId !== 'string' || typeof authority.grant !== 'string' ||
          typeof tls.suspended !== 'boolean' || !Array.isArray(tls.history) ||
          (tls.suspended ? tls.wakeAt !== null : !Number.isSafeInteger(tls.wakeAt))) fail('RETRY_LATER')
    }
    names.add(row.host)
  }
  return value as Book
}

export async function domainLedger(req:PayloadRequest,siteId:string,transfer:number):Promise<Ledger> {
  const row = await firstRow<Stored>(await database(req),sql`SELECT version,content FROM domain_books
    WHERE site_id=${+siteId} AND transfer_id=${transfer}`)
  const book:Book = row ? parseBook(row.content,siteId,transfer) : {previous:null,entries:[],history:[]}
  return {siteId,transfer,version:row ? positive(row.version) : 1,book}
}

export async function writeLedger(req:PayloadRequest,{siteId,transfer,version,book}:Ledger) {
  const content = JSON.stringify(book)
  const change = await firstRow<{version:number}>(await database(req),version === 1 ? sql`
    INSERT INTO domain_books(site_id,transfer_id,version,content) VALUES(${+siteId},${transfer},2,${content})
    ON CONFLICT DO NOTHING RETURNING version` : sql`
    UPDATE domain_books SET version=version+1,content=${content}
    WHERE site_id=${+siteId} AND transfer_id=${transfer} AND version=${version} RETURNING version`)
  if (change?.version !== version + 1) fail('STALE')
  return change.version
}

function taken():never {
  fail('PATH_TAKEN','/host','该主机名暂不可用，请核对归属或等待解绑冷却结束。')
}

// Legacy published assignments and unfinished site versions also reserve
// their exact name. Do not disclose the holder to the requesting tenant.
async function available(db:DB,siteId:string,host:string,now:string) {
  const rows = await db.all<{domain:string}>(sql`
    SELECT domain FROM sites WHERE id<>${+siteId} AND domain IS NOT NULL
    UNION SELECT version_domain AS domain FROM _sites_v WHERE parent_id<>${+siteId}
      AND latest=1 AND version_domain IS NOT NULL`)
  if (rows.some(row => domainHost(row.domain.trim()) === host)) taken()
  const other = await firstRow(db,sql`SELECT 1 FROM domain_claims WHERE environment='local'
    AND host=${host} AND (release_after IS NULL OR release_after>${now})`)
  if (other) taken()
}

export async function reserveDomain(req:PayloadRequest,ledger:Ledger,row:Binding,now:string,claim:boolean) {
  const db = await database(req)
  await available(db,ledger.siteId,row.host,now)
  if (!claim) return
  const saved = await firstRow(db,sql`INSERT INTO domain_claims(environment,host,site_id,transfer_id,binding_id)
    VALUES('local',${row.host},${+ledger.siteId},${ledger.transfer},${row.bindingId})
    ON CONFLICT(environment,host) DO UPDATE SET site_id=excluded.site_id,transfer_id=excluded.transfer_id,
    binding_id=excluded.binding_id,release_after=NULL
    WHERE domain_claims.release_after IS NOT NULL AND domain_claims.release_after<=${now}
    RETURNING binding_id`)
  if (!saved) taken()
}

export async function ownsDomain(db:DB,siteId:string,transfer:number,row:Binding) {
  return !!await firstRow(db,sql`SELECT 1 FROM domain_claims WHERE environment='local'
    AND host=${row.host} AND site_id=${+siteId} AND transfer_id=${transfer}
    AND binding_id=${row.bindingId} AND release_after IS NULL`)
}

// Revocation also invalidates references kept by a future certificate job.
// A retry must prove the new challenge even for the same site and hostname.
export async function replaceDomainProof(req:PayloadRequest,ledger:Ledger,row:Binding,next:string) {
  const changed = await firstRow(await database(req),sql`UPDATE domain_claims SET binding_id=${next}
    WHERE environment='local' AND site_id=${+ledger.siteId} AND transfer_id=${ledger.transfer}
      AND host=${row.host} AND binding_id=${row.bindingId} AND release_after IS NULL RETURNING binding_id`)
  if (!changed) fail('STALE')
  row.bindingId = next
}

export async function releaseDomain(req:PayloadRequest,ledger:Ledger,row:Binding) {
  if (!row.coolingUntil || row.dns !== 'cleared') fail('STALE')
  const saved = await firstRow(await database(req),sql`UPDATE domain_claims SET release_after=${row.coolingUntil}
    WHERE environment='local' AND host=${row.host} AND site_id=${+ledger.siteId} AND transfer_id=${ledger.transfer}
    AND binding_id=${row.bindingId} AND release_after IS NULL RETURNING binding_id`)
  if (!saved) fail('STALE')
}

// A transfer is a new scope even if the original enterprise later returns.
// Old test entrances and challenge records must never follow the new owner.
export async function retireDomainClaims(req:PayloadRequest,siteId:string) {
  await (await database(req)).run(sql`UPDATE domain_claims SET release_after=${quarantineEnd(Date.now())}
    WHERE environment='local' AND site_id=${+siteId} AND release_after IS NULL`)
}
