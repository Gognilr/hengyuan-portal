import type { Site } from '../../../payload-types'
import type { BlockBinding, Locale, PortalPageModel, PortalSite } from '../../../lib/design/public-model'
import type { PlannedBlock } from '../../../lib/design/registry'
import type { TourPoint } from '../../../lib/site/tour-stops'
import type { RuilaiResearchData } from '../../../lib/site/ruilai-corporate'
import type { RuilaiProcurementData } from '../../../lib/site/ruilai-procurement'
import type { SearchParams } from '../operation-paths'

export type RuilaiOwner = Pick<Site,'id'|'slug'|'siteStatus'|'_status'|'designVersion'|'enabledModules'> &
  Pick<PortalSite,'identity'>

export type RuilaiLinks = {
  home:string
  uses?:readonly {id:number;href:string;slug:string;title:string;summary?:string}[]
  products?:string
  applications?:string
  selection?:string
  supply?:string
  productNames?:Partial<Record<'maleic'|'solid'|'isobutane'|'propane'|'c5',string>>
  maleic?:string
  maleicIdentity?:{cas:string;formula:string;mass:string}
  solid?:string
  isobutane?:string
  propane?:string
  c5?:string
  wind?:string
  yacht?:string
  coating?:string
  about?:string
  culture?:string
  plant?:string
  tour?:string
  research?:string
  quality?:string
  specifications?:string
  resources?:string
  downloads?:string
  prices?:string
  procurement?:string
  news?:string
  contact?:string
  privacy?:string
  search?:string
  sitemap?:string
  careers?:string
  responsibility?:string
  disclosure?:string
  media?:string
  publications?:string
  videos?:string
  raw?:string
  supplies?:string
  inquiry?:string
  drill?:string
  drillStory?:{title:string;summary?:string;eventDate?:string|null}
  qualityStory?:{publishedAt:string;eventDate?:string|null}
  project?:string
  technicalContact?:string
}

export type RuilaiHomeProps = {
  site:PortalSite
  lang:Locale
  page:PortalPageModel
  links:RuilaiLinks
  blocks:readonly PlannedBlock[]
  scene:string
  preview:boolean
  bindings:Readonly<Record<string,BlockBinding>>
  view?:unknown
  sp?:SearchParams
  points?:readonly TourPoint[]
  research?:RuilaiResearchData
  procurement?:RuilaiProcurementData
  contactPublished?:boolean
}
