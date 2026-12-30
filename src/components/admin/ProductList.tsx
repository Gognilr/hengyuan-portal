'use client'

import React, { useEffect, useRef } from 'react'
import { DefaultListView, useForm, useFormFields, useListQuery, useLocale } from '@payloadcms/ui'
import { usePathname, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import type { ListViewClientProps } from 'payload'
import { categoryReminders, productList as list, productListQuery, selectedProductSite } from '../../collections/product-list'

function useProductQuery(savedSite?: unknown) {
  const params = useSearchParams()
  const locale = useLocale()
  return productListQuery(params, locale.code, savedSite)
}

export function ProductList(props: ListViewClientProps) {
  const query = useProductQuery()
  const site = selectedProductSite(query)
  const { data } = useListQuery()
  const reminders = categoryReminders(data?.docs ?? [], query)
  return <DefaultListView {...props} newDocumentURL={props.newDocumentURL + '?' + query}
    BeforeListTable={<>
      {props.BeforeListTable}
      {!props.hasCreatePermission && <p role="status">
        {site === null ? '请先筛选一个站点再新建档案。' : '当前范围没有新建档案权限。请联系站点管理员。'}
        <Link href="/admin">返回工作室切换站点</Link>
      </p>}
      {reminders.length === 1 && <p>
        <Link prefetch={false} href={reminders[0].href}>{reminders[0].label}</Link> 尚未填写目录分类，请核对是否需要归类。
      </p>}
      {reminders.length > 1 && <details>
        <summary>本页有 {reminders.length} 条档案未填目录分类，点击核对</summary>
        <ul>{reminders.map(row => <li key={row.id}>
          <Link prefetch={false} href={row.href}>{row.label}</Link>
        </li>)}</ul>
      </details>}
    </>}/>
}

export function ProductListReturn() {
  const path = usePathname()
  const creating = path === list + '/create'
  const savedSite = useFormFields(([fields]) => fields.site?.initialValue)
  const query = useProductQuery(creating ? undefined : savedSite)
  const site = useFormFields(([fields]) => fields.site?.value)
  const previousSite = useRef(site)
  const { dispatchFields, getDataByPath } = useForm()
  // Payload retains the current relationship value when its options change.
  // On a new record, a category from the previous site is no longer valid.
  useEffect(() => {
    const previous = previousSite.current
    previousSite.current = site
    if (creating && previous != null && previous !== site && getDataByPath('category') != null) {
      dispatchFields({ type: 'UPDATE', path: 'category', value: null })
    }
  }, [creating, site, dispatchFields, getDataByPath])
  if (!creating && !/^\/admin\/collections\/products\/\d+$/.test(path)) return null
  return <Link href={list + '?' + query}>返回产品列表</Link>
}
