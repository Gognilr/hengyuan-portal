import { validateIndustryPage, claimIssue } from '../site/industry-guards'
import { supportedThemeVersion } from '../design/resolve'
import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, CollectionBeforeDeleteHook, CollectionBeforeChangeHook, PayloadRequest } from 'payload'
import { APIError } from 'payload'
import { isDeepStrictEqual } from 'node:util'
import { can, hasPlatform } from '../../access/policy'
import { isDirectoryAction, isRestoreAction, isWithdrawAction } from '../../access/tenantAccess'
import { addressKey, placementsOf, slotsOf, validImageBlock } from './image-slots'
import { checkSitePath, claimSitePath, guardSiteStatus } from './site-identity'
import { domainWriteAllowed } from './domain-release'
import { simulatedHost } from './domain-store'
import { filingOpeningIssues } from './filing'
import { moduleKeys } from '../site/context'
import { decodeRoutePath, industryPagePath, readableAliasSlug, readablePageSlug, specialPage, validOrdinarySlug, validSlug } from '../site/routes'
import { relId } from '../trust/records'
import {
  assertPagePathAvailable, BuilderStoreError, claimPath, claimRedirect, guardPageRemoval,
  isBuilderTransaction, isPendingPageAlias, pageOwner, recordDelete, recordWrite, versionOfSite,
} from './store'

type Row = Record<string, any>
function refuse(): never { throw new APIError('站点归属、引用或版本不符合当前授权。',403) }
function invalid(): never { throw new APIError('请检查站点标识、页面路径及模块设置。',422) }

async function routeWrite(req: PayloadRequest, operation: Promise<void>) {
  try {
    await operation
  } catch (error) {
    if (error instanceof BuilderStoreError && error.code === 'PATH_TAKEN' && !await isBuilderTransaction(req)) {
      throw new APIError('该路径已被占用，或有跳转规则无法到达本站公开页面。请核对路径和跳转目标。',409)
    }
    throw error
  }
}

async function checkRefs(req: PayloadRequest, siteId: number | undefined, input: Row) {
  const groups = new Map<string, Set<number>>()
  function add(collection: string, value: unknown) {
    if (value == null) return
    const id = relId(value)
    if (!Number.isSafeInteger(Number(id)) || Number(id) < 1) refuse()
    if (!groups.has(collection)) groups.set(collection,new Set())
    groups.get(collection)!.add(Number(id))
  }
  add('media',input.logo)
  add('media',input.seo?.ogImage)
  for (const id of input.relatedProducts ?? []) add('products',id)
  for (const id of input.relatedDocuments ?? []) add('documents',id)
  for (const nav of input.navigation ?? []) {
    for (const item of [nav,...(nav.children ?? [])]) {
      if (item.targetKind === 'page' && !item.pageId) refuse()
      add('pages',item.pageId)
    }
  }
  function scan(obj: unknown) {
    if (!obj || typeof obj !== 'object') return
    if (Array.isArray(obj)) { obj.forEach(scan); return }
    for (const [key,value] of Object.entries(obj)) {
      if (['media','mobileMedia','image'].includes(key)) add('media',value)
      else if (['pageId','targetPageId'].includes(key)) add('pages',value)
      else if (key === 'form') add('custom-forms',value)
      else if (key !== 'body') scan(value)
    }
  }
  scan(input.layout)
  for (const [name,ids] of groups) {
    const collection = name as 'media' | 'products' | 'documents' | 'pages' | 'custom-forms'
    const found = await req.payload.find({ req, user: req.user, collection,
      overrideAccess: false, draft: collection === 'pages' || collection === 'products',
      where: { id: { in: [...ids] } }, depth: 0, pagination: false, limit: 0 })
    if (found.docs.length !== ids.size) refuse()
    for (const item of found.docs as Row[]) {
      if (!ids.has(item.id)) refuse()
      if (collection === 'media') {
        if ((input.designVersion==='v1' || input.pageRole) && !['photo','brand'].includes(item.category)) refuse()
        if (item.purpose !== 'editorial' || item.visibility !== 'public' ||
            !['image/png','image/jpeg','image/webp'].includes(item.mimeType)) refuse()
        if (item.site == null) continue
      }
      if (!siteId || Number(relId(item.site)) !== siteId) refuse()
    }
  }
}

export const guardSite: CollectionBeforeChangeHook = async ({ req, data, originalDoc, operation }) => {
  const site = { ...originalDoc, ...data }
  const fixture = req.payloadAPI === 'local' && process.env.NODE_ENV !== 'production' &&
    (process.env.PORTAL_PROFILE === 'demo' || process.env.NODE_ENV === 'test')
  // Old records keep their exact serialized version. Only isolated test/demo
  // fixtures may explicitly seed a legacy site through the Local API.
  if (operation === 'create' && site.designVersion !== 'v1' && !fixture) refuse()
  if (operation === 'create' && site.domain && !(fixture && (!req.user || simulatedHost(site.domain)))) refuse()
  if (operation === 'update' && (site.designVersion ?? 'legacy') !== (originalDoc?.designVersion ?? 'legacy')) refuse()
  if (operation === 'update') {
    // Payload's originalDoc can itself be a pending version. Compare to the
    // persisted row too, so publishing an old draft cannot change the host.
    const liveDomain = await guardSiteStatus(req, originalDoc.id, site._status === 'published')
    if (((site.domain || null) !== (originalDoc.domain || null) || (site.domain || null) !== (liveDomain || null)) &&
        !(fixture && !req.user) && !domainWriteAllowed(req,site,liveDomain)) refuse()
    if (site.slug !== originalDoc.slug) await checkSitePath(req, site.slug, originalDoc.id)
  }
  if (site.designVersion === 'v1') {
    if (!await isBuilderTransaction(req)) refuse()
    if (!validSlug(site.slug) || !supportedThemeVersion(site.themeVersion) || site.primaryLocale !== 'zh' ||
        moduleKeys.some(k => typeof site.enabledModules?.[k] !== 'boolean')) invalid()
    if (operation === 'create') {
      if (!hasPlatform(req.user, 'site.create') || site.siteStatus !== 'staging' || site._status === 'published') refuse()
      await checkSitePath(req, site.slug)
      data.listed = false
      data.directoryGroup = null
    }
    if (site.colorMode === 'custom' && ![site.brandPrimary,site.brandAccent].every(
      s => typeof s === 'string' && /^#[a-f0-9]{6}$/i.test(s))) invalid()
    if (operation === 'update' && site._status === 'published' && site.domain !== originalDoc?.domain) {
      const [issue] = await filingOpeningIssues(req,site)
      if (issue) throw new APIError(issue.message,422)
    }
  } else if (site.designVersion != null && site.designVersion !== 'legacy') invalid()
  if (site.directoryGroup && !validSlug(site.directoryGroup)) invalid()
  // Directory commands compare every non-directory field before committing.
  // Re-reading unchanged page relations would require unrelated content grants.
  if (!isDirectoryAction(req)) {
    let references = site.designVersion === 'v1' ? site : data
    // A site-only appearance release/restore cannot edit the navigation or
    // enumerate its page targets. Keep the existing navigation byte-for-byte.
    if (site.designVersion === 'v1' && operation === 'update' &&
        !can(req.user, 'configure', originalDoc?.id, 'sites') &&
        !can(req.user, 'read', originalDoc?.id, 'pages')) {
      if (!isDeepStrictEqual(originalDoc?.navigation, site.navigation)) refuse()
      references = { ...site, navigation: undefined }
    }
    // An explicit V1 selection supersedes the old upload. It must remain
    // possible to replace an expired image with the site's own name.
    if (site.designVersion === 'v1' && site.brandIdentity && operation === 'update' &&
        relId(originalDoc?.logo) === relId(site.logo)) references = { ...references, logo: undefined }
    await checkRefs(req, originalDoc?.id, references)
  }
  return data
}

export const guardPage: CollectionBeforeChangeHook = async ({ req, data, originalDoc, operation }) => {
  const page = { ...originalDoc, ...data }
  const siteId = Number(relId(page.site))
  if (!siteId || (operation === 'update' && Number(relId(originalDoc?.site)) !== siteId)) refuse()
  const v = await versionOfSite(req,siteId)
  const home = Boolean(page.isHome)
  const changed = operation === 'create' || page.slug !== originalDoc?.slug || home !== Boolean(originalDoc?.isHome)
  if (v === 'v1') {
    if (!await isBuilderTransaction(req)) refuse()
    if (!page.pageRole || (page.pageRole === 'home') !== home ||
        !readablePageSlug(page.slug,home) ||
        (page.intakePlacement === 'contact' && page.pageRole !== 'contact')) invalid()
  } else if (v !== 'legacy') refuse()
  const business = v === 'legacy' ? industryPagePath(page.slug,page) : !!specialPage(page)
  if (v === 'v1' && operation === 'update' && (specialPage(originalDoc) || specialPage(page)) &&
      (changed || specialPage(page) !== specialPage(originalDoc))) invalid()
  if (changed && (home ? page.slug !== 'home' : !business && !validOrdinarySlug(page.slug))) invalid()
  if (operation === 'update' && !changed && v === 'legacy' && !business &&
      industryPagePath(originalDoc.slug,originalDoc)) invalid()
  if (operation === 'update' && changed && home !== Boolean(originalDoc.isHome || originalDoc.slug === 'home')) invalid()
  if (changed || (page._status === 'published' && originalDoc?._status === 'draft')) {
    await routeWrite(req,assertPagePathAvailable(req,siteId,originalDoc?.id ?? null,
      home ? 'home' : page.slug,page._status === 'published',business ? page : undefined))
  }
  // Withdrawal re-reads the complete live document before and after writing.
  // An expired original or photo must never make its host impossible to retire.
  if (v === 'v1' && isWithdrawAction(req) && specialPage(page) && !changed && page._status === 'draft') return data
  await validateIndustryPage(req,page,originalDoc)
  const references = v === 'v1' ? { ...page } : data
  if (v === 'v1' && operation === 'update' && page._status === 'draft') {
    // Only the exact existing address may retain a withdrawn reference. A
    // server-resolved history restore is also draft-only. New references and
    // every release still traverse the normal relationship guard below.
    if (Array.isArray(page.layout)) references.layout = page.layout.map((block: Row) => {
      if (!slotsOf(block).length) return block
      if (!validImageBlock(block)) refuse()
      const old = originalDoc?.layout?.find((b: Row) => b.blockKey === block.blockKey && b.blockType === block.blockType)
      const prior = new Map((old ? placementsOf(old) : []).map(row => [addressKey(row),row.media]))
      const copy = { ...block }
      for (const key of ['media','mobileMedia']) {
        if (isRestoreAction(req) || old?.[key] === block[key]) delete copy[key]
      }
      if (Array.isArray(block.imageSlots)) copy.imageSlots = placementsOf(block).filter(row =>
        !isRestoreAction(req) && row.media && prior.get(addressKey(row)) !== row.media)
      return copy
    })
    // A text editor need not be able to enumerate unrelated product or document
    // collections. New references, changes and publication still recheck them.
    for (const field of ['relatedProducts', 'relatedDocuments'] as const) {
      if (isDeepStrictEqual(page[field], originalDoc?.[field])) delete references[field]
    }
  }
  await checkRefs(req,siteId,references)
  return data
}

export const indexSite: CollectionAfterChangeHook = async ({ req, doc, operation, previousDoc }) => {
  if (validSlug(doc.slug) && (operation === 'create' || doc.slug !== previousDoc?.slug || doc._status === 'published')) {
    await claimSitePath(req, doc.id, doc.slug)
  }
  await recordWrite(req,'site',doc.id,operation === 'create',doc.designVersion === 'v1')
  return doc
}
export const indexPage: CollectionAfterChangeHook = async ({ req, doc, operation, data, previousDoc }) => {
  const page = { ...previousDoc, ...data, ...doc }
  const site = Number(relId(page.site))
  const version = await versionOfSite(req,site)
  if (operation === 'create' || (page._status === 'published' && (version === 'v1' || previousDoc?._status === 'draft')) ||
      page.slug !== previousDoc?.slug || Boolean(page.isHome) !== Boolean(previousDoc?.isHome)) {
    if (page.slug || page.isHome) await routeWrite(req,claimPath(req,site,doc.id,page.isHome ? 'home' : page.slug))
  }
  if (page.featureKind === 'journalIssue' || previousDoc?.featureKind === 'journalIssue') {
    await claimIssue(req,site,doc.id,page)
  }
  await recordWrite(req,'page',doc.id,operation === 'create',version === 'v1')
  return doc
}

// The V1 command contract supports unpublishing, not destructive removal.
// Native deletion cannot bypass request, revision and audit checks.
export const guardRemoval = (kind: 'site' | 'page'): CollectionBeforeDeleteHook => async ({req,id}) => {
  const siteId = kind === 'site' ? id : await pageOwner(req,id)
  if (await versionOfSite(req,siteId) !== 'legacy') refuse()
  if (kind === 'page') await routeWrite(req,guardPageRemoval(req,siteId,id))
}

export const removeIndex = (kind: 'site' | 'page'): CollectionAfterDeleteHook => async ({ req, doc, id }) => {
  await recordDelete(req,kind,id)
  return doc
}

export const indexRedirect: CollectionAfterChangeHook = async ({req,doc,previousDoc}) => {
  const siteId = Number(relId(doc.site))
  if (!siteId || (previousDoc?.site != null && Number(relId(previousDoc.site)) !== siteId)) refuse()
  const previousFrom = previousDoc?.active ? previousDoc.from : undefined
  if (!doc.active) {
    await routeWrite(req,claimRedirect(req,siteId,doc.id,undefined,previousFrom))
    return doc
  }
  if (previousDoc?.active && previousDoc.from === doc.from && previousDoc.to === doc.to) return doc
  if (typeof doc.from !== 'string' || !doc.from.startsWith('/') ||
      typeof doc.to !== 'string' || !decodeRoutePath(doc.to)) invalid()
  const retained = previousFrom === doc.from ||
    (!previousDoc?.id && await isPendingPageAlias(req,siteId,doc.from,doc.to))
  if (!(retained ? readableAliasSlug(doc.from.slice(1)) : validOrdinarySlug(doc.from.slice(1)))) invalid()
  await routeWrite(req,claimRedirect(req,siteId,doc.id,{from:doc.from,to:doc.to},previousFrom))
  return doc
}
export const removeRedirect: CollectionAfterDeleteHook = async ({req,doc,id}) => {
  await routeWrite(req,claimRedirect(req,Number(relId(doc.site)),id,undefined,doc.active ? doc.from : undefined))
  return doc
}
