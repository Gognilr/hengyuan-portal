// Only the server resolves destinations. A localized editor never chooses the
// row position or a destination by its label.
export const destinationKeys = {
  page:'pageId', module:'moduleKey', site:'targetSiteId', external:'linkId', anchor:'anchorKey',
} as const
export type NavigationRow = {
  id?:string
  label:string
  labelEn?:string
  badge?:string
  badgeEn?:string
  description?:string
  descriptionEn?:string
  targetKind:keyof typeof destinationKeys
  pageId?:number
  moduleKey?:string
  targetSiteId?:number
  linkId?:string
  anchorKey?:string
  hidden?:boolean
  href:string
  children?:NavigationRow[]
}
export type NavigationChoice = Pick<NavigationRow,
  'targetKind'|'pageId'|'moduleKey'|'targetSiteId'|'linkId'|'anchorKey'|'href'> & {
    title:string; titleEn?:string; published:boolean
  }

export function destinationKey(row: Pick<NavigationChoice,'targetKind'> & Partial<NavigationChoice>) {
  return row.targetKind + '/' + row[destinationKeys[row.targetKind]]
}

export const navigationModules = {
  products:'/products', prices:'/products#pricing', news:'/news?tab=news', procurement:'/news?tab=procurement',
  careers:'/careers', downloads:'/downloads', certificates:'/certificates', suppliers:'/suppliers',
  selfService:'/support', investorRelations:'/ir',
} as const
