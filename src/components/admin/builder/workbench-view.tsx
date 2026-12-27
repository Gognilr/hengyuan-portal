import type { WorkbenchPage, WorkbenchQuery, WorkbenchSite } from '../../../lib/builder/workbench-contract'

export type { WorkbenchPage, WorkbenchQuery, WorkbenchSite }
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
  manage?: (addEnterprise?: boolean) => void
  platform?: () => void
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
