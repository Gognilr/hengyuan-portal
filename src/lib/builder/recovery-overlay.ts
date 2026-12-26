import type { PayloadRequest } from 'payload'
import { record as entry, records, words } from '../design/text'
import {
  CommandError, documentById, fail, fields, id, language, positive, record, requireGrant, scoped,
  type Language, type Obj,
} from './command-utils'
import { siteDraft } from './draft'
import { readDraftPathEffect } from './draft-effects'
import { footerRecovery } from './footer-release'
import { recoveryPageDraft, selectRecovery } from './history-restore'
import { compareNavigation, navigationCandidate } from './navigation-release'
import { appearanceKeys } from './operation-scope'
import { getRevision } from './store'

export type RecoverySelection = {
  scope:'page'|'appearance'|'navigation'|'footer'
  objectId:string; versionId:string; baseRevision:number; groups?:string[]
}
type View = {site:Obj;page:Obj}

function menu(tree:unknown,locale:Language,child = false):Obj[] {
  return records(tree).map(row => ({
    ...row,label:words(entry(row.label)?.[locale]),
    ...(child ? {description:words(entry(row.description)?.[locale])} : {
      badge:words(entry(row.badge)?.[locale]),children:menu(row.children,locale,true),
    }),
  }))
}

// Keep even the current side on the public shell. An unrelated unpublished
// phone, module, registration, logo or menu must not appear in this comparison.
async function siteViews(req:PayloadRequest,siteId:string,locale:Language,live:Obj,
  selection:RecoverySelection,historical:Obj) {
  const current = await documentById(req,'site',siteId,'all')
  const {scope,groups} = selection
  if (scope === 'appearance') {
    const patch = selectRecovery('appearance',current,historical,undefined,groups)
    const {changes} = await siteDraft(req,await documentById(req,'site',siteId),patch.changes)
    const before = {...live}
    for (const name of appearanceKeys) {
      if (Object.hasOwn(current,name)) before[name] = current[name]
      else delete before[name]
    }
    return {before,after:{...before,...changes}}
  }
  const published = await documentById(req,'site',siteId,'all',false)
  if (scope === 'footer') {
    const {expected} = footerRecovery(published,current,historical,groups)
    const project = (doc:Obj) => ({...live,footer:{...entry(live.footer),
      copyright:entry(entry(doc.footer)?.copyright)?.[locale] ?? null}})
    return {before:project(current),after:project(expected)}
  }
  if (scope !== 'navigation' || groups !== undefined) fail('FORMAT')
  const next = await navigationCandidate(req,published,current,historical.navigation,{})
  if (next.issues.some(issue => issue.severity === 'error')) throw new CommandError('INVALID_PLAN',next.issues)
  const prior = await navigationCandidate(req,published,current,current.navigation,{})
  if (!compareNavigation(prior.navigation,next.navigation).navigationChanges.length) {
    fail('INVALID_PLAN','/versionId','没有可恢复的差异。')
  }
  return {before:{...live,navigation:menu(prior.navigation,locale)},after:{...live,navigation:menu(next.navigation,locale)}}
}

// Bilingual recovery proves either a Chinese-only substitution or an image
// change on the exact same rows. Never copy a Chinese row into an English page.
function englishImages(current:Obj,layout:unknown) {
  if (!Array.isArray(layout) || !Array.isArray(current.layout) || current.layout.length !== layout.length) fail('STALE')
  const rows = layout.map(record)
  const next = current.layout.map((input,i) => {
    const before = record(input), source = rows[i]
    if (before.id !== source.id || before.blockKey !== source.blockKey || before.blockType !== source.blockType) {
      fail('STALE','/layout','英文区段已变化，请重新核对。')
    }
    const row = {...before}
    for (const key of ['imageSlots','media','mobileMedia','focalX','focalY','mobileFocalX','mobileFocalY']) {
      if (Object.hasOwn(source,key)) row[key] = source[key]
      else delete row[key]
    }
    return row
  })
  return {...current,layout:next}
}

async function pageView(req:PayloadRequest,siteId:string,pageId:string,locale:Language,site:Obj,page:Obj,
  historical:Obj,bilingual:boolean,groups?:string[]) {
  if (String(historical.site) !== siteId) fail('NOT_FOUND')
  const zh = locale === 'zh' ? page : await documentById(req,'page',pageId,'zh')
  const all = bilingual ? await documentById(req,'page',pageId,'all') : undefined
  if (String(zh.site) !== siteId || all && String(all.site) !== siteId) fail('NOT_FOUND')
  const patch = selectRecovery('page',zh,historical,all,groups)
  const {changes} = await recoveryPageDraft(req,site,zh,patch,true)
  await readDraftPathEffect(req,{siteId,site,pageId,page:zh,changes,locale:'zh'})
  if (locale === 'en') return patch.images ? englishImages(page,changes.layout) : page
  const restored = {...page,...changes}
  for (const key of ['pageHero','seo']) if (Object.hasOwn(changes,key)) {
    restored[key] = {...entry(page[key]),...entry(changes[key])}
  }
  return restored
}

/** Purely a read projection. A restore must resolve the version, grants,
 * references and selection again and allocate its own persistent row IDs. */
export async function recoveryOverlay(req:PayloadRequest,siteId:string,pageId:string,locale:Language,
  selection:RecoverySelection):Promise<{current:View;restored:View}> {
  fields(selection,['scope','objectId','versionId','baseRevision','groups'])
  const {scope,groups} = selection
  if (!['page','appearance','navigation','footer'].includes(scope)) fail('FORMAT')
  const kind = scope === 'page' ? 'page' : 'site'
  const objectId = id(selection.objectId), versionId = id(selection.versionId)
  if (objectId !== (kind === 'page' ? id(pageId) : id(siteId))) fail('NOT_FOUND')
  requireGrant(req,siteId,kind,'restore',objectId)
  if (kind === 'page') requireGrant(req,siteId,'page','restore')
  if (scope === 'navigation' || scope === 'footer') requireGrant(req,siteId,'site','configure')
  requireGrant(req,siteId,'page','preview',id(pageId),language(locale))
  const site = await documentById(req,'site',siteId,locale,false)
  const page = await documentById(req,'page',pageId,locale,kind === 'page')
  if (String(page.site) !== siteId || site._status !== 'published' || site.siteStatus !== 'active' ||
      (locale === 'en' && record(site.enabledModules).bilingual !== true) ||
      (kind === 'site' && (page._status !== 'published' || page.isHome !== true ||
        page.pageRole !== 'home' || page.slug !== 'home'))) fail('NOT_FOUND')
  if (await getRevision(req,kind,objectId) !== positive(selection.baseRevision)) {
    fail('STALE','/baseRevision','当前稿已变化，请重新核对历史差异。')
  }
  const draft = kind === 'page' ? await documentById(req,'site',siteId,'zh') : undefined
  const bilingual = record(site.enabledModules).bilingual === true || !!draft && record(draft.enabledModules).bilingual === true
  const source = await req.payload.findVersionByID({
    ...scoped(req,kind === 'site' || bilingual ? 'all' : 'zh'),collection:kind === 'page' ? 'pages' : 'sites',
    id:versionId,disableErrors:true,
  })
  if (!source || String(source.id) !== versionId || String(source.parent) !== objectId || !source.version) fail('NOT_FOUND')
  const historical = record(source.version)
  if ((historical._status !== 'draft' && historical._status !== 'published') ||
      (kind === 'site' && historical.designVersion !== 'v1')) {
    fail('INVALID_PLAN','/versionId','此版本无法安全恢复。')
  }
  if (draft) {
    const after = await pageView(req,siteId,pageId,locale,draft,page,historical,bilingual,groups)
    return {current:{site,page},restored:{site,page:after}}
  }
  const {before,after} = await siteViews(req,siteId,locale,site,selection,historical)
  return {current:{site:before,page},restored:{site:after,page}}
}
