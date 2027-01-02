import type { WorkbenchPage, WorkbenchQuery, WorkbenchSite } from '../../../lib/builder/workbench-contract'

export type { WorkbenchPage, WorkbenchQuery, WorkbenchSite }

export function siteIdentity(site: WorkbenchSite) {
  return site.name + (site.slug ? ' · /sites/' + site.slug : ' · 网站 ' + site.id)
}

export function taskSiteName(site: WorkbenchSite, sites: WorkbenchSite[]) {
  const label = site.shortName?.trim() || site.name
  return sites.some(other => other.id !== site.id && (other.shortName?.trim() || other.name) === label)
    ? siteIdentity(site) : label
}

export type SiteAction = {
  key: string
  label: string
  run: () => void
}
export type WorkbenchView = {
  account: string
  roleLabel: string
  query: WorkbenchQuery
  data: WorkbenchPage
  loading: boolean
  error?: string
  retry: () => void
  update: (change: Partial<WorkbenchQuery>) => void
  reset: () => void
  home: () => void
  center: () => void
  cards: () => void
  manage?: (site: WorkbenchSite, step?: number) => void
  content: (site: WorkbenchSite) => SiteAction | undefined
  platform?: () => void
  people?: () => void
  peopleActive?: boolean
  editions?: () => void
  resume?: (site: WorkbenchSite) => SiteAction | undefined
  create?: () => void
  resumeCreation: boolean
  example?: () => void
  profile: () => void
  directory?: () => void
  toggleFavorite: (site: WorkbenchSite) => void
  favoriteBusy: boolean
  primary: (site: WorkbenchSite) => SiteAction | undefined
  preview: (site: WorkbenchSite) => SiteAction | undefined
  publication: (site: WorkbenchSite) => SiteAction | undefined
  more: (site: WorkbenchSite) => void
  shortcuts: (site: WorkbenchSite) => SiteAction[]
  inbox: (site: WorkbenchSite) => SiteAction | undefined
  records?: () => void
  taskSiteId?: string
  openTasks?: (site: WorkbenchSite, focusId?: string) => void
  receipts?: React.ReactNode
  panels?: Partial<Record<'W03' | 'W05' | 'W06' | 'W07', React.ReactNode>>
}
