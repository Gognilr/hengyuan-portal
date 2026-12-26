import { createLocalReq, getPayload, type PayloadRequest } from 'payload'
import config from '@payload-config'
import { readJson } from '@/access/intake'
import { privateHeaders } from '@/access/receipt'
import { CommandError, fail, failStatus, id, type Failure } from '@/lib/builder/command-utils'
import { BuilderStoreError, withBuilderTransaction, withPreviewRead } from '@/lib/builder/store'
import { changeCase } from '@/lib/intake/desk-command'
import { downloadAttachment } from '@/lib/intake/desk-file'
import { caseRow, deskScope, detail, listCases } from '@/lib/intake/desk-read'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'

export const dynamic = 'force-dynamic'
type Context = {params:Promise<{siteId:string;queue:string;target:string}>}
const problem = (code:Failure) => Response.json({code},{status:failStatus[code],headers:privateHeaders})

async function handle(req:Request,{params}:Context) {
  if (process.env.PORTAL_BUILDER_V1 !== '1') return problem('NOT_FOUND')
  try {
    const {siteId,queue,target} = await params
    const site = Number(id(siteId))
    if (queue !== 'inquiry' && queue !== 'form' && queue !== 'career' && queue !== 'supplier') fail('NOT_FOUND')
    const post = req.method === 'POST'
    if (req.headers.get('sec-fetch-site') === 'cross-site' || (post &&
      (req.headers.get('origin') !== portalPublicOrigin() || req.headers.get('x-portal-action') !== 'builder'))) fail('DENIED')
    const payload = await getPayload({config})
    const {user} = await payload.auth({headers:req.headers})
    if (!user || user.collection !== 'users') fail('LOGIN')
    const local = await createLocalReq({user,fallbackLocale:false,req:{signal:req.signal}},payload)
    if (!post && target.startsWith('file-')) {
      return await downloadAttachment(() => deskScope(local,site,queue,null,true),Number(id(target.slice(5))),
        new URL(req.url).searchParams)
    }
    const input = post ? await readJson(req,16384) : undefined
    if ((post && !input) || (!post && target === 'list')) fail('FORMAT')
    const binding = req.headers.get('x-builder-session')
    const operation = async (tx:PayloadRequest) => {
      const desk = await deskScope(tx,site,queue,binding)
      const data = target === 'list' ? await listCases(desk,input) : post
        ? await changeCase(desk,Number(id(target)),input)
        : await detail(desk,await caseRow(desk,Number(id(target))))
      const {actor,sessionScope} = await deskScope(tx,site,queue,binding)
      return {...data,actorId:String(actor.id),role:actor.role,sessionScope}
    }
    const result = post && target !== 'list'
      ? await withBuilderTransaction(local,operation) : await withPreviewRead(local,operation)
    return Response.json(result,{headers:privateHeaders})
  } catch (e) {
    if (e instanceof BuilderStoreError || e instanceof CommandError) return problem(e.code)
    return problem('RETRY_LATER')
  }
}

export {handle as GET,handle as POST}
