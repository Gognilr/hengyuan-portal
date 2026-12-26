type Locale = 'zh' | 'en'

export const serviceKeys = ['product', 'sales', 'raw', 'supplies', 'tender', 'cooperation', 'complaint'] as const
export type ServiceKey = typeof serviceKeys[number]

const labels: Readonly<Record<ServiceKey, Record<Locale, string>>> = {
  product: { zh: '产品咨询', en: 'Product enquiry' },
  sales: { zh: '销售咨询', en: 'Sales enquiry' },
  raw: { zh: '原料采购', en: 'Raw material procurement' },
  supplies: { zh: '物资采购', en: 'Supplies procurement' },
  tender: { zh: '采购招投标', en: 'Procurement notices' },
  cooperation: { zh: '交流合作', en: 'Cooperation' },
  complaint: { zh: '投诉', en: 'Complaints' },
}

export function serviceLabel(key: ServiceKey, locale: Locale) {
  return labels[key][locale]
}

type Destination =
  | { kind: 'page'; pageId: string | number; anchor?: string }
  | { kind: 'tender-list' }
  | { kind: 'approved-external'; approvalId: string }
export type Channel = {
  key: ServiceKey
  siteId: string | number
  locale: Locale
  state: 'verified' | 'pending' | 'withdrawn'
  destination?: Destination
}
type PublicPage = {
  id: string | number; siteId: string | number; path: string; locale: Locale
  status: 'published' | 'draft'
  // Derived from the actual view's registered anchors, not arbitrary URL strings.
  anchors?: readonly string[]
}
type ExternalApproval = {
  id: string; siteId: string | number; key: ServiceKey; locale: Locale; href: string
  status: 'approved' | 'revoked'
}
type Site = {
  id: number | string; slug: string; state: 'active' | 'staging' | 'paused'
  published: boolean; procurement: boolean; bilingual: boolean
}
type ChannelView = {
  key: ServiceKey; label: string; status: 'pending' | 'available'; href: string | null
}

function segment(v: string) { return v.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) }
function identity(a: unknown, b: unknown) {
  const x = typeof a === 'number' || typeof a === 'string' ? String(a) : ''
  return /^[1-9][0-9]{0,15}$/.test(x) && Number.isSafeInteger(Number(x)) && x === String(b)
}

function pagePath(path: string) {
  const parts = path.split('/')
  return parts.length <= 4 && parts.every(segment) && !['home','admin','api','sites'].includes(parts[0])
}

function approvedHref(value: string) {
  if (!/^https:\/\/[^\\\s]+$/i.test(value)) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
      ? url.href : null
  } catch { return null }
}

/** Restricted read projection. The host chooses keys for the current page and
 * supplies fresh scoped published rows / explicit external authorization.
 * A missing or withdrawn channel is deliberately never redirected to another duty.
 */
export function projectServiceChannels(site: Site, locale: Locale, wanted: readonly ServiceKey[], records: {
  channels: readonly Channel[]
  pages?: readonly PublicPage[]
  external?: readonly ExternalApproval[]
}): ChannelView[] {
  if (site.state !== 'active' || !site.published || !segment(site.slug) || !identity(site.id, site.id) ||
      (locale !== 'zh' && (locale !== 'en' || site.bilingual !== true))) return []
  const base = '/sites/' + site.slug
  const t = locale === 'en'
  const english = t ? '?lang=en' : ''

  function hrefFor(key: ServiceKey, destination: Destination): string | null {
    if (destination.kind === 'tender-list') {
      return key === 'tender' && site.procurement === true ? base + '/news?tab=procurement' + (t ? '&lang=en' : '') : null
    }
    if (destination.kind === 'approved-external') {
      const matches = (records.external ?? []).filter(row => row.id === destination.approvalId &&
        identity(row.siteId, site.id) && row.key === key && row.locale === locale)
      return matches.length === 1 && matches[0].status === 'approved' ? approvedHref(matches[0].href) : null
    }
    const matches = (records.pages ?? []).filter(row => identity(row.id, destination.pageId) &&
      identity(row.siteId, site.id) && row.locale === locale)
    if (matches.length !== 1 || matches[0].status !== 'published' || !pagePath(matches[0].path)) return null
    const anchor = destination.anchor
    if (anchor !== undefined && (!segment(anchor) || !matches[0].anchors?.includes(anchor))) return null
    return base + '/' + matches[0].path + english + (anchor ? '#' + anchor : '')
  }

  return [...new Set(wanted)].flatMap(key => {
    if (!Object.hasOwn(labels, key)) return []
    if ((key === 'raw' || key === 'supplies' || key === 'tender' || key === 'cooperation') &&
        site.procurement !== true) return []
    const channels = records.channels.filter(row => row.key === key && row.locale === locale &&
      identity(row.siteId, site.id))
    const channel = channels.length === 1 ? channels[0] : null
    if (channel?.state === 'withdrawn') return []
    const href = channel?.state === 'verified' && channel.destination ? hrefFor(key, channel.destination) : null
    return [{ key, label: labels[key][locale], status: href ? 'available' as const : 'pending' as const, href }]
  })
}
