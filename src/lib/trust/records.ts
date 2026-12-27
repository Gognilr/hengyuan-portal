import { quoteKey, quoteOverlap, quoteStatus, sourceKey, type PublicQuote } from './quotes'

type Attestation = { mediaId?: number | null; revision?: string | null; issuedAt?: string | null; sha256?: string | null }
export function hasOriginal(a?: Attestation | null) {
  return !!a && Number.isSafeInteger(a.mediaId) && Number(a.mediaId)>0 && !!a.revision?.trim() &&
    Number.isFinite(Date.parse(a.issuedAt || '')) && Date.parse(a.issuedAt!)<=Date.now() && /^[0-9a-f]{64}$/i.test(a.sha256 || '')
}
export const relId = (v: any): number|string|undefined => v && typeof v==='object'? v.id:v
export function quoteSeries(rows: readonly PublicQuote[], now=Date.now()) {
  const groups = new Map<string, PublicQuote[]>()
  for (const r of rows) {
    if (!quoteStatus(r,now)) continue
    const key = quoteKey(r)
    const bucket=groups.get(key)||[]; bucket.push(r); groups.set(key,bucket)
  }
  return [...groups.values()].map(rs=>rs.sort((a,b)=>Date.parse(a.quotedAt)-Date.parse(b.quotedAt)))
}
export function comparableSeries(rows: readonly PublicQuote[]) {
  return rows.length >= 2 && new Set(rows.map(r=>sourceKey(r.sourceRef))).size===rows.length &&
    rows.every((row,i) => !i || (quoteKey(row) === quoteKey(rows[0]) &&
      row.quotedAt > rows[i-1].quotedAt && !quoteOverlap(row,rows[i-1])))
}
export function quoteHistories(rows: readonly PublicQuote[], now=Date.now()) {
  return quoteSeries(rows,now).filter(comparableSeries)
}
