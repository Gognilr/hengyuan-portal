import { NextResponse } from 'next/server'
// Bounded input for both declared-length and streaming HTTP bodies.
export async function readJson(req: Request, max = 32768): Promise<Record<string, unknown> | null> {
  if (
    !req.headers.get('content-type')?.toLowerCase().startsWith('application/json') ||
    !req.body ||
    Number(req.headers.get('content-length') || 0) > max
  )
    return null
  const r = req.body.getReader(),
    chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { done, value } = await r.read()
      if (done) break
      length += value.length
      if (length > max) {
        await r.cancel()
        return null
      }
      chunks.push(value)
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null
  } catch {
    return null
  } finally {
    r.releaseLock()
  }
}
export const invalid = () => NextResponse.json({ error: '请求字段无效。' }, { status: 400 })
export function validTextFields(obj: Record<string, unknown>, fields: Record<string, number>) {
  return Object.entries(fields).every(
    ([k, max]) => obj[k] == null || (typeof obj[k] === 'string' && obj[k].length <= max),
  )
}
