import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { record as entry } from '../design/text'
import { encodeRouteSlug, readablePageSlug, validSlug } from '../site/routes'
import { can } from '../../access/policy'
import { destinationKeys, type NavigationRow } from './navigation-contract'
import { documentById, fail, scoped, type Issue, type Language, type Obj } from './command-utils'

const list = (v: unknown): readonly unknown[] => Array.isArray(v) ? v : []
const positiveId = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0

function pathOf(doc: Obj) {
  const home = doc.isHome === true
  if (readablePageSlug(doc.slug,home)) {
    return home ? '/' : '/' + doc.slug
  }
}
function livePath(doc: Obj) {
  if (doc._status !== 'published') return null
  return pathOf(doc) ?? fail('INVALID_PLAN','/slug','当前公开路径需要先从原记录核对')
}

/** Only exact same-site typed relations and exact legacy route/fragment links.
 * Never follow live URLs, infer from text/labels, inspect Lexical bodies, or
 * include literal URLs/labels in the saved receipt. */
export function pathReferences(input: {
  siteId: string
  siteSlug: string
  pageId: string
  oldPaths: readonly string[]
  nav: unknown
  pages: readonly {id?: unknown;site: unknown;layout?: unknown}[]
}) {
  const old = new Set(input.oldPaths.flatMap(path => [path,encodeRouteSlug(path)])
    .flatMap(path => [path, '/sites/' + input.siteSlug + (path === '/' ? '' : path)]))
  let navigation = 0
  let hardLinks = 0
  let anchors = 0
  let blocks = 0
  const locations: { path: string; kind: 'navigation' | 'block' | 'literal' | 'fragment' }[] = []
  const add = (path: string, kind: typeof locations[number]['kind']) => {
    if (locations.length < 8) locations.push({ path,kind })
  }
  const target = (value: unknown) => positiveId(value) && String(value) === input.pageId
  function collect(input: unknown, parent: string, child = false) {
    for (const [i,item] of list(input).entries()) {
      const row = entry(item)
      if (!row) continue
      const path = parent + '/' + i
      if (row.targetKind === 'page' && target(row.pageId)) {
        navigation++
        add(path + '/pageId','navigation')
      }
      if (typeof row.href === 'string' && row.href.length <= 512 &&
          (row.targetKind == null || row.targetKind === 'anchor' ||
           (row.targetKind === 'page' && !positiveId(row.pageId)))) {
        const hash = row.href.indexOf('#')
        const route = hash === -1 ? row.href : row.href.slice(0,hash)
        if (old.has(route)) {
          if (hash < 0) hardLinks++
          else anchors++
          add(path + '/href',hash < 0 ? 'literal' : 'fragment')
        }
      }
      if (!child) collect(row.children,path + '/children',true)
    }
  }
  collect(input.nav,'/site/navigation')
  for (const page of input.pages) {
    if (String(page.site) !== input.siteId || !positiveId(page.id)) continue
    for (const [i,it] of list(page.layout).entries()) {
      const b = entry(it)
      if (b?.hidden === true) continue // Do not show hidden content in diagnostics.
      const path = '/pages/' + page.id + '/layout/' + i
      if (b?.blockType === 'intro' && target(b.targetPageId)) {
        blocks++
        add(path + '/targetPageId','block')
      }
      if (b?.blockType === 'contentList' && b.source === 'manual') {
        for (const [j,item] of list(b.items).entries()) if (target(entry(item)?.pageId)) {
          blocks++
          add(path + '/items/' + j + '/pageId','block')
        }
      }
    }
  }
  return { navigation, hardLinks, anchors, blocks, locations }
}

export async function readDraftPathEffect(req: PayloadRequest, input: {
  siteId: string; site: Obj; pageId: string; page: Obj; changes: Obj; locale: Language
}) {
  const { siteId,site,pageId,page,changes,locale } = input
  if (!Object.hasOwn(changes,'slug') && !Object.hasOwn(changes,'isHome')) return
  const merged = { ...page,...changes }
  if (page.slug === merged.slug && Boolean(page.isHome) === Boolean(merged.isHome)) return
  if (locale !== 'zh') fail('INVALID_PLAN','/slug','路径由各语言共用，请返回中文草稿修改')
  const from = pathOf(page)
  const next = pathOf(merged)
  if (!from || !next || !validSlug(site.slug)) fail('INVALID_PLAN','/slug','请先核对本站原有路径和新路径')
  if (from === next) return
  const published = await documentById(req,'page',pageId,'zh',false)
  if (String(published.site) !== siteId) fail('NOT_FOUND')
  const live = livePath(published)
  if (!can(req.user, 'read', siteId, 'pages')) {
    const issues: Issue[] = [{ path: '/slug', code: 'DRAFT_PATH_SCAN_SCOPE', severity: 'warning',
      message: '仅修改草稿路径。当前授权无法核对整站引用，请联系站点管理员核对后再发布。' }]
    return { next, live, issues }
  }
  const liveSite = await documentById(req,'site',siteId,'zh',false)

  // A bounded source-derived impact summary, not a sitewide link crawler. Scan
  // current drafts and currently published projections separately under access.
  const read = (draft: boolean) => req.payload.find({
    ...scoped(req), collection:'pages', draft, sort:'id', limit:48,
    select:{id:true,site:true,layout:true,_status:true},
    where:{ and:[{site:{equals:+siteId}},...(draft ? [] : [{_status:{equals:'published'}}])] },
  })
  const oldPaths = live && live !== from ? [from, live] : [from]
  const scans = [{ mode:'草稿', nav:site.navigation, pages:await read(true) }]
  if (liveSite._status === 'published' && liveSite.siteStatus === 'active') {
    scans.push({ mode:'公开版', nav:liveSite.navigation, pages:await read(false) })
  }
  const issue = (code: string, message: string): Issue => ({ path:'/slug', code, message, severity:'warning' })
  const issues = [issue('DRAFT_PATH_CHANGED', live
    ? '草稿路径已修改。原公开地址暂时不变，单页发布时将同步建立旧址跳转。'
    : '只调整草稿路径，不新增公开地址或重定向。')]
  for (const scan of scans) {
    const counts = pathReferences({
      siteId,siteSlug:site.slug,pageId,oldPaths,nav:scan.nav,
      pages:scan.pages.docs.filter(p=>scan.mode !== '公开版' || p._status === 'published'),
    })
    if (counts.navigation || counts.blocks) issues.push(issue('DRAFT_PATH_ID_REFERENCES',
      scan.mode + '有 ' + counts.navigation + ' 处导航、' + counts.blocks + ' 处原生区块按页面 ID 引用，保留原目标。'))
    if (counts.hardLinks || counts.anchors) issues.push(issue('DRAFT_PATH_MANUAL_REFERENCES',
      scan.mode + '发现 ' + counts.hardLinks + ' 处旧路径、' + counts.anchors + ' 处旧路径带锚点的导航链接，请人工核对。'))
    const labels = {
      navigation:'按页面 ID 引用的导航', block:'按页面 ID 引用的区块',
      literal:'需核对的旧路径导航', fragment:'需核对路径和锚点的导航',
    }
    for (const {path,kind} of counts.locations) {
      issues.push({ ...issue('DRAFT_PATH_REFERENCE_LOCATION',scan.mode + '：' + labels[kind]), path })
    }
    if (counts.navigation + counts.blocks + counts.hardLinks + counts.anchors > counts.locations.length) {
      issues.push(issue('DRAFT_PATH_PARTIAL_LOCATIONS',scan.mode + '仅列前 8 处位置，总数见上方。'))
    }
    if (scan.pages.hasNextPage) issues.push(issue('DRAFT_PATH_PARTIAL_SCAN',scan.mode + '仅核对前 48 个页面。'))
  }
  issues.push(issue('DRAFT_PATH_SCAN_SCOPE','上述核对不包含正文手填链接、旧区块内部链接和站外入口。'))
  return { next, live, issues }
}

export async function assertDraftPathEffect(
  req: PayloadRequest, siteId: string, pageId: string, effect: { next: string; live: string | null },
) {
  const saved = await documentById(req,'page',pageId)
  const published = await documentById(req,'page',pageId,'zh',false)
  if (String(saved.site) !== siteId || String(published.site) !== siteId || saved._status !== 'draft' ||
      pathOf(saved) !== effect.next || livePath(published) !== effect.live) {
    fail('STALE','/slug','保存后的草稿路径或公开路径与预期不符，本次保存已取消')
  }
}

/** Existing advanced or legacy items are not silently dropped by replacing an
 * uneditable whole array. Native retained rows have stable local IDs. */
export function supportedNavigationDraft(value: unknown) {
  const seen = new Set<string>()
  function rows(v: unknown, child = false): boolean {
    if (v == null) return true
    return Array.isArray(v) && v.length <= (child ? 8 : 12) && v.every(input => {
      const row = entry(input)
      if (!row || typeof row.targetKind !== 'string' || !Object.hasOwn(destinationKeys,row.targetKind) ||
          typeof row.label !== 'string' || !row.label.trim() ||
          typeof row.id !== 'string' || !row.id || seen.has(row.id)) return false
      const field = destinationKeys[row.targetKind as NavigationRow['targetKind']]
      if (Object.values(destinationKeys).some(k => k !== field && row[k] != null)) return false
      if (field === 'pageId' || field === 'targetSiteId' ? !positiveId(row[field]) : !row[field]) return false
      seen.add(row.id)
      return child ? row.children == null : rows(row.children,true)
    })
  }
  return rows(value)
}

/** Keep movement and deletion visible in the ordered draft. New row IDs are
 * generated by Payload, retained row IDs cannot be silently regenerated. */
export function matchesNavigationDraft(expected: unknown, saved: unknown) {
  if (!Array.isArray(expected) || !supportedNavigationDraft(saved)) return false
  function equal(want: unknown, got: unknown, child = false): boolean {
    const a = list(want), b = list(got)
    if (a.length !== b.length) return false
    return a.every((item,i) => {
      const e = entry(item), s = entry(b[i])
      return !!e && !!s && (e.id == null || e.id === s.id) && e.targetKind === s.targetKind &&
        e.label === s.label && e.href === s.href && (e.hidden ?? false) === (s.hidden ?? false) &&
        Object.values(destinationKeys).every(k => (e[k] ?? null) === (s[k] ?? null)) &&
        (e[child ? 'description' : 'badge'] ?? null) === (s[child ? 'description' : 'badge'] ?? null) &&
        (child || equal(e.children,s.children,true))
    })
  }
  return equal(expected,saved)
}

export async function readLiveNavigation(req: PayloadRequest, siteId: string) {
  const site = await documentById(req,'site',siteId,'all',false)
  return site._status === 'published' ? { navigation:structuredClone(site.navigation) } : null
}

export async function assertNavigationDraft(
  req: PayloadRequest, siteId: string, expected: unknown, before: Awaited<ReturnType<typeof readLiveNavigation>>,
) {
  const saved = await documentById(req,'site',siteId)
  if (saved._status !== 'draft' || !matchesNavigationDraft(expected,saved.navigation) ||
      !isDeepStrictEqual(before,await readLiveNavigation(req,siteId))) {
    fail('STALE','/navigation','导航顺序或公开版本与预期不符，本次保存已取消')
  }
}
