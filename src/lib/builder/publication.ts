import type { PayloadRequest } from 'payload'
import { encodeRouteSlug, pageRouteEnabled, specialPage, validOrdinarySlug, validSlug } from '../site/routes'
import { reviewSpecial, specialDraft } from './special-records'
import type { ApplicationDraft } from './special-contract'
import { resolveDesign } from '../design/resolve'
import { record as entry } from '../design/text'
import { appendEvent, assertPagePathAvailable, BuilderStoreError, getRevision } from './store'
import { needsTranslationReview } from './offline/assist-command'
import { planSiteRelease, publishSiteProjection } from './navigation-release'
import { footerIssues } from './footer-release'
import { releaseScope, requireRelease } from './publication-access'
import { actOnChange, beginPublication, decisionFor } from './publication-changes'
import type { ReleaseField } from './publication-contract'
import { releaseSnapshot, specialFields, type PublicationPair } from './publication-snapshot'
import { releaseDigest, verifyWriteSet } from './release-candidate'
import { installRedesignPage, type RedesignProjection } from './redesign-projection'
import { matchesPagePublication } from './page-draft-effect'
import { reviewNavigation } from './navigation-tree'
import { publishPageRoute, reviewPageRoute } from './page-routes'
import { brandIssues } from './brand-identity'
import { filingOpeningIssues } from './filing'
import { isDeepStrictEqual } from 'node:util'
import { checkReferences, pageIssues } from './draft'
import { firstPageLanguageIssues, siteLanguageIssues } from './publication-language'
import { pageCandidate } from './page-preview'
import { previewDifferences } from './preview-differences'
import { assertPublishedImages, bindImageReview, rememberImages, requireImages, reviewImages, type ImageReview } from './image-release'
import {
  CommandError, documentById, fail, fields, id, language, record, requireGrant, save, scoped, signature,
  type Issue, type Kind, type Language, type Obj,
} from './command-utils'

type ObjectRef = { kind: Kind; id: string }
const ref = (o: ObjectRef) => o.kind + '/' + o.id

export function sameRevisions(expected: Record<string, number>, supplied: unknown) {
  const input = record(supplied)
  return Object.keys(expected).length === Object.keys(input).length &&
    Object.entries(expected).every(([k, v]) => input[k] === v)
}

function parseTargets(input: unknown) {
  if (!Array.isArray(input) || !input.length || input.length > 25) fail('FORMAT')
  const targets = input.map((v): ObjectRef => {
    const obj = fields(v, ['kind','id'])
    if (obj.kind !== 'site' && obj.kind !== 'page') fail('FORMAT')
    return { kind: obj.kind, id: id(obj.id) }
  })
  if (new Set(targets.map(ref)).size !== targets.length) fail('FORMAT')
  return targets
}

export function publicationScope(body: Obj, siteId: string) {
  const scope = releaseScope(body.scope)
  if (!Array.isArray(body.locales) || !body.locales.length || body.locales.length > 2) fail('FORMAT')
  const locales = body.locales.map(language)
  if (new Set(locales).size !== locales.length) fail('FORMAT')
  const targets = parseTargets(body.targets)
  if (targets.some(t => t.kind === 'site' && t.id !== siteId)) fail('NOT_FOUND')
  if (scope !== 'first' && (targets.length !== 1 ||
      targets[0].kind !== (scope === 'page' ? 'page' : 'site'))) fail('FORMAT')
  return { scope, targets, locales }
}

function siteProblems(site: Obj, first: boolean): Issue[] {
  const issues: Issue[] = []
  function error(path: string, message: string) {
    issues.push({ path, code: 'INVALID_SITE', message, severity: 'error' })
  }
  if (!validSlug(site.slug)) error('/site/slug', '请核对站点路径')
  const design = resolveDesign(site)
  if (design.kind !== 'v1' || design.issues.some(i => i.code !== 'low-contrast')) error('/site/theme', '外观配置不可用')
  if (first) {
    // A directory draft requires a separate approved command. Do not publish it
    // as a side effect of activating the site, even for a super administrator.
    if (site.listed !== false || site.directoryGroup != null) {
      error('/site/listed', '首发不包含目录变更，请先由超管撤回目录草稿')
    }
  }
  return issues
}

/** Re-read the exact objects in the same transaction as publication. Never use the
 * caller's revisionSet to choose the write set, or a draft site to validate a live page. */
async function review(req: PayloadRequest, siteId: string, body: Obj, compare = false, submit = false,
  redesign?:RedesignProjection) {
  const { scope, targets, locales } = publicationScope(body, siteId)
  if (redesign && (redesign.scope !== scope || redesign.id !== targets[0].id)) fail('SCOPE_VIOLATION')
  const proposed = redesign?.scope === 'page' ? redesign : undefined
  const right = requireRelease(req.user,siteId,scope,scope === 'page' ? targets[0].id : undefined)
  if (!right.publisher && !submit) fail('DENIED')
  const pageAction = right.publisher ? 'publish' : 'edit'
  const first = scope === 'first'
  const live = await documentById(req, 'site', siteId, 'zh', false)
  const issues: Issue[] = []
  const revisionSet: Record<string,number> = {}
  const pairs = new Map<string,PublicationPair>()
  const contentStamps:string[] = []
  const clocks:Record<string,number> = {}
  const extra:ReleaseField[] = []
  if (live.siteStatus === 'paused') fail('PUBLISH_BLOCKED','/site/siteStatus','站点已暂停，请恢复访问后再发布')
  const source = first ? await documentById(req,'site',siteId) : live
  if (first ? source.siteStatus !== 'staging' || live._status === 'published' :
      live.siteStatus !== 'active' || live._status !== 'published') {
    fail('STALE', '/scope', '站点状态变化，请重新核对发布范围')
  }
  const independent = scope === 'appearance' || scope === 'navigation' || scope === 'footer'
    ? await planSiteRelease(req,siteId,scope,revisionSet,issues,true,
        redesign?.scope === 'navigation' ? redesign : undefined) : undefined
  const site = independent?.projection.published ?? source
  let projection = independent?.projection
  if (independent) pairs.set('site/'+siteId,{draft:site,published:independent.live})
  const obj: ObjectRef[] = []
  if (scope === 'appearance' || first) {
    issues.push(...await brandIssues(req,site))
    const design = resolveDesign(site)
    if (design.kind === 'v1' && design.issues.some(i => i.code === 'low-contrast')) issues.push({
      path:'/site/brandPrimary', code:'CONTRAST', severity:'error', message:'当前主色与背景对比不足，请先核对品牌色。',
    })
  }
  if (first) {
    issues.push(...await filingOpeningIssues(req,site))
    const pages = await req.payload.find({ ...scoped(req), collection: 'pages', draft: true, sort: 'id',
      where: { site: { equals: +siteId } }, limit: 25 })
    if (!pages.docs.length || pages.totalDocs > 24 || pages.docs.length !== pages.totalDocs ||
        pages.docs.filter(p => p.isHome && p.slug === 'home').length !== 1) {
      fail('PUBLISH_BLOCKED', '/pages', '请核对唯一首页和首次发布的所有页面')
    }
    obj.push({ kind: 'site', id: siteId }, ...pages.docs.map(p => ({ kind: 'page' as const, id: id(String(p.id)) })))
    const allowed = new Set(obj.map(ref))
    if (targets.some(t => !allowed.has(ref(t)))) fail('NOT_FOUND')
    if (obj.length !== targets.length) fail('STALE', '/targets', '页面范围发生变化，请重新检查')
    const draft = await documentById(req,'site',siteId,'all')
    const menu = await reviewNavigation(req,draft,draft.navigation ?? [],'first',revisionSet)
    issues.push(...menu.issues,...footerIssues(draft))
    const changes = {siteStatus:'active',navigation:menu.navigation}
    const published = {...draft,...changes}
    projection = {published,retained:published,changes,pending:[],conflicts:[]}
    pairs.set('site/'+siteId,{draft:published,published:{}})
  } else obj.push(...targets)

  // During a language transition the live and pending languages both count.
  const openingEnglish = scope === 'page' && record(live.enabledModules).bilingual !== true &&
    record((await documentById(req,'site',siteId)).enabledModules).bilingual === true
  const required: Language[] = record(site.enabledModules).bilingual === true ||
    openingEnglish || independent?.bilingual ? ['zh','en'] : ['zh']
  const photos = new Map<string,ImageReview>()
  const specialReferences:Record<string,number> = {}
  const applications = new Map<string,Map<Language,ApplicationDraft>>()
  let pageIndex = 0
  for (const target of obj) {
    requireGrant(req,siteId,target.kind,target.kind === 'page' ? pageAction : right.publisher ? 'publish':'configure',target.id)
    if (target.kind === 'page') {
      const page = proposed?.pages.zh ?? await documentById(req, 'page', target.id)
      if (String(page.site) !== siteId) fail('NOT_FOUND')
      const pair = {draft:proposed?.draft ?? await documentById(req,'page',target.id,'all'),
        published:await documentById(req,'page',target.id,'all',false)}
      pairs.set(ref(target),pair)
      if (scope === 'page' && pair.published._status === 'published' &&
          (pair.draft._status !== 'draft' || matchesPagePublication(pair.draft,pair.published))) {
        issues.push({path:'/pages/0',code:'NO_CHANGE',severity:'error',message:'当前没有需要发布的页面改动。'})
      }
      if (scope === 'page') issues.push(...await reviewPageRoute(req,siteId,target.id,revisionSet,pageAction,contentStamps))
      const review = await reviewImages(req,siteId,target.id,required,revisionSet,first,pair)
      if (review) photos.set(target.id,review)
      const path = '/pages/' + pageIndex++ + '/slug'
      // Check shared addresses once per object, not once per language. The
      // same review runs again inside the publication transaction.
      if (pageRouteEnabled(site,page.slug,!!page.isHome)) {
        if (!page.isHome && !validOrdinarySlug(page.slug) && !specialPage(page)) {
          const original = await documentById(req,'page',target.id,'zh',false)
          if (String(original.site) !== siteId) fail('NOT_FOUND')
          if (original._status !== 'published' || original.slug !== page.slug || original.isHome) {
            issues.push({ path, code:'RESERVED_PATH', severity:'error',
              message:'不能把普通页面发布到业务入口或旧格式地址，请修改页面路径' })
          }
        }
        try {
          await assertPagePathAvailable(req,+siteId,+target.id,page.slug,true)
        } catch (error) {
          if (!(error instanceof BuilderStoreError) || error.code !== 'PATH_TAKEN') throw error
          issues.push({ path, code:'PATH_TAKEN', severity:'error',
            message:'页面路径与本站其他页面、首页或跳转规则冲突，请核对新旧地址' })
        }
      }
    }
    const revision = await getRevision(req, target.kind, target.id)
    revisionSet[ref(target)] = revision
    if (target.kind === 'page' && await needsTranslationReview(req, target.id, revision)) {
      issues.push({ path: '/pages/' + target.id + '/title', code: 'UNVERIFIED_TRANSLATION',
        message: '请人工核对英文标题并重新保存草稿', severity: 'error' })
    }
  }
  const pageIds = new Set(obj.filter(o => o.kind === 'page').map(o => o.id))
  const changed = scope === 'page' && !openingEnglish ? photos.get(targets[0].id)?.affected : undefined
  const effective = changed ? required.filter(locale => changed.has(locale)) : required
  if (locales.some(locale => !required.includes(locale)) || effective.some(locale => !locales.includes(locale))) {
    issues.push({ path:'/locales',code:'LOCALE_SCOPE',message:'请确认所有受影响的语言。',severity:'error' })
  }
  let visitorPath = '/sites/' + site.slug
  const candidates: { pageId:string; locale:Language; candidateId:string; revisionSet:Record<string,number>
    changes: ReturnType<typeof previewDifferences> }[] = []
  if (independent) issues.push(...siteProblems(site,false))
  for (const locale of required) {
    if (independent) {
      if (locale === 'en' && record(live.enabledModules).bilingual !== true) continue
      const identity = { name:entry(site.name)?.[locale], shortName:entry(site.shortName)?.[locale] }
      issues.push(...siteLanguageIssues(identity,locale,false))
      continue
    }
    // documentById uses scoped(fallbackLocale:false). Missing English text is
    // not substituted from Chinese; the same review is repeated inside publish.
    const localized = await documentById(req, 'site', siteId, locale, scope !== 'page')
    const stagedEnglish = openingEnglish && locale === 'en'
    // An English page may be prepared before enabling public English. The
    // settings release separately requires the site's translated identity.
    issues.push(...[...siteProblems(localized, first), ...(stagedEnglish ? [] : siteLanguageIssues(localized, locale, false))]
      .map(i => ({ ...i, message: locale + ' · ' + i.message })))
    for (const [index, objectId] of [...pageIds].entries()) {
      const page = proposed ? proposed.pages[locale] ?? fail('STALE') : await documentById(req, 'page', objectId, locale)
      if (String(page.site) !== siteId) fail('NOT_FOUND')
      if (scope === 'page' && locale === 'zh' && !page.isHome && pageRouteEnabled(localized,page.slug,false)) {
        visitorPath += '/' + encodeRouteSlug(page.slug)
      }
      const languageIssues = first || stagedEnglish ? firstPageLanguageIssues(page, locale) : []
      const specific = new Set(languageIssues.map(i => i.path))
      // Keep layout and link blockers; replace only duplicate generic text errors.
      const local = [...pageIssues(page, localized,locale).filter(i => !specific.has(i.path) ||
        (i.code !== 'FORMAT' && i.code !== 'MISSING_TRANSLATION')), ...languageIssues]
      try {
        if (specialPage(page)) {
          const application = await reviewSpecial(req,localized,page,locale,specialReferences)
          if (application) {
            if (!applications.has(objectId)) applications.set(objectId,new Map())
            applications.get(objectId)!.set(locale,application)
          }
        }
        local.push(...await checkReferences(req, siteId, page, !first, localized,'publish',locale))
      } catch (e) {
        if (!(e instanceof CommandError) || e.code !== 'INVALID_PLAN') throw e
        local.push(...e.issues)
      }
      // Bind the exact same localized layout, media, site shell and linked
      // versions as A08/A15. A dependency never becomes a publication target.
      if (!local.some(i => i.severity === 'error')) {
        try {
          const snapshot = await pageCandidate(req,siteId,objectId,locale,pageAction,undefined,proposed?.pages[locale])
          const {candidateId} = snapshot
          contentStamps.push(snapshot.contentStamp)
          Object.assign(clocks,snapshot.revisionSet)
          const previous = specialPage(page) && !first ? await documentById(req,'page',objectId,locale,false) : undefined
          const specialty = specialFields(objectId,locale,previous?._status === 'published' ? previous : undefined,page)
          extra.push(...specialty)
          revisionSet['candidate/' + objectId + ':' + locale + ':' + candidateId] = 1
          if (compare) {
            const { getPublicSitePage } = await import('../site/queries')
            const prior = snapshot.publicPath
              ? await getPublicSitePage(snapshot.target.site,snapshot.target.page,locale) : null
            if (snapshot.publicPath && (prior?.publicPageId !== +objectId || prior?.publicVersion !== snapshot.publicVersion)) {
              fail('STALE','/revisionSet','公开版本已变化，请重新检查')
            }
            const changes = previewDifferences(prior,snapshot.props)
            changes.push(...specialty.map(({label,before,after}) => ({label,before,after})))
            candidates.push({pageId:objectId,locale,candidateId,revisionSet:snapshot.revisionSet,changes})
          }
        } catch (e) {
          if (!(e instanceof CommandError) || e.code !== 'INVALID_PLAN') throw e
          local.push({path:'/layout',code:'INVALID_PLAN',message:'当前模板或关联内容无法生成页面预览。',severity:'error'})
        }
      }
      issues.push(...local.map(i => ({ ...i, path: '/pages/' + index + i.path, message: locale + ' · ' + i.message })))
    }
  }
  const imageCheck = await bindImageReview(req,site,scope,effective,revisionSet,photos)
  if (pageIds.size) revisionSet['render/' + signature('render',{scope,siteId,effective,revisionSet,
    ...(Object.keys(specialReferences).length && {specialReferences})})] = 1
  const candidate = releaseSnapshot(req,{siteId,scope,targets:obj,locales:effective,visitorPath,
    revisionSet,clocks,contentStamps,pairs,summary:independent?.summary,special:specialReferences,extra})
  return { scope, site, obj, visitorPath, required:effective, photos, applications, imageCheck, projection, pairs, candidate, checked: {
    canPublish: !issues.some(i => i.severity === 'error'), issues, revisionSet,
    affectedLocales:effective,...independent?.summary,
    ...(compare && pageIds.size && {candidates}),
    ...(photos.size && {imageImpacts:[...photos.values()].flatMap(item => item.impacts)}),
  } }
}

export async function checkPublication(req: PayloadRequest, siteId: string, body: Obj, submit = false) {
  fields(body, ['scope','targets','locales','candidateId','changeId'])
  const {checked,imageCheck,scope,candidate} = await review(req, siteId, body, true, submit)
  if (body.candidateId !== undefined && checked.canPublish &&
      !(scope === 'navigation'
        ? typeof body.candidateId === 'string' && checked.revisionSet['navigation/' + body.candidateId] === 1
        : checked.candidates?.some(row => row.candidateId === body.candidateId))) {
    fail('STALE','/revisionSet','本次发布与刚才查看的版本不一致，请回到原页面重新核对。')
  }
  if (!checked.canPublish) return checked
  if (imageCheck) await rememberImages(req,siteId,imageCheck)
  const {release,confirmation} = await decisionFor(req,candidate,checked.revisionSet,body.changeId)
  return {...checked,release,revisionSet:{...checked.revisionSet,[confirmation.key]:1}}
}

async function confirmed(req:PayloadRequest,siteId:string,body:Obj,submit=false) {
  const input = record(body.revisionSet)
  const result = await review(req,siteId,body,false,submit)
  const {checked,imageCheck,candidate} = result
  if (Object.entries(candidate.revisions).some(([key,revision]) => input[key] !== revision)) {
    fail('STALE','/revisionSet','基础版本已变化，请重新检查本次范围。')
  }
  if (!checked.canPublish) throw new CommandError('PUBLISH_BLOCKED',checked.issues)
  if (!isDeepStrictEqual(body.locales,candidate.locales)) fail('STALE','/locales','请重新确认实际受影响的语言。')
  if (imageCheck) await requireImages(req,siteId,imageCheck)
  const decision = await decisionFor(req,candidate,checked.revisionSet,body.changeId,input)
  return {...result,decision}
}

export async function reviewChange(req:PayloadRequest,siteId:string,body:Obj,requestId:string) {
  fields(body,['action','requestId','scope','targets','locales','revisionSet','changeId','version','path'])
  if (body.action !== 'submit' && body.action !== 'approve' && body.action !== 'return') fail('FORMAT')
  const {decision} = await confirmed(req,siteId,body,body.action === 'submit')
  return actOnChange(req,decision,body,requestId)
}

export async function planPublication(req:PayloadRequest,siteId:string,body:Obj,runAt:number) {
  fields(body,['scope','targets','locales','revisionSet'])
  const {decision,photos,checked,candidate} = await confirmed(req,siteId,body)
  if (!decision.release.canConfirm) fail('PUBLISH_BLOCKED','/changeId','请先完成本次发布核对。')
  if ([...photos.values()].some(photo=>photo.expiry!=null && !(photo.expiry>runAt))) {
    fail('PUBLISH_BLOCKED','/localTime','计划时间超出素材许可，请更换时间或核对授权。')
  }
  const {scope,targets,locales} = candidate
  return {target:{scope,targets,locales,revisionSet:checked.revisionSet},confirmation:decision.confirmation}
}

export async function publish(req: PayloadRequest, siteId: string, body: Obj, requestId: string) {
  fields(body, ['scope','targets','locales','requestId','revisionSet'])
  return commitPublication(req,siteId,requestId,await confirmed(req,siteId,body))
}

// A redesign shares all ordinary release gates. Bind every approval to the
// entire server-side merge so neither a daily draft nor another project can
// consume it. Authorize the complete batch before advancing its first target.
export async function planRedesignPublication(req:PayloadRequest,siteId:string,projection:RedesignProjection,
  redesignId:string,binding:string,proof?:string) {
  const {scope,id:objectId,locales} = projection
  const targets = [{kind:scope === 'page' ? 'page' : 'site',id:objectId}]
  const result = await review(req,siteId,{scope,targets,locales},false,false,projection)
  const {checked,candidate,imageCheck} = result
  if (!checked.canPublish) throw new CommandError('PUBLISH_BLOCKED',checked.issues)
  if (imageCheck) {
    if (proof === undefined) await rememberImages(req,siteId,imageCheck)
    else await requireImages(req,siteId,imageCheck)
  }
  candidate.redesignId = redesignId
  candidate.basis = releaseDigest(req,{redesignId,redesign:binding,content:candidate.basis})
  const supplied = proof === undefined ? undefined : {...checked.revisionSet,[proof]:1}
  const decision = await decisionFor(req,candidate,checked.revisionSet,undefined,supplied)
  const {release,confirmation} = decision
  return {
    release,proof:confirmation.key,issues:checked.issues,
    review:async(action:'submit'|'approve'|'return',requestId:string,path?:string) => {
      if (!supplied) fail('STALE')
      const change = release.change
      return actOnChange(req,decision,{action,path,...(action !== 'submit' && {
        changeId:change?.changeId,version:change?.version,
      })},requestId)
    },
    publish:async(requestId:string) => {
      if (!supplied || !release.canConfirm) fail('PUBLISH_BLOCKED')
      confirmation.assertFresh()
      if (projection.scope === 'page') await installRedesignPage(req,projection,false)
      const receipt = await commitPublication(req,siteId,requestId,{...result,decision})
      if (projection.scope === 'page') await installRedesignPage(req,projection,true)
      return receipt.result
    },
  }
}

async function commitPublication(req:PayloadRequest,siteId:string,requestId:string,
  plan:Awaited<ReturnType<typeof confirmed>>) {
  const { obj, scope, visitorPath, required, checked, photos, applications, imageCheck, projection,
    pairs,candidate,decision } = plan
  const publication = await beginPublication(req,decision)
  const revisions = new Map<string, number>()
  let eventId = ''
  // A failure at any point (including event insertion) aborts the outer transaction.
  // First publication must never activate the site until every selected page has been written.
  for (const t of [...obj.filter(o => o.kind === 'page'), ...obj.filter(o => o.kind === 'site')]) {
    const base = checked.revisionSet[ref(t)]
    const pair = pairs.get(ref(t))
    if (!pair) fail('RETRY_LATER')
    const before = scope === 'page' ? pair.published : undefined
    if (before && String(before.site) !== siteId) fail('NOT_FOUND')
    const oldSlug = before?._status === 'published' && typeof before.slug === 'string' ? before.slug : ''
    const next = t.kind === 'site' ? (projection ? await publishSiteProjection(req,siteId,base,projection) : fail('RETRY_LATER'))
      : await save(req,t.kind,t.id,base,{},'zh',true)
    if (next !== base + 1) fail('RETRY_LATER')
    const route = scope === 'page' ? await publishPageRoute(req,siteId,t.id,oldSlug) : undefined
    const photo = t.kind === 'page' && photos.get(t.id)
    if (t.kind === 'page') {
      const actual = await documentById(req,'page',t.id,'all',false)
      if (String(actual.site) !== siteId || !matchesPagePublication(pair.draft,actual)) {
        fail('STALE','/revisionSet','发布内容与已核对的中英文或共享字段不同，操作已取消。')
      }
      if (photo) await assertPublishedImages(req,t.id,photo,actual)
    }
    // Compare the committed relationship, form restrictions and both text
    // editions to the checked candidate while the write can still roll back.
    if (t.kind === 'page') for (const [locale,draft] of applications.get(t.id) ?? []) {
      const live = await documentById(req,'page',t.id,locale,false)
      if (live.site !== +siteId || live._status !== 'published' || specialPage(live) !== 'application' ||
          !isDeepStrictEqual(specialDraft(live),draft)) {
        fail('STALE','/revisionSet','发布后的应用与审核内容不一致，本次发布已取消。')
      }
    }
    revisions.set(ref(t), next)
    eventId = await appendEvent(req, { actorId: req.user!.id, siteId, requestId, action: 'publish',
      objectKind: t.kind, objectId: t.id, fromRev: base, toRev: next, outcome: 'success',
      details: JSON.stringify({ scope, locales: required,changeId:publication.changeId,
        paths:candidate.fields.filter(row => ref(row) === ref(t)).map(row => row.path),
        ...(route && {route}), ...(photo && {imageCheck,
        positions:photo.impacts.map(({blockKey,slot,scope,device,revision}) => ({blockKey,slot,scope,device,revision}))}) }) })
  }
  const objects = obj.map(target => ({ ...target, state: 'published', revision: revisions.get(ref(target))! }))
  if ([...photos.values()].some(photo => photo.expiry != null && photo.expiry <= Date.now())) {
    fail('STALE','/revisionSet','素材授权已到期，请重新检查。')
  }
  verifyWriteSet(candidate,objects)
  await publication.finish(eventId)
  return { siteId, result: { eventId, objects, visitorPath,changeId:publication.changeId } }
}
