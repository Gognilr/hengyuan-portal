import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { privateHeaders } from '@/access/receipt'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'
import { runBuilderCommand } from '@/lib/builder/commands'
import { CommandError, fail, failStatus, id, type Failure, type Issue } from '@/lib/builder/command-utils'
import { discardUncommittedPhoto, maxPhotoBytes } from '@/lib/builder/image-command'
import { PlanFormatError, readBuilderEnvelope } from '@/lib/builder/site-plan-input'
import { BuilderStoreError } from '@/lib/builder/store'

export const dynamic = 'force-dynamic'

function error(code: Failure, issues: Issue[] = []) {
  return Response.json({ code, issues, retryable: code === 'RETRY_LATER' },
    { status:failStatus[code], headers:privateHeaders })
}

// Enforce the wire limit even for a chunked body. Parse only the bounded
// buffer so an untrusted multipart request cannot spool extra files.
async function readBody(req: Request) {
  const type = req.headers.get('content-type') ?? ''
  const format = type.split(';')[0].trim().toLowerCase()
  const multipart = format === 'multipart/form-data'
  const cap = (multipart ? maxPhotoBytes : 0) + 16 * 1024
  const size = req.headers.get('content-length')
  if (!req.body || (!multipart && format !== 'application/json') ||
      (size !== null && (!/^\d+$/.test(size) || Number(size) > cap))) fail('FORMAT')
  const reader = req.body.getReader()
  const data = new Uint8Array(size ? Number(size) : cap)
  let length = 0
  let expired = false
  const deadline = setTimeout(() => { expired = true; void reader.cancel().catch(() => {}) }, 30_000)
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (length + value.length > data.length) fail('FORMAT')
      data.set(value,length)
      length += value.length
    }
    if (expired || !length || (size && Number(size) !== length)) fail('FORMAT')
    const body = data.subarray(0,length)
    if (!multipart) return readBuilderEnvelope(body)
    try { return await new Response(body,{ headers:{ 'Content-Type':type } }).formData() }
    catch { fail('FORMAT') }
  } finally {
    clearTimeout(deadline)
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ siteId:string }> }) {
  if (process.env.PORTAL_BUILDER_V1 !== '1') return error('NOT_FOUND')
  try {
    if (req.headers.get('sec-fetch-site') === 'cross-site' || req.headers.get('origin') !== portalPublicOrigin() ||
        req.headers.get('x-portal-action') !== 'builder') return error('DENIED')
    const siteId = id((await params).siteId)
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers:req.headers })
    if (!user || user.collection !== 'users') return error('LOGIN')
    const body = await readBody(req)
    const tx = await createLocalReq({ user, fallbackLocale:false, req:{ signal:req.signal } },payload)
    try {
      const result = await runBuilderCommand(tx,'POST',['sites',siteId,'images'],body,req.headers.get('x-builder-session'))
      return Response.json(result.body,{ status:result.status, headers:privateHeaders })
    } catch (e) {
      await discardUncommittedPhoto(tx)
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
