import type { PayloadRequest } from 'payload'
import { isDeepStrictEqual } from 'node:util'
import { siteManagement } from '../../access/site-management'
import { businessKeys, completeModules, type Switches } from '../site/module-catalog'
import { readCatalogueTerms } from '../site/catalogue-contract'
import { carbonProcurementPage, ruilaiProcurementPage } from '../site/routes'
import { records } from '../design/text'
import { moduleKeys as navigationModules } from './navigation-destinations'
import { appearanceKeys } from './operation-scope'
import { publicCopyright } from './filing-contract'
import { documentById, fail, fields, language, positive, record, requireGrant, save, scoped,
  type Language, type Obj } from './command-utils'
import { appendEvent, getRevision } from './store'
import { matchesSiteEnglishDraft } from './site-english-draft'
import { firstPageLanguageIssues, hasVisiblePublicationText, siteLanguageIssues } from './publication-language'
import { readPreferences, writePreferences } from './site-preferences'
import { filingPatch, filingProjection, filingReview, pendingAfterRename } from './filing'
import { editableKeys, profileFields, profileKeys, settingDifferences,
  type Profile, type ProfileKey, type Settings, type SiteReview } from './settings-contract'
import { siteDraft } from './draft'
import { blockRegistry, type BlockType } from '../design/registry'

function invalid(path: string, message: string): never { fail('INVALID_PLAN', path, message) }
function stale(): never { fail('STALE', '/settings', '站点版本或影响范围已变，请重新核对公开版和草稿。') }
function child(doc: Obj, key: string) {
  return doc[key] == null ? {} : record(doc[key])
}
function profileValue(doc: Obj, path: ProfileKey, locale: Language) {
  const [first, last] = path.split('.')
  const value = last ? child(doc,first)[last] : doc[first]
  const text = profileFields[path][2] && value != null ? record(value)[locale] : value
  if (text != null && typeof text !== 'string') stale()
  return text ?? ''
}
function projection(doc: Obj): Settings {
  const { enabledModules, catalogMode } = doc
  const terms = readCatalogueTerms(doc.catalogTerms)
  if (!terms) stale()
  if (!completeModules(enabledModules) || (catalogMode !== 'standard' &&
      !(catalogMode === 'compare' && enabledModules.products))) stale()
  function profile(locale: Language): Profile {
    return Object.fromEntries(editableKeys(locale).map(key => [key,profileValue(doc,key,locale)]))
  }
  return { profile: { zh: profile('zh'), en: profile('en') }, filing:filingProjection(doc.filing),
    modules: enabledModules, catalogMode, ...(Object.keys(terms).length && {catalogTerms:terms}) }
}

// Flat, allow-listed fields only. A partial group is never treated as a request
// to erase its remaining localized or shared members.
function profilePatch(all: Obj, locale: Language, input: unknown) {
  const changes = fields(input,editableKeys(locale))
  const expected = structuredClone(all)
  const patch: Obj = {}
  if (locale === 'en' && record(all.enabledModules).bilingual !== true) fail('DENIED')
  for (const path of editableKeys(locale)) {
    if (!Object.hasOwn(changes,path)) continue
    const [label,limit,localized] = profileFields[path]
    const raw = changes[path]
    const issue = '/settings/' + path
    if (typeof raw !== 'string' || /[\p{Cs}\p{Bidi_Control}]/u.test(raw) ||
        /\p{Cc}/u.test(path === 'overview' ? raw.replace(/[\r\n]/g,'') : raw) ||
        Array.from(raw.trim()).length > limit) invalid(issue,label + '格式或长度不合要求。')
    const value = raw.trim()
    const previous = profileValue(all,path,locale)
    if (value === previous) continue
    if ((value || path === 'name' || path === 'shortName') && !hasVisiblePublicationText(value)) {
      invalid(issue,'请填写' + label + '。')
    }
    if (path === 'contact.email' && value && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u.test(value)) {
      invalid(issue,'请核对联系邮箱。')
    }
    if (path === 'footer.copyright' && value && !publicCopyright(value)) {
      invalid(issue,'版权声明中请勿填写备案号或查询地址，请到“备案与版权”单独核对。')
    }
    if (locale === 'en' && value && !hasVisiblePublicationText(profileValue(all,path,'zh'))) {
      invalid(issue,'请先填写中文' + label + '。')
    }
    const [first,last] = path.split('.')
    const key = last || first
    const source = last ? child(expected,first) : expected
    const target = last ? child(patch,first) : patch
    target[key] = value || null
    source[key] = localized ? { ...child(source,key), [locale]: target[key] } : target[key]
    if (last) { expected[first] = source; patch[first] = target }
  }
  if (!Object.keys(patch).length) invalid('/settings','没有需要保存的资料变更。')
  return { patch, expected }
}

function modulePatch(input: unknown) {
  const { modules, locales, catalogMode, catalogTerms } = fields(input,['modules','locales','catalogMode','catalogTerms'])
  if (!Array.isArray(modules) || new Set(modules).size !== modules.length ||
      modules.some(key => !businessKeys.includes(key)) ||
      !Array.isArray(locales) || locales[0] !== 'zh' ||
      !(locales.length === 1 || (locales.length === 2 && locales[1] === 'en'))) fail('FORMAT')
  const enabledModules = { ...Object.fromEntries(businessKeys.map(key => [key,modules.includes(key)])),
    bilingual: locales.length === 2 }
  if (!completeModules(enabledModules) || (catalogMode !== 'standard' && catalogMode !== 'compare')) fail('FORMAT')
  if (catalogMode === 'compare' && !enabledModules.products) {
    invalid('/settings/catalogMode','请先将产品目录改为标准模式，再关闭产品与服务。')
  }
  return { enabledModules, catalogMode, catalogTerms }
}

function content(doc: Obj) {
  const { updatedAt: _updated, _status, _version, ...data } = doc
  return data
}

// Only the exact projected field paths are releasable. Comparing the rest of
// every group also guards new fields introduced after this screen was shipped.
function unrelated(doc: Obj) {
  const data = structuredClone(content(doc))
  delete data.enabledModules
  delete data.catalogMode
  delete data.catalogTerms
  // The S10 projection and release checks run separately. Historic unreviewed
  // footer.icp and footer.policeRecord remain outside the settings write scope.
  delete data.filing
  for (const path of profileKeys) {
    const [key,leaf] = path.split('.')
    const parent = leaf ? child(data,key) : data
    const field = leaf || key
    if (profileFields[path][2] && parent[field] != null) {
      const pair = record(parent[field])
      delete pair.zh
      delete pair.en
      if (Object.keys(pair).length) continue
    }
    delete parent[field]
  }
  return data
}
function releaseBlockers(live: Obj, draft: Obj) {
  const a = unrelated(live), b = unrelated(draft)
  const reasons = new Set<string>()
  for (const key of new Set([...Object.keys(a),...Object.keys(b)])) {
    if (Object.hasOwn(a,key) === Object.hasOwn(b,key) && isDeepStrictEqual(a[key],b[key])) continue
    reasons.add(appearanceKeys.includes(key) ? '外观' : key === 'navigation' ? '导航' :
      key === 'listed' || key === 'directoryGroup' ? '公共目录' : '其他站点字段')
  }
  return [...reasons].map(label => '还有未发布的' + label + '，请先单独处理。')
}

async function dependencies(req: PayloadRequest, siteId: string, openingEnglish: boolean, navigation:unknown) {
  // Only counts leave the server. The configurator may have no page editing grant.
  const counts: SiteReview['dependencies'] = {}
  const add = (key: keyof Switches) => { counts[key] = (counts[key] ?? 0) + 1 }
  for (const root of records(navigation)) {
    if (root.hidden === true) continue
    for (const row of [root,...records(root.children)]) {
      if (row.hidden === true || row.targetKind !== 'module') continue
      const key = navigationModules.find(k => k === row.moduleKey)
      if (key) add(key)
    }
  }
  // A settings-only actor has no permission to query page fields through
  // Payload. Bind the server query to the authorized site's published rows.
  requireGrant(req, siteId, 'site')
  const pages = await req.payload.find({ ...scoped(req, openingEnglish ? 'en' : 'zh'), collection: 'pages', overrideAccess:true,
    draft: false, where: { and: [{ site: { equals: +siteId } }, { _status: { equals: 'published' } }] },
    select: { site: true, _status: true, title: true, leadMode: true, layout: true, intakePlacement: true, slug: true },
    pagination: false, limit: 0 })
  let missing = 0
  for (const page of pages.docs) {
    if (String(page.site) !== siteId || page._status !== 'published') stale()
    if (openingEnglish && firstPageLanguageIssues(record(page),'en').length) missing++
    if (page.leadMode === 'finder') add('products')
    if (page.intakePlacement === 'contact') add('inquiries')
    if (page.slug?.split('/')[0] === 'procurement' || carbonProcurementPage(page) || ruilaiProcurementPage(page)) add('procurement')
    for (const raw of page.layout ?? []) {
      const block = record(raw)
      if (block.hidden === true) continue
      if (block.blockType === 'contentList' &&
          (block.source === 'products' || block.source === 'news' || block.source === 'procurement')) add(block.source)
      if (typeof block.blockType === 'string' && Object.hasOwn(blockRegistry,block.blockType)) {
        const dependency = blockRegistry[block.blockType as BlockType].dependency
        if (dependency && dependency !== 'media' && dependency !== 'pages') add(dependency)
      }
    }
  }
  return { counts, missing }
}

async function review(req: PayloadRequest, siteId: string) {
  requireGrant(req,siteId,'site')
  const live = await documentById(req,'site',siteId,'all',false)
  const latest = await documentById(req,'site',siteId,'all')
  const state = live.siteStatus
  if (state !== 'active' && state !== 'staging' && state !== 'paused') stale()
  const current = live._status === 'published' ? projection(live) : null
  const draft = projection(latest)
  const locales: Language[] = draft.modules.bilingual || current?.modules.bilingual ? ['zh','en'] : ['zh']
  const blockers = current ? releaseBlockers(live,latest) : []
  if (current && !isDeepStrictEqual(child(live,'footer').copyright,child(latest,'footer').copyright)) {
    blockers.push('页脚版权有独立草稿，请先在发布中心核对并发布页脚版权，或撤回版权改动。')
  }
  const filing = await filingReview(req,live,latest)
  if (current) blockers.push(...filing.blockers)
  const usage = await dependencies(req,siteId,!!current && !current.modules.bilingual && draft.modules.bilingual,live.navigation)
  if (usage.missing) blockers.push('还有 ' + usage.missing + ' 个公开页面缺少英文内容，请先补译并发布页面。')
  if (current && draft.modules.bilingual) {
    const en = await documentById(req,'site',siteId,'en')
    if (siteLanguageIssues(en,'en',true).length) blockers.push('请先补全英文站名、简称和菜单文字。')
  }
  const data: SiteReview = {
    siteId, revision: await getRevision(req,'site',siteId), state, current, draft, locales, blockers,
    domain: typeof live.domain === 'string' ? live.domain : null,
    filingContext: filing.context,
    preferences: await readPreferences(req,siteId), dependencies: usage.counts,
  }
  return { data, latest }
}

export async function readSettings(req: PayloadRequest, siteId: string) {
  return (await review(req,siteId)).data
}

// Operations may inspect the effective configuration even for a paused
// website. Never load a version, draft, preferences or editorial context.
export async function readEffectiveSettings(req: PayloadRequest, siteId: string) {
  if (!siteManagement(req.user, siteId).read) fail('NOT_FOUND')
  const live = await req.payload.findByID({ ...scoped(req, 'all'), collection:'sites', id:+siteId,
    draft:false, disableErrors:true, overrideAccess:true })
  if (!live || String(live.id) !== siteId) fail('NOT_FOUND')
  const published = live._status === 'published'
  return { siteId, current:published ? projection(record(live)) : null,
    domain:published && typeof live.domain === 'string' ? live.domain : null }
}

async function receipt(req: PayloadRequest, siteId: string, requestId: string, base: number,
  revision: number, action: string, paths: string[], locales: Language[] = []) {
  if (revision !== base + 1) fail('RETRY_LATER')
  const eventId = await appendEvent(req,{ actorId:req.user!.id,siteId,requestId,action,objectKind:'site',
    objectId:siteId,fromRev:base,toRev:revision,outcome:'success',details:JSON.stringify({ paths,locales }) })
  return { siteId,result:{ revision,eventId,issues:[] } }
}

export async function saveSettings(req: PayloadRequest, siteId: string, body: Obj, requestId: string) {
  requireGrant(req,siteId,'site')
  fields(body,['baseRevision','requestId','section','locale','changes'])
  const base = positive(body.baseRevision)
  if (await getRevision(req,'site',siteId) !== base) stale()
  const all = await documentById(req,'site',siteId,'all')
  if (body.section !== 'profile' && Object.hasOwn(body,'locale')) fail('FORMAT')
  if (body.section === 'preferences') {
    const input = fields(body.changes,['terms','requestedDomain'])
    const next = await writePreferences(req,siteId,base,input)
    return receipt(req,siteId,requestId,base,next,'site-preferences',Object.keys(input))
  }
  const before = structuredClone(await documentById(req,'site',siteId,'all',false))
  const locale = body.section === 'profile' ? language(body.locale) : 'zh'
  let patch: Obj, expected: Obj
  if (body.section === 'modules') {
    const mods = modulePatch(body.changes)
    const original = projection(all)
    const terms = mods.catalogTerms === undefined ? original.catalogTerms ?? {} : readCatalogueTerms(mods.catalogTerms)
    if (!terms) invalid('/settings/catalogTerms','目录用词每项最多 64 个字符，请核对后再保存。')
    const changed = !isDeepStrictEqual(original.catalogTerms ?? {},terms)
    if (changed && (!mods.enabledModules.products ||
        (!mods.enabledModules.bilingual && !isDeepStrictEqual(terms.en,original.catalogTerms?.en)))) {
      invalid('/settings/catalogTerms','请在产品目录和对应语言开启时修改用词。')
    }
    if (!changed && isDeepStrictEqual(original.modules,mods.enabledModules) && original.catalogMode === mods.catalogMode) {
      invalid('/settings','没有需要保存的模块变更。')
    }
    patch = (await siteDraft(req,all,{enabledModules:mods.enabledModules,catalogMode:mods.catalogMode})).changes
    if (changed) patch.catalogTerms = terms
    expected = { ...all,...structuredClone(patch) }
  } else if (body.section === 'profile') {
    const update = profilePatch(all,locale,body.changes)
    patch = update.patch
    expected = update.expected
    if (locale === 'zh' && Object.hasOwn(patch,'name')) {
      const pending = pendingAfterRename(all.filing)
      if (pending) { patch.filing = pending; expected.filing = structuredClone(pending) }
    }
  } else if (body.section === 'filing') {
    patch = { filing:await filingPatch(req,all,body.changes) }
    expected = { ...all,...structuredClone(patch) }
  } else fail('FORMAT')
  const next = await save(req,'site',siteId,base,patch,locale)
  const after = await documentById(req,'site',siteId,'all')
  if (!matchesSiteEnglishDraft(after,expected,all) ||
      !isDeepStrictEqual(before,await documentById(req,'site',siteId,'all',false))) stale()
  const paths = settingDifferences(projection(all),projection(after)).map(row => row.path)
  const shared = body.section === 'modules' || Object.hasOwn(patch,'filing') || paths.some(path =>
    path.startsWith('zh.') && !profileFields[path.slice(3) as ProfileKey][2])
  const affected: Language[] = shared && (record(all.enabledModules).bilingual || record(after.enabledModules).bilingual)
    ? ['zh','en'] : [locale]
  return receipt(req,siteId,requestId,base,next,'settings-draft',paths,affected)
}

export async function publishSettings(req: PayloadRequest, siteId: string, body: Obj, requestId: string) {
  fields(body,['requestId','baseRevision','current','draft','locales','dependencies'])
  requireGrant(req,siteId,'site')
  requireGrant(req,siteId,'site','publish')
  const { data,latest } = await review(req,siteId)
  const { current,draft,revision,locales } = data
  if (revision !== positive(body.baseRevision) || !current || data.state !== 'active' ||
      latest.siteStatus !== 'active' || latest._status !== 'draft' || data.blockers.length ||
      !isDeepStrictEqual(body.current,current) || !isDeepStrictEqual(body.draft,draft) ||
      !isDeepStrictEqual(body.dependencies,data.dependencies)) stale()
  if (!isDeepStrictEqual(locales,body.locales)) fail('PUBLISH_BLOCKED','/locales','请确认所有受影响的语言。')
  const paths = settingDifferences(current,draft).map(row => row.path)
  if (!paths.length) stale()
  for (const locale of locales) {
    if (locale === 'en' && !draft.modules.bilingual) continue
    const site = await documentById(req,'site',siteId,locale)
    if (siteLanguageIssues(site,locale,true).length) fail('PUBLISH_BLOCKED','/settings','站名、简称或菜单文字不完整。')
  }
  const next = await save(req,'site',siteId,revision,{},'zh',true)
  for (const mode of [false,true]) {
    const actual = await documentById(req,'site',siteId,'all',mode)
    if (actual._status !== 'published' || !isDeepStrictEqual(content(latest),content(actual))) stale()
  }
  requireGrant(req,siteId,'site')
  return receipt(req,siteId,requestId,revision,next,'settings-publish',paths,locales)
}
