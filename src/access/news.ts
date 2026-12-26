import { sql } from '@payloadcms/db-sqlite'
import { APIError, type CollectionBeforeChangeHook, type CollectionBeforeDeleteHook, type PayloadRequest } from 'payload'
import { database, firstRow, isBuilderTransaction } from '../lib/builder/store'
import { relId } from '../lib/trust/records'

const isNews = (category:unknown) => category === 'company_news' || category === 'industry_news'
function denied():never {
  throw new APIError('请在千屿工作室打开原稿，按语言核对新闻。',403)
}
async function controlled(req:PayloadRequest,postId:unknown) {
  if (!postId) return false
  return !!await firstRow(await database(req,true),sql`
    SELECT 1 FROM news_records WHERE record_key=${'post/'+String(postId)}`)
}

// Native procurement/disclosure and legacy sites retain their original ACLs.
// Once claimed, the exact news draft can only advance alongside its workflow.
export const protectNewsChange:CollectionBeforeChangeHook = async ({req,data,originalDoc}) => {
  if (await isBuilderTransaction(req)) return data
  if ('publicUntil' in data && (data.publicUntil ?? null) !== (originalDoc?.publicUntil ?? null)) denied()
  if (await controlled(req,originalDoc?.id)) denied()
  const category = data.category ?? originalDoc?.category ?? 'company_news'
  if (!isNews(category) && !isNews(originalDoc?.category)) return data
  if (!req.user) return data
  const site = relId(originalDoc?.site ?? data.site)
  const row = await req.payload.db.findOne<{id:number;designVersion?:string}>({
    req,collection:'sites',select:{designVersion:true},where:{id:{equals:site}},
  })
  if (row?.designVersion === 'v1' && (data._status === 'published' || originalDoc && !isNews(category) ||
      originalDoc && !isNews(originalDoc.category))) denied()
  return data
}

export const protectNewsDelete:CollectionBeforeDeleteHook = async ({req,id}) => {
  if (await controlled(req,id)) denied()
}
