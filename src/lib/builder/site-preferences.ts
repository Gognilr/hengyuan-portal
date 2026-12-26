import { domainToASCII } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { fail, fields, id, requireGrant, type Obj } from './command-utils'
import type { Preferences, Term } from './settings-contract'
import { database, expectRevision, firstRow, getRevision, recordWrite } from './store'

function authorize(req: PayloadRequest, siteId: string) {
  if (!req.user) fail('LOGIN')
  if (req.user.collection !== 'users') fail('DENIED')
  requireGrant(req, id(siteId), 'site', 'configure')
}

function terms(value: unknown): Term[] {
  if (!Array.isArray(value) || value.length > 100) fail('FORMAT', '/changes/terms', '最多可保存 100 对中英文术语。')
  const seen = { zh: new Set<string>(), en: new Set<string>() }
  function word(raw: unknown, locale: keyof Term, index: number) {
    const path = '/changes/terms/' + index + '/' + locale
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (!/[^\s\p{Cf}]/u.test(text) || Array.from(text).length > 120 || /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)) {
      fail('FORMAT', path, '请填写 1 至 120 个字符的单行术语。')
    }
    const key = text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ')
    if (seen[locale].has(key)) fail('FORMAT', path, '该术语已在同一语言中使用，请核对重复项。')
    seen[locale].add(key)
    return text
  }
  return Array.from(value, (row, index) => {
    const { zh, en } = fields(row, ['zh', 'en'])
    return { zh: word(zh, 'zh', index), en: word(en, 'en', index) }
  })
}

// Local syntax only. Preserve the readable name and never touch the active domain.
function requestedDomain(value: unknown) {
  if (value === null) return null
  const name = typeof value === 'string'
    ? value.trim().normalize('NFC').toLowerCase().replace(/[。．｡]/gu, '.') : ''
  const ascii = /^[\p{L}\p{M}\p{N}.-]+$/u.test(name) ? domainToASCII(name) : ''
  const labels = ascii.split('.')
  if (ascii.length > 253 || labels.length < 2 || /\.\d+$/.test(ascii) ||
      labels.some(part => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) {
    fail('FORMAT', '/changes/requestedDomain', '请只填写域名，不含协议、端口或路径。')
  }
  return name
}

export async function readPreferences(req: PayloadRequest, siteId: string): Promise<Preferences> {
  authorize(req, siteId)
  const db = await database(req)
  const row = await firstRow<{ terms: string; requested_domain: string | null }>(db,
    sql`SELECT terms, requested_domain FROM site_preferences WHERE site_key=${siteId}`)
  if (!row) return { terms: [], requestedDomain: null }
  try {
    return { terms: terms(JSON.parse(row.terms)), requestedDomain: requestedDomain(row.requested_domain) }
  } catch {
    fail('STALE', '/preferences', '已保存的术语或域名申请无法读取，请先核对原记录。')
  }
}

export async function writePreferences(
  req: PayloadRequest, siteId: string, base: number, changes: Obj,
): Promise<number> {
  authorize(req, siteId)
  const patch = fields(changes, ['terms', 'requestedDomain'])
  if (Object.keys(patch).length !== 1) fail('FORMAT', '/changes', '请分别保存术语和域名申请。')
  await expectRevision(req, 'site', siteId, base)
  const before = await readPreferences(req, siteId)
  const editTerms = Object.hasOwn(patch, 'terms')
  const expected = editTerms ? { ...before, terms: terms(patch.terms) }
    : { ...before, requestedDomain: requestedDomain(patch.requestedDomain) }
  const db = await database(req)
  const update = editTerms ? sql`terms=excluded.terms` : sql`requested_domain=excluded.requested_domain`
  await db.run(sql`INSERT INTO site_preferences(site_key,terms,requested_domain)
    VALUES(${siteId},${JSON.stringify(expected.terms)},${expected.requestedDomain})
    ON CONFLICT(site_key) DO UPDATE SET ${update}`)
  // Share the site's concurrency guard without creating a publishable Payload version.
  await recordWrite(req, 'site', siteId, false, true)
  const revision = await getRevision(req, 'site', siteId)
  if (!Number.isSafeInteger(revision) || revision !== base + 1 ||
      !isDeepStrictEqual(await readPreferences(req, siteId), expected)) {
    fail('STALE', '/preferences', '保存后的设置与本次修改不一致，已撤销本次保存。')
  }
  return revision
}
