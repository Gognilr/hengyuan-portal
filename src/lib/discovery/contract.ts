import type { DeskQueue } from '../intake/desk-contract'

export type DiscoveryLocale = 'zh'|'en'
export type DiscoveryDays = 7|30|90
export type DiscoverySettings = {
  aliases:{term:string;target:string}[]
  excluded:string[]
  description:string
}
export type DiscoveryTarget = {
  kind:'edit'|'navigation'|'settings'|'news'|'products'|'technical'|'procurement'|'redirect'|'links'|'routes'
  id:number
  path:string
}
export type DiscoveryIssue = {
  key:string
  title:string
  message:string
  location:string
  blocking:boolean
  target?:DiscoveryTarget
  assignee?:string
  candidates:{id:number;name:string}[]
  exception?:string
}
export type DiscoveryItem = {
  href:string
  title:string
  updatedAt:string
  included:boolean
  target?:DiscoveryTarget
  owner?:string
  reviewAt?:string
  rationale?:string
  candidates:{id:number;name:string}[]
}
export type DiscoveryRedirect = {id:number;from:string;to:string;statusCode:'301'|'302';active:boolean}
export type DiscoveryView = {
  siteId:string
  locale:DiscoveryLocale
  bilingual:boolean
  days:DiscoveryDays
  checkedAt:string
  basis:string
  search:boolean
  // Missing sections indicate no access. A null source has no approved feed.
  traffic?:{date:string;views?:number;searches?:number;downloads?:number}[]|null
  gaps?:{term:string;count:number;matches:number}[]|null
  queues?:{queue:DeskQueue;accepted:number;pending:number;unassigned:number;oldest?:string;follow:boolean}[]
  issues?:DiscoveryIssue[]
  items?:DiscoveryItem[]
  settings?:DiscoverySettings
  redirects?:DiscoveryRedirect[]
  withdraw?:boolean
  history?:{time:string;action:string;version:string;closed:number;remaining:number;closedRefs?:string[];indexed?:number}[]
  version?:string
}
export type DiscoveryCommand = {requestId:string;basis:string} & (
  | {action:'save';settings:DiscoverySettings}
  | {action:'redirect';rule:DiscoveryRedirect} // id 0 creates a new rule
  | {action:'rescan'}
  | {action:'assign';key:string;assignee:number}
  | {action:'exception';key:string;reason:string}
  | {action:'review';href:string;assignee:number;reviewAt:string;rationale:string}
)
