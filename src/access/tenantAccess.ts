import type { Access, AccessResult, FieldAccess } from 'payload'

export interface TenantUser {
  id: string | number
  role?: 'super_admin' | 'site_admin' | 'site_editor'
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
export function tenantScopedRead(options?: { hasDrafts?: boolean; isSiteCollection?: boolean }): Access {
  const hasDrafts = options?.hasDrafts ?? false
  const isSiteCollection = options?.isSiteCollection ?? false

  return ({ req: { user } }): AccessResult => {
    if (!user) {
      if (hasDrafts) {
        return {
          _status: {
            equals: 'published',
          },
        }
      }
      return true
    }

    if (isSuperAdmin(user)) {
      return true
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
 * 多租户写入（创建/更新）权限：
 * - 平台超管：允许全部
 * - 子公司管理员/编辑：仅允许操作绑定公司下的内容
 */
export function tenantScopedWrite(options?: { allowEditor?: boolean; isSiteCollection?: boolean }): Access {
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
export const tenantPrivateRead: Access = ({ req: { user } }) => {
  if (!user) return false
  if (isSuperAdmin(user)) return true
  const siteIds = getUserSiteIds(user)
  if (siteIds.length === 0) return false
  return {
    site: {
      in: siteIds,
    },
  }
}

/**
 * 创建或更新前强制校验并自动补全非超管用户的所属公司
 */
export function enforceTenantSiteHook({ data, req }: { data?: Record<string, any>; req: any }) {
  if (!data || !req?.user || isSuperAdmin(req.user)) {
    return data
  }

  const siteIds = getUserSiteIds(req.user)
  if (siteIds.length === 0) {
    throw new Error('当前账号尚未绑定任何公司站点，请联系平台超级管理员分配权限。')
  }

  const currentSite = typeof data.site === 'object' && data.site !== null ? data.site.id : data.site
  if (!currentSite) {
    data.site = siteIds[0]
  } else if (!siteIds.map(String).includes(String(currentSite))) {
    throw new Error('无权向未授权的公司站点写入数据。')
  }

  return data
}
