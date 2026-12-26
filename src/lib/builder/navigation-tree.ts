import { createHmac, randomBytes } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { moduleEnabled } from '../../access/publicSite'
import { record as entry, records, words } from '../design/text'
import { canonical, documentById, fail, fields, id, positive, record, type Issue, type Obj } from './command-utils'
import { destinationKey, destinationKeys, type NavigationChoice, type NavigationRow } from './navigation-contract'
import { navigationOptions } from './navigation-destinations'
import { omitFields } from './omit-fields'
import { hasVisiblePublicationText } from './publication-language'
import { builderSessionScope } from './session'
import { getRevision } from './store'

type Options = Awaited<ReturnType<typeof navigationOptions>>
type Target = Omit<NavigationChoice,'title'|'titleEn'|'published'|'href'>
type Mode = 'draft'|'first'|'live'
const targetFields = Object.values(destinationKeys)
const kindOf = (raw:unknown):raw is keyof typeof destinationKeys => typeof raw === 'string' && Object.hasOwn(destinationKeys,raw)
const rowId = (raw:unknown):raw is string => typeof raw === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(raw)
const wrong = (path:string,message:string):never => fail('INVALID_PLAN',path,message)
const list = (value:unknown,child:boolean,path:string) => {
  if (!Array.isArray(value) || value.length > (child ? 8 : 12)) return wrong(path,child ? '每组最多 8 项二级菜单。' : '主菜单最多 12 项。')
  return value.map(record)
}
function text(value:unknown,limit:number,path:string,required = true) {
  if (value == null && !required) return ''
  if (typeof value !== 'string' || required && !hasVisiblePublicationText(value) ||
      /[\p{Cc}\p{Bidi_Control}\p{Cs}]/u.test(value) || Array.from(value.trim()).length > limit) {
    return wrong(path,'请核对菜单文字，最多 ' + limit + ' 字。')
  }
  return value.trim()
}

function target(row:Obj,path:string):Target {
  const targetKind = row.targetKind
  if (!kindOf(targetKind)) return wrong(path+'/targetKind','请选择一种登记的菜单去向。')
  const field = destinationKeys[targetKind]
  if (targetFields.some(key => key !== field && row[key] != null)) return wrong(path,'一个菜单只能有一种去向。')
  const value = row[field]
  if (field === 'pageId' || field === 'targetSiteId') {
    return {targetKind,[field]:typeof value === 'string' ? Number(id(value)) : positive(value)}
  }
  if (!rowId(value)) return wrong(path+'/'+field,'请从登记的去向中重新选择。')
  return {targetKind,[field]:value}
}

function oldTarget(row:Obj,options:Options,path:string):Target {
  if (kindOf(row.targetKind) && row[destinationKeys[row.targetKind]] != null) return target(row,path)
  // Only an exact unambiguous match may acquire a typed target. Never use
  // the label or a slug supplied with a new write as proof of identity.
  if (!targetFields.some(k => row[k] != null) && typeof row.href === 'string') {
    const matches = [...options.choices.values()].filter(choice =>
      (row.targetKind == null || row.targetKind === choice.targetKind) &&
      (choice.href === row.href || choice.moduleKey === 'news' && row.href === '/news'))
    if (matches.length === 1) return target({...matches[0]},path)
  }
  return wrong(path,'原导航无法唯一对应到已登记的去向，已保留原记录。')
}

function copyRows(tree:unknown,options:Options) {
  const seen = new Set<string>()
  function copy(value:unknown,path:string,child:boolean):Obj[] {
    return list(value ?? [],child,path).map((row,i) => {
      const at = path+'/'+i
      const extra = child ? 'description' : 'badge'
      const allowed = ['id','label','targetKind','href','hidden',extra,...targetFields,...(child ? [] : ['children'])]
      if (!rowId(row.id) || seen.has(row.id) || Object.keys(row).some(k => !allowed.includes(k)) ||
          row.hidden != null && typeof row.hidden !== 'boolean') {
        return wrong(at,'原菜单项有重复、缺少稳定编号或含暂不支持的字段。已保留原记录。')
      }
      seen.add(row.id)
      for (const key of ['label',extra]) {
        if (row[key] == null && key === extra) continue
        const pair = fields(row[key],['zh','en'])
        for (const locale of ['zh','en']) {
          if (pair[locale] == null && (key !== 'label' || locale === 'en')) continue
          text(pair[locale],key === 'description' ? 240 : 24,at+'/'+key,key === 'label' && locale === 'zh')
        }
      }
      const dest = oldTarget(row,options,at)
      const next:Obj = {...row,...dest}
      if (!child && row.children != null) next.children = copy(row.children,at+'/children',true)
      return next
    })
  }
  return copy(tree,'/navigation',false)
}
const rowsOf = (value:unknown) => records(value).flatMap(row => [row,...records(row.children)])

export function navigationBasis(req:PayloadRequest,site:Obj,navigation:Obj[],revisionSet:Record<string,number>) {
  const dependencies = Object.fromEntries(Object.entries(revisionSet).filter(([key]) =>
    /^(?:site|page|links|destination)\/[1-9]\d*$/.test(key)))
  const basis = JSON.parse(JSON.stringify({id:site.id,updatedAt:site.updatedAt,navigation,dependencies}))
  const actor = req.user
  if (!actor || !('_sid' in actor) || typeof actor._sid !== 'string' || !actor._sid) fail('LOGIN')
  return createHmac('sha256',req.payload.secret).update('qy/navigation/v1\0')
    .update(builderSessionScope(req.payload.secret,actor,actor._sid)).update('\0').update(canonical(basis)).digest('hex')
}

function issue(path:string,code:string,message:string,warning = false):Issue {
  return {path,code,message,severity:warning ? 'warning' : 'error'}
}

async function resolveRows(req:PayloadRequest,site:Obj,tree:Obj[],mode:Mode,options:Options,revisionSet:Record<string,number>) {
  const issues:Issue[] = []
  const live = mode === 'live'
  const draft = mode === 'draft'
  const english = moduleEnabled(site,'bilingual')
  const pages = new Set<number>()
  if (live) {
    revisionSet['site/'+site.id] = await getRevision(req,'site',String(site.id))
    if (options.homeId) pages.add(options.homeId)
    else issues.push(issue('/site/navigation','MISSING_HOME','请先核对本站已公开的首页。'))
  }
  const unknownIds = Array.from(new Set(rowsOf(tree).flatMap(row =>
    row.targetKind === 'page' && typeof row.pageId === 'number' && !options.pages.has(row.pageId) ? [row.pageId] : [])))
  if (unknownIds.length) {
    // Distinguish a same-site draft from a foreign id without loading another
    // tenant's document or disclosing whether the foreign id exists.
    if (!live) fail('NOT_FOUND')
    const owned = await req.payload.find({req,collection:'pages',draft:true,depth:0,overrideAccess:true,
      where:{and:[{site:{equals:site.id}},{id:{in:unknownIds}}]},pagination:false,limit:0,select:{site:true}})
    if (owned.docs.length !== unknownIds.length || owned.docs.some(p => p.site !== site.id)) fail('NOT_FOUND')
  }
  function resolve(row:Obj,path:string) {
    const dest = target(row,path)
    const key = destinationKey(dest)
    const selected = options.choices.get(key)
    const field = destinationKeys[dest.targetKind]
    if (!selected) {
      row.href = ''
      issues.push(issue(path+'/'+field,dest.targetKind === 'module' ? 'MODULE_OFF' : 'UNAVAILABLE_TARGET',dest.targetKind === 'module'
        ? '该模块未开放或没有注册入口。' : '去向未公开、已失效或不属于本站可用范围，请重新选择。'))
    } else {
      row.href = selected.href
      if (dest.pageId) pages.add(dest.pageId)
      if (live && selected.stamp) revisionSet['destination/'+dest.targetSiteId] = selected.stamp
      if (live && (dest.targetKind === 'site' || dest.targetKind === 'external') && options.linksRevision) {
        revisionSet['links/'+site.id] = options.linksRevision
      }
      if (english && dest.targetKind !== 'module' && !hasVisiblePublicationText(selected.titleEn)) {
        issues.push(issue(path+'/'+field,'UNAVAILABLE_TRANSLATION','去向尚无可用的英文版本。',draft))
      }
      if (draft && dest.pageId && !selected.published && site.siteStatus === 'active') {
        issues.push(issue(path+'/pageId','UNPUBLISHED_TARGET','该页面尚未公开，请先发布页面。',true))
      }
    }
    if (english && !hasVisiblePublicationText(entry(row.label)?.en)) {
      issues.push(issue(path+'/label','MISSING_TRANSLATION','请补英文菜单名称。',draft))
    }
  }
  for (const [i,row] of tree.entries()) {
    const path = '/navigation/'+i
    resolve(row,path)
    for (const [j,child] of records(row.children).entries()) resolve(child,path+'/children/'+j)
  }
  const current = live ? copyRows(site.navigation,options) : undefined
  if (live) {
    // Dropping a destination is itself a reviewed change. An expired old
    // target can be removed without exposing a stale address to the panel.
    for (const row of rowsOf(current)) {
      const dest = target(row,'/navigation')
      const selected = options.choices.get(destinationKey(dest))
      Object.assign(row,{href:selected?.href ?? ''})
      if (selected?.pageId) pages.add(selected.pageId)
      if (selected?.stamp) revisionSet['destination/'+selected.targetSiteId] = selected.stamp
      if ((dest.targetKind === 'site' || dest.targetKind === 'external') && options.linksRevision) {
        revisionSet['links/'+site.id] = options.linksRevision
      }
    }
    for (const key of pages) revisionSet['page/'+key] = await getRevision(req,'page',key)
    revisionSet['navigation/'+navigationBasis(req,site,tree,revisionSet)] = 1
  }
  return {navigation:tree,issues,current}
}

// These inputs are server snapshots in locale:all. An active site's navigation
// always resolves against the public site and pages, even during a draft restore.
export async function reviewNavigation(req:PayloadRequest,site:Obj,tree:unknown,mode:Mode,revisionSet:Record<string,number>) {
  const rows = [...rowsOf(tree),...(mode === 'live' ? rowsOf(site.navigation) : [])]
  const options = await navigationOptions(req,site,mode,
    rows.some(row => row.targetKind == null || row.targetKind === 'site' || row.targetKind === 'external'),
    rows.some(row => row.targetKind == null || row.targetKind === 'anchor'))
  return resolveRows(req,site,copyRows(tree,options),mode,options,revisionSet)
}

export async function navigationEditor(req:PayloadRequest,site:Obj,live:Obj) {
  const options = await navigationOptions(req,site,'draft',true,true,live)
  const navigationChoices = [...options.choices.values()].map(({stamp:_stamp,...choice}) => choice)
  const access = {publicPages:options.publicPages,englishPages:options.englishPages}
  function project(row:Obj,child:boolean):NavigationRow {
    const dest = target(row,'/navigation')
    const found = options.choices.get(destinationKey(dest))
    if (dest.pageId && !options.pages.has(dest.pageId)) fail('NOT_FOUND')
    const extra = child ? 'description' : 'badge'
    return {id:String(row.id),...dest,href:found?.href ?? '',hidden:row.hidden === true,
      label:words(entry(row.label)?.zh),labelEn:words(entry(row.label)?.en),
      [extra]:words(entry(row[extra])?.zh),[extra+'En']:words(entry(row[extra])?.en),
      ...(!child && {children:records(row.children).map(row => project(row,true))})}
  }
  try {
    const navigation = copyRows(site.navigation,options).map(row => project(row,false))
    return {navigation,navigationChoices,...access}
  } catch (error) {
    if (!(error instanceof Error) || !['INVALID_PLAN','FORMAT','NOT_FOUND'].includes(error.message)) throw error
    return {navigationChoices,...access,navigationWarning:'现有导航含无法安全转换的目标或字段，原菜单已保留。请先核对原记录。'}
  }
}

export async function planNavigationDraft(req:PayloadRequest,site:Obj,input:unknown):Promise<{changes:Obj;issues:Issue[]}> {
  const options = await navigationOptions(req,site,'draft',true,true)
  const original = copyRows(site.navigation,options)
  const prior = new Map(rowsOf(original).map(row => [row.id,row]))
  const used = new Set<string>()
  function change(value:unknown,path:string,child:boolean):Obj[] {
    return list(value,child,path).map((data,i) => {
      const at = path+'/'+i
      const extra = child ? 'description' : 'badge'
      fields(data,['id','label','targetKind','hidden','href',extra,...targetFields,...(child ? [] : ['children'])])
      const previous = prior.get(data.id)
      if ('id' in data && (!previous || !rowId(data.id) || used.has(data.id))) fail('STALE',at+'/id','菜单项已变化，请重新载入。')
      const key = previous ? String(previous.id) : randomBytes(12).toString('hex')
      used.add(key)
      if ('hidden' in data && typeof data.hidden !== 'boolean') fail('FORMAT')
      const dest = target(data,at)
      if (targetFields.some(k => k !== destinationKeys[dest.targetKind] && Object.hasOwn(data,k))) {
        return wrong(at,'请仅提交所选菜单去向的编号。')
      }
      const row:Obj = {id:key,targetKind:dest.targetKind,hidden:data.hidden ?? previous?.hidden ?? false}
      for (const k of targetFields) row[k] = dest[k] ?? null
      row.label = {...entry(previous?.label),zh:text(data.label,24,at+'/label')}
      const old = entry(previous?.badge ?? previous?.description)
      const limit = child ? 240 : 24
      const zh = extra in data ? text(data[extra],limit,at+'/'+extra,false) : text(old?.zh,limit,at+'/'+extra,false)
      text(old?.en,limit,at+'/'+extra,false)
      row[extra] = {...old,zh:zh || null}
      if (!child) {
        if (previous && records(previous.children).length && !Object.hasOwn(data,'children')) {
          return wrong(at+'/children','请明确提交完整的二级菜单，或以空列表确认移除。')
        }
        row.children = change(data.children ?? [],at+'/children',true)
      }
      return row
    })
  }
  const next = change(input,'/navigation',false)
  const result = await resolveRows(req,site,next,'draft',options,{})
  const blocker = result.issues.find(i => i.severity === 'error')
  if (blocker) fail('INVALID_PLAN',blocker.path,blocker.message)
  return {changes:{navigation:result.navigation},issues:result.issues}
}

// Normalize only the nullable SQL columns of these two arrays. All other
// fields, row ids, order, ownership and translations are compared exactly.
export function navigationContent(tree:unknown,child = false):Obj[] {
  return list(tree ?? [],child,'/navigation').map(row => {
    const copy:Obj = {...row,hidden:row.hidden ?? false}
    for (const key of targetFields) if (copy[key] == null) delete copy[key]
    for (const key of ['label',child ? 'description' : 'badge']) {
      const pair = {...entry(copy[key])}
      if (copy[key] != null && !entry(copy[key])) fail('STALE')
      for (const lang of ['zh','en']) if (pair[lang] == null) delete pair[lang]
      copy[key] = pair
    }
    if (!child) copy.children = navigationContent(row.children,true)
    return copy
  })
}

export async function assertNavigationWrite(req:PayloadRequest,siteId:string,before:Obj,live:Obj,tree:unknown) {
  const after = await documentById(req,'site',siteId,'all')
  const current = await documentById(req,'site',siteId,'all',false)
  function rest(doc:Obj) {
    return omitFields(doc,'navigation','updatedAt','_version','_status')
  }
  if (after._status !== 'draft' || !isDeepStrictEqual(rest(before),rest(after)) ||
      !isDeepStrictEqual(navigationContent(tree),navigationContent(after.navigation)) || !isDeepStrictEqual(live,current)) {
    fail('STALE','/navigation','菜单顺序、翻译或其他站点字段变化，已取消本次保存。')
  }
}
