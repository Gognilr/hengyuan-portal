import { hasAsciiControl } from '../../../lib/ascii-controls'
import { deskQueues } from '../../../lib/builder/workbench-contract'
import type {
  DiscoveryCommand, DiscoveryDays, DiscoveryLocale, DiscoveryTarget, DiscoveryView,
} from '../../../lib/discovery/contract'
import { decodeRoutePath } from '../../../lib/site/routes'
import { isObject, isRevision } from './transport'

export const discoveryTitles = {
  issues:'问题与修复', traffic:'内容与访问表现', gaps:'搜索与需求', queues:'受理与时效',
  items:'内容健康与搜索收录', settings:'搜索与收录',
}
export type Section = keyof typeof discoveryTitles
export type DiscoveryPoint = {
  locale:DiscoveryLocale; days:DiscoveryDays; section?:Section; keyword:string; filter:string; page:number; anchor?:string
}
export const initialPoint:DiscoveryPoint = {locale:'zh',days:30,keyword:'',filter:'',page:1}
export function sections(view:DiscoveryView) {
  return (Object.keys(discoveryTitles) as Section[]).filter(key => view[key] !== undefined)
}
type WithoutBasis<T> = T extends unknown ? Omit<T,'requestId'|'basis'> : never
export type Change = WithoutBasis<DiscoveryCommand>
export const actionLabels:Record<Change['action'],string> = {
  save:'搜索与收录设置', redirect:'旧址调整', rescan:'重新检查', assign:'问题指派', exception:'误报依据', review:'内容复核',
}
const clock = new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'medium',hour12:false})
export function timestamp(value:string) {
  const time = Date.parse(value)
  return Number.isFinite(time) ? clock.format(time) : '时间未知'
}

const text = (value:unknown):value is string => typeof value === 'string'
const optional = (value:unknown) => value === undefined || text(value)
const time = (value:unknown) => text(value) && Number.isFinite(Date.parse(value))
const count = (value:unknown) => value === 0 || isRevision(value)
const list = (value:unknown,accept:(row:Record<string,unknown>) => boolean) =>
  Array.isArray(value) && value.every(row => isObject(row) && accept(row))
const candidates = (value:unknown) => list(value,row => isRevision(row.id) && text(row.name))
const targets:DiscoveryTarget['kind'][] = [
  'edit','navigation','settings','news','products','technical','procurement','redirect','links','routes',
]
function target(value:unknown) {
  return value === undefined || isObject(value) && text(value.path) &&
    (isRevision(value.id) || value.kind === 'redirect' && value.id === 0 && /^\/aliases\/[0-9]+$/.test(value.path)) &&
    !hasAsciiControl(value.path) && targets.some(key => key === value.kind)
}

// Preserve the distinction between absent grants, an unconnected feed and a measured zero.
export function readDiscovery(value:unknown,siteId:string,locale:DiscoveryLocale,days:DiscoveryDays):value is DiscoveryView {
  if (!isObject(value) || value.siteId !== siteId || value.locale !== locale || value.days !== days ||
    !time(value.checkedAt) || !text(value.basis) || !value.basis || typeof value.bilingual !== 'boolean' ||
    locale === 'en' && !value.bilingual || typeof value.search !== 'boolean' || !optional(value.version) ||
    value.withdraw !== undefined && typeof value.withdraw !== 'boolean') return false
  const {traffic,gaps,queues,issues,items,settings,redirects,history} = value
  return (traffic == null || list(traffic,row => time(row.date) &&
      [row.views,row.searches,row.downloads].every(v => v === undefined || count(v)))) &&
    (gaps == null || list(gaps,row => text(row.term) && !!row.term && !hasAsciiControl(row.term) &&
      isRevision(row.count) && count(row.matches))) &&
    (queues === undefined || list(queues,row => deskQueues.some(key => key === row.queue) &&
      [row.accepted,row.pending,row.unassigned].every(count) && (row.oldest === undefined || time(row.oldest)) &&
      typeof row.follow === 'boolean')) &&
    (issues === undefined || list(issues,row => [row.key,row.title,row.message,row.location].every(text) &&
      typeof row.blocking === 'boolean' && target(row.target) && optional(row.assignee) && candidates(row.candidates) &&
      optional(row.exception))) &&
    (items === undefined || list(items,row => [row.href,row.title,row.updatedAt].every(text) &&
      typeof row.included === 'boolean' && target(row.target) && optional(row.owner) && optional(row.reviewAt) &&
      optional(row.rationale) && candidates(row.candidates))) &&
    (settings === undefined || isObject(settings) && text(settings.description) &&
      list(settings.aliases,row => text(row.term) && text(row.target)) &&
      Array.isArray(settings.excluded) && settings.excluded.every(text)) &&
    (redirects === undefined || list(redirects,row => isRevision(row.id) && text(row.from) && text(row.to) &&
      (row.statusCode === '301' || row.statusCode === '302') && typeof row.active === 'boolean')) &&
    (history === undefined || list(history,row => time(row.time) && text(row.action) && text(row.version) &&
      count(row.closed) && count(row.remaining) && (row.indexed === undefined || count(row.indexed)) &&
      (row.closedRefs === undefined || Array.isArray(row.closedRefs) &&
        row.closedRefs.every(ref => text(ref) && ref.length === 10))))
}

export function visitorPath(href:string,slug:string,locale:DiscoveryLocale) {
  const root = '/sites/' + encodeURIComponent(slug)
  const [path] = href.split('?')
  if (hasAsciiControl(href) || href.includes('#') || !decodeRoutePath(path) ||
      path !== root && !path.startsWith(root + '/')) return
  const params = new URLSearchParams(href.slice(path.length))
  if (locale === 'en' ? params.get('lang') !== 'en' : params.has('lang')) return
  if (params.getAll('lang').length > 1 || [...params.keys()].some(key => key !== 'lang' && key !== 'form')) return
  return href
}
