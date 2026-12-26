import { createHmac, timingSafeEqual } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import { currentAccount } from './current'
import { can, policyVersion } from './policy'

export type PreviewTarget = { site: string; page: string; lang: string }
type Viewer = { id: number | string; _sid?: string } | null | undefined
function signature(key: string, text: string, sid: string) {
  return createHmac('sha256', key)
    .update('portal:preview:v2\0' + sid + '\0' + text)
    .digest('base64url')
}
function validId(id: unknown): id is string | number {
  return (typeof id === 'number' || typeof id === 'string') && /^[1-9]\d*$/.test(String(id)) &&
    Number.isSafeInteger(Number(id))
}

export function issuePreview(key: string, user: Viewer, target: PreviewTarget, now = Date.now(),
  siteId?: number | string, pageId?: number | string) {
  if (!user?.id || !user._sid || !validId(siteId) || !validId(pageId) ||
      !can(user, 'preview', siteId, 'pages', pageId, target.lang)) return ''
  const text = Buffer.from(
    JSON.stringify({ ...target, u: String(user.id), s: Number(siteId), p: Number(pageId),
      policy: policyVersion(user), expires: now + 5 * 60_000 }),
  ).toString('base64url')
  return text + '.' + signature(key, text, user._sid)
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
  return issuePreview(req.payload.secret, user, target, Date.now(), siteId, page.id)
}
export function permitsPreview(
  key: string,
  user: Viewer,
  token: string,
  target: PreviewTarget,
  siteId: string | number,
  now = Date.now(),
  pageId?: string | number,
) {
  if (!user?.id || !user._sid || !validId(siteId) || typeof token !== 'string' || token.length > 2048) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const expected = Buffer.from(signature(key, parts[0], user._sid)),
    got = Buffer.from(parts[1])
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return false
  try {
    const v = JSON.parse(Buffer.from(parts[0], 'base64url').toString())
    return (
      v.u === String(user.id) &&
      v.s === Number(siteId) && validId(v.p) && (pageId === undefined || v.p === Number(pageId)) &&
      v.policy === policyVersion(user) && can(user, 'preview', siteId, 'pages', v.p, target.lang) &&
      v.site === target.site &&
      v.page === target.page &&
      v.lang === target.lang &&
      v.expires > now &&
      v.expires <= now + 5 * 60_000
    )
  } catch {
    return false
  }
}
