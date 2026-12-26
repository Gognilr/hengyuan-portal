import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { record as entry } from '../design/text'
import { documentById, fail, fields, positive, record, requireGrant, save, type Language, type Obj } from './command-utils'
import { destinationKeys, type NavigationRow } from './navigation-contract'
import { reviewNavigation } from './navigation-tree'
import { hasVisiblePublicationText } from './publication-language'
import { appendEvent, getRevision } from './store'
import type { Mutation } from './request'

const navId = (value: unknown): value is string =>
  typeof value === 'string' && !/\s/u.test(value) && /^[a-zA-Z0-9_-]{1,64}$/.test(value)
const navPage = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

function copyText(value: unknown, limit: number, path: string) {
  if (typeof value !== 'string' || !hasVisiblePublicationText(value) ||
      /[\p{Cc}\p{Bidi_Control}\uD800-\uDFFF]/u.test(value) || Array.from(value.trim()).length > limit) {
    fail('INVALID_PLAN',path,'请填写非空文字，文字长度或格式须符合限制')
  }
  return value.trim()
}
function versionContent(doc: Obj) {
  const { updatedAt: _updated, _status, _version, ...content } = doc
  return content
}
function localized(v: unknown) {
  const root = entry(v)
  if (!root || !hasVisiblePublicationText(root.zh) ||
      (root.en != null && typeof root.en !== 'string')) {
    fail('STALE','/locale','没有可安全区分中文与英文的原记录，请重新载入')
  }
  return root as Obj
}
function requiredArray(value: unknown, max: number, path: string) {
  if (value == null) return []
  if (!Array.isArray(value) || value.length > max) fail('STALE',path,'原导航结构与预期不符，请重新载入')
  return value.map(record)
}

type Child = { id: string; pageId: number; label: string }
type Parent = Child & { children: Child[] }

/** Only send the requested language and opaque navigation IDs to an already
 * authorized site manager. Missing English is empty in the editor, not a zh fallback. */
export function projectSiteTranslation(
  snapshot: Obj, locale: Language, revision: number, allowedPageIds: ReadonlySet<number>,
) {
  const text = (v: unknown) => {
    const found = entry(v)?.[locale]
    return typeof found === 'string' ? found : ''
  }
  const seen = new Set<string>()
  function nav(value: unknown, child: true): Child[] | undefined
  function nav(value: unknown, child: false): Parent[] | undefined
  function nav(value: unknown, child: boolean): (Child | Parent)[] | undefined {
    if (value == null) return []
    if (!Array.isArray(value) || value.length > (child ? 8 : 12)) return
    const rows: (Child | Parent)[] = []
    for (const input of value) {
      const row = entry(input)
      if (!row || row.targetKind !== 'page' || !navId(row.id) || seen.has(row.id) ||
          !navPage(row.pageId) || !allowedPageIds.has(row.pageId) ||
          !hasVisiblePublicationText(entry(row.label)?.zh)) return
      seen.add(row.id)
      const item = { id:row.id,pageId:row.pageId,label:text(row.label) }
      if (child) {
        if (row.children != null) return
        rows.push(item)
      } else {
        const children = nav(row.children,true)
        if (!children) return
        rows.push({ ...item,children })
      }
    }
    return rows
  }
  const navigation = nav(snapshot.navigation,false)
  return { locale,revision,name:text(snapshot.name),shortName:text(snapshot.shortName),navigation }
}

/** Build the only possible expected all-locale snapshot and the Payload en
 * write from the trusted current snapshots. Request rows carry IDs and optional
 * English text only, never a target, order, locale map or arbitrary child data. */
export function planSiteEnglishChange(all: Obj, en: Obj, input: unknown) {
  const draft = fields(input,['name','shortName','navigation'])
  const expected = structuredClone(versionContent(all))
  const changes: Obj = {}
  function changeText(original: Obj, key: string, data: Obj, request: Obj, size: number, path: string) {
    if (!Object.hasOwn(request,key)) return false
    const pair = localized(original[key])
    const text = copyText(request[key],size,path)
    if (pair.en === text) return false
    original[key] = { ...pair,en:text }
    data[key] = text
    return true
  }
  for (const [key,limit] of [['name',120],['shortName',32]] as const) {
    if (Object.hasOwn(draft,key) && (entry(all[key])?.en ?? null) !== (en[key] ?? null)) {
      fail('STALE','/'+key,'英文站名与当前版本不一致，请重新载入')
    }
    changeText(expected,key,changes,draft,limit,'/'+key)
  }

  if (Object.hasOwn(draft,'navigation')) {
    const seen = new Set<string>()
    let changed = false
    function rows(shared: unknown, currentEn: unknown, patch: unknown, path: string, child: boolean): Obj[] {
      const max = child ? 8 : 12
      const left = requiredArray(shared,max,path)
      const right = requiredArray(currentEn,max,path)
      if (!Array.isArray(patch) || left.length !== right.length || patch.length !== left.length) {
        fail('STALE',path,'导航数量、顺序和父子关系必须与当前版本一致')
      }
      return left.map((prior,i) => {
        const saved = right[i]
        const at = path + '/' + i
        const extra = child ? 'description' : 'badge'
        const sent = fields(patch[i],child ? ['id','label',extra] : ['id','label',extra,'children'])
        if (!navId(prior.id) || seen.has(prior.id) || sent.id !== prior.id || saved.id !== prior.id ||
            typeof prior.targetKind !== 'string' || !Object.hasOwn(destinationKeys,prior.targetKind) ||
            saved.targetKind !== prior.targetKind || saved.hidden !== prior.hidden ||
            prior[destinationKeys[prior.targetKind as NavigationRow['targetKind']]] == null ||
            Object.values(destinationKeys).some(k => (prior[k] ?? null) !== (saved[k] ?? null)) ||
            typeof prior.href !== 'string' || saved.href !== prior.href ||
            (child && (prior.children != null || saved.children != null))) {
          fail('STALE',at,'导航目标或行身份变化，请重新载入后再补译')
        }
        seen.add(prior.id)
        const pair = localized(prior.label)
        if ((saved.label ?? null) !== (pair.en ?? null)) fail('STALE',at,'英文导航与版本不一致，请重新载入')
        const next = { ...saved }
        if (changeText(prior,'label',next,sent,24,at+'/label')) changed = true
        if (Object.hasOwn(sent,extra)) {
          const original = prior[extra] == null ? {} : fields(prior[extra],['zh','en'])
          if ((original.en ?? null) !== (saved[extra] ?? null)) fail('STALE',at+'/'+extra,'英文说明已变更，请重新载入。')
          const value = sent[extra] === '' ? null : copyText(sent[extra],child ? 240 : 24,at+'/'+extra)
          if ((original.en ?? null) !== value) {
            prior[extra] = {...original,en:value}
            next[extra] = value
            changed = true
          }
        }
        if (!child) {
          const children = rows(prior.children,saved.children,sent.children,at+'/children',true)
          next.children = children
        }
        return next
      })
    }
    const nav = rows(expected.navigation,en.navigation,draft.navigation,'/navigation',false)
    if (changed) changes.navigation = nav
  }
  if (!Object.keys(changes).length) fail('INVALID_PLAN','/changes','请填写至少一项新的英文文字')
  return { changes,expected }
}

// SQLite stores the site, each parent and each child in separate locale rows.
// A first English write materializes NULL for the other columns of that row.
// Never apply this rule to a whole group, an arbitrary locale map or a public copy.
function localizedRows(doc: Obj) {
  const contact = entry(doc.contact), footer = entry(doc.footer), seo = entry(doc.seo)
  const rows = new Map<string,unknown[]>()
  rows.set('site',[doc.name,doc.shortName,doc.industrySector,doc.tagline,doc.overview,
    contact?.address,contact?.workHours,footer?.copyright,seo?.metaTitle,seo?.metaDescription,seo?.metaKeywords])
  if (Array.isArray(doc.navigation)) for (const value of doc.navigation) {
    const parent = entry(value)
    if (!parent || !navId(parent.id)) continue
    rows.set('navigation/'+parent.id,[parent.label,parent.badge])
    if (Array.isArray(parent.children)) for (const item of parent.children) {
      const child = entry(item)
      if (child && navId(child.id)) {
        rows.set('navigation/'+parent.id+'/'+child.id,[child.label,child.description])
      }
    }
  }
  return rows
}

export function matchesSiteEnglishDraft(actual: Obj, expected: Obj, before?: Obj) {
  if (actual._status !== 'draft') return false
  const saved = versionContent(actual)
  const target = versionContent(expected)
  if (isDeepStrictEqual(saved,target)) return true

  const materialized = structuredClone(target)
  const originals = before && localizedRows(before)
  const returned = localizedRows(saved)
  for (const [key,columns] of localizedRows(materialized)) {
    const prior = originals?.get(key)
    const observed = returned.get(key)
    if (!observed || !columns.some(column => hasVisiblePublicationText(entry(column)?.en))) continue
    if (originals && (!prior || prior.some(column => Object.hasOwn(entry(column) ?? {},'en')))) continue
    columns.forEach((column,i) => {
      const pair = entry(column)
      if (pair && Object.hasOwn(pair,'zh') && !Object.hasOwn(pair,'en') && entry(observed[i])?.en === null) {
        Object.assign(pair,{ en:null })
      }
    })
  }
  return isDeepStrictEqual(saved,materialized)
}

export async function saveSiteEnglishDraft(req: PayloadRequest, siteId: string, body: Obj, requestId: string): Promise<Mutation> {
  requireGrant(req,siteId,'site')
  const base = positive(body.baseRevision)
  if (await getRevision(req,'site',siteId) !== base) {
    fail('STALE','/baseRevision','站点草稿已更新，请重新载入中英文版本')
  }
  const all = await documentById(req,'site',siteId,'all')
  if (entry(all.enabledModules)?.bilingual !== true) fail('INVALID_PLAN','/locale','本站未启用英文')
  const en = await documentById(req,'site',siteId,'en')
  const { changes,expected } = planSiteEnglishChange(all,en,body.changes)
  const review = changes.navigation ? await reviewNavigation(req,all,expected.navigation,'draft',{}) : undefined
  const problem = review?.issues.find(row => row.severity === 'error')
  if (problem) fail('INVALID_PLAN',problem.path,problem.message)
  const before = structuredClone(await documentById(req,'site',siteId,'all',false))
  const next = await save(req,'site',siteId,base,changes,'en')
  if (next !== base + 1) fail('RETRY_LATER')
  const after = await documentById(req,'site',siteId,'all')
  if (!matchesSiteEnglishDraft(after,expected,all)) {
    fail('STALE','/locale','中英文草稿或共用字段与预期不符，本次保存已回滚')
  }
  if (!isDeepStrictEqual(before,await documentById(req,'site',siteId,'all',false))) {
    fail('STALE','/locale/public','站点公开记录发生变化，本次保存已回滚')
  }
  await appendEvent(req,{ actorId:req.user!.id,siteId,requestId,action:'save-site-en',objectKind:'site',
    objectId:siteId,fromRev:base,toRev:next,outcome:'success' })
  return { siteId,result:{revision:next,issues:review?.issues ?? []} }
}
