import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import type { RecoverySelection } from '../lib/builder/recovery-overlay'
import { currentAccount } from './current'
import { can, policyVersion } from './policy'

export type PreviewTarget = { site: string; page: string; lang: string }
type Candidate = { candidateId:string; view:'studio'|'thumbnail'|'native'|'navigation'|'recovery'|'proof'
  renderId?:string; recovery?:RecoverySelection; side?:'current'|'restored'; proofId?:string }
type Grant = PreviewTarget & Partial<Candidate> & { s: number; p: number; expires: number }
export const previewLifetime = 300_000
export const previewCookie = 'qy-page-preview'
export const previewBinding = (token: string) => createHash('sha256').update(token).digest('hex')
type Viewer = { id: number | string; _sid?: string } | null | undefined
function signature(key: string, text: string, sid: string) {
  return createHmac('sha256', key)
    .update('portal:preview:v3\0' + sid + '\0' + text)
    .digest('base64url')
}
function validId(id: unknown): id is string | number {
  return (typeof id === 'number' || typeof id === 'string') && /^[1-9]\d*$/.test(String(id)) &&
    Number.isSafeInteger(Number(id))
}

export function issuePreview(key: string, user: Viewer, target: PreviewTarget, now = Date.now(),
  siteId?: number | string, pageId?: number | string, candidate?: Candidate) {
  if (!user?.id || !user._sid || !validId(siteId) || !validId(pageId) ||
      !can(user, 'preview', siteId, 'pages', pageId, target.lang)) return ''
  const text = Buffer.from(
    JSON.stringify({ site:target.site, page:target.page, lang:target.lang, ...candidate,
      u: String(user.id), s: Number(siteId), p: Number(pageId),
      policy: policyVersion(user), expires: now + previewLifetime }),
  ).toString('base64url')
  return text.length > 2004 ? '' : text + '.' + signature(key, text, user._sid)
}

// The admin form can carry unsaved site/page values. Only sign a persisted match.
export async function issueNativePreview(req: PayloadRequest, target: PreviewTarget, siteId: unknown, pageId?: unknown) {
  if (!validId(siteId) || (pageId != null && !validId(pageId)) ||
      (target.lang !== 'zh' && target.lang !== 'en')) return ''
  const user = await currentAccount(req)
  if (!user?._sid) return ''
  const { docs } = await req.payload.find({
    req, user, collection: 'pages', draft: true, locale: target.lang, fallbackLocale: false,
    overrideAccess: false, depth: 0, limit: 2, select: { site: true, slug: true, isHome: true },
    where: { and: [
      { site: { equals: Number(siteId) } },
      ...(pageId == null ? [] : [{ id: { equals: Number(pageId) } }]),
      target.page === 'home'
        ? { or: [{ isHome: { equals: true } }, { slug: { equals: 'home' } }] }
        : { slug: { equals: target.page } },
    ] },
  })
  const page = docs[0]
  if (docs.length !== 1 || !page || String(page.site) !== String(siteId) ||
      (page.isHome ? 'home' : page.slug) !== target.page) return ''
  const site = await req.payload.findByID({ req, user, collection:'sites', id:Number(siteId), depth:0,
    locale:target.lang, fallbackLocale:false, draft:true, overrideAccess:false, disableErrors:true })
  if (!site || site.slug !== target.site) return ''
  if (site.designVersion === 'v1') {
    const { issueNativeCandidate } = await import('../lib/builder/page-preview')
    return issueNativeCandidate(req, user, target, site.id, page.id)
  }
  return issuePreview(req.payload.secret, user, target, Date.now(), siteId, page.id)
}
export function readPreviewGrant(key: string, user: Viewer, token: string, now = Date.now()): Grant | undefined {
  if (!user?.id || !user._sid || typeof token !== 'string' || token.length > 2048) return
  const parts = token.split('.')
  if (parts.length !== 2) return
  const expected = Buffer.from(signature(key, parts[0], user._sid)),
    got = Buffer.from(parts[1])
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return
  try {
    const v = JSON.parse(Buffer.from(parts[0], 'base64url').toString())
    if (v.u === String(user.id) && validId(v.s) && validId(v.p) &&
        (v.lang === 'zh' || v.lang === 'en') && typeof v.site === 'string' && typeof v.page === 'string' &&
        v.policy === policyVersion(user) && can(user, 'preview', v.s, 'pages', v.p, v.lang) &&
        v.expires > now && v.expires <= now + previewLifetime) return v
  } catch {
    return
  }
}

// Only legacy native pages use the older document reader. A v1 grant is
// consumed exclusively by the exact projection that produced its commitment.
export function permitsPreview(key: string, user: Viewer, token: string, target: PreviewTarget,
  siteId: string | number, now = Date.now(), pageId?: string | number) {
  const grant = readPreviewGrant(key,user,token,now)
  return !!grant && !grant.candidateId && validId(siteId) && grant.s === Number(siteId) &&
    (pageId === undefined || grant.p === Number(pageId)) &&
    grant.site === target.site && grant.page === target.page && grant.lang === target.lang
}
