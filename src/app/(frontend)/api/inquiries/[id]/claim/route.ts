import {getPayload} from 'payload'
import config from '@payload-config'
import {claimInquiry} from '@/access/claimInquiry'
import {privateHeaders} from '@/access/receipt'
export const dynamic='force-dynamic'
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
  const reply=(status:number,body:object)=>Response.json(body,{status,headers:privateHeaders})
  const origin=req.headers.get('origin')
  if(req.headers.get('x-portal-action')!=='claim'||(origin!=null&&origin!==new URL(req.url).origin)||
     req.headers.get('sec-fetch-site')==='cross-site')return reply(403,{ok:false,code:'SAME_ORIGIN_REQUIRED'})
  if(req.body!==null)return reply(400,{ok:false,code:'NO_CLIENT_FIELDS'})
  const {id:raw}=await params
  if(!/^[1-9]\d{0,15}$/.test(raw)||!Number.isSafeInteger(Number(raw)))return reply(404,{ok:false,code:'NOT_FOUND'})
  try {
    const p=await getPayload({config}),{user}=await p.auth({headers:req.headers})
    if(!user || !Number.isSafeInteger(Number(user.id)) || Number(user.id)<1)return reply(401,{ok:false,code:'LOGIN_REQUIRED'})
    const result=await claimInquiry(p,Number(user.id),Number(raw))
    return reply(result.http,result.body)
  } catch {return reply(503,{ok:false,code:'CLAIM_UNAVAILABLE'})}
}
