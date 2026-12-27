import { isDeepStrictEqual } from 'node:util'
import { saveVersion, type PayloadRequest } from 'payload'
import { can, hasPlatform } from '../../access/policy'
import { record as entry, records, words } from '../design/text'
import {
  CommandError, documentById, fail, fields, id, key, positive, record, requireGrant, save, scoped,
  type Issue, type Language, type Obj,
} from './command-utils'
import { compareFooter, footerIssues } from './footer-release'
import { destinationKeys } from './navigation-contract'
import { assertNavigationWrite, navigationContent, reviewNavigation } from './navigation-tree'
import { changedSiteFields, siteFieldPath, siteReleaseProjection } from './operation-scope'
import { hasVisiblePublicationText } from './publication-language'
import type { Mutation } from './request'
import { appendEvent, expectRevision, getRevision } from './store'

type Projection = ReturnType<typeof siteReleaseProjection>
type Change = { path:string; label:string; before:string; after:string }
type MenuRow = { id:string; position:string; label:{ zh:string; en:string }; href:string; hidden:boolean }
const textFields = { label:'名称', badge:'角标', description:'说明' } as const

function rows(tree: unknown) {
  const result = new Map<string,{ row:Obj; path:string; view:MenuRow }>()
  function visit(value:unknown, prefix:string, parent = '') {
    for (const [i,row] of records(value).entries()) {
      const position = parent + (i + 1)
      const path = prefix + '/' + i
      const id = words(row.id)
      const label = entry(row.label)
      const view = { id, position, label:{ zh:words(label?.zh), en:words(label?.en) },
        href:words(row.href), hidden:row.hidden === true }
      result.set(id || path,{ row, path, view })
      if (!parent) visit(row.children,path + '/children',position + '.')
    }
  }
  visit(tree,'/navigation')
  return result
}

// Match identities before comparing positions. A move keeps its translations
// and destination even when both the parent and the row number have changed.
export function compareNavigation(current: unknown, draft: unknown) {
  const from = rows(current), to = rows(draft)
  const navigationChanges: Change[] = []
  for (const rowId of new Set([...to.keys(),...from.keys()])) {
    const a = from.get(rowId), b = to.get(rowId)
    const { view, path:positionPath } = b ?? a!
    // A removed item and its replacement may occupy the same position.
    // Preserve both in the field map and on a return-to-field request.
    const path = b ? positionPath : positionPath.replace('/navigation/','/navigation/removed/')
    const heading = '菜单 ' + view.position + ' · '
    function change(field:string, label:string, before?:string, after?:string) {
      if (before !== after) navigationChanges.push({ path:path + field, label:heading + label,
        before:before || (a ? '未设置' : '未添加'), after:after || (b ? '未设置' : '已移除') })
    }
    change('', '位置',a?.view.position,b?.view.position)
    change('/hidden','显示',a && (a.view.hidden ? '隐藏' : '显示'),b && (b.view.hidden ? '隐藏' : '显示'))
    change('/href','去向',a?.view.href,b?.view.href)
    if (a && b && a.view.href === b.view.href && (a.row.targetKind !== b.row.targetKind ||
        Object.values(destinationKeys).some(k => (a.row[k] ?? null) !== (b.row[k] ?? null)))) {
      const target = (row:Obj) => {
        const kind = row.targetKind as keyof typeof destinationKeys
        return Object.hasOwn(destinationKeys,kind)
          ? ({ page:'页面', module:'模块', site:'互链站点', external:'已核链接', anchor:'锚点' })[kind] +
            ' · ' + String(row[destinationKeys[kind]]) : '旧链接'
      }
      change('/targetKind','目标',target(a.row),target(b.row))
    }
    for (const [field,label] of Object.entries(textFields)) for (const lang of ['zh','en'] as const) {
      const before = words(entry(a?.row[field])?.[lang]), after = words(entry(b?.row[field])?.[lang])
      change('/' + field + '/' + lang,(lang === 'zh' ? '中文' : '英文') + label,before,after)
    }
  }
  return { navigationChanges, navigation:{
    current:[...from.values()].map(item => item.view), draft:[...to.values()].map(item => item.view),
  } }
}

function conflict(keys: string[]): never {
  throw new CommandError('STALE',keys.map(key => ({ path:siteFieldPath(key),code:'STALE',
    message:'无法无损保留其他字段的草稿，本次没有生效。请重新核对。',severity:'error' })))
}

/** Always resolve links against the public shell, even when a new module or
 * language is being prepared. A pending switch to English also needs labels. */
export async function navigationCandidate(req: PayloadRequest, live: Obj, latest: Obj, tree:unknown,
  revisionSet: Record<string,number>) {
  if (!Array.isArray(tree)) fail('INVALID_PLAN','/navigation','当前版本未保存完整的菜单树。')
  const result = await reviewNavigation(req,live,tree,'live',revisionSet)
  if (record(live.enabledModules).bilingual !== true && record(latest.enabledModules).bilingual === true) {
    for (const { path,view } of rows(result.navigation).values()) {
      if (!hasVisiblePublicationText(view.label.en)) result.issues.push({ path:path + '/label/en',
        code:'MISSING_TRANSLATION', severity:'error', message:'请补英文菜单名称。' })
    }
  }
  return result
}

export async function planSiteRelease(req: PayloadRequest, siteId:string, scope:'appearance'|'navigation'|'footer',
  revisionSet: Record<string,number>, issues:Issue[], compare:boolean,
  redesign?:{navigation:Obj[];retained:Obj[]}) {
  if (scope === 'navigation' || scope === 'footer') requireGrant(req,siteId,'site','configure')
  const live = await documentById(req,'site',siteId,'all',false)
  const latest = await documentById(req,'site',siteId,'all')
  const bilingual = record(live.enabledModules).bilingual === true || record(latest.enabledModules).bilingual === true
  let projection: Projection
  let summary: (Partial<ReturnType<typeof compareNavigation>> & { footerChanges?:Change[] }) | undefined
  if (scope === 'navigation') {
    const tree = redesign?.navigation ?? latest.navigation
    const candidate = await navigationCandidate(req,live,latest,tree,revisionSet)
    projection = siteReleaseProjection(live,latest,{ scope,navigation:candidate.navigation })
    if (redesign && latest._status==='draft' &&
        !isDeepStrictEqual(navigationContent(live.navigation),navigationContent(latest.navigation)) &&
        !isDeepStrictEqual(navigationContent(candidate.navigation),navigationContent(redesign.retained))) {
      projection.retained.navigation = redesign.retained
      projection.pending.push('navigation')
    }
    issues.push(...candidate.issues)
    if ((!redesign && latest._status !== 'draft') ||
        isDeepStrictEqual(navigationContent(live.navigation),navigationContent(tree))) {
      issues.push({path:'/navigation',code:'NO_CHANGE',severity:'error',message:'当前没有待生效的菜单改动。'})
    }
    if (compare) summary = compareNavigation(candidate.current,candidate.navigation)
  } else if (scope === 'footer') {
    projection = siteReleaseProjection(live,latest,{scope})
    const footerChanges = compareFooter(live,projection.published)
    issues.push(...footerIssues(projection.published))
    if (latest._status !== 'draft' || !footerChanges.length) {
      issues.push({path:'/footer/copyright',code:'NO_CHANGE',severity:'error',message:'当前没有待生效的页脚版权改动。'})
    }
    if (!bilingual && footerChanges.some(change => change.path.endsWith('/en'))) {
      issues.push({path:'/locales',code:'LOCALE_SCOPE',severity:'error',message:'本站尚未启用英文，无法发布英文版权声明。'})
    }
    if (compare) summary = { footerChanges }
  } else projection = siteReleaseProjection(live,latest,{scope})
  const { conflicts,pending } = projection
  for (const name of pending) {
    if ((['listed','directoryGroup'].includes(name) && !hasPlatform(req.user,'directory')) ||
        (name === 'filing' && !can(req.user,'configure',siteId,'sites')) ||
        (name === 'navigation' && !can(req.user,'configure',siteId,'sites') &&
          !can(req.user,'read',siteId,'pages'))) conflicts.push(name)
  }
  if (conflicts.length) conflict([...new Set(conflicts)])
  if (scope === 'appearance' && !changedSiteFields(live,projection.published).length) {
    issues.push({path:'/theme',code:'NO_CHANGE',severity:'error',message:'当前没有待生效的外观改动，其他草稿不会随外观发布。'})
  }
  return { projection,summary,bilingual,live }
}

function assertReadback(expected:Obj, actual:Obj, status:'published'|'draft') {
  const changed = changedSiteFields(expected,actual).filter(key => key !== 'navigation' ||
    !isDeepStrictEqual(navigationContent(expected.navigation),navigationContent(actual.navigation)))
  if (actual._status !== status) changed.push('_status')
  if (changed.length) conflict(changed)
}

async function applyProjection(req:PayloadRequest, siteId:string, base:number, changes:Obj) {
  const localized = ['navigation','name','shortName','industrySector','tagline','overview','contact','footer','seo']
  if (!localized.some(name => Object.hasOwn(changes,name))) {
    return save(req,'site',siteId,base,structuredClone(changes),'zh',true)
  }
  const previous = req.locale
  const { locale: _locale, ...options } = scoped(req)
  await expectRevision(req,'site',siteId,base)
  try {
    // All localized columns must move with their original row IDs. Otherwise
    // an unpublished English edit can leak through an appearance publish.
    req.locale = 'all'
    const saved = await req.payload.update({ ...options, collection:'sites',id:+siteId,
      draft:false,overrideLock:false,data:{ ...structuredClone(changes),_status:'published' } })
    if (String(saved.id) !== siteId || saved._status !== 'published') fail('RETRY_LATER')
  } finally { req.locale = previous }
  return getRevision(req,'site',siteId)
}

/** Publish through Payload's normal access, document lock, validation, hooks
 * and single revision CAS. Reattach only the server-read pending draft as a
 * Payload version in the same transaction, without a second logical edit. */
export async function publishSiteProjection(req: PayloadRequest, siteId:string, base:number, plan:Projection) {
  const { changes, published, retained, pending } = plan
  requireGrant(req,siteId,'site','publish')
  const revision = await applyProjection(req,siteId,base,changes)
  if (revision !== base + 1) fail('RETRY_LATER')
  if (pending.length) {
    await saveVersion({ payload:req.payload,req,collection:req.payload.collections.sites.config,
      id:+siteId,operation:'update',draft:true,returning:false,
      docWithLocales:{ ...structuredClone(retained),_status:'draft' } })
    // The adapter orders the latest pointer by timestamp. An ambiguous head
    // cannot safely serve as the next editor's base even if one read matches.
    const head = await req.payload.findVersions({ ...scoped(req,'all'),collection:'sites',limit:2,
      where:{ and:[{parent:{equals:+siteId}},{latest:{equals:true}}] } })
    if (head.docs.length !== 1 || head.docs[0].version?._status !== 'draft') conflict(pending)
  }
  assertReadback(published,await documentById(req,'site',siteId,'all',false),'published')
  assertReadback(retained,await documentById(req,'site',siteId,'all'),pending.length ? 'draft' : 'published')
  return revision
}

export async function restoreNavigation(req:PayloadRequest, siteId:string, body:Obj, requestId:string):Promise<Mutation> {
  fields(body,['requestId','baseRevision','objectId','scope','versionId'])
  if (key(body.requestId) !== requestId || body.scope !== 'navigation') fail('FORMAT')
  if (id(body.objectId) !== siteId) fail('NOT_FOUND')
  requireGrant(req,siteId,'site','configure')
  requireGrant(req,siteId,'site','restore')
  const base = positive(body.baseRevision)
  const current = await documentById(req,'site',siteId,'all')
  if (await getRevision(req,'site',siteId) !== base) fail('STALE','/baseRevision','站点已变化，请重新核对历史差异。')
  const versionId = id(body.versionId)
  const source = await req.payload.findVersionByID({ ...scoped(req,'all'),collection:'sites',
    id:versionId,disableErrors:true })
  if (!source || String(source.id) !== versionId || String(source.parent) !== siteId || !source.version) fail('NOT_FOUND')
  const historical = record(source.version)
  if (historical.designVersion !== 'v1' || (historical._status !== 'draft' && historical._status !== 'published')) {
    fail('INVALID_PLAN','/versionId','此版本无法安全恢复。')
  }
  const live = await documentById(req,'site',siteId,'all',false)
  if (live.siteStatus !== 'active' || live._status !== 'published') fail('STALE','/scope','站点当前未开放。')
  const { navigation,issues } = await navigationCandidate(req,live,current,historical.navigation,{})
  if (issues.some(row => row.severity === 'error')) throw new CommandError('INVALID_PLAN',issues)
  const prior = await navigationCandidate(req,live,current,current.navigation,{})
  const diff = compareNavigation(prior.navigation,navigation).navigationChanges.map(({path}) => ({path}))
  if (!diff.length) fail('INVALID_PLAN','/versionId','没有可恢复的差异。')
  const revision = await save(req,'site',siteId,base,{ navigation:structuredClone(navigation) },'all')
  if (revision !== base + 1) fail('RETRY_LATER')
  await assertNavigationWrite(req,siteId,current,live,navigation)
  const locales:Language[] = record(live.enabledModules).bilingual || record(current.enabledModules).bilingual
    ? ['zh','en'] : ['zh']
  const eventId = await appendEvent(req,{ actorId:req.user!.id,siteId,requestId,action:'restore',
    objectKind:'site',objectId:siteId,fromRev:base,toRev:revision,outcome:'success',
    details:JSON.stringify({ scope:'navigation',versionId,locales,paths:diff.map(row => row.path) }) })
  return { siteId,result:{ revision,eventId,diff,issues } }
}
