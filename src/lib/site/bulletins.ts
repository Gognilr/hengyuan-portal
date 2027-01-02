import type { PortalItem } from '../design/public-model'
import type { BulletinPolicy } from '../builder/market-contract'
import { isoExpiry } from '../builder/editorial-image'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { record } from '../design/text'
import { relId } from '../trust/records'
import { readableSegment } from './routes'

// Only request-scoped server readers can project a managed bulletin. REST,
// GraphQL and unrelated populated relationships do not receive this grant.
export const bulletinProjection = {bulletinProjection:Symbol.for('hengyuan-portal.public-bulletin')}
export const noticeFields = {
  site:true, _status:true, category:true, title:true, slug:true, publishedAt:true, englishReady:true,
  noticeCode:true, procurementStage:true, relatedPost:true, bulletin:true, updatedAt:true,
} as const

// Both inputs are already filtered for the visitor, language and publication window.
// Take turns within the common limit so a busy feed cannot bury the other column.
export function bulletinColumns({tenders,notices}:Record<'tenders'|'notices',readonly PortalItem[]>,limit:number) {
  const items:PortalItem[]=[]
  for (let i=0;i<Math.max(tenders.length,notices.length) && items.length<limit;i++) {
    if (tenders[i]) items.push({...tenders[i],bulletinType:'procurement'})
    if (notices[i] && items.length<limit) items.push({...notices[i],bulletinType:'disclosure'})
  }
  return items
}

type BulletinRow = {
  id:number; site:unknown; category:string; title:string; publishedAt:string; bulletin?:unknown
  slug?:string; _status?:unknown; englishReady?:unknown; procurementStage?:unknown; relatedPost?:unknown; noticeCode?:unknown
}
const id = (v:unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0
const date = (v:unknown) => v === '' || isoExpiry(v)

export function bulletinPolicy(value:unknown):BulletinPolicy | undefined {
  const p = record(value)
  if (p && id(p.revision) && date(p.until) && date(p.attachmentsUntil) &&
      (p.archive === 'hide' || p.archive === 'title') && typeof p.withdrawn === 'boolean' &&
      (p.originId === null || id(p.originId)) && typeof p.originCode === 'string' &&
      (p.correctionOf === null || id(p.correctionOf)) && typeof p.correction === 'string') return p as BulletinPolicy
}

// A bid deadline is a separate, editorial fact. Only the approved publication
// and attachment windows can end public access.
export function bulletinWindow(row:{bulletin?:unknown;publishedAt?:unknown}, lang:'zh'|'en', now = Date.now()) {
  if (row.bulletin == null) return { archived:false, files:true }
  const policy = bulletinPolicy(row.bulletin)
  if (!policy || policy.withdrawn || lang !== 'zh' || typeof row.publishedAt !== 'string' ||
      !(Date.parse(row.publishedAt) <= now)) return
  const archived = !!policy.until && Date.parse(policy.until) <= now
  if (archived && policy.archive !== 'title') return
  return {archived,files:!archived && (!policy.attachmentsUntil || Date.parse(policy.attachmentsUntil) > now)}
}

type Pair = {
  id:unknown;site:unknown;category?:unknown;procurementStage?:unknown;slug?:unknown;noticeCode?:unknown
  relatedPost?:unknown;bulletin?:unknown
}
export function linkedResult(origin:Pair, result:Pair) {
  if (origin.category !== 'procurement' || result.category !== 'procurement' ||
      (origin.procurementStage !== 'bidding' && origin.procurementStage !== 'closed') ||
      result.procurementStage !== 'awarded' || String(relId(origin.site)) !== String(relId(result.site)) ||
      origin.slug === result.slug || origin.id === result.id || String(relId(result.relatedPost)) !== String(origin.id)) return false
  // Legacy pairs used reciprocal relationships. Managed results bind the
  // original ID and number without ever changing the original publication.
  if (result.bulletin == null) return String(relId(origin.relatedPost)) === String(result.id)
  const policy = bulletinPolicy(result.bulletin)
  return !!policy && policy.originId === origin.id && !!policy.originCode && policy.originCode === origin.noticeCode
}

export function eligibleBulletins<T extends BulletinRow>(rows:readonly T[], siteId:number|string, lang:'zh'|'en') {
  const now = Date.now()
  const candidates = rows.filter(row => String(relId(row.site)) === String(siteId) && hasVisiblePublicationText(row.title) &&
    !!bulletinWindow(row,lang,now) &&
    (row.category !== 'procurement' && row.category !== 'disclosure' ||
      row._status === 'published' && readableSegment(row.slug) && (lang !== 'en' || row.englishReady !== false)))
  const origins = new Map(candidates.filter(row => row.category === 'procurement' && !bulletinWindow(row,lang,now)?.archived)
    .map(row => [row.id,row]))
  return candidates.filter(row => {
    if (row.category !== 'procurement' || row.procurementStage !== 'awarded') return true
    // Preserve historical standalone results. Once a relation is declared,
    // its live, same-language origin must still exist on every read.
    if (row.bulletin == null && row.relatedPost == null) return true
    const origin = origins.get(Number(relId(row.relatedPost)))
    return !!origin && linkedResult(origin,row)
  })
}

// Build both directions from the current public set, never from populated
// objects or the text of a withdrawn document.
export function corrections<T extends {id:number|string;site:unknown;bulletin?:unknown}>(row:T, rows:readonly T[]) {
  const source = bulletinPolicy(row.bulletin)?.correctionOf
  const same = rows.filter(other => other.id !== row.id && relId(other.site) === relId(row.site))
  return {
    original:same.find(other => other.id === source),
    updates:same.filter(other => bulletinPolicy(other.bulletin)?.correctionOf === row.id),
  }
}
