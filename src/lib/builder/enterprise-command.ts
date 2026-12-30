import type { PayloadRequest } from 'payload'
import { can, scopes, siteIds } from '../../access/policy'
import type { ChannelOwner } from './channel-access'
import { documentById, fail, fields, id, key, language, positive, record, signature,
  type Language, type Obj, type Reply } from './command-utils'
import { enterpriseDraft, enterpriseWarning, factMetric, metricDisplay, type EnterpriseCommand, type EnterpriseDraft,
  type EnterpriseKind, type EnterpriseLibrary } from './enterprise-contract'
import { enterpriseOptions, enterpriseOwner, enterpriseRows, storeEnterprise, type RecordValue } from './enterprise-records'
import { readSiteImageMap } from './media-picker'
import { appendEvent, beginRequest, completeRequest, database } from './store'

const permissions = {save:'edit',publish:'publish',withdraw:'withdraw',restore:'restore'} as const
function requireAction(req:PayloadRequest,site:string,kind:EnterpriseKind,action:EnterpriseCommand['action'],
  entry:number | undefined,locale:Language) {
  if (!siteIds(req.user).includes(+site)) fail('NOT_FOUND')
  if (!Object.hasOwn(permissions,action) || !can(req.user,permissions[action],site,kind,entry,locale)) fail('DENIED')
}

export function replayEnterprise(req:PayloadRequest,siteId:unknown,stored:Obj):Obj {
  const receipt = record(stored.receipt)
  const site = id(receipt.siteId), entry = positive(receipt.id)
  if (site !== siteId || stored.kind !== 'profiles' && stored.kind !== 'units') fail('NOT_FOUND')
  requireAction(req,site,stored.kind,stored.action as EnterpriseCommand['action'],entry,language(stored.locale))
  return {siteId:site,id:entry,version:positive(receipt.version)}
}

const editions = (value:RecordValue) => value.live ? [value.live,...value.previous] : value.previous

export async function readEnterprise(req:PayloadRequest,siteId:string,kind:EnterpriseKind):Promise<Obj> {
  if (!siteIds(req.user).includes(+siteId)) fail('NOT_FOUND')
  if (!scopes(req.user,'read',kind).some(g => g.site === +siteId)) fail('DENIED')
  const site = await documentById(req,'site',siteId)
  const db = await database(req), owner = await enterpriseOwner(db,siteId)
  const locales:Language[] = record(site.enabledModules).bilingual === true ? ['zh','en'] : ['zh']
  const library:EnterpriseLibrary = {siteId,kind,canCreate:can(req.user,'edit',siteId,kind),options:[],entries:[]}
  const rows = await enterpriseRows(db,owner,kind)
  for (const locale of locales) {
    const options = await enterpriseOptions(req.payload,owner,locale,{products:kind === 'units',sites:kind === 'units'},req)
    const images = new Set<number>()
    for (const {id,version,value,locale:lang} of rows) {
      const allowed = (action:'read' | 'edit' | 'publish' | 'withdraw' | 'restore') =>
        can(req.user,action,siteId,kind,id,locale)
      if (locale !== lang || !allowed('read')) continue
      if (value.draft.image) images.add(value.draft.image.id)
      library.entries.push({id,version,locale,draft:value.draft,publishedVersion:value.live?.version ?? null,
        ...(value.originalId && can(req.user,'read',siteId,kind,value.originalId,'zh') && {originalId:value.originalId}),
        history:editions(value).map(release => {
          const metric = factMetric(release.draft)
          return {version:release.version,title:release.draft.title,pageId:release.draft.pageId,
            publishedAt:release.publishedAt,...(metric && {display:metricDisplay(metric)})}
        }),
        canEdit:allowed('edit'),canPublish:allowed('publish'),canWithdraw:allowed('withdraw'),canRestore:allowed('restore')})
    }
    options.images = [...(await readSiteImageMap(req,siteId,locale,images)).values()]
    library.options.push(options)
  }
  return library
}

function command(input:Obj,kind:EnterpriseKind):EnterpriseCommand {
  const {action} = input
  fields(input,['requestId','action','id','version','locale'].concat(action === 'save' ? ['draft','originalId'] :
    action === 'restore' ? ['restoreVersion'] : []))
  const base = {requestId:key(input.requestId),locale:language(input.locale)}
  if (action === 'save') {
    if (!enterpriseDraft(input.draft,kind))
      fail('FORMAT','/draft','请核对资料类型、必填文字、排序和关联项。')
    if (input.originalId !== undefined && (input.id !== null || base.locale !== 'en')) fail('FORMAT')
    if (input.id === null && input.version === 0) return {...base,action,id:null,version:0,draft:input.draft,
      ...(input.originalId !== undefined && {originalId:positive(input.originalId)})}
    return {...base,action,id:positive(input.id),version:positive(input.version),draft:input.draft}
  }
  const target = {...base,id:positive(input.id),version:positive(input.version)}
  if (action === 'restore') return {...target,action,restoreVersion:positive(input.restoreVersion)}
  if (action === 'publish' || action === 'withdraw') return {...target,action}
  fail('FORMAT')
}

async function checkReferences(req:PayloadRequest,owner:ChannelOwner,locale:Language,draft:EnterpriseDraft,publish:boolean) {
  const options = await enterpriseOptions(req.payload,owner,locale,{
    factsOnly:!!factMetric(draft),
    products:draft.type === 'unit' && draft.businesses.some(line => !!line.productId),
    sites:draft.type === 'unit' && !!draft.targetSiteId,
  },req)
  if (draft.image) options.images = [...(await readSiteImageMap(req,String(owner.id),locale,[draft.image.id])).values()]
  const issue = enterpriseWarning(draft,options,publish)
  if (issue) fail(publish ? 'PUBLISH_BLOCKED' : 'INVALID_PLAN','/draft',issue)
}

async function change(req:PayloadRequest,owner:ChannelOwner,kind:EnterpriseKind,cmd:EnterpriseCommand) {
  const db = await database(req)
  const {locale,version,id} = cmd
  const before = id ? (await enterpriseRows(db,owner,kind,id))[0] : undefined
  if (id && before?.locale !== locale) fail('NOT_FOUND')
  if ((before?.version ?? 0) !== version) fail('STALE','/version','资料已更新，请重新读取。')
  const old = before?.value
  if (cmd.action === 'save') {
    if (old && cmd.draft.type !== old.draft.type) fail('INVALID_PLAN','/type','请为其他类型新建记录。')
    if (cmd.originalId) {
      if (!can(req.user,'read',owner.id,kind,cmd.originalId,'zh')) fail('NOT_FOUND')
      const [source] = await enterpriseRows(db,owner,kind,cmd.originalId)
      if (source?.locale !== 'zh' || source.value.draft.type !== cmd.draft.type ||
          factMetric(source.value.draft)?.key !== factMetric(cmd.draft)?.key) fail('NOT_FOUND')
    }
    await checkReferences(req,owner,locale,cmd.draft,false)
    return storeEnterprise(db,owner,kind,locale,{draft:cmd.draft,originalId:cmd.originalId,
      live:old?.live ?? null,previous:old?.previous ?? []},before)
  }
  if (!old || !before) fail('NOT_FOUND')
  const previous = editions(old)
  if (cmd.action === 'withdraw') {
    // A broken page, revoked image or expired outbound grant must never
    // prevent removal of a release.
    if (!old.live) fail('STALE')
    return storeEnterprise(db,owner,kind,locale,{draft:old.draft,live:null,previous},before)
  }
  if (cmd.action === 'restore') {
    const source = previous.find(release => release.version === cmd.restoreVersion)
    if (!source || !enterpriseDraft(source.draft,kind)) fail('NOT_FOUND')
    await checkReferences(req,owner,locale,source.draft,false)
    return storeEnterprise(db,owner,kind,locale,{...old,draft:source.draft},before)
  }
  if (old.live?.version === version) fail('STALE','/version','此版本已经发布。')
  await checkReferences(req,owner,locale,old.draft,true)
  const live = {draft:old.draft,version:version+1,publishedAt:new Date().toISOString()}
  return storeEnterprise(db,owner,kind,locale,{draft:old.draft,live,previous},before)
}

export async function writeEnterprise(req:PayloadRequest,siteId:string,kind:EnterpriseKind,body:Obj):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const input = command(body,kind)
  const {locale,requestId,action} = input
  requireAction(req,siteId,kind,action,input.id ?? undefined,locale)
  const site = await documentById(req,'site',siteId)
  if (locale === 'en' && action !== 'withdraw' && record(site.enabledModules).bilingual !== true) fail('NOT_FOUND')
  const owner = await enterpriseOwner(await database(req),siteId)
  const actorId = req.user.id, operation = 'sites/' + siteId + '/' + kind
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,{...input,owner:owner.owner})})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'pending') return {status:202,body:{state:'pending',requestId}}
  if (claim.state === 'ready') return {status:200,body:replayEnterprise(req,siteId,record(claim.result))}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const receipt = await change(req,owner,kind,input)
  await appendEvent(req,{actorId,requestId,siteId,objectKind:kind,objectId:receipt.id,
    action:kind + '-' + action,fromRev:receipt.version-1 || null,toRev:receipt.version,outcome:'success'})
  await completeRequest(req,{actorId,requestId,siteId,result:{kind,action,locale,receipt}})
  requireAction(req,siteId,kind,action,receipt.id,locale)
  return {status:receipt.version === 1 ? 201 : 200,body:receipt}
}
