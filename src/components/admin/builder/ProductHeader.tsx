'use client'

import React, { useEffect } from 'react'
import { PageHeader } from '../ui/PageHeader'
import { useBusinessNavigation } from './BusinessNavigation'
import styles from './product-header.module.css'

const sections = [
  ['products', '产品档案'],
  ['productCategories', '分类与筛选'],
  ['delivery', '物质与交付形态'],
  ['technical', '技术指标与样品'],
  ['supply', '供应状态核准'],
  ['prices', '挂牌参考价'],
] as const

export function ProductHeader({ actions }: { actions?: React.ReactNode }) {
  const navigation = useBusinessNavigation()
  return <PageHeader title="产品与服务" actions={actions}>
    {navigation && <nav className={styles.tabs} aria-label="产品与服务">
      {sections.map(([key, title]) => navigation.actions.has(key) && <button key={key} type="button"
        aria-current={navigation.active === key ? 'page' : undefined}
        onClick={() => { if (navigation.active !== key) navigation.open(key) }}>{title}</button>)}
    </nav>}
  </PageHeader>
}

export function useProductEditing(active: boolean) {
  const setEditing = useBusinessNavigation()?.onEditingChange
  useEffect(() => {
    setEditing?.(active)
    return () => setEditing?.(false)
  }, [active, setEditing])
}
