'use client'

import { createContext, useContext } from 'react'
import type { DeskQueue } from '../../../lib/intake/desk-contract'
import type { SiteAction } from './workbench-view'

export type BusinessView = {
  active: string
  productId?: string
  actions: ReadonlyMap<string, SiteAction>
  open: (key: string, productId?: string) => void
  onEditingChange: (editing: boolean) => void
  pending?: Partial<Record<DeskQueue, number>>
  refreshPending: () => void
}

export const BusinessNavigation = createContext<BusinessView | null>(null)
export const useBusinessNavigation = () => useContext(BusinessNavigation)

const sections = [
  ['页面与导航', 'navigation', 'translation'],
  ['审核与发布', 'releases', 'releaseRules', 'releaseAudit', 'publish', 'history'],
  ['产品与服务', 'products', 'productCategories', 'delivery', 'technical', 'supply', 'prices'],
  ['新闻与公告', 'news', 'writeNews', 'translations', 'newsDisplay', 'newsTasks'],
  ['图片与视频', 'images', 'footage'],
  ['资料与资质', 'documents', 'qualifications'],
  ['询盘与收件', 'inquiry', 'supplier', 'career', 'form', 'complaint', 'report', 'contacts', 'routes'],
  ['招聘岗位', 'jobs'],
]

export function businessTitle(active: string) {
  return sections.find(group => group.includes(active))?.[0]
}
