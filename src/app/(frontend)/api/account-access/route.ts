import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { AccessProblem, accountView, changeAccount } from '@/access/accounts'
import { privateHeaders } from '@/access/receipt'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'

export const dynamic = 'force-dynamic'
const error = (message: string, status: number) => Response.json({ error: message }, { status, headers: privateHeaders })

async function commandBody(req: Request) {
  const limit = 16 * 1024
  if (!req.body || req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
      Number(req.headers.get('content-length')) > limit) throw new AccessProblem('请求格式不正确。', 400)
  const reader = req.body.getReader()
  const bytes = new Uint8Array(limit)
  let size = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes.set(chunk.value, size)
      size += chunk.value.length
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
  } catch {
    throw new AccessProblem('请求格式不正确。', 400)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
async function handle(request: Request) {
  try {
    const write = request.method === 'POST'
    if (request.headers.get('sec-fetch-site') === 'cross-site' || (write &&
        (request.headers.get('origin') !== portalPublicOrigin() ||
        request.headers.get('x-qianyu-request') !== 'account-access'))) return error('请求来源无效。', 403)
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (user?.collection !== 'users') return error('请重新登录。', 401)
    const req = await createLocalReq({ user, fallbackLocale: false, req: { signal: request.signal } }, payload)
    const result = write ? await changeAccount(req, await commandBody(request)) : await accountView(req)
    return Response.json(result, { headers: privateHeaders })
  } catch (e) {
    if (e instanceof AccessProblem) return error(e.message, e.status)
    return error('账号服务暂时不可用，请稍后刷新。', 503)
  }
}
export { handle as GET, handle as POST }
