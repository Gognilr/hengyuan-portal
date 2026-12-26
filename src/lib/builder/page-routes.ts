import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { hasAsciiControl } from '../ascii-controls'
import { canReadPage } from '../site/context'
import { reachableRedirectTarget } from '../site/redirect-target'
import {
  decodeRoutePath, encodeRouteSlug, readableAliasSlug, readablePageSlug, validOrdinarySlug, validSlug,
} from '../site/routes'
import {
  CommandError, documentById, fail, id, record, requireGrant, scoped, signature, type Issue,
} from './command-utils'
import { aliasIndex, available, redirectDestination, siteRoutes } from './route-claims'
import { database, expectPageMove, isPendingPageAlias } from './store'

type PageRouteSummary = { publishedSlug?:string; withdrawn?:boolean; references:string[]; oldPaths:string[] }
type PageAlias = { id:number; from:string; to:string; createdAt:string; updatedAt:string }

function canMove(req:PayloadRequest, siteId:string) {
  return can(req.user,'configure',siteId,'redirects') && can(req.user,'publish',siteId,'redirects')
}

/** No route is written at check time. The address pair and all inbound rules
 * participate in the same confirmation as the single page and its locales. */
export async function reviewPageRoute(req:PayloadRequest,siteId:string,pageId:string,
  revisionSet:Record<string,number>,action:'edit'|'publish'='publish',contentStamps?:string[]):Promise<Issue[]> {
  requireGrant(req,siteId,'page',action,pageId)
  const before = await documentById(req,'page',pageId,'zh',false)
  const draft = await documentById(req,'page',pageId)
  if (String(before.site) !== siteId || String(draft.site) !== siteId) fail('NOT_FOUND')
  if (before._status !== 'published' || before.slug === draft.slug) return []
  const path = '/pages/0/slug'
  const blocked = (message:string):Issue[] => [{ path,code:'PUBLISH_BLOCKED',severity:'error',message }]
  if (before.isHome || draft.isHome || !readableAliasSlug(before.slug) || !validOrdinarySlug(draft.slug)) {
    return blocked('原入口或新路径不能用作普通页面跳转，请核对原地址。')
  }
  if (action === 'publish' && !canMove(req,siteId)) return blocked('改址会同时建立旧址跳转，请由具备本站跳转管理和发布权限的人员发布。')
  const from = '/' + before.slug
  const to = '/' + draft.slug
  const routes = await siteRoutes(await database(req),siteId)
  const owner = 'page/' + pageId
  if (!routes.some(r => r.source === 'published' && r.owner === owner && r.path === from) ||
      !routes.some(r => r.source === 'draft' && r.owner === owner && r.path === to) ||
      !available(routes,owner,from) || !available(routes,owner,to) ||
      redirectDestination(routes,'',from,to) !== to) {
    return blocked('旧址或新址存在冲突，或现有跳转链过长。请核对本站重定向规则。')
  }
  const incoming = aliasIndex(routes)(from).sort((a,b) => a.id-b.id)
  const impact = (await routeImpacts(req,siteId,[pageId],routes)).get(pageId)
  if (!impact) fail('NOT_FOUND')
  const references = impact.summary.references.slice().sort()
  const route = {siteId,pageId,from,to,incoming:incoming.map(r => [r.id,r.path,r.target,r.statusCode,r.updatedAt])}
  // Visible labels depend on page rights. Compare the actual source set across
  // reviewers without returning hidden page identities to the submitting user.
  contentStamps?.push(signature('release-route',{...route,sources:[...impact.sources].sort()}))
  const stamp = signature('page-route',{...route,references})
  revisionSet['route/' + stamp] = 1
  await expectPageMove(req,siteId,pageId,from,to)
  return [{ path, code:'PAGE_REDIRECT', severity:'warning',
    message:'本页发布时将新增 301 规则，从 ' + encodeRouteSlug(from) + ' 跳转至 ' + to + '。' +
      (incoming.length ? '保留已有的 ' + incoming.length + ' 条上游跳转。' : '') +
      (references.length ? '请核对' + references.slice(0,8).join('、') +
        (references.length > 8 ? '等 ' + references.length + ' 处引用。' : '。') : '') }]
}

/** Called after the page write but before the publish event. The native
 * redirect hooks recheck claims and ownership inside the same transaction. */
export async function publishPageRoute(req:PayloadRequest,siteId:string,pageId:string,
  previousSlug:string):Promise<PageAlias|undefined> {
  if (!previousSlug) return
  requireGrant(req,siteId,'page','publish',pageId)
  const live = await documentById(req,'page',pageId,'zh',false)
  if (String(live.site) !== siteId || live._status !== 'published') fail('STALE')
  if (live.slug === previousSlug) return
  const from = '/' + previousSlug
  const to = '/' + live.slug
  if (!canMove(req,siteId) || !await isPendingPageAlias(req,siteId,from,to)) fail('STALE','/slug','发布地址与已确认的跳转不一致。')
  const created = await req.payload.create({ ...scoped(req), collection:'redirects', locale:'zh', draft:false,
    data:{ site:+siteId,from,to,statusCode:'301',active:true } })
  const rule = await req.payload.findByID({ ...scoped(req), collection:'redirects', id:created.id })
  if (!rule || rule.id !== created.id || String(rule.site) !== siteId || !rule.active ||
      rule.from !== from || rule.to !== to || rule.statusCode !== '301') fail('RETRY_LATER')
  const site = await documentById(req,'site',siteId,'zh',false)
  if (record(site.enabledModules).bilingual === true &&
      !await reachableRedirectTarget(req.payload,siteId,to,'en',req)) {
    fail('PUBLISH_BLOCKED','/slug','英文旧址无法到达新页面，本次发布已取消。')
  }
  return { id:rule.id,from,to,createdAt:rule.createdAt,updatedAt:rule.updatedAt }
}

// Match immutable publication evidence to the actual active row. A manually
// created, edited, recreated or repurposed redirect is never auto-retired.
async function automaticAliases(req:PayloadRequest,siteId:string) {
  const db = await database(req,true)
  const rows = await db.all<{pageId:string; ruleId:number}>(sql`
    SELECT e.object_id AS pageId, r.id AS ruleId
    FROM builder_events e JOIN redirects r ON r.site_id=e.site_id
      AND r.id=json_extract(CASE WHEN json_valid(e.details) THEN e.details END,'$.route.id')
    WHERE e.site_id=${siteId} AND e.object_kind='page' AND e.action='publish' AND e.outcome='success'
      AND r.active=1 AND r.status_code='301'
      AND CASE WHEN json_valid(e.details) THEN
        json_extract(e.details,'$.scope')='page'
        AND json_extract(e.details,'$.route.from')=r."from"
        AND json_extract(e.details,'$.route.to')=r."to"
        AND json_extract(e.details,'$.route.createdAt')=r.created_at
        AND json_extract(e.details,'$.route.updatedAt')=r.updated_at END`)
  return new Map(rows.map(row => [row.ruleId,row.pageId]))
}

/** Explicit relations, including hidden blocks, both levels of navigation, old
 * CTA fields, Lexical links and redirects. No HTTP fetch or text/label matching. */
function scanReferences(value:unknown, siteSlug:string, visit:(key:string)=>boolean, sourceSlug?:string):boolean {
  function uncertain():never {
    fail('PUBLISH_BLOCKED','/references','发现无法安全核实的链接或嵌入引用，请核对本站导航、跳转规则与页面正文后再下架')
  }
  function matches(v:unknown):boolean {
    if (v == null || v === '') return false
    if (typeof v !== 'string') return uncertain()
    const raw = v.trim()
    if (!raw || /^[?#]/.test(raw) || /^(mailto|tel):/i.test(raw)) return false
    if (raw.includes('\\') || hasAsciiControl(raw) || (/^[a-z][a-z\d+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw))) return uncertain()
    // A navigation/redirect row may be used from many different pages.
    // A bare relative path is not safely resolvable without one known base.
    if (!/^(\/|https?:\/\/)/i.test(raw) && (sourceSlug == null || !readablePageSlug(sourceSlug,sourceSlug==='home'))) return uncertain()
    const root = '/sites/' + siteSlug + '/'
    const from = root + (sourceSlug && sourceSlug !== 'home' ? sourceSlug : '')
    try {
      const url = new URL(raw,'https://example.invalid' + from)
      const path = decodeURIComponent(url.pathname).replace(/\/+$/,'')
      if (/%[\da-f]{2}/i.test(path) || path.includes('\\') || hasAsciiControl(path)) return uncertain()
      return visit(path.startsWith(root) ? '/' + path.slice(root.length) : path || '/')
    } catch { return uncertain() }
  }
  function target(v:unknown) {
    if (v && typeof v === 'object' && 'id' in v) v = v.id
    if ((typeof v !== 'string' && typeof v !== 'number') || !/^[1-9]\d*$/.test(String(v)) ||
        !Number.isSafeInteger(Number(v))) return uncertain()
    return visit('page/' + v)
  }
  function scan(v:unknown,link = false):boolean {
    if (!v || typeof v !== 'object') return link && matches(v)
    if (Array.isArray(v)) return v.some(item=>scan(item,link))
    const row = record(v)
    if (link && !Object.keys(row).every(k=>k === 'zh' || k === 'en')) return uncertain()
    if (row.relationTo === 'pages' && target(row.value)) return true
    if (row.type === 'link' || row.type === 'autolink' || row.type === 'relationship') {
      const data = row.fields && typeof row.fields === 'object' && !Array.isArray(row.fields) ? record(row.fields) : row
      const doc = data.doc && typeof data.doc === 'object' && !Array.isArray(data.doc) ? record(data.doc) : data
      const relation = typeof doc.relationTo === 'string' && doc.value != null
      if (!relation && (data.linkType === 'internal' || row.type === 'relationship' ||
          (typeof data.url !== 'string' && typeof data.href !== 'string'))) return uncertain()
    }
    // Unknown editor embeds may encode references in custom fields.
    if (row.type != null && !['root','paragraph','text','linebreak','tab','heading','quote','list','listitem',
      'link','autolink','relationship','horizontalrule','upload'].includes(String(row.type))) return uncertain()
    return Object.entries(row).some(([k,item]) =>
      ((k === 'pageId' || k === 'targetPageId') && item != null && target(item)) ||
      // Page targets always resolve by ID. Their historical href may be stale.
      (!(k === 'href' && row.targetKind === 'page' && row.pageId != null) &&
        scan(item,link || /(?:href|url|^from|^to)$/i.test(k))))
  }
  return scan(value)
}

export function hasPageReference(value:unknown, pageId:string, slug:string, siteSlug:string, sourceSlug?:string) {
  return scanReferences(value,siteSlug,k => k === 'page/' + pageId || k === '/' + slug,sourceSlug)
}

type Impact = {
  summary:PageRouteSummary
  sources:Set<string>
  blockers:Map<string,Issue>
  automatic:number[]
}

/** Index each layout once, regardless of the number of destinations. The
 * page list and withdrawal use the same two snapshots and the same scanner.
 * A partial grant can see only a generic blocker for an inaccessible source. */
async function routeImpacts(req:PayloadRequest,siteId:string,pageIds:readonly string[],
  snapshot?:Awaited<ReturnType<typeof siteRoutes>>) {
  const result = new Map<string,Impact>()
  const destinations = new Map<string,Set<string>>()
  function index(key:string,pageId:string) {
    const targets = destinations.get(key) ?? new Set<string>()
    targets.add(pageId)
    destinations.set(key,targets)
  }
  function block(item:Impact,path:string,label:string,message:string) {
    if (item.blockers.has(label)) return
    item.blockers.set(label,{path,message,code:'PUBLISH_BLOCKED',severity:'error'})
    item.summary.references.push(label)
  }
  const manager = can(req.user,'configure',siteId,'sites',siteId)
  for (const pageId of pageIds) {
    if (!manager && !canReadPage(req.user,siteId,pageId,'zh') &&
        !canReadPage(req.user,siteId,pageId,'en')) fail('NOT_FOUND')
    result.set(id(pageId),{ summary:{ references:[],oldPaths:[] },blockers:new Map(),automatic:[],sources:new Set() })
    index('page/' + pageId,pageId)
  }
  if (!result.size) return result
  const routes = snapshot ?? await siteRoutes(await database(req,true),siteId)
  const incoming = aliasIndex(routes)
  const owned = routes.some(row => row.source === 'redirect') ? await automaticAliases(req,siteId) : new Map<number,string>()
  const handled = new Map<number,string>()
  const found = new Set<string>()
  for (const row of routes) {
    if (row.source !== 'published' && row.source !== 'draft') continue
    const pageId = String(row.id)
    const item = result.get(pageId)
    if (!item) continue
    found.add(pageId)
    index(row.path,pageId)
    if (row.source !== 'published') continue
    if (readablePageSlug(row.original,row.path === '/')) item.summary.publishedSlug = row.original
    for (const alias of incoming(row.path)) {
      handled.set(alias.id,pageId)
      const from = decodeRoutePath(alias.path)
      if (from) index(from,pageId)
      if (from && owned.get(alias.id) === pageId) {
        item.summary.oldPaths.push(encodeRouteSlug(from))
        item.automatic.push(alias.id)
      } else {
        const label = can(req.user,'read',siteId,'redirects',alias.id) && from
          ? '重定向 ' + encodeRouteSlug(from) : '已启用的重定向'
        block(item,'/redirects',label,'请先处理指向此页的' + label + '，再关闭页面。')
      }
    }
  }
  if (found.size !== result.size) fail('NOT_FOUND')
  for (const draft of [true,false]) {
    const site = await documentById(req,'site',siteId,'all',draft)
    if (!draft && site._status !== 'published') continue
    if (!validSlug(site.slug)) fail('PUBLISH_BLOCKED','/site/slug','站点路径不可核验')
    const siteSlug = site.slug
    const mode = draft ? '草稿' : '公开版'
    function inspect(value:unknown,path:string,label:string,source?:string,slug?:string,skip=source) {
      const hidden = source && !canReadPage(req.user,siteId,source)
      function add(target:string,unknown=false) {
        if (target === skip) return
        const item = result.get(target)!
        item.sources.add(mode+path+(unknown ? '?' : ''))
        if (hidden) {
          block(item,'/references','其他本站引用','请联系站点管理员核对本站引用。')
          return
        }
        const name = mode + label + (unknown ? '（链接待核对）' : '')
        const message = unknown ? '存在无法安全核实的链接，请核对后再关闭页面。' :
          path === '/navigation' ? '仍引用此页，请先移除对应入口并单独发布导航。' : '仍引用此页，请先处理引用。'
        block(item,path,name,name + message)
      }
      try {
        scanReferences(value,siteSlug,key => {
          for (const target of destinations.get(key) ?? []) add(target)
          return false
        },slug)
      } catch (error) {
        if (!(error instanceof CommandError) || error.code !== 'PUBLISH_BLOCKED') throw error
        for (const target of result.keys()) add(target,true)
      }
    }
    inspect(site.navigation,'/navigation','导航')
    inspect(site.footer,'/footer','页脚')
    // Some historical rows contain full URLs or fragments which are not
    // valid aliases today. Closing a page must not uncover a conflicting
    // rule or silently ignore a manually entered address for this site.
    if (!draft) for (const rule of routes) {
      if (rule.source !== 'redirect') continue
      inspect({from:rule.path,to:rule.target},'/redirects','重定向',undefined,'home',handled.get(rule.id))
    }
    // Only reduced labels above may leave this projection. A document-level
    // grant cannot suppress the existence of inbound links from another page.
    const pages = await req.payload.find({ ...scoped(req,'all'),overrideAccess:true,collection:'pages',draft,
      where:{and:[{site:{equals:+siteId}},...(draft ? [] : [{_status:{equals:'published'}}])]},
      select:{site:true,layout:true,slug:true,isHome:true},pagination:false,limit:0,sort:'id' })
    if (pages.docs.length !== pages.totalDocs) fail('PUBLISH_BLOCKED','/pages','页面引用范围不完整')
    for (const row of pages.docs) {
      if (String(row.site) !== siteId) fail('NOT_FOUND')
      inspect(row.layout,'/pages/' + row.id + '/layout','页面 #' + row.id,String(row.id),row.isHome ? 'home' : row.slug)
    }
  }
  return result
}

export async function pageRouteSummaries(req:PayloadRequest,siteId:string,pageIds:readonly string[]) {
  const impacts = await routeImpacts(req,siteId,pageIds)
  // A never-published draft has no withdrawal record. A later page save
  // does not reopen it; only a successful publication supersedes withdrawal.
  if ([...impacts.values()].some(item => !item.summary.publishedSlug)) {
    const db = await database(req,true)
    const closed = await db.all<{pageId:string}>(sql`
      SELECT e.object_id AS pageId FROM builder_events e JOIN (
        SELECT object_id, MAX(id) AS last_id FROM builder_events
        WHERE site_id=${siteId} AND object_kind='page' AND outcome='success'
          AND action IN ('publish','page-unpublish') GROUP BY object_id
      ) last ON e.id=last.last_id WHERE e.action='page-unpublish'`)
    for (const {pageId} of closed) {
      const item = impacts.get(String(pageId))
      if (item && !item.summary.publishedSlug) item.summary.withdrawn = true
    }
  }
  return new Map([...impacts].map(([key,value]) => [key,value.summary] as const))
}

export async function retirePageRoutes(req:PayloadRequest,siteId:string,pageId:string,slug:string) {
  requireGrant(req,siteId,'page','withdraw',pageId)
  const impact = (await routeImpacts(req,siteId,[pageId])).get(pageId)
  if (!impact || impact.summary.publishedSlug !== slug) fail('STALE','/confirmSlug','公开路径已变更，请重新核对。')
  if (impact.blockers.size) throw new CommandError('PUBLISH_BLOCKED',[...impact.blockers.values()])
  const retired = impact.automatic.reverse()
  if (retired.some(rule => !can(req.user,'configure',siteId,'redirects',rule) ||
      !can(req.user,'withdraw',siteId,'redirects',rule))) {
    fail('DENIED','/redirects','关闭此页同时需要本站旧址跳转的管理和撤回权限。')
  }
  for (const rule of retired) {
    const row = await req.payload.update({ ...scoped(req), collection:'redirects', id:rule, overrideLock:false,
      locale:'zh', draft:false, data:{active:false} })
    if (row.id !== rule || String(row.site) !== siteId || row.active !== false) fail('RETRY_LATER')
  }
  if (retired.length) {
    const routes = await siteRoutes(await database(req),siteId)
    const owners = new Set(retired.map(rule => 'redirect/' + rule))
    if (routes.some(row => owners.has(row.owner))) fail('RETRY_LATER')
  }
  return retired
}
