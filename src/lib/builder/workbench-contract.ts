import type { SiteRow, Theme } from '../../components/admin/builder/contracts'
import type { DeskQueue } from '../intake/desk-contract'

export const themeNames: Record<Theme, string> = {
  'enterprise-navy': '深海蓝 · 全景',
  'industrial-blue-dark': '石墨黑 · 工业',
  'modern-chemical': '瓷白 · 分栏',
  'editorial-gallery': '米白 · 画册',
}
export function themeLabel(value: unknown): string {
  return typeof value === 'string' && Object.hasOwn(themeNames, value)
    ? themeNames[value as Theme] : '未知主题'
}

export type WorkPosition = {
  pageId: string
  locale: 'zh' | 'en'
  revision: number
  blockKey?: string
  title: string
  draft: boolean
  time: string
}
export type WorkRecord = WorkPosition & { siteId: string; siteName: string }
export const taskKeys = ['posts', 'products', 'images', 'edit', 'inbox'] as const
export type TaskKey = typeof taskKeys[number]
export const deskTitles: Record<DeskQueue, string> = {
  inquiry: '商务咨询', supplier: '供方准入', career: '应聘收件', form: '其他表单收件',
}
export const deskQueues = Object.keys(deskTitles) as DeskQueue[]
export type IntakeView = DeskQueue | 'routes' | 'contacts'
export type IntakeAccess = Partial<Record<IntakeView | 'faqs' | 'definitions', boolean>>
export type WorkbenchQuery = {
  page: number
  size: 3 | 5
  search: string
  enterprise: string
  locale: '' | 'zh' | 'en'
  state: '' | 'staging' | 'active' | 'paused'
  favorite: boolean
  draft: boolean
  sort: 'updated' | 'name' | 'recent'
}
export type WorkbenchSite = SiteRow & {
  management?: import('../../access/site-management').SiteManagementAccess
  /** Platform inventory only. No site grant, draft, or personal editing state. */
  overviewOnly?: boolean
  shortName?: string
  enterpriseId?: string
  enterpriseName?: string
  themeLabel: string
  cover?: string
  thumbnail?: {
    pageId:string; slug:string; locale:'zh'|'en'; path:string; expiresAt:string
    candidateId:string; revisionSet:Record<string,number>
  }
  revision?: number
  studio: boolean
  favorite: boolean
  position?: WorkPosition
  favoriteVersion: number
  pageCount?: number
  productCount?: number
  intake?: IntakeAccess
  discovery?: boolean
  native: {
    site?: boolean
    pages?: boolean
    posts?: boolean
    writePost?: boolean
    procurement?: boolean
    jobs?: boolean
    redirects?: boolean
    irReports?: boolean
    products?: boolean
    productCategories?: boolean
    editProduct?: boolean
    documents?: boolean
    certificates?: boolean
    media?: boolean
    inbox?: boolean
    forms?: boolean
    reports?: boolean
  }
}
export type WorkbenchPage = {
  sites: WorkbenchSite[]
  enterprises: { id: string; name: string }[]
  total: number
  matched: number
  page: number
  pageCount?: number
  productCount?: number
}
