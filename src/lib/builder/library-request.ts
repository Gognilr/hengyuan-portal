import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { currentAccount } from '@/access/current'
import { discardUncommittedDocument, maxDocumentBytes } from './document-upload'
import { can } from '@/access/policy'
import { privateHeaders } from '@/access/receipt'
import { runBuilderCommand } from '@/lib/builder/commands'
import { CommandError, fail, failStatus, id, type Failure, type Issue } from '@/lib/builder/command-utils'
import { footageLimits } from '@/lib/builder/footage-contract'
import { discardUncommittedClip } from '@/lib/builder/footage-files'
import { PlanFormatError, readBuilderEnvelope, SITE_PLAN_MAX_BYTES } from '@/lib/builder/site-plan-input'
import { BuilderStoreError } from '@/lib/builder/store'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'


function error(code:Failure,issues:Issue[] = []) {
  return Response.json({code,issues,retryable:code === 'RETRY_LATER'},{status:failStatus[code],headers:privateHeaders})
}

async function readBody(req:Request,upload:boolean,documents:boolean) {
  const type = req.headers.get('content-type') ?? ''
  const format = type.split(';')[0].trim().toLowerCase()
  const multipart = format === 'multipart/form-data'
  if (multipart && !upload) fail('DENIED')
  if (documents && !multipart) fail('FORMAT')
  const cap = multipart ? (documents ? maxDocumentBytes : footageLimits.video) + 16*1024 : SITE_PLAN_MAX_BYTES
  const size = req.headers.get('content-length')
  if (!req.body || !multipart && format !== 'application/json' ||
      size !== null && (!/^\d+$/.test(size) || Number(size) > cap)) fail('FORMAT')
  let length = 0
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(),multipart ? 180_000 : 12_000)
  try {
    // Bound chunked and fixed-size requests before the multipart parser.
    const body = req.body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
      transform(chunk,out) {
        length += chunk.byteLength
        if (length > cap) fail('FORMAT')
        out.enqueue(chunk)
      },
      flush() {
        if (!length || size !== null && length !== Number(size)) fail('FORMAT')
      },
    }),{signal:controller.signal})
    const response = new Response(body,{headers:{'Content-Type':type}})
    if (multipart) return await response.formData()
    return readBuilderEnvelope(new Uint8Array(await response.arrayBuffer()))
  } catch { fail('FORMAT') } finally { clearTimeout(timer) }
}

export async function libraryRequest(req:Request,{params}:{params:Promise<{siteId:string}>},kind:'documents'|'footage') {
  if (process.env.PORTAL_BUILDER_V1 !== '1') return error('NOT_FOUND')
  try {
    const post = req.method === 'POST'
    if (req.headers.get('sec-fetch-site') === 'cross-site' || post &&
        (req.headers.get('origin') !== portalPublicOrigin() || req.headers.get('x-portal-action') !== 'builder')) {
      return error('DENIED')
    }
    const site = id((await params).siteId)
    const payload = await getPayload({config})
    const {user} = await payload.auth({headers:req.headers})
    if (!user || user.collection !== 'users') return error('LOGIN')
    const tx = await createLocalReq({user,fallbackLocale:false,req:{signal:req.signal}},payload)
    const documents = kind === 'documents'
    const body = post ? await readBody(req,can(await currentAccount(tx),'upload',site,'media'),documents) : null
    const path = documents ? ['sites',site,kind,'upload'] : ['sites',site,kind]
    try {
      const result = await runBuilderCommand(tx,req.method,path,body,req.headers.get('x-builder-session'))
      return Response.json(result.body,{status:result.status,headers:privateHeaders})
    } catch (e) {
      if (documents) await discardUncommittedDocument(tx)
      else await discardUncommittedClip(tx)
      throw e
    }
  } catch (e) {
    if (e instanceof CommandError) return error(e.code,e.issues)
    if (e instanceof BuilderStoreError) return error(e.code)
    if (e instanceof PlanFormatError) return error('FORMAT')
    if (e instanceof Error && 'status' in e) {
      if (e.status === 403 || e.status === 404) return error('NOT_FOUND')
      if (e.status === 400 || e.status === 422) return error('INVALID_PLAN')
      if (e.status === 409 || e.status === 423) return error('STALE')
    }
    return error('RETRY_LATER')
  }
}
