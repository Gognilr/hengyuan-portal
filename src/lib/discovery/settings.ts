import { sql } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'
import { hasAsciiControl } from '../ascii-controls'
import { channelOwner, type ChannelDB } from '../builder/channel-access'
import { fail, fields } from '../builder/command-utils'
import { firstRow } from '../builder/store'
import type { DiscoveryLocale, DiscoverySettings } from './contract'
import type { IndexEntry } from './projection'

export function includedEntries(entries:IndexEntry[],excluded:string[]) {
  const blocked = new Set(excluded)
  const products = new Set(entries.filter(row=>row.kind==='product' && !row.href.includes('form=') &&
    blocked.has(row.href)).map(row=>row.id))
  return entries.filter(row=>!blocked.has(row.href) && (row.kind!=='product' || !products.has(row.id)))
}

export function singleLine(value:unknown,max:number,required=true) {
  if (typeof value!=='string' || value.length>max || required && !value.trim() ||
      hasAsciiControl(value) || /[\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>]/u.test(value)) fail('FORMAT')
  return value.trim()
}

export function parseSettings(input:unknown):DiscoverySettings {
  const row = fields(input,['aliases','excluded','description'])
  if (!Array.isArray(row.aliases) || row.aliases.length>80 ||
      !Array.isArray(row.excluded) || row.excluded.length>5000) fail('FORMAT')
  const seen = new Set<string>()
  const aliases = row.aliases.map(item=>{
    const alias = fields(item,['term','target'])
    const term = singleLine(alias.term,48), target = singleLine(alias.target,48)
    const key = term.normalize('NFKC').toLowerCase()
    if (key===target.normalize('NFKC').toLowerCase() || seen.has(key)) {
      fail('INVALID_PLAN','/aliases','同一搜索词只能指向一个不同的用词。')
    }
    seen.add(key)
    return {term,target}
  })
  const excluded = [...new Set<string>(row.excluded.map(href=>singleLine(href,2048)))]
  return {aliases,excluded,description:singleLine(row.description,180,false)}
}

export async function readSettings(db:ChannelDB,site:number,owner:string,locale:DiscoveryLocale) {
  const saved = await firstRow<{revision:number;content:string}>(db,sql`
    SELECT revision,content FROM discovery_settings WHERE site_id=${site} AND owner=${owner} AND locale=${locale}`)
  const settings:DiscoverySettings = saved ? parseSettings(JSON.parse(saved.content)) : {aliases:[],excluded:[],description:''}
  return {revision:saved?.revision ?? 0,settings}
}

// Resolve the current ownership generation on every public read. Missing or
// corrupt storage must never silently opt previously excluded URLs back in.
export async function discoverySettings(payload:Payload,site:number,locale:DiscoveryLocale) {
  const db = payload.db.drizzle
  const company = await channelOwner(db,String(site))
  if (!company?.active) fail('NOT_FOUND')
  return (await readSettings(db,site,company.owner,locale)).settings
}
