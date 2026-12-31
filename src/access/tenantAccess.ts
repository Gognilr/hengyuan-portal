import { APIError, type Access, type AccessResult, type CollectionBeforeOperationHook, type FieldAccess, type PayloadRequest, type Where } from 'payload'
import { isBuilderTransaction } from '../lib/builder/store'
import { marketCreation } from '../lib/builder/market-guard'
import { carbonProcurementPage } from '../lib/site/routes'
import { liveSite, moduleEnabled, type Module } from './publicSite'
import { currentAccount } from './current'
import { effectiveGrants, can, hasAction, hasPlatform, scopes, type Action } from './policy'

export type { TenantUser } from './policy'
export { siteIds as getUserSiteIds } from './policy'
export const immutableUnlessSuper: FieldAccess = () => false
export const platformAccess = (action: Action): Access => async ({ req }) => hasPlatform(await currentAccount(req), action)
export const platformField = (action: Action): FieldAccess => async ({ req }) => hasPlatform(await currentAccount(req), action)

type StudioAction = 'publish' | 'withdraw' | 'restore' | 'directory'
// Payload may have initialized in the visitor route before the builder.
// Its hooks must see the command on the same request for the duration of fn.
const commandKey = Symbol.for('hengyuan-portal.studio-actions.v1')
const commandRegistry = globalThis as typeof globalThis & { [commandKey]?: WeakMap<PayloadRequest, StudioAction> }
const commands = commandRegistry[commandKey] ??= new WeakMap<PayloadRequest, StudioAction>()
export const isDirectoryAction = (req: PayloadRequest) => commands.get(req) === 'directory'
export const isRestoreAction = (req: PayloadRequest) => commands.get(req) === 'restore'
export const isWithdrawAction = (req: PayloadRequest) => commands.get(req) === 'withdraw'
export async function withStudioAction<T>(req: PayloadRequest, action: StudioAction, fn: () => Promise<T>): Promise<T> {
  if (!await isBuilderTransaction(req) || commands.has(req)) return forbidden()
  if (action === 'directory' && !hasPlatform(await currentAccount(req), 'directory')) return forbidden()
  commands.set(req, action)
  try { return await fn() } finally { commands.delete(req) }
}

// Only the builder's target picker and version comparator may read a current
// row through a history grant. It is not a general page or native CMS grant.
const historyReads = new WeakMap<PayloadRequest,{site:number; collection:'sites'|'pages'}>()
export async function withHistoryRead<T>(req:PayloadRequest,siteId:string,collection:'sites'|'pages',read:()=>Promise<T>) {
  if (!hasAction(req.user,'history',siteId,collection)) return read()
  if (historyReads.has(req) || !await isBuilderTransaction(req)) return forbidden()
  historyReads.set(req,{site:+siteId,collection})
  try { return await read() } finally { historyReads.delete(req) }
}

function forbidden(): never {
  throw new APIError('当前授权不允许在此站点执行该操作。', 403)
}
function rel(value: unknown) {
  return value && typeof value === 'object' && 'id' in value ? value.id : value
}
function filter(user: unknown, action: Action, slug: string, req: PayloadRequest, version = false, studioNews = false): Where[] {
  const result: Where[] = []
  const unrestricted = new Set<number>()
  const owner = slug === 'sites' ? (version ? 'parent' : 'id') : version ? 'version.site' : 'site'
  for (const grant of scopes(user, action, slug)) {
    if (grant.locale && (req.locale !== grant.locale || (req.fallbackLocale && req.fallbackLocale !== grant.locale))) continue
    if (grant.newsOnly) {
      if (!studioNews || action !== 'read' || slug !== 'posts' || version) continue
      result.push({ and:[{site:{equals:grant.site}},{category:{in:['company_news','industry_news']}},
        ...(grant.objectId ? [{id:{equals:grant.objectId}}] : [])] })
    } else if (grant.objectId) {
      result.push({ and: [{ [owner]: { equals: grant.site } }, { [version ? 'parent' : 'id']: { equals: grant.objectId } }] })
    } else unrestricted.add(grant.site)
  }
  if (unrestricted.size) result.push({ [owner]: { in: [...unrestricted] } })
  return result
}

// Media reads use different visibility rules for readers and uploaders.
// Group whole sites within each branch, keeping object IDs bound to their site.
export function mediaReadFilters(user: unknown, req: PayloadRequest) {
  return { read: filter(user, 'read', 'media', req), upload: filter(user, 'upload', 'media', req) }
}

function anyOf(or: Where[]): AccessResult {
  return or.length === 0 ? false : or.length === 1 ? or[0] : { or }
}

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
    const slug = options?.collection || ''
    if (req.user) {
      const user = await currentAccount(req)
      if (!user) return false
      if (slug === 'sites' && isDirectoryAction(req) && hasPlatform(user, 'directory')) return true
      if (slug === 'sites') {
        const all = new Set<number>()
        const live = new Set<number>()
        // Only the bound studio transaction may read a site summary for
        // these duties. No native site, version or page grant follows.
        if (await isBuilderTransaction(req)) {
          for (const grant of scopes(user,'translate','posts')) all.add(grant.site)
          for (const grant of scopes(user, 'upload', 'media')) if (!grant.objectId) all.add(grant.site)
          for (const grant of scopes(user,'releaseAudit','sites')) all.add(grant.site)
          for (const action of ['synthetic','manualCheck','runAudit','incident','exchange','offboard'] as const) {
            for (const grant of scopes(user,action,'sites')) all.add(grant.site)
          }
          for (const grant of scopes(user,'notificationIncident','sites')) {
            if (['inquiry','career','supplier','form'].some(kind => can(user,'statistics',grant.site,kind))) all.add(grant.site)
          }
          for (const collection of ['pages','sites']) {
            for (const grant of scopes(user,'history',collection)) all.add(grant.site)
          }
          for (const kind of ['links','accounts']) {
            for (const grant of scopes(user,'edit',kind)) if (!grant.objectId) all.add(grant.site)
          }
        }
        for (const grant of effectiveGrants(user)) {
          if (!grant.site) continue
          // A queue assignment must not turn a previously public-only site
          // relationship into access to staged site settings.
          const drafts = ['site_admin', 'site_editor', 'publisher'].includes(grant.duty) &&
            grant.actions.some(a => ['read','edit','configure','publish','restore','withdraw','preview'].includes(a))
          if (drafts) all.add(grant.site)
          else live.add(grant.site)
        }
        const or: Where[] = []
        for (const site of all) live.delete(site)
        if (all.size) or.push({ id: { in: [...all] } })
        if (live.size) {
          // A queue-only grant cannot use draft selection to see a formerly
          // active site after its current public row was paused.
          const current = await req.payload.db.find<{ id: number }>({
            req, collection: 'sites', pagination: false, limit: 0, select: { id: true },
            where: { and: [liveSite, { id: { in: [...live] } }] },
          })
          if (current.docs.length) or.push({ and: [liveSite, { id: { in: current.docs.map(row => row.id) } }] })
        }
        return anyOf(or)
      }
      const where = filter(user, 'read', slug, req,false,slug === 'posts' && await isBuilderTransaction(req))
      // Only the server-side navigation projection may consult titles of
      // pages outside a configurator's content duties.
      if (slug === 'pages' && await isBuilderTransaction(req)) {
        const ids = scopes(user, 'configure', 'sites').map(g => g.site)
        if (ids.length) where.push({ site: { in: ids } })
        const bound = historyReads.get(req)
        if (bound?.collection === 'pages') {
          const grants = filter(user,'history',slug,req)
          if (grants.length) where.push({ and:[{site:{equals:bound.site}},{or:grants}] })
        }
      }
      return anyOf(where)
    }
    const locale = req.locale ?? 'zh'
    if (locale !== 'zh' && locale !== 'en') return false
    if (options?.isSiteCollection && locale === 'zh') return liveSite
    // Keep the scope independent of the public collection API or nested request context.
    const sites = await req.payload.find({
      collection: 'sites',
      req,
      locale,
      fallbackLocale: req.fallbackLocale ?? false,
      draft: false,
      depth: 0,
      overrideAccess: true,
      where: liveSite,
      pagination: false,
      limit: 0,
      select: { enabledModules: true, designVersion: true },
    })

    const visible = sites.docs.filter(site =>
      (req.context.publicSiteScope == null || String(site.id) === String(req.context.publicSiteScope)) &&
      (locale !== 'en' || moduleEnabled(site, 'bilingual')))
    const ids = (key?: Module) => visible.filter(site => moduleEnabled(site, key)).map(site => site.id)
    const eligible = ids(modules[slug])
    if (!eligible.length) return { id: { exists: false } }
    if (options?.isSiteCollection) return { and: [liveSite, { id: { in: eligible } }] }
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
      // Suppress the same CD32 landing document for page links, search,
      // sitemap and direct reads. Never resolve a disabled tenant's contacts.
      const off = visible.filter(site=>site.designVersion==='v1' && !allowed.includes(site.id)).map(site=>site.id)
      if (off.length) {
        const landings = await req.payload.db.find<{id:number;slug:string;layout:unknown}>({
          req,collection:'pages',locale,limit:0,pagination:false,select:{id:true,slug:true,layout:true},
          where:{and:[{site:{in:off}},{slug:{equals:'cooperation'}},{_status:{equals:'published'}}]},
        })
        const hidden = landings.docs.filter(carbonProcurementPage).map(row=>row.id)
        if (hidden.length) clauses.push({id:{not_in:hidden}})
      }
    }
    if (slug === 'posts') {
      const news = ids('news'),
        procurement = ids('procurement')
      const or: Where[] = []
      if (news.length)
        or.push({
          and: [{ site: { in: news } }, { category: { in: ['company_news', 'industry_news'] } },
            {or:[{publicUntil:{exists:false}},{publicUntil:{greater_than:new Date().toISOString()}}]},
            ...(locale === 'en' ? [{or:[{englishReady:{equals:true}},{englishReady:{exists:false}}]},
              {title:{exists:true,not_equals:''}}] : [])],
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

export function tenantVersionRead(slug: string): Access {
  return async ({ req }) => {
    const user = await currentAccount(req)
    if (!user) return false
    // Historical versions contain every locale. Require an unrestricted
    // language grant and never grant site history through queue membership.
    const actions: Action[] = slug === 'sites' ? ['configure', 'restore', 'publish'] : ['edit', 'restore', 'publish']
    const allowed = actions.flatMap(a => filter(user, a, slug, req, true))
    const bound = historyReads.get(req)
    if (bound?.collection === slug) {
      const grants = filter(user,'history',slug,req,true)
      const owner = slug === 'sites' ? 'parent' : 'version.site'
      if (grants.length) allowed.push({ and:[{[owner]:{equals:bound.site}},{or:grants}] })
    }
    return anyOf(allowed)
  }
}

type Write = { slug: string; actions: Action[] }
const writes = new WeakMap<PayloadRequest, Write>()
const versioned = new Set(['pages', 'sites', 'posts', 'products'])
const editAction = (slug: string): Action => slug === 'sites' || slug === 'redirects' ? 'configure' : 'edit'

// Payload access.update sees only the document patch. Capture the actual
// operation flags before dispatch: _status:draft alone can unpublish a live row.
export const tenantOperation: CollectionBeforeOperationHook = async ({ req, collection, operation, args, overrideAccess }) => {
  // Payload captures these options before access.read. Public reads must use
  // current rows and a single language, including when populating a relation.
  if (!overrideAccess && !req.user && ['read','readDistinct','count'].includes(operation)) {
    if ('draft' in args) args.draft = false
    if ('flattenLocales' in args) args.flattenLocales = true
    // Only the legacy front-end Local API uses the default en -> zh fallback.
    // Never let a Chinese read opt into English by supplying a fallback.
    if (req.payloadAPI !== 'local' || req.locale !== 'en' || req.fallbackLocale !== 'zh') {
      req.fallbackLocale = false
    }
  }
  if (overrideAccess || !['create', 'update', 'restoreVersion'].includes(operation)) return
  const slug = collection.slug
  const data = ('data' in args ? args.data : undefined) as Record<string, unknown> | undefined
  const command = commands.get(req)
  const actions = new Set<Action>()
  const draft = 'draft' in args && args.draft === true
  if (operation === 'create' && 'duplicateFromID' in args && args.duplicateFromID != null) {
    // Payload may merge fields from an existing document after access.create.
    // A client cannot use this to copy a record out of its authorized scope.
    const id = args.duplicateFromID
    if (slug === 'sites') return forbidden()
    const source = await req.payload.db.findOne<{ id: number; site: number }>({
      req, collection: slug, where: { id: { equals: id } }, select: { id: true, site: true },
    })
    if (!source || !can(await currentAccount(req), 'edit', source.site, slug, source.id) ||
        String(rel(data?.site)) !== String(source.site)) return forbidden()
  }
  if (command) {
    if (command === 'directory' && slug !== 'sites') return forbidden()
    actions.add(command)
  } else if (operation === 'restoreVersion') {
    if (!draft || slug === 'sites') return forbidden()
    actions.add('restore')
  } else {
    const changed = Object.keys(data || {}).filter(k => !['_status', 'id', 'updatedAt', 'createdAt'].includes(k))
    const approval = operation === 'update' && changed.length > 0 &&
      changed.every(key => key === 'originalApproval' ||
        ((slug === 'prices' || slug === 'jobs') && key === 'publicationState'))
    if (approval) {
      const withdrawal = slug === 'jobs' ? data?.publicationState !== 'approved' :
        slug === 'prices' && data?.publicationState === 'pending'
      actions.add(withdrawal ? 'withdraw' : 'publish')
    } else if (slug === 'sites' && operation === 'create') {
      actions.add('site.create')
    } else if (slug === 'sites' && changed.length && changed.every(k => ['domain', 'slug', 'siteStatus'].includes(k))) {
      actions.add('site.lifecycle')
    } else if (operation === 'create' || changed.length) {
      actions.add(editAction(slug))
    }
    if (slug === 'sites' && operation === 'update' &&
        changed.some(k => ['domain', 'slug', 'siteStatus'].includes(k))) actions.add('site.lifecycle')
    if (slug === 'sites' && changed.some(k => ['listed', 'directoryGroup'].includes(k)) && operation !== 'create') {
      actions.add('directory')
    }
    if (versioned.has(slug)) {
      if ('unpublishAllLocales' in args && args.unpublishAllLocales === true) actions.add('withdraw')
      else if (!draft || data?._status === 'published' ||
          ('publishAllLocales' in args && args.publishAllLocales) ||
          ('publishSpecificLocale' in args && args.publishSpecificLocale)) actions.add('publish')
      if (!actions.size) actions.add(editAction(slug))
    } else if (!approval) {
      // Collections without draft versions affect live content on every save.
      actions.add(editAction(slug))
      if ((slug !== 'prices' && slug !== 'jobs') || data?.publicationState === 'approved') actions.add('publish')
    }
    if (data && 'originalApproval' in data) actions.add('publish')
  }
  writes.set(req, { slug, actions: [...actions] })
}

function writeActions(req: PayloadRequest, slug: string) {
  const intent = writes.get(req)
  return intent?.slug === slug ? intent.actions : undefined
}
function platformAction(action: Action) {
  return action === 'site.create' || action === 'directory' || action === 'site.lifecycle'
}
function permits(user: unknown, actions: Action[], slug: string, site: number, id?: number) {
  return actions.every(action => platformAction(action) ? hasPlatform(user, action) : can(user, action, site, slug, id))
}

export function tenantScopedWrite(slug: string, remove = false): Access {
  return async ({ req, data }) => {
    const user = await currentAccount(req)
    if (!user) return false
    const actions = remove ? [editAction(slug), 'withdraw' as const] : writeActions(req, slug)
    if (!actions) {
      // The permissions panel probes with no mutation data.
      if (data) return false
      return anyOf(([editAction(slug), 'publish', 'withdraw', 'restore'] as Action[]).flatMap(a => filter(user, a, slug, req)))
    }
    const and: Where[] = []
    if (remove) {
      const owners = scopes(user, 'configure', 'sites').map(g => g.site)
      if (!owners.length) return false
      and.push({ site: { in: owners } })
    }
    for (const action of actions) {
      if (platformAction(action)) {
        if (slug !== 'sites' || !hasPlatform(user, action)) return false
        continue
      }
      const where = filter(user, action, slug, req)
      if (!where.length) return false
      and.push({ or: where })
    }
    return and.length ? { and } : true
  }
}

export function tenantScopedCreate(slug: string): Access {
  return async ({ req, data }) => {
    const user = await currentAccount(req)
    if (!user) return false
    const actions = writeActions(req, slug) ?? [editAction(slug)]
    // An approved market draft first acquires a native ID at publication.
    // Only its bound site may materialize it with a publisher-only grant.
    const approvedSite = marketCreation(req,slug)
    const ids = scopes(user, approvedSite ? 'publish' : editAction(slug), slug)
      .filter(s => !s.objectId && !s.locale && (!approvedSite || s.site===approvedSite))
      .map(s => s.site).filter(site => permits(user, actions, slug, site))
    if (!data) return ids.length > 0
    const site = rel(data.site)
    if (site == null && new Set(ids).size === 1) data.site = ids[0]
    return ids.some(id => String(id) === String(rel(data.site)))
  }
}

export async function enforceTenantSiteHook({ data, req, originalDoc, operation }: {
  data?: Record<string, any>; req: PayloadRequest; originalDoc?: Record<string, any>; operation?: string
}) {
  if (!data || !req.user) return data
  const intent = writes.get(req)
  if (!intent) return forbidden()
  const { slug, actions } = intent
  const user = await currentAccount(req)
  if (!user) return forbidden()
  if (slug === 'sites' && operation === 'create') {
    if (!hasPlatform(user, 'site.create') || data._status === 'published') return forbidden()
    return data
  }
  const id = originalDoc?.id
  const site = slug === 'sites' ? id : rel(operation === 'update' ? originalDoc?.site : data.site)
  if (versioned.has(slug) && data._status === 'published' && !actions.includes('publish') &&
      !isDirectoryAction(req)) return forbidden()
  if (!site || (operation === 'update' && data.site !== undefined && String(rel(data.site)) !== String(site)) ||
      !permits(user, actions, slug, Number(site), id)) return forbidden()
  return data
}
