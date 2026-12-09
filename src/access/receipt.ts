import { createHmac, timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
export const privateHeaders = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }
export function publicReceipt(secret: string, site: number | string, receipt: string) {
  return (
    receipt +
    '.' +
    createHmac('sha256', secret)
      .update('portal:receipt:v1\0' + site + '\0' + receipt)
      .digest('hex')
      .slice(0, 32)
      .toUpperCase()
  )
}
export function verifyReceipt(secret: string, site: number | string, input: unknown) {
  if (typeof input !== 'string' || input.length > 100) return null
  const normalized = input.trim().toUpperCase()
  if (!/^(SRM|FM|XJ|TS|ZP)-\d{8}-[A-F0-9]{32}\.[A-F0-9]{32}$/.test(normalized)) return null
  const receipt = normalized.split('.')[0],
    expected = publicReceipt(secret, site, receipt)
  return timingSafeEqual(Buffer.from(normalized), Buffer.from(expected)) ? receipt : null
}
export function hiddenReceipt() {
  return NextResponse.json(
    { error: '无法核验该回执，请检查站点和凭据。' },
    { status: 404, headers: privateHeaders },
  )
}
