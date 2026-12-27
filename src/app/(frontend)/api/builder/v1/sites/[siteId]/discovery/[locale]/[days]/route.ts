import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { readJson } from '@/access/intake'
import { privateHeaders } from '@/access/receipt'
import { CommandError, fail, failStatus, id, language, type Failure } from '@/lib/builder/command-utils'
import { BuilderStoreError, withBuilderTransaction, withPreviewRead } from '@/lib/builder/store'
import { discoveryActor, discoveryScope } from '@/lib/discovery/access'
import { discoveryCommand } from '@/lib/discovery/command'
import { discoveryRead } from '@/lib/discovery/read'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'

export const dynamic = 'force-dynamic'
type Context = {params:Promise<{siteId:string;locale:string;days:string}>}
function problem(code:Failure,issues?:CommandError['issues']) {
  return Response.json({code,issues},{status:failStatus[code],headers:privateHeaders})
}

async function handle(req:Request,{params}:Context) {
  if (process.env.PORTAL_BUILDER_V1!=='1') return problem('NOT_FOUND')
  try {
    const path = await params
    const site = Number(id(path.siteId)), locale = language(path.locale), days = Number(id(path.days))
    if (days!==7 && days!==30 && days!==90 || new URL(req.url).search) fail('FORMAT')
    const post = req.method==='POST'
    if (req.headers.get('sec-fetch-site')==='cross-site' || post &&
        (req.headers.get('origin')!==portalPublicOrigin() || req.headers.get('x-portal-action')!=='builder')) fail('DENIED')
    const payload = await getPayload({config})
    const {user} = await payload.auth({headers:req.headers})
    if (!user || user.collection!=='users') fail('LOGIN')
    const input = post ? await readJson(req,524288) : undefined
    if (post && !input) fail('FORMAT')
    const local = await createLocalReq({user,fallbackLocale:false,req:{signal:req.signal}},payload)
    const transaction = post ? withBuilderTransaction : withPreviewRead
    return await transaction(local,async tx=>{
      const start = await discoveryActor(tx,req.headers.get('x-builder-session'))
      const scope = await discoveryScope(tx,start.actor,site,locale,days)
      const result = post ? await discoveryCommand(scope,input) : (await discoveryRead(scope)).view
      const {actor,sessionScope} = await discoveryActor(tx,start.sessionScope)
      if (req.signal.aborted) fail('RETRY_LATER')
      return Response.json({...result,actorId:String(actor.id),role:actor.role,sessionScope},{headers:privateHeaders})
    })
  } catch (error) {
    if (error instanceof CommandError) return problem(error.code,error.issues)
    if (error instanceof BuilderStoreError) return problem(error.code)
    return problem('RETRY_LATER')
  }
}

export {handle as GET,handle as POST}
