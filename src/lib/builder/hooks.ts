import { validateIndustryPage, claimIssue } from '../site/industry-guards'
import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, CollectionBeforeDeleteHook, CollectionBeforeChangeHook, PayloadRequest } from 'payload'
import { APIError } from 'payload'
import { isDeepStrictEqual } from 'node:util'
import { can, hasPlatform } from '../../access/policy'
import { isDirectoryAction } from '../../access/tenantAccess'
import { moduleKeys } from '../site/context'
import { isDedicated, validPageSlug, validSlug } from '../site/routes'
import { relId } from '../trust/records'
import { claimPath, claimRedirect, isBuilderTransaction, pageOwner, recordDelete, recordWrite, versionOfSite } from './store'

type Row = Record<string, any>
function refuse(): never { throw new APIError('站点归属、引用或版本不符合当前授权。',403) }
function invalid(): never { throw new APIError('请检查站点标识、页面路径及模块设置。',422) }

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
  // Old records keep their exact serialized version. Only isolated test/demo
  // fixtures may explicitly seed a legacy site through the Local API.
  if (operation === 'create' && site.designVersion !== 'v1' &&
      !(req.payloadAPI === 'local' && process.env.NODE_ENV !== 'production' &&
        (process.env.PORTAL_PROFILE === 'demo' || process.env.NODE_ENV === 'test'))) refuse()
  if (operation === 'update' && (site.designVersion ?? 'legacy') !== (originalDoc?.designVersion ?? 'legacy')) refuse()
  if (site.designVersion === 'v1') {
    if (!await isBuilderTransaction(req)) refuse()
    if (!validSlug(site.slug) || site.themeVersion !== 1 || site.primaryLocale !== 'zh' ||
        moduleKeys.some(k => typeof site.enabledModules?.[k] !== 'boolean')) invalid()
    if (operation === 'create') {
      if (!hasPlatform(req.user, 'site.create') || site.siteStatus !== 'staging' || site._status === 'published') refuse()
      data.listed = false
      data.directoryGroup = null
    }
    if (site.colorMode === 'custom' && ![site.brandPrimary,site.brandAccent].every(
      s => typeof s === 'string' && /^#[a-f0-9]{6}$/i.test(s))) invalid()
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
    await checkRefs(req, originalDoc?.id, references)
  }
  return data
}

export const guardPage: CollectionBeforeChangeHook = async ({ req, data, originalDoc, operation }) => {
  const page = { ...originalDoc, ...data }
  const siteId = Number(relId(page.site))
  if (!siteId || (operation === 'update' && Number(relId(originalDoc?.site)) !== siteId)) refuse()
  const v = await versionOfSite(req,siteId)
  if (v === 'v1') {
    if (!await isBuilderTransaction(req)) refuse()
    if (!page.pageRole || (page.pageRole === 'home') !== Boolean(page.isHome) ||
        !validPageSlug(page.slug, Boolean(page.isHome)) ||
        (page.intakePlacement === 'contact' && page.pageRole !== 'contact')) invalid()
  } else if (v !== 'legacy') refuse()
  await validateIndustryPage(req,page,originalDoc)
  await checkRefs(req,siteId,v==='v1'?page:data)
  return data
}

export const indexSite: CollectionAfterChangeHook = async ({ req, doc, operation }) => {
  await recordWrite(req,'site',doc.id,operation === 'create',doc.designVersion === 'v1')
  return doc
}
export const indexPage: CollectionAfterChangeHook = async ({ req, doc, operation, data, previousDoc }) => {
  const page = { ...previousDoc, ...data, ...doc }
  const site = Number(relId(page.site))
  const version = await versionOfSite(req,site)
  if (version === 'v1' || operation === 'create' ||
      page.slug !== previousDoc?.slug || Boolean(page.isHome) !== Boolean(previousDoc?.isHome)) {
    if (page.slug || page.isHome) await claimPath(req,site,doc.id,page.isHome ? 'home' : page.slug)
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
}

export const removeIndex = (kind: 'site' | 'page'): CollectionAfterDeleteHook => async ({ req, doc, id }) => {
  await recordDelete(req,kind,id)
  return doc
}

export const indexRedirect: CollectionAfterChangeHook = async ({req,doc,previousDoc}) => {
  const siteId = Number(relId(doc.site))
  if (!siteId || (previousDoc?.site != null && Number(relId(previousDoc.site)) !== siteId)) refuse()
  if (!doc.active) {
    await claimRedirect(req,siteId,doc.id)
    return doc
  }
  if (previousDoc?.active && previousDoc.from === doc.from && previousDoc.to === doc.to) return doc
  // Older external redirects remain readable but new rules stay on this site.
  if (typeof doc.from !== 'string' || !doc.from.startsWith('/') || !validPageSlug(doc.from.slice(1),false) ||
      typeof doc.to !== 'string' || !doc.to.startsWith('/')) invalid()
  const target = doc.to.slice(1)
  if (target && !validPageSlug(target,false) &&
      !(isDedicated(target) && target.split('/').every(validSlug))) invalid()
  await claimRedirect(req,siteId,doc.id,{from:doc.from,to:doc.to})
  return doc
}
export const removeRedirect: CollectionAfterDeleteHook = async ({req,doc,id}) => {
  await claimRedirect(req,Number(relId(doc.site)),id)
  return doc
}
