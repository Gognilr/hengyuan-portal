import { sql } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'
import type { Post } from '../../payload-types'
import { validPhotoText } from '../builder/editorial-image'
import { publicImages } from '../builder/footage-public'
import type { NewsBody } from '../builder/news-contract'
import { parseNewsBody } from '../builder/news-input'
import { firstRow } from '../builder/store'
import type { Locale, PortalImage } from '../design/public-model'
import { newsCategory, postIdentity, visiblePost } from './news'

export type PublicNewsBody = Pick<NewsBody,'kind'|'originalUrl'> & {
  images:(PortalImage & {caption:string})[]
}

// List cards need no full text. On demand, look up only the chosen site's
// current public news in the requested language. Ignore a changed revision.
export async function publicNewsMatches(payload:Payload,siteId:number,lang:Locale,query:string,
  rows:readonly Pick<Post,'id'|'updatedAt'>[]) {
  const versions=new Map(rows.map(row=>[row.id,row.updatedAt]))
  const matches=new Set<number>()
  const term=query.trim().toLowerCase()
  if (!term || !versions.size) return matches
  const {docs}=await payload.find({
    collection:'posts',locale:lang,fallbackLocale:false,draft:false,overrideAccess:false,depth:0,
    context:{publicSiteScope:siteId},limit:0,pagination:false,
    where:{site:{equals:siteId},_status:{equals:'published'},category:{in:['company_news','industry_news']},
      or:[{title:{contains:term}},{summary:{contains:term}},{content:{contains:term}}]},
    select:{...postIdentity,updatedAt:true,summary:true,content:true},
  })
  for (const row of docs) {
    if (versions.get(row.id)===row.updatedAt && visiblePost(row,siteId,lang) && row.bulletin==null &&
        [row.title,row.summary,row.content].some(text=>text?.toLowerCase().includes(term))) matches.add(row.id)
  }
  return matches
}

// The caller passes a published, strict-locale post. Read only the matching
// public snapshot, never the draft, translation notes or workflow record.
export async function publicNewsBody(payload:Payload,siteId:number,post:Post,lang:Locale):Promise<PublicNewsBody|undefined> {
  if (!newsCategory(post.category) || post.bulletin!=null || !visiblePost(post,siteId,lang)) return
  const row = await firstRow<{body:string|null}>(payload.db.drizzle,sql`
    SELECT json_extract(content,'$.liveBody') body FROM news_records
    WHERE record_key=${'post/'+post.id} AND site_id=${String(siteId)}
      AND json_extract(content,'$.liveBodyAt')=${post.updatedAt}
      AND json_extract(content,'$.withdrawn') IS NOT 1`)
  if (!row?.body) return
  let body:NewsBody
  try { body=parseNewsBody(JSON.parse(row.body)) } catch { return }
  const images=await publicImages(payload,siteId,lang,body.images.map(item=>item.id))
  return {kind:body.kind,originalUrl:body.originalUrl,images:body.images.flatMap(item=>{
    const image=images.get(item.id)
    if (!image || image.revision!==item.revision || !validPhotoText(image.alt,160) ||
        image.expiresAt && !(Date.parse(image.expiresAt)>Date.now())) return []
    return [{src:image.src,alt:image.alt,width:image.width,height:image.height,caption:lang==='zh' ? item.caption : ''}]
  })}
}
