import { sql } from '@payloadcms/db-sqlite'
import { domainToASCII } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import type { Payload, PayloadRequest } from 'payload'
import { privateMediaDir } from '../../access/mediaStorage'
import { positiveId } from '../../access/policy'
import { sampleICP, samplePolice } from '../../seed-data/filing-examples'
import { fail, fields, requireGrant, signature, type Issue, type Obj } from './command-utils'
import { isoExpiry, permittedPhotos, photoProjection } from './editorial-image'
import { emptyFiling, filingInputs, filingKeys, miitQuery, validFiling, type Filing, type FilingContext } from './filing-contract'
import { availableSiteImage, readSiteImage, siteImageCandidate, siteImageSelect, type SiteImageChoice } from './media-picker'
import { omitFields } from './omit-fields'
import { database, firstRow } from './store'
import { filingHost } from '../ingress/ledger'

export type PublicFiling = {
  icp?: { number: string; href: string }
  police?: { number: string; href: string; icon: string }
}
type DB = Awaited<ReturnType<typeof database>>
type Binding = {
  siteId: number; siteName: string; enterpriseId: string | null; transfer: number
  organizer: string; domain: string
}
type Stored = Filing & Binding & { reviewer: string | null }
type Status = { reasons: string[]; icon?: FilingContext['icon']; visible?: PublicFiling }

function text(value: unknown, limit: number) {
  return typeof value === 'string' && value === value.trim() && !!value && value.length <= limit &&
    !/[\p{Cc}\p{Cs}\p{Cf}\p{Zl}\p{Zp}<>]/u.test(value)
}
function domain(value: unknown) {
  if (typeof value !== 'string') return ''
  const name = value.trim().normalize('NFC').toLowerCase().replace(/[。．｡]/gu,'.')
  const ascii = /^[\p{L}\p{M}\p{N}.-]+$/u.test(name) ? domainToASCII(name) : ''
  return ascii.length <= 253 && ascii.includes('.') && !/\.\d+$/.test(ascii) &&
    ascii.split('.').every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s)) ? ascii : ''
}
function bindingName(name: unknown) {
  const value = name && typeof name === 'object' && 'zh' in name ? name.zh : name
  return typeof value === 'string' ? value.trim() : ''
}

// Bind the registration to the current ownership, including a transfer back to a
// former enterprise. A pending domain request is never a verified domain.
async function binding(db: DB, site: Obj, publishedHost?: string): Promise<Binding> {
  if (!positiveId(site.id)) fail('NOT_FOUND')
  const key = String(site.id)
  const row = await firstRow<{ enterprise: string | null; organizer: string | null; transfer: number }>(db,sql`
    SELECT o.enterprise_key AS enterprise,e.name AS organizer,
      COALESCE((SELECT MAX(id) FROM builder_events WHERE site_id=${key}
        AND object_kind='site' AND action='transfer' AND outcome='success'),0) AS transfer
    FROM sites s LEFT JOIN site_ownerships o ON o.site_key=CAST(s.id AS TEXT)
      LEFT JOIN site_enterprises e ON CAST(e.id AS TEXT)=o.enterprise_key WHERE s.id=${site.id}`)
  if (!row) fail('NOT_FOUND')
  const siteName = bindingName(site.name)
  return { siteId:site.id, siteName, enterpriseId:row.enterprise, transfer:row.transfer,
    organizer:row.enterprise == null ? siteName : bindingName(row.organizer),
    domain:domain(site.domain) || await filingHost(site.id,row.transfer,publishedHost) }
}

function stored(value: unknown): Stored | undefined {
  if (!validFiling(value)) return
  const v = value as Partial<Stored>
  if (!positiveId(v.siteId) || typeof v.siteName !== 'string' ||
      !(v.enterpriseId === null || typeof v.enterpriseId === 'string' && /^[1-9]\d*$/.test(v.enterpriseId)) ||
      typeof v.transfer !== 'number' || !Number.isSafeInteger(v.transfer) || v.transfer < 0 ||
      !(v.reviewer === null || typeof v.reviewer === 'string' && /^[1-9]\d*$/.test(v.reviewer)) ||
      Object.keys(value).length !== filingKeys.length + 5) return
  return v as Stored
}

export function filingProjection(value: unknown): Filing {
  const entry = stored(value)
  if (!entry) return { ...emptyFiling }
  return omitFields(entry, 'siteId', 'enterpriseId', 'siteName', 'transfer', 'reviewer')
}

// Rechecking an unchanged registration for another host need not invalidate
// the other aliases. A change to either registration, its icon, the owner or
// the review state does. Keep only this comparison key beside the new review.
export function domainFilingSource(value: unknown) {
  const entry = stored(value)
  const original = entry ? omitFields(entry,'domain','reviewer','reviewedAt','basis') : value ?? null
  return signature('domain-filing',{ original })
}

export function matchesDomainFiling(candidate: Obj, liveFiling: unknown): boolean {
  return stored(candidate.filing)?.state === 'reviewed' && candidate.source === domainFilingSource(liveFiling)
}

// A later rename back to the original Chinese name must not revive a review
// invalidated by a prior name change. Keep the old fields for the manager.
export function pendingAfterRename(value: unknown) {
  const entry = stored(value)
  if (entry?.state === 'reviewed') return { ...entry,state:'draft',reviewer:null,reviewedAt:'' }
}

function icpCode(value: unknown) {
  if (!text(value,80) || typeof value !== 'string') return
  const match = /^[\p{Script=Han}]{1,4}ICP[ ]*备[ ]*(\d{6,12})[ ]*号(?:[ ]*-[ ]*(\d{1,6}))?$/iu.exec(value)
  return match ? match[1] + (match[2] ? '-' + Number(match[2]) : '') : undefined
}
function policeCode(value: unknown) {
  return typeof value === 'string' && text(value,80)
    ? /^[\p{Script=Han}]{1,4}公网安备[ ]*(\d{14})[ ]*号$/u.exec(value)?.[1] : undefined
}
function policeLink(value: string) {
  // Accept only the supplied result, including the precise registration code.
  return /^https:\/\/beian\.mps\.gov\.cn\/#\/query\/webSearch\?code=(\d{14})$/.exec(value)?.[1] ??
    /^https:\/\/www\.beian\.gov\.cn\/portal\/registerSystemInfo\?recordcode=(\d{14})$/.exec(value)?.[1]
}

// Seed data is a deny-list only. Neither legacy values nor demo settings are defaults.
function inputProblems(row: Filing): string[] {
  const reasons: string[] = []
  const icp = icpCode(row.icpNumber), police = policeCode(row.policeNumber)
  if (row.basis && !text(row.basis,500)) reasons.push('核对依据限 500 字单行纯文本。')
  if (row.icp !== 'required' && (row.icpNumber || row.icpHref)) reasons.push('仅适用 ICP 备案时可填写编号和查询地址。')
  if (row.icpNumber && (!icp || sampleICP.has(icp))) reasons.push('请录入正式登记的 ICP 备案号原文，不能使用示例编号。')
  if (row.icpHref && ![miitQuery,miitQuery.slice(0,-1),miitQuery + '#/Integrated/index',
    miitQuery + '#/Integrated/recordQuery'].includes(row.icpHref)) {
    reasons.push('请使用工信部备案管理系统的官方查询地址。')
  }
  if (row.police !== 'required' && (row.policeNumber || row.policeHref || row.iconId || row.iconRevision !== null)) {
    reasons.push('仅适用公安备案时可填写公安编号、核准查询地址和图标。')
  }
  if (row.policeNumber && (!police || samplePolice.has(police))) reasons.push('请录入正式登记的公安备案号原文，不能使用示例编号。')
  if (row.policeHref && (!policeLink(row.policeHref) || row.policeNumber && policeLink(row.policeHref) !== police)) {
    reasons.push('请粘贴公安备案官方查询结果的完整 HTTPS 地址，链接中的编号须与原文一致。')
  }
  if (row.iconId ? !/^[1-9]\d{0,15}$/.test(row.iconId) || !positiveId(+row.iconId) : row.iconRevision !== null) {
    reasons.push('请选择本站已获授权的公安图标。')
  }
  return reasons
}

// Only the two numbers participate in a conflict check. Do not return another
// site's identity, domain, or source documents to a configurator.
async function occupied(db: DB, siteId: number, row: Filing, includeDrafts: boolean) {
  if (!row.icpNumber && !row.policeNumber) return false
  const others = await db.all<{ icp: string | null; police: string | null }>(sql`
    SELECT footer_icp AS icp,footer_police_record AS police FROM sites
      WHERE id<>${siteId} AND (footer_icp IS NOT NULL OR footer_police_record IS NOT NULL)
    UNION ALL SELECT json_extract(data,'$.icpNumber'),json_extract(data,'$.policeNumber') FROM (
      SELECT filing AS data FROM sites WHERE id<>${siteId} AND filing IS NOT NULL
      ${includeDrafts ? sql`UNION ALL SELECT version_filing FROM _sites_v WHERE latest=1
        AND parent_id<>${siteId} AND version_filing IS NOT NULL` : sql``}
    ) WHERE CASE WHEN json_valid(data) THEN json_extract(data,'$.state')='reviewed' ELSE 0 END`)
  const icp = icpCode(row.icpNumber), police = policeCode(row.policeNumber)
  return others.some(other => !!icp && icpCode(other.icp) === icp || !!police && policeCode(other.police) === police)
}

async function anonymousIcon(payload: Payload, siteId: number, id: number) {
  const { docs } = await payload.find({ collection:'media', locale:'zh', fallbackLocale:false,
    depth:0, limit:1, overrideAccess:false, select:siteImageSelect, context:{ ...photoProjection,publicSiteScope:siteId },
    where:{ and:[{ id:{ equals:id } },{ site:{ equals:siteId } },permittedPhotos()] } })
  const file = docs[0]
  if (!file || file.id !== id) return
  const candidate = siteImageCandidate(file,String(siteId),'zh')
  if (candidate) return availableSiteImage(privateMediaDir(),candidate)
}

async function inspect(payload: Payload, db: DB, at: Binding, value: unknown, req?: PayloadRequest,
  media?: Map<number,SiteImageChoice>): Promise<Status> {
  const entry = stored(value)
  if (!entry) return { reasons:['请在“备案与版权”中核实两项备案的适用性。'] }
  if (entry.state === 'withdrawn') return { reasons:['备案已撤回，请在正式开通前重新核对。'] }
  const reasons = inputProblems(entry)
  if (!text(at.organizer,120) || !text(at.siteName,120) || entry.siteId !== at.siteId ||
      entry.enterpriseId !== at.enterpriseId || entry.transfer !== at.transfer ||
      entry.siteName !== at.siteName || entry.organizer !== at.organizer || entry.domain !== at.domain) {
    reasons.push('网站主办者、名称或绑定域名有变化，请按当前资料重新核对备案。')
  }
  if (!entry.basis) reasons.push('请记录核对依据，包括不适用的依据。')
  if (entry.icp === 'unknown') reasons.push('请核实 ICP 备案适用性。')
  if (entry.police === 'unknown') reasons.push('请核实公安备案适用性。')
  if ((entry.icp === 'required' || entry.police === 'required') && !at.domain) reasons.push('请先核准并绑定适用域名。')
  if (entry.state !== 'reviewed' || !entry.reviewer || !isoExpiry(entry.reviewedAt) || Date.parse(entry.reviewedAt) > Date.now()) {
    reasons.push('备案资料尚未复核。')
  }
  if (await occupied(db,at.siteId,entry,!!req)) reasons.push('该编号已有其他网站使用，请按本站登记结果重新核对。')
  const visible: PublicFiling = {}
  const eligible = !reasons.length
  if (entry.icp === 'required') {
    if (!entry.icpNumber || !entry.icpHref) reasons.push('请补齐 ICP 备案号原文和工信部查询地址。')
    else if (eligible) visible.icp = { number:entry.icpNumber,href:entry.icpHref }
  }
  let icon: FilingContext['icon']
  if (entry.police === 'required') {
    if (!entry.policeNumber || !entry.policeHref) reasons.push('请补齐公安备案号原文和公安核准查询地址。')
    const id = Number(entry.iconId)
    const image = positiveId(id) && (req || eligible)
      ? await (req ? readSiteImage(req,String(at.siteId),'zh',id) : anonymousIcon(payload,at.siteId,id)) : undefined
    if (image && image.revision === entry.iconRevision) {
      icon = { id:image.id,revision:image.revision,label:image.label,src:image.src }
      if (eligible && entry.policeNumber && entry.policeHref) visible.police = {
        number:entry.policeNumber,href:entry.policeHref,icon:image.src,
      }
      if (visible.police) media?.set(image.id,image)
    } else reasons.push('请选择本站有效的公安图标。素材撤回、授权变更或到期后需要重新核对。')
  }
  return { reasons, icon, visible:visible.icp || visible.police ? visible : undefined }
}

async function publishedStatus(payload: Payload, siteId: number, host: string,
  expected?: { updatedAt:string; slug?:unknown }, preview?: { req:PayloadRequest; media:Map<number,SiteImageChoice> }) {
  if (!positiveId(siteId) || !domain(host)) return
  const db = preview ? await database(preview.req) : payload.db.drizzle
  const live = await firstRow<{ id:number; domain:string; name:string; filing:string; slug:string; updatedAt:string }>(db,sql`
    SELECT s.id,s.domain,l.name,s.filing,s.slug,s.updated_at AS updatedAt FROM sites s
      JOIN sites_locales l ON l._parent_id=s.id AND l._locale='zh'
      WHERE s.id=${siteId} AND s.site_status='active' AND s._status='published' AND s.filing IS NOT NULL
      ${expected ? sql`` : sql`AND s.design_version='v1'`}`)
  if (!live || live.id !== siteId || (expected && (live.updatedAt !== expected.updatedAt ||
      (expected.slug !== undefined && expected.slug !== live.slug)))) return
  let entry: unknown
  try { entry = JSON.parse(live.filing) } catch { return }
  const at = await binding(db,live,host)
  if (at.domain!==host) return
  return inspect(payload,db,at,entry,preview?.req,preview?.media)
}

// An exempt site has no public numbers. Its explicit review must still pass
// the same ownership, applicability and asset checks as the public footer.
export async function publicDomainFiling(payload: Payload, siteId: number, host: string): Promise<boolean> {
  return (await publishedStatus(payload,siteId,host))?.reasons.length === 0
}

export async function publicFiling(payload: Payload, site: {
  id:number; domain?:string | null; filing?:unknown; updatedAt?:unknown; slug?:unknown
}, preview?: { req:PayloadRequest; media:Map<number,SiteImageChoice> }): Promise<PublicFiling | undefined> {
  const host=site.domain || (process.env.PORTAL_INGRESS_DIR && stored(site.filing)?.domain)
  if (typeof site.updatedAt !== 'string' || !host) return
  const { updatedAt, slug } = site
  return (await publishedStatus(payload,site.id,host,{ updatedAt,slug },preview))?.visible
}

// Called only after the page's signed preview and membership checks. Show only
// reviewed entries from that exact candidate. Keep the icon in the page's grant.
export async function previewFiling(payload: Payload, site: {
  id:number; updatedAt?:unknown; domain?:string | null; slug?:unknown
}, preview?: { req:PayloadRequest; media:Map<number,SiteImageChoice> }): Promise<{ pending:boolean; filing?:PublicFiling }> {
  if (!positiveId(site.id) || typeof site.updatedAt !== 'string') return { pending:true }
  const db = preview ? await database(preview.req) : payload.db.drizzle
  const draft = await firstRow<{ id:number; slug:string; name:string; domain:string | null; filing:string | null; updatedAt:string }>(
    db,sql`SELECT v.parent_id AS id,v.version_slug AS slug,l.version_name AS name,v.version_domain AS domain,
      v.version_filing AS filing,v.version_updated_at AS updatedAt
      FROM _sites_v v JOIN _sites_v_locales l ON l._parent_id=v.id AND l._locale='zh'
      WHERE v.parent_id=${site.id} AND v.latest=1`)
  if (!draft?.filing || draft.updatedAt !== site.updatedAt || draft.id !== site.id ||
      (draft.domain ?? null) !== (site.domain ?? null) || (site.slug !== undefined && draft.slug !== site.slug) ||
      (draft.domain && !domain(draft.domain))) return { pending:true }
  let entry: unknown
  try { entry = JSON.parse(draft.filing) } catch { return { pending:true } }
  const at = await binding(db,draft)
  const status = await inspect(payload,db,at,entry,preview?.req,preview?.media)
  return { pending:status.reasons.length > 0,...(status.visible && { filing:status.visible }) }
}

// A staging site without a bound domain can still be edited and first published
// under the local path. Once bound, an explicit review is needed even for exempt sites.
export async function filingOpeningIssues(req: PayloadRequest, site: Obj): Promise<Issue[]> {
  const entry = stored(site.filing)
  if ((site.domain == null || site.domain === '') && entry?.icp !== 'required' && entry?.police !== 'required' &&
      (site.filing == null || entry)) return []
  const db = await database(req)
  const at = await binding(db,site)
  const result = await inspect(req.payload,db,at,site.filing,req)
  if (site.domain && !at.domain) result.reasons.push('当前绑定域名格式无效，请核准后重新复核。')
  return result.reasons.map(message => ({ path:'/site/filing', code:'FILING_REQUIRED', severity:'error', message }))
}

export async function filingReview(req: PayloadRequest, live: Obj, latest: Obj) {
  requireGrant(req,String(latest.id),'site')
  const db = await database(req)
  const at = await binding(db,latest)
  const draft = await inspect(req.payload,db,at,latest.filing,req)
  const publicReasons = live._status === 'published'
    ? isDeepStrictEqual(live.filing,latest.filing) && live.domain === latest.domain &&
      bindingName(live.name) === at.siteName ? draft.reasons :
      (await inspect(req.payload,db,await binding(db,live),live.filing,req)).reasons : []
  const context: FilingContext = {
    organizer:at.organizer,domain:at.domain,reasons:draft.reasons,publicReasons,
    ...(draft.icon && { icon:draft.icon }),
  }
  const changed = !isDeepStrictEqual(live.filing,latest.filing)
  const withdrawal = changed && stored(latest.filing)?.state === 'withdrawn'
  const blockers = changed && !withdrawal ? draft.reasons : []
  return { context, blockers }
}

function invalid(message: string): never { fail('INVALID_PLAN','/settings/filing',message) }
export async function filingPatch(req: PayloadRequest, site: Obj, input: unknown): Promise<Stored> {
  const siteId = String(site.id)
  requireGrant(req,siteId,'site')
  const { action, data } = fields(input,['action','data'])
  const db = await database(req)
  const at = await binding(db,site)
  if (action === 'withdraw') {
    if (data !== undefined || !site.filing || stored(site.filing)?.state === 'withdrawn') fail('FORMAT')
    return { ...emptyFiling,...at,state:'withdrawn',reviewer:null }
  }
  if (action !== 'draft' && action !== 'review') fail('FORMAT')
  const submitted = { ...fields(data,filingInputs),state:'draft',reviewedAt:'' }
  if (!validFiling(submitted)) fail('FORMAT')
  if (submitted.domain !== at.domain || submitted.organizer !== at.organizer) {
    invalid('请按本站当前的主办者和绑定域名重新填写。')
  }
  if (site.domain && !at.domain) invalid('请先核准当前绑定域名。')
  const problems = inputProblems(submitted)
  if (problems.length) invalid(problems[0])
  if (submitted.iconId) {
    const icon = await readSiteImage(req,siteId,'zh',Number(submitted.iconId))
    if (!icon || (submitted.iconRevision !== null && icon.revision !== submitted.iconRevision)) {
      invalid('该图标不可用或授权版本已变化，请从本站授权素材中重新选择。')
    }
    if (action === 'review' && submitted.iconRevision !== icon.revision) invalid('请先保存草稿，查看并确认公安图标。')
    submitted.iconRevision = icon.revision
  }
  const reviewing = action === 'review'
  const next: Stored = { ...submitted,...at, state:reviewing ? 'reviewed' : 'draft',
    reviewer:reviewing ? String(req.user!.id) : null, reviewedAt:reviewing ? new Date().toISOString() : '' }
  if (reviewing) {
    const { reasons } = await inspect(req.payload,db,at,next,req)
    if (reasons.length) invalid(reasons[0])
  } else if (await occupied(db,at.siteId,next,true)) invalid('该编号已有其他网站使用，请核对本站登记结果。')
  if (isDeepStrictEqual(site.filing,next)) invalid('没有需要保存的备案变更。')
  return next
}
