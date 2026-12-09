type Attestation = { mediaId?: number | null; revision?: string | null; issuedAt?: string | null; sha256?: string | null }
export function hasOriginal(a?: Attestation | null) {
  return !!a && Number.isSafeInteger(a.mediaId) && Number(a.mediaId)>0 && !!a.revision?.trim() &&
    Number.isFinite(Date.parse(a.issuedAt || '')) && Date.parse(a.issuedAt!)<=Date.now() && /^[0-9a-f]{64}$/i.test(a.sha256 || '')
}
type Quote = { id: number|string; site: any; product: any; gradeCode?: string; unitCode?: string; currency?: string; tradeTerm?: string; gradeName?:string; price:number; publicationState?:string; sourceRef?:string; quotedAt:string }
export const relId = (v: any): number|string|undefined => v && typeof v==='object'? v.id:v
export function quoteHistories(rows: Quote[], now=Date.now()) {
  const groups = new Map<string, Quote[]>()
  for (const r of rows) {
    if (r.publicationState !== 'approved' || !r.sourceRef?.trim() || !r.gradeCode?.trim() || !r.unitCode?.trim() || !r.currency ||
        !relId(r.site) || !relId(r.product) || !Number.isFinite(r.price) || r.price<=0 || !(Date.parse(r.quotedAt)<=now)) continue
    const key = JSON.stringify([relId(r.site),relId(r.product),r.gradeCode,r.currency,r.unitCode,r.tradeTerm||''])
    const bucket=groups.get(key)||[]; bucket.push(r); groups.set(key,bucket)
  }
  return [...groups.values()].map(rs=>rs.sort((a,b)=>Date.parse(a.quotedAt)-Date.parse(b.quotedAt)))
    .filter(rs=>rs.length>=2 && new Set(rs.map(r=>Date.parse(r.quotedAt))).size===rs.length && new Set(rs.map(r=>r.sourceRef)).size===rs.length)
}
