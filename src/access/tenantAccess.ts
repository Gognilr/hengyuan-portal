import type { Access, AccessResult, FieldAccess, Where } from 'payload'

import { liveSite, moduleEnabled, type Module } from './publicSite'
export interface TenantUser {
  id: string | number
  role?: 'super_admin' | 'site_admin' | 'site_editor' | 'business' | 'hr' | 'compliance' | 'procurement'
  sites?: Array<string | number | { id: string | number }>
}

export function isSuperAdmin(user: unknown): boolean {
  return (user as TenantUser | null)?.role === 'super_admin'
}

export function getUserSiteIds(user: unknown): Array<string | number> {
  const u = user as TenantUser | null
  if (!u || !Array.isArray(u.sites)) return []
  return u.sites
    .map((item) => (typeof item === 'object' && item !== null ? item.id : item))
    .filter((id): id is string | number => id !== undefined && id !== null)
}

/**
 * 公开内容读取权限：
 * - 平台超管：全部可见（含草稿）
 * - 子公司管理员/编辑：仅可见绑定公司的记录
 * - 未登录访客：仅可见已发布记录（对带草稿功能的集合）或全部公开记录
 */
const modules: Record<string, Module | undefined> = {
  products: 'products',
  'product-categories': 'products',
  prices: 'prices',
  documents: 'downloads',
  certificates: 'certificates',
  jobs: 'careers',
  faqs: 'selfService',
  'custom-forms': 'customForms',
  'ir-reports': 'investorRelations',
}

export function tenantScopedRead(options?: {
  hasDrafts?: boolean
  isSiteCollection?: boolean
  collection?: string
  publicFilter?: Where | (() => Where)
}): Access {
  return async ({ req }): Promise<AccessResult> => {
    const user = req.user
    if (isSuperAdmin(user)) return true
    if (user && ['site_admin', 'site_editor'].includes(String(user.role))) {
      const ids = getUserSiteIds(user)
      return ids.length ? { [options?.isSiteCollection ? 'id' : 'site']: { in: ids } } : false
    }
    const own = user ? getUserSiteIds(user) : null
    if (options?.isSiteCollection) return own ? { and: [liveSite, { id: { in: own } }] } : liveSite
    // Keep the scope independent of the public collection API or nested request context.
    const sites = await req.payload.find({
      collection: 'sites',
      req,
      depth: 0,
      overrideAccess: true,
      where: liveSite,
      pagination: false,
      limit: 0,
      select: { enabledModules: true, designVersion: true },
    })
    const slug = options?.collection || ''
    const ids = (key?: Module) =>
      sites.docs
        .filter(
          (s) =>
            (!own || own.some((id) => String(id) === String(s.id))) &&
            (req.context.publicSiteScope == null ||
              String(s.id) === String(req.context.publicSiteScope)) &&
            moduleEnabled(s, key),
        )
        .map((s) => s.id)
    const eligible = ids(modules[slug])
    if (!eligible.length) return { id: { exists: false } }
    const clauses: Where[] = [{ site: { in: eligible } }]
    if (options?.hasDrafts) clauses.push({ _status: { equals: 'published' } })
    if (options?.publicFilter)
      clauses.push(
        typeof options.publicFilter === 'function' ? options.publicFilter() : options.publicFilter,
      )
    if (slug === 'pages') {
      // Procurement landing pages are ordinary page documents, not a dedicated route.
      const allowed = ids('procurement')
      const or: Where[] = [{ and: [
        { slug: { not_equals: 'procurement' } },
        { slug: { not_like: 'procurement/%' } },
      ] }]
      if (allowed.length) or.push({ site: { in: allowed } })
      clauses.push({ or })
    }
    if (slug === 'posts') {
      const news = ids('news'),
        procurement = ids('procurement')
      const or: Where[] = []
      if (news.length)
        or.push({
          and: [{ site: { in: news } }, { category: { in: ['company_news', 'industry_news'] } }],
        })
      if (procurement.length)
        or.push({
          and: [{ site: { in: procurement } }, { category: { in: ['procurement', 'disclosure'] } }],
        })
      if (!or.length) return { id: { exists: false } }
      clauses.push({ or })
    }
    return { and: clauses }
  }
}

/**
 * 多租户写入（创建/更新）权限：
 * - 平台超管：允许全部
 * - 子公司管理员/编辑：仅允许操作绑定公司下的内容
 */
export function tenantScopedWrite(options?: {
  allowEditor?: boolean
  isSiteCollection?: boolean
}): Access {
  const allowEditor = options?.allowEditor ?? true
  const isSiteCollection = options?.isSiteCollection ?? false

  return ({ req: { user } }): AccessResult => {
    if (!user) return false
    if (isSuperAdmin(user)) return true

    const role = (user as TenantUser).role
    if (role !== 'site_admin' && !(allowEditor && role === 'site_editor')) {
      return false
    }

    const siteIds = getUserSiteIds(user)
    if (siteIds.length === 0) return false

    if (isSiteCollection) {
      return {
        id: {
          in: siteIds,
        },
      }
    }

    return {
      site: {
        in: siteIds,
      },
    }
  }
}

/**
 * 仅允许登录的管理员/编辑创建（创建时配合 beforeValidate 校验所属站点）
 */
export function tenantScopedCreate(options?: { allowEditor?: boolean }): Access {
  const allowEditor = options?.allowEditor ?? true
  return ({ req: { user } }) => {
    if (!user) return false
    if (isSuperAdmin(user)) return true
    const role = (user as TenantUser).role
    const siteIds = getUserSiteIds(user)
    if (siteIds.length === 0) return false
    return role === 'site_admin' || (allowEditor && role === 'site_editor')
  }
}

/**
 * 仅平台超管可访问
 */
export const superAdminOnly: Access = ({ req: { user } }) => isSuperAdmin(user)

/**
 * 字段级仅超管可改
 */
export const superAdminFieldAccess: FieldAccess = ({ req: { user } }) => isSuperAdmin(user)

/**
 * 仅限登录用户（超管看全部，子公司看自己站点）
 */
export function tenantVersionRead(isSite = false): Access {
  return ({ req: { user } }): AccessResult => {
    if (isSuperAdmin(user)) return true
    if (!user || !['site_admin', 'site_editor'].includes(String(user.role))) return false
    const ids = getUserSiteIds(user)
    return ids.length ? { [isSite ? 'parent' : 'version.site']: { in: ids } } : false
  }
}
export type Inbox = 'inquiries' | 'suppliers' | 'form-submissions'
export function inboxAccess(kind: Inbox): Access {
  return ({ req: { user } }): AccessResult => {
    if (isSuperAdmin(user)) return true
    const ids = getUserSiteIds(user)
    if (!ids.length) return false
    const role = (user as TenantUser).role
    const scope: Where = { site: { in: ids } }
    if (role === 'site_admin') return scope
    if (kind === 'suppliers') return role === 'procurement' ? scope : false
    if (kind === 'form-submissions') return role === 'business' ? scope : false
    const category =
      role === 'hr'
        ? 'career'
        : role === 'compliance'
          ? 'complaint'
          : role === 'business'
            ? 'inquiry'
            : null
    return category ? { and: [scope, { category: { equals: category } }] } : false
  }
}
export const immutableUnlessSuper: FieldAccess = ({ req: { user } }) => isSuperAdmin(user)

/**
 * 创建或更新前强制校验并自动补全非超管用户的所属公司
 */
export function enforceTenantSiteHook({
  data,
  req,
  originalDoc,
  operation,
}: {
  data?: Record<string, any>
  req: any
  originalDoc?: any
  operation?: string
}) {
  if (!data || !req?.user || isSuperAdmin(req.user)) {
    return data
  }

  const siteIds = getUserSiteIds(req.user)
  if (siteIds.length === 0) {
    throw new Error('当前账号尚未绑定任何公司站点，请联系平台超级管理员分配权限。')
  }

  const currentSite = typeof data.site === 'object' && data.site !== null ? data.site.id : data.site
  if (operation === 'update' && originalDoc) {
    const old =
      typeof originalDoc.site === 'object' && originalDoc.site ? originalDoc.site.id : originalDoc.site
    if (!siteIds.map(String).includes(String(old))) throw Error('无权修改未授权的公司站点')
    if (data.site !== undefined && String(old) !== String(currentSite)) throw Error('不可修改所属站点')
    return data
  }
  if (!currentSite) {
    data.site = siteIds[0]
  } else if (!siteIds.map(String).includes(String(currentSite))) {
    throw new Error('无权向未授权的公司站点写入数据。')
  }

  return data
}
