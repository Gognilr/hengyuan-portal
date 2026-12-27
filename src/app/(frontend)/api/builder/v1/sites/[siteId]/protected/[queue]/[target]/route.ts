import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { readJson } from '@/access/intake'
import { privateHeaders } from '@/access/receipt'
import { CommandError, fail, failStatus, id, type Failure } from '@/lib/builder/command-utils'
import { BuilderStoreError, withBuilderTransaction } from '@/lib/builder/store'
import { protectedCommand } from '@/lib/intake/protected-command'
import { protectedFile } from '@/lib/intake/protected-file'
import { protectedDetail, protectedList } from '@/lib/intake/protected-read'
import { protectedScope } from '@/lib/intake/protected-scope'
import { readProtectedSettings, saveProtectedSettings } from '@/lib/intake/protected-settings'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'

export const dynamic = 'force-dynamic'
type Context = {params:Promise<{siteId:string;queue:string;target:string}>}
const problem = (code:Failure) => Response.json({code},{status:failStatus[code],headers:privateHeaders})

async function handle(req:Request,{params}:Context) {
  if (process.env.PORTAL_BUILDER_V1 !== '1') return problem('NOT_FOUND')
  try {
    const {siteId,queue,target} = await params
    const site = Number(id(siteId))
    if (queue!=='complaint' && queue!=='report') fail('NOT_FOUND')
    const post = req.method==='POST'
    const file = !post && target.startsWith('file-')
    if (req.headers.get('sec-fetch-site')==='cross-site' || post &&
        (req.headers.get('origin')!==portalPublicOrigin() || req.headers.get('x-portal-action')!=='builder')) fail('DENIED')
    const payload = await getPayload({config})
    const {user} = await payload.auth({headers:req.headers})
    if (!user || user.collection!=='users') fail('LOGIN')
    const local = await createLocalReq({user,fallbackLocale:false,req:{signal:req.signal}},payload)
    const input = post ? await readJson(req,49152) : undefined
    if (post && !input || !post && (target==='list' || target==='export')) fail('FORMAT')
    const binding = req.headers.get('x-builder-session')
    // Reading a private item and recording its access must commit together.
    return await withBuilderTransaction(local,async tx => {
      const desk = await protectedScope(tx,site,queue,binding,file)
      const result = file ? await protectedFile(desk,Number(id(target.slice(5))),new URL(req.url).searchParams)
        : target==='list' || target==='export' ? await protectedList(desk,input,target==='export')
        : target==='settings' ? post ? await saveProtectedSettings(desk,input) : await readProtectedSettings(desk)
        : post ? await protectedCommand(desk,Number(id(target)),input) : await protectedDetail(desk,Number(id(target)))
      const {actor,sessionScope} = await protectedScope(tx,site,queue,desk.sessionScope)
      if (req.signal.aborted) fail('RETRY_LATER')
      if (result instanceof Response) return result
      return Response.json({...result,actorId:String(actor.id),role:actor.role,sessionScope},{headers:privateHeaders})
    })
  } catch (error) {
    if (error instanceof BuilderStoreError || error instanceof CommandError) return problem(error.code)
    return problem('RETRY_LATER')
  }
}
export {handle as GET,handle as POST}
