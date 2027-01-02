import type { PayloadRequest } from 'payload'
import { isDeepStrictEqual } from 'node:util'
import { currentAccount } from '../../access/current'
import { withStudioAction } from '../../access/tenantAccess'
import { studioPlatform, studioSites } from '../site/context'
import { intakeSettings } from '../intake/settings'
import { runAssistCommand } from './offline/assist-command'
import { runAssistConfig } from './offline/config'
import { needsTranslationReview, titleStamp } from './offline/assist-history'
import { permission, replay, write, type LockScope, type Mutation } from './request'
import { readStudio, studioContext } from './reader'
import { workbenchCommand } from './workbench-command'
import { editionCommand, editionDraft, editionRead, EditionAttemptError, replayEdition } from './edition-command'
import { isProjectKind, projectCommand, replayProjectCommand } from './project-command'
import { assertProofCheckCurrent } from './proof-command'
import { domainCommand, domainOverview, replayDomain } from './domain-command'
import { replayTls, tlsCommand } from './tls-command'
import { continuityCommand, replayContinuity } from './continuity-command'
import { monitorCommand, monitorReminder, replayMonitor } from './monitor-command'
import { exchangeCommand, replayExchange } from './exchange-command'
import { exitCommand, replayExit } from './exit-command'
import { writeImage } from './image-command'
import { readFootage, writeFootage } from './footage-command'
import { readEnterprise, writeEnterprise } from './enterprise-command'
import { readSharing, writeSharing } from './sharing-command'
import { readSpecial, writeSpecial } from './special-command'
import { readNews, readNewsQueue } from './news-reader'
import { readJobs, writeJob } from './job-command'
import { writeNews } from './news-command'
import { readNewsHistory } from './news-post'
import { readDelivery, writeDelivery } from './delivery-command'
import { readTechnical, writeTechnical } from './technical-command'
import { readMarket, writeMarket } from './market-command'
import { readSupply, writeSupply } from './supply-command'
import { readCertificates, writeCertificate } from './certificate-command'
import { readDocuments, writeDocument } from './document-command'
import { uploadDocument } from './document-upload'
import { mediaPickerPage, readSiteImages } from './media-picker'
import { projectPageImages, retainRemovedPositions } from './page-images'
import { editableLayout } from './editable-layout'
import { publishDirectory, readDirectory } from './directory-release'
import { directoryDraft, requireDirectoryOperator } from './directory-command'
import { readEffectiveSettings, readSettings, saveSettings, publishSettings } from './site-settings'
import { changeChannel, channelAction, readChannels } from './channel-command'
import { matchesChineseRestore } from './chinese-restore'
import { confirmAppearanceRecovery, recoveryPageDraft, selectRecovery } from './history-restore'
import { builderSessionScope, sessionMatches } from './session'
import { issueNavigationPreview } from './navigation-preview'
import { issuePagePreview } from './page-preview'
import { editorTransaction } from './editor-transaction'
import { issueRecoveryPreview } from './recovery-preview'
import {
  appendEvent, getRevision, isConfigOperation, legacyRouteInventory, readRequest, withBuilderTransaction, withPreviewRead,
} from './store'
import { checkPublication, publicationScope, publish, reviewChange } from './publication'
import { changeRule } from './publication-access'
import { changeLock, withdrawChange } from './publication-changes'
import { readReleaseDesk } from './publication-desk'
import { readSchedules, writeSchedule } from './schedule-command'
import { withVersionAuthors } from './publication-authors'
import { catalogueWorkbench } from './catalogue-workbench'
import { restoreFooter } from './footer-release'
import { createOrdinaryPage, withdrawOrdinaryPage } from './ordinary-page'
import { pageDraft, siteDraft } from './draft'
import { confirmPageWrite, planPageWrite } from './page-draft-effect'
import { assertDraftPathEffect, readDraftPathEffect } from './draft-effects'
import { assertNavigationWrite } from './navigation-tree'
import { restoreNavigation } from './navigation-release'
import { saveSiteEnglishDraft } from './site-english-draft'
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
  const { accounts: _accountMenu, ...studio } = studioPlatform(actor)
  if (!workbench && !Object.values(studio).some(Boolean) && !studioSites(actor).length) fail('DENIED')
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

  let recovery:ReturnType<typeof selectRecovery> | undefined
  let appearance:{ before:Obj; live:Obj } | undefined
  if (restore) {
    const bilingual = kind === 'page' && await needsBilingualGuard(req, site)
    const versionId = id(body.versionId)
    const version = await req.payload.findVersionByID({
      ...scoped(req, kind === 'site' || bilingual ? 'all' : 'zh'), collection: kind === 'site' ? 'sites' : 'pages',
      id: versionId, disableErrors: true,
    })
    if (!version || String(version.id) !== versionId || String(version.parent) !== objectId || !version.version) fail('NOT_FOUND')
    const historical = record(version.version)
    if (historical._status !== 'draft' && historical._status !== 'published') {
      fail('INVALID_PLAN','/versionId','无法确认历史状态，请在当前版本上重建。')
    }
    if (kind === 'site') {
      if (historical.designVersion !== 'v1') fail('INVALID_PLAN')
      appearance = { before:await documentById(req,'site',siteId,'all'),live:await documentById(req,'site',siteId,'all',false) }
      recovery = selectRecovery('appearance',appearance.before,historical,undefined,body.groups)
    } else {
      if (String(historical.site) !== siteId) fail('NOT_FOUND')
      const all = bilingual ? await documentById(req,'page',objectId,'all') : undefined
      recovery = selectRecovery('page',doc,historical,all,body.groups)
    }
  }
  const pageData = kind === 'page' ? recovery ? await recoveryPageDraft(req,site,doc,recovery)
    : await pageDraft(req,site,doc,body.changes,locale,false,body.imageBasis) : undefined
  const { changes, issues } = pageData ?? await siteDraft(req,site,recovery?.changes ?? body.changes)
  const reviewed = body.confirmEnglishTitle === true
  if (Object.hasOwn(body, 'confirmEnglishTitle') && (!reviewed || kind !== 'page' || restore ||
      locale !== 'en' || typeof changes.title !== 'string' || !changes.title.trim() ||
      Object.keys(changes).length !== 1 || 'imageBasis' in body)) fail('FORMAT')
  let reviewedStamp: string | undefined
  if (reviewed) {
    if (!await needsTranslationReview(req, objectId, base, 'en')) fail('STALE', '/title', '请重新读取待核译文。')
    const original = await documentById(req, 'page', objectId, 'zh')
    if (String(original.site) !== siteId) fail('NOT_FOUND')
    if (typeof original.title !== 'string' || !original.title.trim()) fail('INVALID_PLAN', '/title', '请先补全中文标题。')
    reviewedStamp = titleStamp(original.title, changes.title)
  }
  const effect = kind === 'page' ? await readDraftPathEffect(req,{siteId,site,pageId:objectId,page:doc,changes,locale}) : undefined
  const nav = kind === 'site' && Object.hasOwn(changes,'navigation')
    ? { wish:structuredClone(changes.navigation), before:await documentById(req,'site',siteId,'all'),
        live:await documentById(req,'site',siteId,'all',false) } : undefined
  const plan = pageData ? await planPageWrite(req, objectId, locale, changes, pageData.recovered) : undefined
  const revision = await save(req, kind, objectId, base, plan?.localized ?? changes, plan?.localized || nav ? 'all' : locale)
  if (revision !== base + 1) fail('RETRY_LATER')
  if (kind === 'site' && 'brandIdentity' in changes) {
    const actual = await documentById(req,'site',siteId)
    if (!isDeepStrictEqual(actual.brandIdentity ?? null, changes.brandIdentity ?? null)) fail('RETRY_LATER')
  }
  const identities = plan ? await confirmPageWrite(req, objectId, plan, 'layout' in changes) : {}
  if (appearance) await confirmAppearanceRecovery(req,siteId,appearance.before,appearance.live,changes)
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
  if (recovery?.expected && !matchesChineseRestore(await documentById(req, 'page', objectId, 'all'), recovery.expected)) {
    fail('STALE', '/scope', '中英文或共享字段与预期不符，本次恢复已取消')
  }
  const titleChanged = kind === 'page' && 'title' in changes && changes.title !== doc.title
  const eventId = await appendEvent(req, { actorId: req.user!.id, siteId, requestId, action: restore ? 'restore' : reviewed ? 'save-en-title' : 'save',
    objectKind: kind, objectId, fromRev: base, toRev: revision, outcome: 'success',
    ...((recovery || reviewedStamp || titleChanged) && { details:JSON.stringify({
      ...(recovery && { scope:body.scope,versionId:body.versionId,paths:recovery.diff.map(d => d.path) }),
      ...(reviewedStamp && { titleStamp: reviewedStamp }), ...(titleChanged && { titleChanged: true }),
    }) }) })
  return { siteId, result: {
    revision, ...(!restore && identities), ...(imageBasis && {imageBasis}), ...(!restore && pageData && {imageChanges:pageData.imageChanges}),
    issues: [...issues,...(effect?.issues ?? [])], ...(recovery && { diff:recovery.diff,eventId }),
  } }
}

async function dispatch(req: PayloadRequest, method: string, parts: string[], input: unknown): Promise<Reply> {
  const [resource, objectId, action] = parts
  if (resource === 'workbench') return { status: 200, body: await workbenchCommand(req, method, parts, input) }
  const post = method === 'POST'
  if (resource === 'sites' && action === 'catalogue' && (parts.length === 5 || parts.length === 6)) {
    return catalogueWorkbench(req, method, parts, input)
  }
  if (resource === 'sites' && action === 'jobs') {
    if (method === 'GET' && parts.length === 5) return readJobs(req, id(objectId), parts[3], parts[4])
    if (post && parts.length === 4) return writeJob(req, id(objectId), parts[3], input)
    fail('NOT_FOUND')
  }
  if (method === 'GET' && resource === 'sites' && action === 'monitor' && parts.length === 4 && parts[3] === 'summary') {
    return {status:200,body:await monitorReminder(req,id(objectId))}
  }
  if (post && resource === 'sites' && parts.length === 4 && isProjectKind(action)) {
    return projectCommand(req,id(objectId),action,parts[3],input)
  }
  if (resource === 'assist' && objectId === 'config') {
    if (parts.length === 2 && method === 'GET') return runAssistConfig(req, 'read', {})
    if (parts.length === 2 && method === 'PATCH') return runAssistConfig(req, 'save', record(input))
    if (parts.length === 3 && post && (action === 'simulate' || action === 'activate')) {
      return runAssistConfig(req, action, record(input))
    }
    fail('NOT_FOUND')
  }
  if (method === 'GET' && resource === 'sites' && action === 'news' && parts.length === 4 && parts[3] === 'tasks') {
    return {status:200,body:await readNewsQueue(req,id(objectId))}
  }
  if (method === 'GET' && resource === 'sites' && action === 'news' && parts.length === 5 && parts[3] === 'history') {
    return {status:200,body:await readNewsHistory(req,id(objectId),id(parts[4]))}
  }
  if (post && resource === 'sites' && action === 'documents' && parts.length === 4 && parts[3] === 'upload') {
    if (!(input instanceof FormData)) fail('FORMAT')
    return uploadDocument(req,id(objectId),input)
  }
  if (resource === 'sites' && parts.length === 3) {
    if (action === 'monitor' && (method === 'GET' || post)) return monitorCommand(req,id(objectId),method,input)
    if (action === 'exchange' && (method === 'GET' || post)) {
      const decision = post ? record(input).action : undefined
      const change = () => exchangeCommand(req,id(objectId),method,input)
      return decision === 'accept' || decision === 'resolve' ? withVersionAuthors(req,change) : change()
    }
    if (action === 'offboard' && (method === 'GET' || post)) return exitCommand(req,id(objectId),method,input)
    if (action === 'continuity' && (method === 'GET' || post)) {
      return continuityCommand(req,id(objectId),method,input)
    }
    if (action === 'tls' && method === 'GET') return domainOverview(req,id(objectId))
    if (action === 'tls' && post) return tlsCommand(req,id(objectId),input)
    if (action === 'domains' && (method === 'GET' || post)) {
      return domainCommand(req,id(objectId),method,input)
    }
    if (action === 'schedules') {
      if (method === 'GET') return {status:200,body:await readSchedules(req,id(objectId))}
      if (post) return writeSchedule(req,id(objectId),record(input))
    }
    if (action === 'news') {
      if (method === 'GET') return {status:200,body:await readNews(req,id(objectId))}
      if (post) return writeNews(req,id(objectId),record(input))
    }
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
    if (action === 'market') {
      if (method === 'GET') return {status:200,body:await readMarket(req,id(objectId))}
      if (post) return writeMarket(req,id(objectId),record(input))
    }
    if (action === 'technical') {
      if (method === 'GET') return {status:200,body:await readTechnical(req,id(objectId))}
      if (post) return writeTechnical(req,id(objectId),record(input))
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
    if (/^sites\/[1-9]\d*\/(exchange|offboard)$/.test(row.operation)) {
      if (row.state !== 'ready') fail('NOT_FOUND')
      const read = row.operation.endsWith('/exchange') ? replayExchange : replayExit
      const receipt = await read(req,row.operation,row.siteId,objectId,row.result)
      return {status:200,body:{...receipt,state:'ready',step:'complete',retryable:false}}
    }
    if (/^sites\/[1-9]\d*\/monitor$/.test(row.operation)) {
      if (row.state !== 'ready') fail('NOT_FOUND')
      const receipt = await replayMonitor(req,row.operation,row.siteId,objectId,row.result)
      return {status:200,body:{...receipt,state:'ready',step:'complete',retryable:false}}
    }
    if (/^sites\/[1-9]\d*\/continuity$/.test(row.operation)) {
      if (row.state !== 'ready') fail('NOT_FOUND')
      const receipt = await replayContinuity(req,row.operation,row.siteId,objectId,row.result)
      return {status:200,body:{...receipt,state:'ready',step:'complete',retryable:false}}
    }
    if (/^sites\/[1-9]\d*\/tls$/.test(row.operation)) {
      if (row.state !== 'ready') fail('NOT_FOUND')
      const receipt = await replayTls(req,row.operation,row.siteId,row.result)
      return {status:200,body:{...receipt,state:'ready',step:'complete',retryable:false}}
    }
    if (/^sites\/[1-9]\d*\/domains$/.test(row.operation)) {
      if (row.state !== 'ready') fail('NOT_FOUND')
      const receipt = await replayDomain(req,row.operation,row.siteId,row.result)
      return {status:200,body:{...receipt,state:'ready',step:'complete',retryable:false}}
    }
    if (/^sites\/[1-9]\d*\/(project|proof|redesign)\/write$/.test(row.operation)) {
      if (row.state !== 'ready') fail('NOT_FOUND')
      const receipt = await replayProjectCommand(req,row.operation,row.siteId,row.result)
      return {status:200,body:{...receipt,state:'ready',step:'complete',retryable:false}}
    }
    if (row.operation.startsWith('editions/')) {
      if (row.state !== 'ready') fail('NOT_FOUND')
      const receipt = await replayEdition(req,row.operation,row.siteId,row.result)
      return {status:200,body:{...receipt,state:'ready',step:'complete',retryable:false}}
    }
    // readRequest checks the current platform role and requires a null site
    // for configuration keys, including when a receipt is not ready yet.
    const config = isConfigOperation(row.operation)
    if (!config && row.state !== 'ready' && (row.siteId == null || !studioSites(req.user).includes(Number(row.siteId)))) fail('NOT_FOUND')
    const result = row.state !== 'ready' ? {} : replay(req, row.siteId, row.result)
    if (config) return { status: 200, body: {
      configOperation: row.operation, state: row.state, step: row.state === 'ready' ? 'complete' : row.step,
      retryable: row.state === 'failed', ...(row.state === 'ready' && { receipt: result }),
    } }
    const decision = row.state === 'ready' && /^sites\/[1-9]\d*\/(changes|release-rule)$/.test(row.operation)
      ? {releaseState:record(result).state} : row.state === 'ready' && /^sites\/[1-9]\d*\/schedules$/.test(row.operation)
        ? {scheduleState:record(result).state} : {}
    return { status: 200, body: { ...result, ...decision, state: row.state, step: row.state === 'ready' ? 'complete' : row.step, retryable: row.state === 'failed' } }
  }
  if (method === 'GET' && resource === 'sites' && action === 'changes' && (parts.length === 3 || parts.length === 4)) {
    return {status:200,body:await readReleaseDesk(req,id(objectId),parts.length === 4 ? id(parts[3]) : undefined)}
  }
  if (method === 'GET' && parts.length === 3 && resource === 'sites' && action === 'directory') {
    requireDirectoryOperator(req, id(objectId))
    return { status: 200, body: await withStudioAction(req, 'directory', () => readDirectory(req, id(objectId))) }
  }
  if (method === 'GET' && parts.length === 3 && resource === 'sites' && action === 'effective-settings') {
    return { status: 200, body: await readEffectiveSettings(req, id(objectId)) }
  }
  if (method === 'GET' && parts.length === 3 && resource === 'sites' && (action === 'settings' || action === 'managed-settings')) {
    const siteId = id(objectId)
    const settings = await readSettings(req, siteId)
    if (action === 'settings') return { status: 200, body: settings }
    const site = await studioContext(req, await documentById(req,'site',siteId))
    return { status: 200, body: { site, settings } }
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
    fields(body, ['siteId','plan','enterpriseId','enterpriseName','copyFrom'])
    const siteId = body.siteId === undefined ? undefined : id(body.siteId)
    if (siteId && ('enterpriseId' in body || 'enterpriseName' in body || 'copyFrom' in body)) fail('FORMAT')
    permission(req, siteId ? { siteId, kind: 'page' } : null)
    if (siteId) await documentById(req, 'site', siteId)
    const { summary, issues, plan } = await preflight(req, body.plan, siteId, body.copyFrom)
    if (!siteId) {
      await creationOwner(req, body, plan.site.name)
      await checkSitePath(req, plan.site.slug)
    }
    return { status: 200, body: { summary, issues } }
  }
  if (post && parts.length === 1 && resource === 'provision') {
    const reply = await createSiteCommand(req, body, false)
    // The command state describes idempotency. The receipt describes the
    // initial site state, even when replayed after a later publication.
    return record(reply.body).state === 'ready' ? { ...reply, body: { ...reply.body, siteStatus: 'staging' } } : reply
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
  if (sitePageDraft(method, parts, body)) {
    const {pageId, ...changes} = body
    return savePageDraft(req, id(pageId), changes, id(objectId))
  }
  if (resource === 'pages') {
    if (method === 'PATCH' && action === 'draft') return savePageDraft(req, id(objectId), body)
    const locale = action === 'preview' ? language(body.locale) : 'zh'
    const doc = await documentById(req, 'page', id(objectId), locale)
    const siteId = id(String(doc.site))
    if (post && action === 'unpublish') {
      return write(req, operation, body, { siteId, kind: 'page', action: 'withdraw', settings:true, objectId }, k =>
        withStudioAction(req, 'withdraw', () => withdrawOrdinaryPage(req, siteId, objectId, body, k)))
    }
    if (post && action === 'preview') {
      return { status: 200, body: await issuePagePreview(req,siteId,objectId,body) }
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
    if (post && action === 'restore-preview') {
      return {status:200,body:await issueRecoveryPreview(req,siteId,body)}
    }
    if (post && (action === 'check' || action === 'submit-check')) {
      return {status:200,body:await checkPublication(req,siteId,body,action === 'submit-check')}
    }
    if (post && action === 'release-rule') {
      return write(req,operation,body,{...site,releaseRule:true},k => changeRule(req,siteId,body,k))
    }
    if (post && action === 'changes') {
      if (body.action === 'withdraw') {
        return write(req,operation,body,await changeLock(req,siteId,body),k => withdrawChange(req,siteId,body,k))
      }
      const {scope,targets} = publicationScope(body,siteId)
      const lock:LockScope = {siteId,kind:scope === 'page' ? 'page':'site',
        objectId:scope === 'page' ? targets[0].id : siteId,
        ...(body.action === 'submit' ? {submitRelease:scope} : {action:'publish',first:scope === 'first',
          ...(scope === 'navigation' || scope === 'footer' ? {settings:true} : {})})}
      return write(req,operation,body,lock,k => reviewChange(req,siteId,body,k))
    }
    if (post && action === 'publish') {
      const { scope, targets } = publicationScope(body, siteId)
      return write(req, operation, body,
        { kind: scope === 'page' ? 'page' : 'site', siteId, action: 'publish', first: scope === 'first',
          ...((scope === 'navigation' || scope === 'footer') && {settings:true as const}),
          objectId: scope === 'page' ? targets[0].id : siteId },
        k => withStudioAction(req, 'publish', () => publish(req, siteId, body, k)))
    }
    if (post && action === 'restore') {
      fields(body, ['requestId','baseRevision','objectId','scope','versionId','groups'])
      if (body.scope !== 'page' && body.scope !== 'appearance' && body.scope !== 'navigation' && body.scope !== 'footer') fail('FORMAT')
      const kind = body.scope === 'page' ? 'page' : 'site'
      if (kind === 'site' && body.objectId !== siteId) fail('NOT_FOUND')
      const target = id(body.objectId)
      const scope: LockScope = { kind, siteId, action: 'restore', objectId:target,
        ...((body.scope === 'navigation' || body.scope === 'footer') && {settings:true as const}) }
      return write(req, operation, body, scope, k =>
        withStudioAction(req, 'restore', () => body.scope === 'footer' ? restoreFooter(req,siteId,body,k) : body.scope === 'navigation'
          ? restoreNavigation(req,siteId,body,k) : changeDraft(req, scope, target, body, k, true)))
    }
  }
  fail('NOT_FOUND')
}

/** Only server-resolved PayloadRequest instances; do not expose a direct actor argument. */
function sitePageDraft(method: string, parts: string[], input: unknown) {
  return method === 'PATCH' && parts.length === 3 && parts[0] === 'sites' && parts[2] === 'draft' &&
    !!input && typeof input === 'object' && Object.hasOwn(input, 'pageId')
}

// Both URLs identify one page write. Check the site before consulting the
// original page-scoped idempotency receipt, including on a retry.
async function savePageDraft(req: PayloadRequest, objectId: string, body: Obj, expectedSite?: string) {
  fields(body, ['requestId','baseRevision','locale','changes','confirmEnglishTitle','imageBasis'])
  const locale = language(body.locale)
  const page = await documentById(req, 'page', objectId, locale)
  const siteId = id(String(page.site))
  if (expectedSite && siteId !== expectedSite) fail('DENIED')
  const scope: LockScope = { kind: 'page', siteId, objectId, locale }
  return write(req, 'pages/' + objectId + '/draft', body, scope, k => changeDraft(req, scope, objectId, body, k, false))
}

export function runBuilderCommand(req: PayloadRequest, method: string, parts: string[], input: unknown,
  clientScope: string | null,
) {
  const editions = parts[0] === 'editions'
  if (editions && (method !== 'POST' || parts.length !== 2)) fail('NOT_FOUND')
  // Opening the picker can overlap a position update. The upload and its
  // follow-up reads must use the same adapter queue as that update.
  const sitePost = method === 'POST' && parts[0] === 'sites'
  const gallery = parts[0] === 'sites' && parts[2] === 'images'
  const galleryRead = gallery && (
    (method === 'POST' && parts.length === 4 && parts[3] === 'search') ||
    (method === 'GET' && (parts.length === 5 || (parts.length === 6 && parts[4] === 'usage'))))
  const galleryWrite = gallery && method === 'POST' && parts.length === 3
  // Closing the comparison frames does not imply their read transactions
  // have finished. Only the actual restore changes the appearance draft.
  const appearanceRecovery = sitePost && parts.length === 3 &&
    (parts[2] === 'restore-preview' || parts[2] === 'restore') &&
    typeof input === 'object' && input !== null && 'scope' in input && input.scope === 'appearance'
  const proofCheck = sitePost && parts.length === 4 && parts[2] === 'proof' && parts[3] === 'read' &&
    typeof input === 'object' && input !== null && 'action' in input && input.action === 'check'
  // The catalogue inspector opens alongside the page preview. Both read
  // the draft and must finish before a subsequent editor write.
  const pageRead = (method === 'GET' && parts[0] === 'sites' && parts[2] === 'pages' &&
    (parts.length === 4 || parts.length === 5 || (parts.length === 6 && parts[4] === 'catalogue'))) ||
    (method === 'POST' && parts.length === 3 && parts[0] === 'pages' && parts[2] === 'preview') ||
    (method === 'POST' && parts.length === 2 && parts[0] === 'workbench' && parts[1] === 'position-receipt')
  // Keep actor, grants and list projections in one read snapshot. Match the
  // exact requests so site creation and workbench mutations retain the writer.
  const siteListRead = (method === 'GET' && parts.length === 1 && (parts[0] === 'sites' || parts[0] === 'workbench')) ||
    (method === 'POST' && parts.length === 2 && parts[0] === 'workbench' && parts[1] === 'search')
  // Overview previews can still hold read snapshots when the desk opens.
  // The release queue and news list only read data. Decisions, story edits
  // and display settings are written by POST and still need the writer.
  const deskRead = method === 'GET' && parts[0] === 'sites' &&
    (parts.length === 3 && (parts[2] === 'changes' || parts[2] === 'news') ||
      parts.length === 5 && (parts[2] === 'jobs' || parts[2] === 'news' && parts[3] === 'history'))
  // Returning to the workbench can overlap a position write. Only the TLS
  // summary joins the editor readers. Certificate commands keep their writer.
  const tlsOverview = method === 'GET' && parts.length === 3 && parts[0] === 'sites' && parts[2] === 'tls'
  // Only the channel review is a projection. Submit and publish keep the writer.
  const channelRead = method === 'GET' && parts.length === 4 && parts[0] === 'sites' &&
    parts[2] === 'channels' && (parts[3] === 'links' || parts[3] === 'accounts')
  const catalogue = parts[0] === 'sites' && parts[2] === 'catalogue' && (parts.length === 5 || parts.length === 6)
  const catalogueRead = catalogue && (method === 'GET' || method === 'POST' && parts.length === 6 && parts[5] === 'search')
  const position = method === 'PATCH' && parts.length === 2 && parts[0] === 'workbench' && parts[1] === 'position'
  const draftWrite = sitePageDraft(method, parts, input) ||
    (method === 'PATCH' && parts.length === 3 && parts[0] === 'pages' && parts[2] === 'draft')
  const editorRead = pageRead || galleryRead || proofCheck || tlsOverview || channelRead || catalogueRead ||
    (appearanceRecovery && parts[2] === 'restore-preview')
  const editorWrite = position || draftWrite || galleryWrite || (catalogue && !catalogueRead) || (appearanceRecovery && parts[2] === 'restore')
  const transaction = editorRead || editorWrite ? editorTransaction(editorRead)
    : siteListRead || deskRead || (editions && editionRead(parts[1])) ? withPreviewRead : withBuilderTransaction
  const perform = (failure?:EditionAttemptError) => transaction(req, async tx => {
    // Intake-only duties have no implied page, site-draft or library access.
    const workbench = parts[0] === 'workbench' || catalogue ||
      (parts[0] === 'sites' && parts[2] === 'jobs') ||
      (parts.length === 3 && parts[0] === 'sites' && (parts[2] === 'intake-settings' ||
        method === 'GET' && parts[2] === 'effective-settings'))
    const { sessionScope, binding } = await currentActor(tx, workbench)
    const bootstrap = method === 'GET' && parts.length === 1 && (workbench || parts[0] === 'sites')
    if (!sessionMatches(sessionScope, clientScope, bootstrap)) fail('DENIED')
    if (tx.signal?.aborted) fail('RETRY_LATER')
    const run = () => editions ? editionCommand(tx,parts[1],input,failure) : dispatch(tx,method,parts,input)
    const writesVersion = method !== 'GET' && (
      (editions && !failure && editionDraft(parts[1])) ||
      (parts[0] === 'sites' && parts[2] === 'redesign' && parts[3] === 'write') ||
      (parts[0] === 'sites' && (parts.length === 1 || ['pages','draft','publish','restore','directory-publish',
        'directory','settings','settings-publish','lifecycle','domains','journal','tour','application'].includes(parts[2]))) ||
      (parts[0] === 'pages' && ['draft','unpublish'].includes(parts[2])) ||
      (parts.length === 1 && parts[0] === 'provision') ||
      (parts[0] === 'assist' && parts[1] === 'apply'))
    const { status, body } = await (writesVersion ? withVersionAuthors(tx,run) : run())
    if (tx.signal?.aborted) fail('RETRY_LATER')
    if (!tx.user) fail('LOGIN')
    // A temporary grant may expire during a long read, preflight or mutation.
    // Compare the original actor so a newly bound founder can still receive the creation receipt.
    if (binding() !== sessionScope) fail('DENIED')
    return { status, body: { ...body, sessionScope, actorId: String(tx.user.id), role: tx.user.role } }
  })
  if (proofCheck) return perform().then(async reply => {
    // A revocation or expiry during the snapshot must win before we answer.
    await assertProofCheckCurrent(req,parts[1],reply.body)
    return reply
  })
  if (!editions) return perform()
  return perform().catch(error => {
    // Persist a failed attempt only after rolling back the draft and its
    // request claim. Recheck the session, row, job and grants in a fresh
    // transaction. Never re-run a write or guess a commit outcome.
    if (!(error instanceof EditionAttemptError)) throw error
    return perform(error)
  })
}
