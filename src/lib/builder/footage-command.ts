import type { PayloadRequest } from 'payload'
import { can, scopes, siteIds } from '../../access/policy'
import { hasAsciiControl } from '../ascii-controls'
import type { ChannelOwner } from './channel-access'
import { documentById, fail, fields, id, key, language, positive, record, signature,
  type Language, type Obj, type Reply } from './command-utils'
import { isoExpiry, validPhotoText } from './editorial-image'
import { footageLimits, type FootageCommand, type FootageDraft, type FootageLibrary,
  type FootageReceipt, type FootageRights } from './footage-contract'
import { clipAuthorized, clipStatus, clipUpload, requireClip, saveClip } from './footage-files'
import { footageOwner, footagePages, footageRows, photoIds, storeFootage,
  type Entry, type Release, type Stored } from './footage-records'
import { readSiteImageMap } from './media-picker'
import { hasVisiblePublicationText } from './publication-language'
import { appendEvent, beginRequest, completeRequest, database } from './store'

type Action = FootageCommand['action'] | 'upload'
const permission = { save:'edit',publish:'publish',withdraw:'withdraw',restore:'restore' } as const
function requireAction(req:PayloadRequest,site:string,action:Action,entry?:number,locale?:Language) {
  if (!siteIds(req.user).includes(+site)) fail('NOT_FOUND')
  // Clip IDs and QY-10 media IDs are disjoint namespaces. A grant for one
  // particular photo cannot authorize an upload or a clip licence change.
  if (action === 'upload' || action === 'license') {
    if (!can(req.user,'upload',site,'media')) fail('DENIED')
  } else if (!Object.hasOwn(permission,action) ||
      !can(req.user,permission[action],site,'footage',entry,locale)) fail('DENIED')
}

export function replayFootage(req:PayloadRequest,siteId:unknown,stored:Obj):Obj {
  const receipt = record(stored.receipt)
  const site = id(receipt.siteId), entry = positive(receipt.id)
  if (site !== siteId || stored.kind !== 'footage') fail('NOT_FOUND')
  requireAction(req,site,stored.action as Action,entry,language(stored.locale))
  return {siteId:site,id:entry,version:positive(receipt.version)}
}

function history(entry:Entry) {
  return entry.live ? [entry.live,...entry.previous] : entry.previous
}

export async function readFootage(req:PayloadRequest,siteId:string):Promise<Obj> {
  if (!siteIds(req.user).includes(+siteId)) fail('NOT_FOUND')
  const canUpload = can(req.user,'upload',siteId,'media')
  const reader = scopes(req.user,'read','footage').some(s => s.site === +siteId)
  if (!canUpload && !reader) fail('DENIED')
  const site = await documentById(req,'site',siteId)
  const db = await database(req), owner = await footageOwner(db,siteId)
  const locales:Language[] = record(site.enabledModules).bilingual === true ? ['zh','en'] : ['zh']
  const library:FootageLibrary = {
    siteId,locales,pages:[],assets:[],entries:[],images:[],canUpload,
    canCreate:can(req.user,'edit',siteId,'footage'),
  }
  const images = new Set<number>()
  const rows = await footageRows(db,owner)
  for (const locale of locales) {
    if (reader) library.pages.push(...await footagePages(req.payload,owner,locale,req.transactionID))
    const choices = new Set<number>()
    for (const {id,version,data,token} of rows.filter(r => r.locale === locale)) {
      const allowed = (action:'read'|'edit'|'publish'|'withdraw'|'restore') =>
        can(req.user,action,siteId,'footage',id,locale)
      if (data.kind === 'entry') {
        if (!allowed('read')) continue
        const {draft,live} = data
        for (const photo of photoIds(draft)) choices.add(photo)
        const published = live?.draft
        if (published) for (const photo of photoIds(published)) choices.add(photo)
        library.entries.push({ id,version,locale,draft,publishedVersion:live?.version ?? null,
          ...(published && { published:{title:published.title,pageId:published.pageId,videoId:published.videoId,
            captionsId:published.captionsId,posterId:published.posterId,photoIds:published.photos.map(p => p.mediaId)} }),
          history:history(data).map(h => ({version:h.version,title:h.draft.title,pageId:h.draft.pageId,
            publishedAt:h.publishedAt})),
          canEdit:allowed('edit'),canPublish:allowed('publish'),canWithdraw:allowed('withdraw'),canRestore:allowed('restore') })
      } else if (canUpload || reader && can(req.user,'read',siteId,'media')) {
        const {kind,name,source,license,authorized,expiresAt} = data
        library.assets.push({id,version,locale,kind,name,source,license,authorized,expiresAt,
          status:await clipStatus(token,data)})
      }
    }
    for (const [id,photo] of await readSiteImageMap(req,siteId,locale,choices)) {
      if (!images.has(id)) library.images.push(photo)
      images.add(id)
    }
  }
  return library
}

function rights(value:unknown):FootageRights {
  const { source,license,authorized,expiresAt } = fields(value,['source','license','authorized','expiresAt'])
  if (!validPhotoText(source) || !validPhotoText(license) || typeof authorized !== 'boolean' ||
      expiresAt !== null && !isoExpiry(expiresAt)) fail('FORMAT')
  return {source:source.trim(),license:license.trim(),authorized,expiresAt}
}

const optionalId = (value:unknown) => value === null ? null : positive(value)
function draftFields(value:unknown):FootageDraft {
  const d = fields(value,['title','pageId','photos','coverId','posterId','videoId','captionsId','transcript'])
  if (!validPhotoText(d.title,footageLimits.title) || !hasVisiblePublicationText(d.title) ||
      !Array.isArray(d.photos) || d.photos.length > footageLimits.photos || typeof d.transcript !== 'string' ||
      d.transcript.length > footageLimits.transcript ||
      hasAsciiControl(d.transcript.replace(/\r/g,'\n'),'TAB+LF') ||
      /[\u202a-\u202e\u2066-\u2069\uD800-\uDFFF]/u.test(d.transcript)) fail('FORMAT')
  const photos = d.photos.map(p => {
    const { mediaId,caption } = fields(p,['mediaId','caption'])
    if (caption !== '' && !validPhotoText(caption,footageLimits.caption)) fail('FORMAT')
    return {mediaId:positive(mediaId),caption:caption.trim()}
  })
  const ids = new Set(photos.map(p => p.mediaId))
  const coverId = optionalId(d.coverId), posterId = optionalId(d.posterId)
  const videoId = optionalId(d.videoId), captionsId = optionalId(d.captionsId)
  if (ids.size !== photos.length || (coverId === null ? !!ids.size : !ids.has(coverId))) {
    fail('INVALID_PLAN','/photos','照片不能重复，封面须从相册中选取。')
  }
  if (!videoId && (posterId || captionsId)) fail('INVALID_PLAN','/videoId','请先选择片源。')
  if (videoId && !hasVisiblePublicationText(d.transcript)) fail('INVALID_PLAN','/transcript','请为视频补充文字稿。')
  return {title:d.title.trim(),pageId:positive(d.pageId),photos,coverId,posterId,videoId,captionsId,
    transcript:d.transcript.trim()}
}

function command(input:Obj):FootageCommand {
  const {action} = input
  const names = ['action','requestId','id','version','locale']
  fields(input,names.concat(action === 'save' ? ['draft'] : action === 'license' ? ['rights'] :
    action === 'restore' ? ['restoreVersion'] : []))
  const info = {requestId:key(input.requestId),locale:language(input.locale)}
  if (action === 'save' && input.id === null && input.version === 0) {
    return {...info,action,id:null,version:0,draft:draftFields(input.draft)}
  }
  const base = {...info,id:positive(input.id),version:positive(input.version)}
  if (action === 'save') return {...base,action,draft:draftFields(input.draft)}
  if (action === 'restore') return {...base,action,restoreVersion:positive(input.restoreVersion)}
  if (action === 'license') return {...base,action,rights:rights(input.rights)}
  if (action === 'publish' || action === 'withdraw') return {...base,action}
  fail('FORMAT')
}

async function checkReferences(req:PayloadRequest,owner:ChannelOwner,locale:Language,draft:FootageDraft) {
  const db = await database(req)
  const pages = await footagePages(req.payload,owner,locale,req.transactionID)
  if (!pages.some(p => p.id === draft.pageId)) fail('INVALID_PLAN','/pageId','请选择本站已公开且有相应语种的页面。')
  const ids = photoIds(draft)
  const photos = await readSiteImageMap(req,String(owner.id),locale,ids)
  if (photos.size !== ids.length) fail('INVALID_PLAN','/photos','相册或海报有失效的图片，请重新选择。')
  const images = Object.fromEntries([...photos].map(([id,photo]) => [id,photo.revision]))
  const expires = [...photos.values()].map(photo => photo.expiresAt)
  async function checked(id:number|null,kind:'video'|'captions') {
    if (!id) return null
    if (!can(req.user,'read',owner.id,'media')) fail('DENIED')
    const [file] = await footageRows(db,owner,{id,locale})
    if (!file || file.data.kind !== kind) fail('NOT_FOUND')
    await requireClip(file.token,file.data)
    expires.push(file.data.expiresAt)
    return file.version
  }
  const video = await checked(draft.videoId,'video'), captions = await checked(draft.captionsId,'captions')
  if (expires.some(date => date && Date.parse(date) <= Date.now())) fail('STALE','/file','素材已过期。')
  return {images,video,captions}
}

async function change(req:PayloadRequest,owner:ChannelOwner,cmd:FootageCommand) {
  const db = await database(req), {id,locale,version,action} = cmd
  const before:Stored | undefined = id ? (await footageRows(db,owner,{id,locale}))[0] : undefined
  if (id && (!before || (action === 'license' ? before.data.kind === 'entry' : before.data.kind !== 'entry'))) {
    fail('NOT_FOUND')
  }
  if ((before?.version ?? 0) !== version) fail('STALE','/version','影像已更新，请重新打开。')
  if (cmd.action === 'license') {
    if (!before || before.data.kind === 'entry') fail('NOT_FOUND')
    const data = {...before.data,...cmd.rights}
    if (data.authorized) await requireClip(before.token,data)
    return storeFootage(db,owner,locale,data,before)
  }
  const previous = before?.data
  if (previous && previous.kind !== 'entry') fail('NOT_FOUND')
  if (cmd.action === 'save') {
    await checkReferences(req,owner,locale,cmd.draft)
    return storeFootage(db,owner,locale,{kind:'entry',draft:cmd.draft,live:previous?.live ?? null,
      previous:previous?.previous ?? []},before)
  }
  if (!previous || !before) fail('NOT_FOUND')
  const releases = history(previous)
  let data:Entry
  if (cmd.action === 'withdraw') {
    if (!previous.live) fail('STALE')
    data = {...previous,live:null,previous:releases}
  } else if (cmd.action === 'restore') {
    const release = releases.find(r => r.version === cmd.restoreVersion)
    if (!release) fail('NOT_FOUND')
    const draft = draftFields(release.draft)
    await checkReferences(req,owner,locale,draft)
    data = {...previous,draft}
  } else {
    const draft = draftFields(previous.draft)
    if (!draft.photos.length && !draft.videoId) fail('PUBLISH_BLOCKED','/photos','请添加照片或视频后再发布。')
    const refs = await checkReferences(req,owner,locale,draft)
    const live:Release = {draft,version:version+1,publishedAt:new Date().toISOString(),...refs}
    data = {kind:'entry',draft,live,previous:releases}
  }
  return storeFootage(db,owner,locale,data,before)
}

export async function writeFootage(req:PayloadRequest,siteId:string,body:Obj|FormData):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  if (body instanceof FormData) requireAction(req,siteId,'upload')
  const input = body instanceof FormData ? {action:'upload' as const,...await clipUpload(body)} : command(body)
  const { requestId,locale,action } = input
  requireAction(req,siteId,action,input.action === 'upload' ? undefined : input.id ?? undefined,locale)
  const site = await documentById(req,'site',siteId)
  if (locale === 'en' && record(site.enabledModules).bilingual !== true && action !== 'withdraw' &&
      !(input.action === 'license' && !input.rights.authorized)) fail('NOT_FOUND')
  const db = await database(req), owner = await footageOwner(db,siteId)
  const actorId = req.user.id, operation = 'sites/'+siteId+'/footage'
  const fields = input.action === 'upload' ? {action,locale,clip:input.clip} : input
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,{...fields,owner:owner.owner})})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'pending') return {status:202,body:{state:'pending',requestId}}
  if (claim.state === 'ready') return {status:200,body:replayFootage(req,siteId,record(claim.result))}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  let receipt:FootageReceipt
  if (input.action === 'upload') {
    if (!clipAuthorized(input.clip)) fail('INVALID_PLAN','/expiresAt','文件授权已经过期。')
    const token = await saveClip(req,input.bytes)
    await requireClip(token,input.clip)
    receipt = await storeFootage(db,owner,locale,input.clip,undefined,token)
  } else receipt = await change(req,owner,input)
  const revoke = input.action === 'license' && !input.rights.authorized
  await appendEvent(req,{actorId,requestId,siteId,objectKind:'footage',objectId:receipt.id,
    action:'footage-'+(revoke ? 'revoke' : action),fromRev:receipt.version-1 || null,toRev:receipt.version,outcome:'success'})
  await completeRequest(req,{actorId,requestId,siteId,result:{kind:'footage',action,locale,receipt}})
  requireAction(req,siteId,action,receipt.id,locale)
  return {status:receipt.version === 1 ? 201 : 200,body:receipt}
}
