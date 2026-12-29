'use client'

import { useEffect, useRef, useState } from 'react'
import type { CatalogueDisplay } from '../../../lib/builder/page-catalogue'
import { catalogueKind, catalogueView, selectCatalogue } from '../../../lib/site/catalogue-contract'
import { isPublicPath } from '../../site/links'
import type { BuilderAccess, EditableBlock, PageSnapshot, SiteContext } from './contracts'
import { same } from './merge'
import { accessLost, api, isObject, isRevision } from './transport'

export type { CatalogueDisplay }

export type CatalogueRule = Pick<EditableBlock,'catalogView'|'variant'|'limit'>

function displayRule({catalogView,variant,limit}:EditableBlock): CatalogueRule {
  return {catalogView,variant,limit}
}

function validCover(value: unknown) {
  if (value === undefined) return true
  const focal = (n:unknown) => n == null || typeof n === 'number' && n >= 0 && n <= 1
  return isObject(value) && isPublicPath(value.src) && /^\/api\/media\/file\/[^/\\?#]+$/.test(value.src) &&
    typeof value.alt === 'string' && !!value.alt.trim() && focal(value.focalX) && focal(value.focalY) &&
    (value.phone === undefined || isObject(value.phone) && value.phone.src === undefined &&
      focal(value.phone.focalX) && focal(value.phone.focalY))
}

function validDisplay(value:unknown, siteId:string, pageId:string, locale:string): value is CatalogueDisplay {
  if (!isObject(value) || value.siteId !== siteId || value.pageId !== pageId || value.locale !== locale ||
      typeof value.publicDirectory !== 'boolean' || typeof value.editProducts !== 'boolean' ||
      typeof value.categoryAccess !== 'boolean' || !Array.isArray(value.categories) || !Array.isArray(value.rows) ||
      !value.categoryAccess && value.categories.length) return false
  const categories = new Set<number>()
  for (const row of value.categories) {
    if (!isObject(row) || !isRevision(row.id) || categories.has(row.id) || typeof row.name !== 'string' ||
        row.parentId !== null && !isRevision(row.parentId) || row.sortOrder != null && !Number.isFinite(row.sortOrder)) return false
    categories.add(row.id)
  }
  const ids = new Set<number>()
  for (const row of value.rows) {
    if (!isObject(row) || !isRevision(row.id) || ids.has(row.id) || !catalogueKind(row.entryKind) ||
        typeof row.name !== 'string' || !row.name.trim() || typeof row.summary !== 'string' || typeof row.code !== 'string' ||
        typeof row.featured !== 'boolean' || typeof row.updatedAt !== 'string' || !validCover(row.image) ||
        row.category !== null && (!isRevision(row.category) || !categories.has(row.category)) ||
        row.documentCount !== undefined && row.documentCount !== 0 && !isRevision(row.documentCount) ||
        row.fact !== undefined && (!isObject(row.fact) || typeof row.fact.label !== 'string' ||
          !Array.isArray(row.fact.columns) || row.fact.columns.length > 2 || !row.fact.columns.every(cell =>
            isObject(cell) && typeof cell.code === 'string' && (cell.value === null || typeof cell.value === 'string'))) ||
        !Array.isArray(row.applications) || !row.applications.every(item => isObject(item) &&
          (item.id == null || typeof item.id === 'string') && typeof item.label === 'string') ||
        !Array.isArray(row.references) || !row.references.every(title => typeof title === 'string')) return false
    ids.add(row.id)
  }
  return true
}

export function useCatalogueSource({request,session,site}:BuilderAccess & {site:Pick<SiteContext,'name'>}, page:PageSnapshot, enabled:boolean) {
  const {siteId,id,locale} = page
  const [generation,refresh] = useState(0)
  const [data,setData] = useState<CatalogueDisplay | null>()
  // The inspector remounts when moving between the sidebar and the drawer.
  // Keep unapplied edits in this editor only, outside the page draft queue.
  const pending = useRef<{blockKey:string; original:CatalogueRule; draft:CatalogueRule} | undefined>(undefined)
  const active = enabled && page.canReadCatalogue === true
  const lost = session.onAccessLost
  useEffect(() => {
    pending.current = undefined
    setData(undefined)
    if (!active) return
    const controller = new AbortController()
    const {signal} = controller
    const path = api + '/sites/' + siteId + '/pages/' + id + '/catalogue/' + locale
    void request({method:'GET',path},signal).then(reply => {
      if (signal.aborted) return
      if (accessLost(reply.status)) { lost(); return }
      setData(reply.status === 200 && validDisplay(reply.body,siteId,id,locale) ? reply.body : null)
    }).catch(() => { if (!signal.aborted) setData(null) })
    return () => controller.abort()
  },[active,siteId,id,locale,request,lost,generation])
  if (!active) return
  return {
    data, siteName:site.name, reload:() => refresh(n => n + 1),
    resume(block:EditableBlock) {
      const saved = pending.current
      const original = displayRule(block)
      if (saved?.blockKey === block.blockKey && same(saved.original,original)) return saved.draft
      pending.current = undefined
      return original
    },
    remember(block:EditableBlock, draft:CatalogueRule) {
      pending.current = {blockKey:block.blockKey,original:displayRule(block),draft}
    },
    discard() { pending.current = undefined },
  }
}

export function catalogueRows(data:CatalogueDisplay, block:EditableBlock) {
  const view = catalogueView(block.catalogView)
  if (block.blockType !== 'contentList' || block.source !== 'products' || !view ||
      (view.categoryId || view.order === 'category') && !data.categoryAccess) return []
  return selectCatalogue(data.rows,data.categories,view,data.locale).slice(0,block.limit ?? 3)
}
