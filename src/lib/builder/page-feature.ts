import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest, Where } from 'payload'
import { can, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { industryPagePath, readableAliasSlug } from '../site/routes'
import { hasOriginal } from '../trust/records'
import { fail, positive, scoped, type Language, type Obj } from './command-utils'
import { featureIds, isFeatureKind, type FeatureChoices, type FeatureKind, type FeatureOption } from './feature-contract'

const relations = ['relatedProducts', 'relatedDocuments'] as const
type Relation = typeof relations[number]
type FeatureFields = {
  pageRole: 'home' | 'contact' | 'standard' | 'feature'
  featureKind?: FeatureKind | null
} & Partial<Record<Relation, number[]>>

// Check the stored record as well as the patch. Clearing the route, intake or
// special fields in the same request cannot release a managed business page.
function plainPage(page: Obj) {
  return !page.isHome && readableAliasSlug(page.slug) &&
    (page.intakePlacement == null || page.intakePlacement === 'none') &&
    page.issueYear == null && page.issueNumber == null && page.coverMedia == null &&
    (page.tourStops == null || (Array.isArray(page.tourStops) && !page.tourStops.length)) &&
    (!Array.isArray(page.layout) || !page.layout.some(block => block?.blockType === 'embeddedForm'))
}

function ordinaryOrFeature(page: Obj) {
  return (page.pageRole === 'standard' || page.pageRole === 'feature') && plainPage(page) &&
    (page.featureKind == null || (page.pageRole === 'feature' && isFeatureKind(page.featureKind) &&
      page.featureKind !== 'journalIssue'))
}

// Existing typed business paths keep their route and discriminator. Only
// their reference lists are shared with the ordinary feature form.
function fixedFeature(page: Obj) {
  return page.pageRole === 'feature' && !page.isHome &&
    (page.featureKind === 'application' || page.featureKind === 'research') &&
    industryPagePath(page.slug, page)
}

function unlinked(page: Obj) {
  return page.featureKind == null && relations.every(key => {
    const value = page[key]
    return value == null || (Array.isArray(value) && !value.length)
  })
}

/** Only names and record IDs cross the editor boundary. Never send a media
 * reference, approval data, a download link or a populated related record. */
async function optionsFor(req: PayloadRequest, site: Obj, locale: Language, field: Relation, ids?: number[]) {
  const siteId = positive(site.id)
  const products = field === 'relatedProducts'
  const collection = products ? 'products' : 'documents'
  if (!moduleEnabled(site, products ? 'products' : 'downloads') ||
      !scopes(req.user, 'read', collection).some(scope => scope.site === siteId &&
        (!scope.locale || scope.locale === locale))) return null
  if (ids && !ids.length) return []
  const where: Where = { site: { equals: siteId }, ...(ids && { id: { in: ids } }) }
  const query = { ...scoped(req, locale), draft: false, where, sort: 'id', limit: 0, pagination: false }
  const choices: FeatureOption[] = []
  function include(owner: unknown, id: number, title: unknown, code: unknown) {
    if (owner !== siteId || !Number.isSafeInteger(id) || id < 1 || typeof title !== 'string' ||
        !title.trim() || !can(req.user, 'read', siteId, collection, id, locale)) return
    const detail = typeof code === 'string' && code.trim() ? code.trim() : '#' + id
    choices.push({ id, label: title.trim() + ' · ' + detail })
  }
  if (products) {
    const result = await req.payload.find({ ...query, collection: 'products',
      where: { ...where, _status: { equals: 'published' } },
      select: { site: true, name: true, seriesCode: true, _status: true } })
    for (const row of result.docs) {
      if (row._status === 'published') include(row.site, row.id, row.name, row.seriesCode)
    }
  } else {
    const result = await req.payload.find({ ...query, collection: 'documents',
      select: { site: true, title: true, docCode: true, file: true, languageTag: true, originalApproval: true } })
    for (const row of result.docs) {
      if ((row.languageTag === locale || row.languageTag === 'zh-en') &&
          hasOriginal(row.originalApproval) && row.file === row.originalApproval?.mediaId) {
        include(row.site, row.id, row.title, row.docCode)
      }
    }
  }
  const available = new Set(choices.map(option => option.id))
  if (available.size !== choices.length || ids?.some(id => !available.has(id))) return null
  return choices
}

export async function projectFeature(req: PayloadRequest, site: Obj, page: Obj, locale: Language) {
  if (page.site !== positive(site.id)) fail('NOT_FOUND')
  const role = page.pageRole
  if (role !== 'home' && role !== 'contact' && role !== 'standard' && role !== 'feature') fail('FORMAT')
  const fields: FeatureFields = { pageRole: role }
  if (role === 'home' || role === 'contact') return { fields, featureChoices: undefined }
  fields.featureKind = isFeatureKind(page.featureKind) ? page.featureKind : null
  const featureChoices: FeatureChoices = {
    mode: !ordinaryOrFeature(page) && !fixedFeature(page) ? 'managed' :
      locale === 'en' ? 'translation' : fixedFeature(page) ? 'links' : 'edit',
    products: null, documents: null,
  }
  if (featureChoices.mode !== 'managed') {
    const offerNew = locale === 'zh' && can(req.user, 'edit', positive(site.id), 'pages', positive(page.id), locale)
    for (const field of relations) {
      const selected = page[field] ?? []
      if (!featureIds(selected)) continue
      const options = await optionsFor(req, site, locale, field, offerNew ? undefined : selected)
      if (!options) continue
      const available = new Set(options.map(item => item.id))
      if (!selected.every(id => available.has(id))) continue
      featureChoices[field === 'relatedProducts' ? 'products' : 'documents'] = options
      fields[field] = selected
    }
  }
  return { fields, featureChoices }
}

export async function validateFeature(req: PayloadRequest, site: Obj, page: Obj, changes: Obj, locale: Language) {
  const changed = (key: string) => Object.hasOwn(changes, key) && !isDeepStrictEqual(page[key], changes[key])
  const linked = relations.filter(changed)
  if (changed('slug') && industryPagePath(page.slug, page)) {
    fail('INVALID_PLAN','/slug','业务入口的路径需在所属栏目维护。')
  }
  if (!changed('pageRole') && !changed('featureKind') && !linked.length) return
  if (page.site !== positive(site.id)) fail('NOT_FOUND')
  const next = { ...page, ...changes }
  // Preserve the original role-only API for ordinary, unlinked contact pages.
  if (((page.pageRole === 'standard' && next.pageRole === 'contact') ||
      (page.pageRole === 'contact' && next.pageRole === 'standard')) &&
      !linked.length && unlinked(page) && unlinked(next) && plainPage(page) &&
      (next.pageRole === 'contact' || plainPage(next))) return
  if (locale !== 'zh') fail('INVALID_PLAN', '/pageRole', '页面类型和关联由中英文共用，请在中文草稿中修改')
  if (next.featureKind != null && !isFeatureKind(next.featureKind)) fail('FORMAT')
  const linksOnly = fixedFeature(page) && fixedFeature(next) && !changed('featureKind') && !changed('pageRole')
  if (!linksOnly && (!ordinaryOrFeature(page) || !ordinaryOrFeature(next))) {
    fail('INVALID_PLAN', '/pageRole', '仅普通页面和普通路径下的专题可以互转，期刊和业务入口保留原有设置')
  }
  for (const field of linked) {
    const original = page[field] ?? []
    const requested = changes[field]
    if (!featureIds(requested)) fail('FORMAT', '/' + field, '请按记录选择关联项，不能重复选择')
    // Recheck both sides in the save transaction. A revoked grant or withdrawn
    // record must never be mistaken for the user's decision to remove it.
    if (!featureIds(original) ||
        !await optionsFor(req, site, locale, field, [...new Set([...original, ...requested])])) {
      fail('INVALID_PLAN', '/' + field, '关联项无法完整核对，请确认本站模块、访问权限和记录状态。原关联已保留')
    }
  }
}
