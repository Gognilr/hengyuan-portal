import { sql } from '@payloadcms/db-sqlite'
import { APIError, type CollectionBeforeChangeHook, type CollectionBeforeDeleteHook, type PayloadRequest } from 'payload'
import { relId } from '../trust/records'
import { requestMap } from '../../access/request-map'
import { database, firstRow, isBuilderTransaction } from './store'

type Write = {site:number;collection:string;id:number|null;action:'publish'|'withdraw'}
const writes = requestMap<Write>('market-writes')
function deny():never { throw new APIError('请在千屿工作室核对本站的公开范围和有效期。',403) }

export async function withMarketWrite<T>(req:PayloadRequest,write:Write,run:()=>Promise<T>) {
  if (writes.has(req) || !await isBuilderTransaction(req)) deny()
  writes.set(req,write)
  try { return await run() } finally { writes.delete(req) }
}

export function marketCreation(req:PayloadRequest,collection:string) {
  const bound = writes.get(req)
  return bound && bound.action==='publish' && bound.collection===collection && bound.id===null ? bound.site : undefined
}

const notice = (category:unknown) => category==='procurement' || category==='disclosure'
async function protect(req:PayloadRequest,collection:string,site:unknown,id:unknown) {
  if (id && await firstRow(await database(req,true),sql`SELECT 1 FROM market_records
    WHERE collection=${collection} AND native_id=${Number(id)}`)) deny()
  if (!site || !req.user) return
  const owner = await req.payload.db.findOne<{id:number;designVersion?:string}>({req,collection:'sites',
    where:{id:{equals:site}},select:{designVersion:true}})
  if (!owner || owner.designVersion==='v1') deny()
}

export const protectMarketChange:CollectionBeforeChangeHook = async ({req,data,collection,originalDoc}) => {
  const slug = collection.slug
  const site = relId(originalDoc?.site ?? data.site)
  const bound = writes.get(req)
  if (bound) {
    if (bound.site!==Number(site) || bound.collection!==slug || bound.id!==(originalDoc?.id ?? null) ||
        slug==='posts' && !notice(data.category ?? originalDoc?.category)) deny()
    return data
  }
  if (data.bulletin != null || originalDoc?.bulletin != null) deny()
  if (slug!=='posts' || notice(data.category) || notice(originalDoc?.category))
    await protect(req,slug,site,originalDoc?.id)
  return data
}

export const protectMarketDelete:CollectionBeforeDeleteHook = async ({req,collection,id}) => {
  const slug = collection.slug
  const row = await req.payload.db.findOne<{id:number;site:number;category?:string}>({
    req,collection:slug,where:{id:{equals:id}},select:{site:true,...(slug==='posts' && {category:true})}})
  if (row && (slug!=='posts' || notice(row.category))) await protect(req,slug,row.site,id)
}
