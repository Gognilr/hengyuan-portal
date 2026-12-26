import { fail, fields, key, language } from './command-utils'
import type { LinkEntry, LinkGroup, PublicChannels } from './channels-contract'
import { isoExpiry } from './editorial-image'

// Local syntax only. A reviewer supplies the actual destination. Never fetch it here.
const nonPublicSuffix = /(?:^|\.)(?:localhost|local|localdomain|internal|lan|home|corp|intranet|arpa|onion|invalid|test|example|example\.(?:com|org|net))$/
export function publicWebAddress(value: string): string | undefined {
  // Inspect the original authority before URL can discard an empty userinfo,
  // convert a backslash to a slash, or decode an escaped host.
  if (typeof value !== 'string' || value.length > 2048 || /[\s\p{Cc}\p{Cs}\p{Cf}\\<>"]/u.test(value) ||
      !/^https?:\/\/[\p{L}\p{M}\p{N}.。．｡-]+(?::(?:80|443))?(?:[/?#]|$)/iu.test(value)) return
  try {
    const url = new URL(value)
    const host = url.hostname
    if (url.port || url.username || url.password || host.length > 253 || nonPublicSuffix.test(host) ||
        !/\.(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(host) ||
        host.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return
    if (url.href.length > 2048 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\\]/u.test(decodeURIComponent(url.href))) return
    return url.href
  } catch {
    return
  }
}

function targetKey(href: string) {
  const target = new URL(href)
  target.hash = ''
  if (!target.search) target.search = ''
  return target.href.replace(/%[0-9a-f]{2}/gi, octet => {
    const char = String.fromCharCode(Number.parseInt(octet.slice(1), 16))
    return /[a-zA-Z0-9._~-]/.test(char) ? char : octet.toUpperCase()
  })
}

function text(value: unknown, path: string, limit: number) {
  if (typeof value !== 'string' || value !== value.trim() || !value || value.length > limit ||
      /[\p{Cc}\p{Cs}\p{Cf}\p{Zl}\p{Zp}<>]/u.test(value)) {
    fail('FORMAT', path, `请填写 1 至 ${limit} 个字符的单行文字，首尾不留空格。`)
  }
  return value
}

function address(value: unknown, path: string) {
  const href = typeof value === 'string' && publicWebAddress(value)
  if (!href) fail('FORMAT', path, '请填写使用 http 或 https 的公开网页地址，不能含登录信息、内网地址或非标准端口。')
  return href
}

// Expired rows remain editable. Check the clock only for publication and visitor reads.
export function parseLinkGroups(value: unknown, bilingual: boolean): LinkGroup[] {
  if (!Array.isArray(value) || value.length > 50) fail('FORMAT', '/groups', '友情链接最多可设置 50 个分组。')
  const ids = new Set<string>()
  const targets = { zh: new Set<string>(), en: new Set<string>() }
  function uniqueId(raw: unknown, path: string) {
    const id = key(raw)
    if (ids.has(id)) fail('FORMAT', path, '友情链接或分组的标识重复，请重新添加。')
    ids.add(id)
    return id
  }
  let count = 0
  return Array.from(value, (raw, index) => {
    const base = '/groups/' + index
    const group = fields(raw, ['id', 'name', 'links'])
    const id = uniqueId(group.id, base + '/id')
    const name = text(group.name, base + '/name', 80)
    if (!Array.isArray(group.links)) fail('FORMAT', base + '/links', '请按展示顺序提交分组内的链接。')
    count += group.links.length
    if (count > 500) fail('FORMAT', base + '/links', '各组友情链接合计最多 500 条。')
    const links = Array.from(group.links, (entry, position): LinkEntry => {
      const path = base + '/links/' + position
      const row = fields(entry, ['id', 'label', 'href', 'locale', 'owner', 'startsAt', 'until', 'reviewAt', 'status', 'observed', 'note'])
      const locale = language(row.locale)
      if (!bilingual && locale === 'en') fail('FORMAT', path + '/locale', '本站尚未启用英文版。')
      const href = address(row.href, path + '/href')
      const target = targetKey(href)
      if (targets[locale].has(target)) fail('FORMAT', path + '/href', '同一语言已有此链接，请核对各组中的重复地址。')
      targets[locale].add(target)
      const { startsAt, until, reviewAt, status } = row
      if (startsAt !== '' && !isoExpiry(startsAt)) fail('FORMAT', path + '/startsAt', '请核对开放时间。')
      if (!isoExpiry(until) || (startsAt && until <= startsAt)) fail('FORMAT', path + '/until', '请填写晚于开放时间的到期时间。')
      if (!isoExpiry(reviewAt)) fail('FORMAT', path + '/reviewAt', '请填写下次复查时间。')
      if (status !== 'pending' && status !== 'verified' && status !== 'timeout' &&
          status !== 'redirect' && status !== 'broken' && status !== 'paused') fail('FORMAT', path + '/status', '请核对链接状态。')
      return {
        id: uniqueId(row.id, path + '/id'), label: text(row.label, path + '/label', 120), href, locale,
        owner: text(row.owner, path + '/owner', 80), startsAt, until, reviewAt, status,
        observed: row.observed === '' ? '' : address(row.observed, path + '/observed'),
        note: row.note === '' ? '' : text(row.note, path + '/note', 500),
      }
    })
    return { id, name, links }
  })
}

function reviewProblem(link: LinkEntry, now: number) {
  if (!(Date.parse(link.until) > now)) return '已过期，请更新时段或停用。'
  if (!(Date.parse(link.reviewAt) > now) || (link.startsAt && link.reviewAt <= link.startsAt)) {
    return '请重新核对链接，并将下次复查时间设在开放之后。'
  }
  const target = publicWebAddress(link.href)
  const observed = publicWebAddress(link.observed)
  if (!target || !observed) return '请填写核对后的最终网页地址。'
  const from = new URL(target)
  const to = new URL(observed)
  if (from.hostname !== to.hostname) return '最终地址已改向其他域名，请改为待复核并核对新目标。'
  if (from.protocol === 'https:' && to.protocol === 'http:') return '最终地址退回了非加密连接，请重新核对。'
}

export function linkIssues(groups: LinkGroup[], now: number): string[] {
  const issues: string[] = []
  for (const group of groups) for (const link of group.links) {
    if (link.status !== 'verified') continue
    const problem = reviewProblem(link, now)
    if (problem) issues.push(`友情链接「${group.name} / ${link.label}」${problem}`)
  }
  return issues
}

export function publicGroups(groups: LinkGroup[], locale: 'zh' | 'en', now: number): PublicChannels['groups'] {
  const visible: PublicChannels['groups'] = []
  for (const group of groups) {
    const links = group.links.flatMap(link => {
      if (link.locale !== locale || link.status !== 'verified' || reviewProblem(link, now) ||
          (link.startsAt && !(Date.parse(link.startsAt) <= now))) return []
      const until = link.reviewAt < link.until ? link.reviewAt : link.until
      return [{ label: link.label, href: link.href, until }]
    })
    if (links.length) visible.push({ name: group.name, links })
  }
  return visible
}
