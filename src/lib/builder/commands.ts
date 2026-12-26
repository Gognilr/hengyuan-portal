import type { PayloadRequest } from 'payload'
import { isDeepStrictEqual } from 'node:util'
import { currentAccount } from '../../access/current'
import { withStudioAction } from '../../access/tenantAccess'
import { studioPlatform, studioSites } from '../site/context'
import { intakeSettings } from '../intake/settings'
import { runAssistCommand } from './offline/assist-command'
import { permission, replay, write, type LockScope, type Mutation } from './request'
import { readStudio } from './reader'
import { workbenchCommand } from './workbench-command'
import { writeImage } from './image-command'
import { readFootage, writeFootage } from './footage-command'
import { readEnterprise, writeEnterprise } from './enterprise-command'
import { readSharing, writeSharing } from './sharing-command'
import { readSpecial, writeSpecial } from './special-command'
import { readDelivery, writeDelivery } from './delivery-command'
import { readSupply, writeSupply } from './supply-command'
import { readCertificates, writeCertificate } from './certificate-command'
import { readDocuments, writeDocument } from './document-command'
import { uploadDocument } from './document-upload'
import { mediaPickerPage, readSiteImages } from './media-picker'
import { projectPageImages, retainRemovedPositions } from './page-images'
import { editableLayout } from './editable-layout'
import { publishDirectory, readDirectory } from './directory-release'
import { directoryDraft, requireDirectoryOperator } from './directory-command'
import { readSettings, saveSettings, publishSettings } from './site-settings'
import { changeChannel, channelAction, readChannels } from './channel-command'
import { chineseRestore, imageRestore, matchesChineseRestore } from './chinese-restore'
import { builderSessionScope, sessionMatches } from './session'
import { issueNavigationPreview } from './navigation-preview'
import { issuePagePreview } from './page-preview'
import {
  appendEvent, getRevision, legacyRouteInventory, readRequest, withBuilderTransaction,
} from './store'
import { checkPublication, publicationScope, publish } from './publication'
import { createOrdinaryPage, withdrawOrdinaryPage } from './ordinary-page'
import { pageDraft, pageRestoreData, siteDraft } from './draft'
import { confirmPageWrite, planPageWrite } from './page-draft-effect'
import { assertDraftPathEffect, readDraftPathEffect } from './draft-effects'
import { assertNavigationWrite } from './navigation-tree'
import { restoreNavigation } from './navigation-release'
import { saveSiteEnglishDraft } from './site-english-draft'
import { restoreAppearance } from './operation-scope'
import { preflight } from './provision'
import { createSiteCommand, preparedStatus } from './site-intent'
import { checkSitePath } from './site-identity'
import { changeLifecycle, creationOwner, registerEnterprise, requireLifecycle } from './site-lifecycle'
import {
  documentById, fail, fields, id, key, language, positive, needsBilingualGuard, record, requireGrant, save, scoped,
  type Obj, type Reply,
} from './command-utils'

async function currentActor(req: PayloadRequest, workbench: boolean) {
  if (!req.user || req.user.collection !== 'users') fail('LOGIN')
  const sid = '_sid' in req.user ? req.user._sid : undefined
  if (typeof sid !== 'string' || !sid) fail('LOGIN')
  const actor = await currentAccount(req)
  if (!actor || actor.id !== req.user.id || actor._sid !== sid) fail('LOGIN')
  if (!workbench && !Object.values(studioPlatform(actor)).some(Boolean) && !studioSites(actor).length) fail('DENIED')
  req.user = actor
  const binding = () => builderSessionScope(req.payload.secret, actor, sid)
  return { binding, sessionScope: binding() }
}

async function changeDraft(
  req: PayloadRequest, scope: LockScope, objectId: string, body: Obj, requestId: string, restore: boolean,
): Promise<Mutation> {
  const { siteId, kind } = scope
  const base = positive(body.baseRevision)
  const locale = kind === 'page' && !restore ? language(body.locale) : 'zh'
  const site = await documentById(req, 'site', siteId, locale)
  const doc = kind === 'site' ? site : await documentById(req, 'page', objectId, locale)
  if (kind === 'page' && String(doc.site) !== siteId) fail('NOT_FOUND')
  if (await getRevision(req, kind, objectId) !== base) fail('STALE', '/baseRevision', '页面有更新，请核对差异')

  let source: unknown = body.changes
  let diff: unknown[] | undefined
  let expected: Obj | undefined
  let restoringImages = false
  if (restore) {
    const bilingual = kind === 'page' && await needsBilingualGuard(req, site)
    const version = await req.payload.findVersionByID({
      ...scoped(req, kind === 'site' || bilingual ? 'all' : 'zh'), collection: kind === 'site' ? 'sites' : 'pages',
      id: id(body.versionId), disableErrors: true,
    })
    if (!version || String(version.parent) !== objectId || !version.version) fail('NOT_FOUND')
    const historical = record(version.version)
    if (kind === 'site') {
      if (historical.designVersion !== 'v1') fail('INVALID_PLAN')
      const patch = restoreAppearance(await documentById(req, 'site', siteId, 'all'), historical)
      source = patch.changes
      diff = patch.diff
    } else {
      if (String(historical.site) !== siteId) fail('NOT_FOUND')
      if (bilingual) {
        const current = await documentById(req, 'page', objectId, 'all')
        const patch = chineseRestore(current, historical) ?? imageRestore(current,historical,doc)
        if (!patch) fail('STALE', '/scope', '当前差异超出中文文字或单独图位的恢复范围。')
        source = patch.changes
        diff = patch.fields.map(({ path }) => ({ path }))
        if ('expected' in patch) expected = patch.expected
        else restoringImages = true
      } else {
        const patch = pageRestoreData(historical)
        source = patch
        diff = Object.entries(patch).filter(([k,v]) => !isDeepStrictEqual(doc[k], v))
          .map(([k]) => ({ path: '/' + k }))
      }
    }
    if (!diff.length) fail('INVALID_PLAN', '/versionId', '没有可恢复的差异')
  }
  const pageData = kind === 'page' ? await pageDraft(req, site, doc, source, locale, restore, body.imageBasis) : undefined
  const { changes, issues } = pageData ?? await siteDraft(req, site, source)
  const reviewed = body.confirmEnglishTitle === true
  if (Object.hasOwn(body, 'confirmEnglishTitle') && (!reviewed || kind !== 'page' || restore ||
      locale !== 'en' || typeof changes.title !== 'string' || !changes.title.trim())) fail('FORMAT')
  const effect = kind === 'page' ? await readDraftPathEffect(req,{siteId,site,pageId:objectId,page:doc,changes,locale}) : undefined
  const nav = kind === 'site' && Object.hasOwn(changes,'navigation')
    ? { wish:structuredClone(changes.navigation), before:await documentById(req,'site',siteId,'all'),
        live:await documentById(req,'site',siteId,'all',false) } : undefined
  const plan = (!restore || restoringImages) && pageData
    ? await planPageWrite(req, objectId, locale, changes, pageData.recovered) : undefined
  const revision = await save(req, kind, objectId, base, plan?.localized ?? changes, plan?.localized || nav ? 'all' : locale)
  if (revision !== base + 1) fail('RETRY_LATER')
  if (kind === 'site' && 'brandIdentity' in changes) {
    const actual = await documentById(req,'site',siteId)
    if (!isDeepStrictEqual(actual.brandIdentity ?? null, changes.brandIdentity ?? null)) fail('RETRY_LATER')
  }
  const identities = plan ? await confirmPageWrite(req, objectId, plan, 'layout' in changes) : {}
  if (kind === 'page' && 'layout' in changes) await retainRemovedPositions(req,siteId,objectId,doc,changes.layout)
  let imageBasis: string | undefined
  if (pageData && 'layout' in changes && !restore) {
    const saved = await documentById(req,'page',objectId,locale)
    const layout = editableLayout(saved.layout)
    if (!layout) fail('RETRY_LATER')
    const photos = await projectPageImages(req,site,saved,layout,locale)
    imageBasis = photos.imageBasis
    if (pageData.imageChanges.some(row => row.after != null &&
        !photos.images.some(image => image.id === row.after))) fail('STALE','/layout','素材使用权已变化，请重新核对。')
  }
  if (effect) await assertDraftPathEffect(req,siteId,objectId,effect)
  if (nav) await assertNavigationWrite(req,siteId,nav.before,nav.live,nav.wish)
  // Before the transaction commits, re-read *every* locale and shared field.
  // A partial merge, changed block ID or lost translation rolls back the CAS too.
  if (expected && !matchesChineseRestore(await documentById(req, 'page', objectId, 'all'), expected)) {
    fail('STALE', '/scope', '中英文或共享字段与预期不符，本次恢复已取消')
  }
  await appendEvent(req, { actorId: req.user!.id, siteId, requestId, action: restore ? 'restore' : reviewed ? 'save-en-title' : 'save',
    objectKind: kind, objectId, fromRev: base, toRev: revision, outcome: 'success' })
  return { siteId, result: {
    revision, ...identities, ...(imageBasis && {imageBasis}), ...(pageData && {imageChanges:pageData.imageChanges}),
    issues: [...issues,...(effect?.issues ?? [])], ...(diff ? { diff } : {}),
  } }
}

async function dispatch(req: PayloadRequest, method: string, parts: string[], input: unknown): Promise<Reply> {
  const [resource, objectId, action] = parts
  if (resource === 'workbench') return { status: 200, body: await workbenchCommand(req, method, parts, input) }
  const post = method === 'POST'
  if (post && resource === 'sites' && action === 'documents' && parts.length === 4 && parts[3] === 'upload') {
    if (!(input instanceof FormData)) fail('FORMAT')
    return uploadDocument(req,id(objectId),input)
  }
  if (resource === 'sites' && parts.length === 3) {
    if (action === 'intake-settings' && (method === 'GET' || method === 'POST')) {
      return intakeSettings(req,id(objectId),method,input)
    }
    if (action === 'profiles' || action === 'units') {
      if (method === 'GET') return { status:200, body:await readEnterprise(req,id(objectId),action) }
      if (post) return writeEnterprise(req,id(objectId),action,record(input))
    }
    if (action === 'sharing') {
      if (method === 'GET') return { status:200, body:await readSharing(req,id(objectId)) }
      if (post) return writeSharing(req,id(objectId),record(input))
    }
    if (action === 'delivery') {
      if (method === 'GET') return { status:200, body:await readDelivery(req,id(objectId)) }
      if (post) return writeDelivery(req,id(objectId),record(input))
    }
    if (action === 'supply') {
      if (method === 'GET') return { status:200, body:await readSupply(req,id(objectId)) }
      if (post) return writeSupply(req,id(objectId),record(input))
    }
    if (action === 'journal' || action === 'tour' || action === 'application') {
      if (method === 'GET') return { status:200, body:await readSpecial(req,id(objectId),action) }
      if (post) return writeSpecial(req,id(objectId),action,record(input))
    }
    if (action === 'footage') {
      if (method === 'GET') return { status:200, body:await readFootage(req,id(objectId)) }
      if (post) return writeFootage(req,id(objectId),input instanceof FormData ? input : record(input))
    }
    if (action === 'documents') {
      if (method === 'GET') return { status:200, body:await readDocuments(req,id(objectId)) }
      if (post) return writeDocument(req,id(objectId),record(input))
    }
    if (action === 'qualifications') {
      if (method === 'GET') return { status:200, body:await readCertificates(req,id(objectId)) }
      if (post) return writeCertificate(req,id(objectId),record(input))
    }
  }
  if (parts.length === 4 && resource === 'sites' && action === 'channels') {
    const siteId = id(objectId)
    const kind = parts[3]
    if (kind !== 'links' && kind !== 'accounts') fail('NOT_FOUND')
    if (method === 'GET') return { status:200,body:await readChannels(req,siteId,kind) }
    if (!post) fail('NOT_FOUND')
    const body = record(input)
    const scope: LockScope = { kind:'site',siteId,channel:{ kind,action:channelAction(body.operation) } }
    return write(req,parts.join('/'),body,scope,k => changeChannel(req,siteId,kind,body,k))
  }
  if (method === 'GET' && parts.length === 2 && resource === 'requests') {
    const row = await readRequest(req, { actorId: req.user!.id, requestId: key(objectId) })
    if (!row) return preparedStatus(req, objectId)
    if (row.state !== 'ready' && (row.siteId == null || !studioSites(req.user).includes(Number(row.siteId)))) fail('NOT_FOUND')
    const result = row.state === 'ready' ? replay(req, row.siteId, row.result) : {}
    return { status: 200, body: { ...result, state: row.state, step: row.state === 'ready' ? 'complete' : row.step, retryable: row.state === 'failed' } }
  }
  if (method === 'GET' && parts.length === 3 && resource === 'sites' && action === 'directory') {
    requireDirectoryOperator(req, id(objectId))
    return { status: 200, body: await withStudioAction(req, 'directory', () => readDirectory(req, id(objectId))) }
  }
  if (method === 'GET' && parts.length === 3 && resource === 'sites' && action === 'settings') {
    return { status: 200, body: await readSettings(req, id(objectId)) }
  }
  if (method === 'GET' && parts.length === 3 && resource === 'sites' && action === 'legacy-routes') {
    requireLifecycle(req)
    const siteId = id(objectId)
    return { status: 200, body: { siteId, routes: await legacyRouteInventory(req, siteId) } }
  }
  if (method === 'GET') return { status: 200, body: await readStudio(req, parts) }
  if (post && parts.length === 3 && resource === 'sites' && action === 'images') {
    return writeImage(req, id(objectId), input)
  }
  const body = record(input)
  if (post && resource === 'sites' && action === 'images' && parts.length === 4 && parts[3] === 'search') {
    fields(body,['locale','page','query'])
    if (typeof body.query !== 'string') fail('FORMAT')
    return {status:200,body:await readSiteImages(req,id(objectId),language(body.locale),mediaPickerPage(body.page),body.query)}
  }
  if (post && parts.length === 2 && resource === 'assist' && (objectId === 'preview' || objectId === 'apply')) {
    return runAssistCommand(req, objectId, body)
  }
  if (post && parts.length === 2 && resource === 'plans' && objectId === 'validate') {
    fields(body, ['siteId','plan','enterpriseId','enterpriseName'])
    const siteId = body.siteId === undefined ? undefined : id(body.siteId)
    if (siteId && ('enterpriseId' in body || 'enterpriseName' in body)) fail('FORMAT')
    permission(req, siteId ? { siteId, kind: 'page' } : null)
    if (siteId) await documentById(req, 'site', siteId)
    const { summary, issues, plan } = await preflight(req, body.plan, siteId)
    if (!siteId) {
      await creationOwner(req, body, plan.site.name)
      await checkSitePath(req, plan.site.slug)
    }
    return { status: 200, body: { summary, issues } }
  }
  if (post && resource === 'sites' && (parts.length === 1 || (parts.length === 2 && objectId === 'prepare'))) {
    return createSiteCommand(req, body, parts.length === 2)
  }
  if (post && parts.length === 1 && resource === 'enterprises') {
    return write(req, 'enterprises', body, { siteId: 'platform', kind: 'site', lifecycle: true },
      k => registerEnterprise(req, body, k))
  }
  if (parts.length !== 3 || (resource !== 'sites' && resource !== 'pages')) fail('NOT_FOUND')
  const operation = parts.join('/')
  if (post && resource === 'sites' && action === 'pages') {
    const siteId = id(objectId)
    return write(req, operation, body, { siteId, kind: 'page' }, k => createOrdinaryPage(req,siteId,body,k))
  }
  if (resource === 'pages') {
    const locale = action === 'preview' || action === 'draft' ? language(body.locale) : 'zh'
    const doc = await documentById(req, 'page', id(objectId), locale)
    const siteId = id(String(doc.site))
    const scope: LockScope = { kind: 'page', siteId, objectId, locale }
    if (post && action === 'unpublish') {
      return write(req, operation, body, { siteId, kind: 'page', action: 'withdraw', settings:true, objectId }, k =>
        withStudioAction(req, 'withdraw', () => withdrawOrdinaryPage(req, siteId, objectId, body, k)))
    }
    if (post && action === 'preview') {
      return { status: 200, body: await issuePagePreview(req,siteId,objectId,body) }
    }
    if (method === 'PATCH' && action === 'draft') {
      fields(body, ['requestId','baseRevision','locale','changes','confirmEnglishTitle','imageBasis'])
      return write(req, operation, body, scope, k => changeDraft(req, scope, objectId, body, k, false))
    }
  } else {
    const siteId = id(objectId)
    const site: LockScope = { kind: 'site', siteId }
    if (post && action === 'lifecycle') {
      return write(req, operation, body, { ...site, lifecycle: true }, k => changeLifecycle(req, siteId, body, k))
    }
    if (post && action === 'directory-publish') {
      return write(req, operation, body, { ...site, directory: true },
        k => withStudioAction(req, 'directory', () => publishDirectory(req, siteId, body, k)))
    }
    if (method === 'PATCH' && action === 'directory') {
      requireDirectoryOperator(req, siteId)
      return write(req, operation, body, { ...site, directory: true },
        k => withStudioAction(req, 'directory', () => directoryDraft(req, siteId, body, k)))
    }
    if (method === 'PATCH' && action === 'settings') {
      return write(req, operation, body, site, k => saveSettings(req, siteId, body, k))
    }
    if (post && action === 'settings-publish') {
      requireGrant(req, siteId, 'site')
      return write(req, operation, body, { ...site, settings: true, action: 'publish', objectId: siteId }, k =>
        withStudioAction(req, 'publish', () => publishSettings(req, siteId, body, k)))
    }
    if (method === 'PATCH' && action === 'draft') {
      fields(body, ['requestId','baseRevision','locale','changes'])
      const locale = Object.hasOwn(body,'locale') ? language(body.locale) : 'zh'
      return write(req, operation, body, site, k => locale === 'en'
        ? saveSiteEnglishDraft(req,siteId,body,k)
        : changeDraft(req, site, siteId, body, k, false))
    }
    if (post && action === 'navigation-preview') {
      return {status:200,body:await issueNavigationPreview(req,siteId,body)}
    }
    if (post && action === 'check') return { status: 200, body: await checkPublication(req, siteId, body) }
    if (post && action === 'publish') {
      const { scope, targets } = publicationScope(body, siteId)
      return write(req, operation, body,
        { kind: scope === 'page' ? 'page' : 'site', siteId, action: 'publish', first: scope === 'first',
          ...(scope === 'navigation' && {settings:true as const}),
          objectId: scope === 'page' ? targets[0].id : siteId },
        k => withStudioAction(req, 'publish', () => publish(req, siteId, body, k)))
    }
    if (post && action === 'restore') {
      fields(body, ['requestId','baseRevision','objectId','scope','versionId'])
      if (body.scope !== 'page' && body.scope !== 'appearance' && body.scope !== 'navigation') fail('FORMAT')
      const kind = body.scope === 'page' ? 'page' : 'site'
      if (kind === 'site' && body.objectId !== siteId) fail('NOT_FOUND')
      const target = id(body.objectId)
      const scope: LockScope = { kind, siteId, action: 'restore', objectId:target,
        ...(body.scope === 'navigation' && {settings:true as const}) }
      return write(req, operation, body, scope, k =>
        withStudioAction(req, 'restore', () => body.scope === 'navigation'
          ? restoreNavigation(req,siteId,body,k) : changeDraft(req, scope, target, body, k, true)))
    }
  }
  fail('NOT_FOUND')
}

/** Only server-resolved PayloadRequest instances; do not expose a direct actor argument. */
export function runBuilderCommand(req: PayloadRequest, method: string, parts: string[], input: unknown,
  clientScope: string | null,
) {
  return withBuilderTransaction(req, async tx => {
    // Intake-only duties have no implied page, site-draft or library access.
    const workbench = parts[0] === 'workbench' ||
      (parts.length === 3 && parts[0] === 'sites' && parts[2] === 'intake-settings')
    const { sessionScope, binding } = await currentActor(tx, workbench)
    const bootstrap = method === 'GET' && parts.length === 1 && (workbench || parts[0] === 'sites')
    if (!sessionMatches(sessionScope, clientScope, bootstrap)) fail('DENIED')
    if (tx.signal?.aborted) fail('RETRY_LATER')
    const { status, body } = await dispatch(tx, method, parts, input)
    if (tx.signal?.aborted) fail('RETRY_LATER')
    if (!tx.user) fail('LOGIN')
    // A temporary grant may expire during a long read, preflight or mutation.
    // Compare the original actor so a newly bound founder can still receive the creation receipt.
    if (binding() !== sessionScope) fail('DENIED')
    return { status, body: { ...body, sessionScope, actorId: String(tx.user.id), role: tx.user.role } }
  })
}
