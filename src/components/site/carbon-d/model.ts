import type { BlockBinding, Locale, PortalImage, PortalPageModel, PortalSite } from '../../../lib/design/public-model'
import type { PlannedBlock } from '../../../lib/design/registry'
import type { PublicTechnical, PublicTechnicalSheet } from '../../../lib/site/materials/technical-contract'

export type CarbonLinks = {
  home:string
  ownerName?:string
  products?:string
  catalogue?:string
  uses?:string
  applications?:string
  downloads?:string
  methods?:string
  quality?:string
  certificates?:string
  compare?:string
  electrode?:string
  nipple?:string
  anode?:string
  plant?:string
  institute?:string
  about?:string
  tour?:string
  research?:string
  microstructure?:string
  greenCoke?:string
  responsibility?:string
  greenStory?:string
  feedback?:string
  disclosure?:string
  careers?:string
  privacy?:string
  procurement?:string
  procurementBranches?:readonly ('raw'|'supplies'|'cooperation')[]
  tenders?:string
  suppliers?:string
  sales?:string
  news?:string
  contact?:string
  search?:string
  sitemap?:string
  categories?:readonly {slug:string; label:string; href:string}[]
}
export type CarbonRecord = {
  id:number
  revision:string
  slug:string
  href:string
  name:string
  summary?:string
  seriesCode?:string
  category?:string
  image?:PortalImage
  technical?:PublicTechnical
  documents?:readonly {id:number;sheet:string;version:string;fixed:boolean}[]
}
export type CarbonFeature = {sheet:PublicTechnicalSheet; samples:PublicTechnical['samples']; href:string}
export type CarbonHomeProps = {
  site:PortalSite
  lang:Locale
  page:PortalPageModel
  links:CarbonLinks
  blocks:readonly PlannedBlock[]
  scene:string
  preview:boolean
  bindings:Readonly<Record<string,BlockBinding>>
  feature?:CarbonFeature
}
