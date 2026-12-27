import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { privateHeaders } from '@/access/receipt'
import { previewBinding, previewCookie, previewLifetime, readPreviewGrant } from '@/access/preview'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'
import { runBuilderCommand } from '@/lib/builder/commands'
import { CommandError, fail, failStatus, record, type Failure, type Issue } from '@/lib/builder/command-utils'
import { PlanFormatError, readBuilderEnvelope, SITE_PLAN_MAX_BYTES } from '@/lib/builder/site-plan-input'
import { BuilderStoreError } from '@/lib/builder/store'

export const dynamic = 'force-dynamic'

function error(code: Failure, issues: Issue[] = []) {
  return Response.json({ code, issues, retryable: code === 'RETRY_LATER' },
    { status: failStatus[code], headers: privateHeaders })
}

async function input(req: Request) {
  const size = req.headers.get('content-length')
  if (!req.body || size && (!/^\d+$/.test(size) || Number(size) > SITE_PLAN_MAX_BYTES) ||
      req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') fail('FORMAT')
  const reader = req.body.getReader()
  const data = new Uint8Array(SITE_PLAN_MAX_BYTES)
  let count = 0
  let expired = false
  const timeout = setTimeout(() => { expired = true; void reader.cancel().catch(() => {}) }, 12000)
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (count + value.length > data.byteLength) fail('FORMAT')
      data.set(value, count)
      count += value.length
    }
    if (expired || (size && Number(size) !== count)) fail('FORMAT')
    return readBuilderEnvelope(data.subarray(0, count))
  } finally {
    clearTimeout(timeout)
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

async function handle(req: Request, { params }: { params: Promise<{ segments: string[] }> }) {
  // Keep unaccepted write paths closed until integration explicitly enables the candidate.
  if (process.env.PORTAL_BUILDER_V1 !== '1') return error('NOT_FOUND')
  try {
    const write = req.method !== 'GET'
    if (req.headers.get('sec-fetch-site') === 'cross-site' || (write &&
      (req.headers.get('origin') !== portalPublicOrigin() || req.headers.get('x-portal-action') !== 'builder'))) {
      return error('DENIED')
    }
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: req.headers })
    if (!user || user.collection !== 'users') return error('LOGIN')
    const body = write ? await input(req) : null
    const tx = await createLocalReq({ user, fallbackLocale: false, req: { signal: req.signal } }, payload)
    const { segments } = await params
    const result = await runBuilderCommand(tx, req.method, segments, body, req.headers.get('x-builder-session'))
    const response = Response.json(result.body, { status: result.status, headers: privateHeaders })
    // Rotating the active studio preview also invalidates a copied old URL
    // in the same browser. Each thumbnail is independent of this selection.
    const recovery = segments[0] === 'sites' && segments[2] === 'restore-preview'
    const proof = segments[0] === 'sites' && segments[2] === 'proof' && segments[3] === 'read' &&
      record(result.body).previewPath !== undefined
    if (proof || recovery || (segments[0] === 'pages' && segments[2] === 'preview') ||
        (segments[0] === 'sites' && segments[2] === 'navigation-preview')) {
      const path = recovery ? record(record(result.body).current).previewPath : record(result.body).previewPath
      if (typeof path !== 'string') fail('DENIED')
      const token = new URL(path,req.url).searchParams.get('preview')
      if (!token) fail('DENIED')
      // The two independently signed frames share one rotation. Neither
      // frame can displace its peer or revive the previous comparison.
      let binding = token
      if (proof) {
        const grant = readPreviewGrant(payload.secret,tx.user,token)
        if (grant?.view !== 'proof' || String(grant.s) !== segments[1] ||
            !grant.proofId || grant.proofId !== record(result.body).recordId) fail('DENIED')
      }
      if (recovery) {
        const grant = readPreviewGrant(payload.secret,tx.user,token)
        if (grant?.view !== 'recovery' || grant.side !== 'current' || !grant.renderId) fail('DENIED')
        binding = grant.renderId
      }
      const secure = portalPublicOrigin().startsWith('https:') ? '; Secure' : ''
      response.headers.append('Set-Cookie', previewCookie + '=' + previewBinding(binding) +
        '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + previewLifetime / 1000 + secure)
    }
    return response
  } catch (e) {
    if (e instanceof CommandError) return error(e.code, e.issues)
    if (e instanceof BuilderStoreError) return error(e.code)
    if (e instanceof PlanFormatError) return error('FORMAT', [
      { path: e.path, code: 'FORMAT', message: e.message, severity: 'error' },
    ])
    if (e instanceof Error && 'status' in e) {
      if (e.status === 403 || e.status === 404) return error('NOT_FOUND')
      if (e.status === 400 || e.status === 422) return error('INVALID_PLAN')
      if (e.status === 409 || e.status === 423) return error('STALE')
    }
    return error('RETRY_LATER')
  }
}

export { handle as GET, handle as PATCH, handle as POST }
