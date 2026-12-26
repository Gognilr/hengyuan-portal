import {createLocalReq,getPayload} from 'payload'
import config from '@payload-config'
import {portalPublicOrigin} from '@/lib/server/publicOrigin'
import {claimInquiry} from '@/access/claimInquiry'
import {privateHeaders} from '@/access/receipt'
export const dynamic='force-dynamic'
// Next's node adapter can wrap an empty POST in a real ReadableStream. Inspect
// zero bytes, not object identity. Never buffer an untrusted request body.
async function hasNoFields(req:Request):Promise<boolean>{
  const declared=req.headers.get('content-length')
  if(declared!==null&&!/^0+$/.test(declared))return false
  if(!req.body)return true
  const reader=req.body.getReader();let timer:ReturnType<typeof setTimeout>|undefined
  try{
    const empty=async()=>{
      for(let i=0;i<4;i++){const {done,value}=await reader.read();if(done)return true;if(value?.byteLength)return false}
      return false
    }
    return await Promise.race([empty(),new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),1500)})])
  }finally{clearTimeout(timer);void reader.cancel().catch(()=>{});reader.releaseLock()}
}
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
  const reply=(status:number,body:object)=>Response.json(body,{status,headers:privateHeaders})
  let expected:string
  try{expected=portalPublicOrigin()}catch{return reply(503,{ok:false,code:'PUBLIC_ORIGIN_UNCONFIGURED'})}
  const origin=req.headers.get('origin')
  if(req.headers.get('x-portal-action')!=='claim'||origin!==expected||
     req.headers.get('sec-fetch-site')==='cross-site')return reply(403,{ok:false,code:'SAME_ORIGIN_REQUIRED'})
  if(!await hasNoFields(req))return reply(400,{ok:false,code:'NO_CLIENT_FIELDS'})
  const {id:raw}=await params
  if(!/^[1-9]\d{0,15}$/.test(raw)||!Number.isSafeInteger(Number(raw)))return reply(404,{ok:false,code:'NOT_FOUND'})
  try {
    const p=await getPayload({config}),{user}=await p.auth({headers:req.headers})
    if(!user || user.collection!=='users' || !('_sid' in user) || typeof user._sid!=='string' || !user._sid)
      return reply(401,{ok:false,code:'LOGIN_REQUIRED'})
    const local=await createLocalReq({user,req:{headers:req.headers,signal:req.signal}},p)
    const result=await claimInquiry(local,Number(raw))
    return reply(result.http,result.body)
  } catch {return reply(503,{ok:false,code:'CLAIM_UNAVAILABLE'})}
}
