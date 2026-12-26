import { sql } from '@payloadcms/db-sqlite'
import type { Payload, PayloadRequest } from 'payload'
import { fail, fields, id, positive } from './command-utils'
import { defaultNewsRules, type NewsRules } from './news-contract'
import { database, firstRow } from './store'

export function parseRules(input:unknown):NewsRules {
  const {category,order,layout,limit,leadId,showCategory,showDate} = fields(input,Object.keys(defaultNewsRules))
  if ((category !== 'all' && category !== 'company_news' && category !== 'industry_news') ||
      (order !== 'latest' && order !== 'recommended') || (layout !== 'lead' && layout !== 'cards' && layout !== 'list') ||
      typeof showCategory !== 'boolean' || typeof showDate !== 'boolean' || positive(limit)>12) fail('FORMAT')
  return {category,order,layout,limit:positive(limit),leadId:leadId===null ? null : id(leadId),showCategory,showDate}
}

type Display = {draft:NewsRules;live?:NewsRules;revision:number}
async function readDisplay(db:Payload['db']['drizzle'],siteId:string):Promise<Display> {
  const row = await firstRow<{content:string;version:number}>(db,sql`
    SELECT content,version FROM news_records WHERE record_key=${'display/'+siteId} AND site_id=${siteId}`)
  if (!row) return {revision:0,draft:defaultNewsRules}
  const {draft,live} = fields(JSON.parse(row.content),['draft','live'])
  return {revision:positive(row.version),draft:parseRules(draft),...(live && typeof live === 'object' ? {live:parseRules(live)} : {})}
}

export async function publicNewsRules(payload:Payload,siteId:number,req?:PayloadRequest) {
  const db = req ? await database(req,true) : payload.db.drizzle
  return (await readDisplay(db,String(siteId))).live
}
export async function newsDisplay(req:PayloadRequest,siteId:string) {
  return readDisplay(await database(req),siteId)
}

export async function storeNewsRecord(req:PayloadRequest,siteId:string,key:string,version:number,value:object,exists:boolean) {
  const db = await database(req), content = JSON.stringify(value)
  const row = await firstRow<{version:number;content:string}>(db,exists ? sql`
    UPDATE news_records SET content=${content},version=version+1
    WHERE record_key=${key} AND site_id=${siteId} AND version=${version} RETURNING version,content` : sql`
    INSERT INTO news_records(record_key,site_id,version,content) VALUES(${key},${siteId},${version+1},${content})
    ON CONFLICT(record_key) DO NOTHING RETURNING version,content`)
  if (!row || row.version !== version+1 || row.content !== content) fail('STALE','/baseRevision','记录已有变化，请重新打开。')
  return row.version
}
