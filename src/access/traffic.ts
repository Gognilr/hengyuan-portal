import { NextResponse } from 'next/server'

// Single-node R1 deployment. The key is a validated site ID, never a client-supplied IP.
// Per-site quotas isolate companies and store no contact, IP, receipt or submission values.
const counters = new Map<string, number>()
let minute = -1
export function withinBudget(site: number | string, action: 'intake' | 'lookup', now = Date.now()) {
  const window = Math.floor(now / 60000)
  if (window !== minute) {
    counters.clear()
    minute = window
  }
  const key = action + ':' + site
  if (!counters.has(key) && counters.size >= 4096) return false
  const count = counters.get(key) || 0
  if (count >= (action === 'lookup' ? 180 : 90)) return false
  counters.set(key, count + 1)
  return true
}
export function slowDown() {
  return NextResponse.json(
    { error: '请稍后再试。' },
    { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } },
  )
}
