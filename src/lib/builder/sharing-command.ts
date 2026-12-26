import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can, siteIds } from '../../access/policy'
import { channelOwner } from './channel-access'
import { documentById, fail, fields, id, key, language, positive, record, signature, type Obj, type Reply } from './command-utils'
import { isoExpiry, validPhotoText } from './editorial-image'
import type { SharingAction, SharingLocale, SharingReceipt, SharingRow, SharingSite, SharingView } from './sharing-contract'
import { activeGrant, approvedFiles, destinationStamp, endpoints, party, sameApproval, sharingRows, sharingSites,
  type Content, type CurrentSite, type Grant, type Party, type Resource } from './sharing-records'
import { appendEvent, beginRequest, completeRequest, database, firstRow } from './store'

const rights = {link:'publish',request:'edit',offer:'publish',accept:'edit',publish:'publish',revoke:'withdraw'} as const
const stale = ():never => fail('STALE','/sharing','该记录已变化，请重新读取并核对。')
const blocked = (message:string):never => fail('PUBLISH_BLOCKED','/sharing',message)
const unavailable = '站点、归属或使用位置已变化，请重新核对。'
const missing = '核准原件已失效或与本次指定的版次不符。'
function check(req:PayloadRequest, site:string, action:SharingAction | 'read', documentId?:unknown) {
  if (!siteIds(req.user).includes(+site)) fail('NOT_FOUND')
  if (!can(req.user,action === 'read' ? 'read' : rights[action],site,'sharing') ||
      action === 'offer' && !can(req.user,'publish',site,'documents',positive(documentId))) fail('DENIED')
}

function operation(value:unknown) {
  if (typeof value !== 'string' || !Object.hasOwn(rights,value)) fail('FORMAT')
  return value as SharingAction
}

export function replaySharing(req:PayloadRequest, siteId:unknown, stored:Obj):Obj {
  const receipt = record(stored.receipt)
  const site = id(receipt.siteId)
  if (siteId !== site || stored.kind !== 'sharing') fail('NOT_FOUND')
  check(req,site,operation(stored.action),stored.documentId)
  return {siteId:site,id:positive(receipt.id),version:positive(receipt.version)}
}

function label({id,name,slug}:SharingSite):SharingSite {
  return {id,name,slug}
}

// A selected peer can be transferred while the confirmation dialog is open.
// Bind the two displayed identities without exposing their ownership keys.
function basis(site:CurrentSite, peer:CurrentSite) {
  return signature('sharing-peer',{site:party(site),peer:party(peer)})
}

async function owned(req:PayloadRequest, site:string, target?:number) {
  const db = await database(req)
  const owner = await channelOwner(db,site)
  if (!owner) fail('NOT_FOUND')
  const rows = await sharingRows(db,site,'manage',target)
  return rows.filter(({data}) => (data.source.id === site ? data.source : data.target).owner === owner.owner)
}

// Never project the source library, media id, approval evidence, digest or
// internal ownership key to a receiving site. A request finds no file for it.
function project({id,version,data}:Grant, problem:string | null):SharingRow {
  const {source,target,resource,note,expiresAt,createdAt,revoked} = data
  return {id,version,source:label(source),target:label(target),note,expiresAt,createdAt,revoked,unavailable:problem,
    resource:resource && {code:resource.code,edition:resource.edition,placement:resource.placement,locale:resource.locale,
      title:resource.approval?.title ?? null,targets:resource.approval?.targets ?? [],
      offeredAt:resource.approval?.at ?? null,acceptedAt:resource.acceptedAt,publishedAt:resource.publishedAt}}
}

async function status(req:PayloadRequest, data:Content, sites:Map<string,CurrentSite>) {
  if (data.revoked) return null
  if (!activeGrant(data)) return '已到期'
  const pair = endpoints(data,sites)
  if (!pair) return unavailable
  if (!data.resource) return await destinationStamp(req.payload,pair.target,'zh',req) ? null : '对方首页不可用，已关闭跳转。'
  const {approval,locale} = data.resource
  if (!approval) return null
  const [live] = await approvedFiles(req.payload,data.source.id,locale,[approval.id],req)
  return live && sameApproval(approval,live) ? null : missing
}

export async function readSharing(req:PayloadRequest, siteId:string):Promise<Obj> {
  check(req,siteId,'read')
  await documentById(req,'site',siteId)
  const rows = await owned(req,siteId)
  const directory = await sharingSites(req.payload,'zh',{directoryFor:siteId},req)
  const current = directory.get(siteId)
  const permissions = {edit:can(req.user,'edit',siteId,'sharing'),publish:can(req.user,'publish',siteId,'sharing'),
    withdraw:can(req.user,'withdraw',siteId,'sharing')}
  const result:SharingView = {siteId,permissions,active:!!current,downloads:!!current?.downloads,bilingual:!!current?.bilingual,
    peers:[],files:[],rows:[]}
  for (const peer of directory.values()) {
    if (current && peer.id !== siteId && peer.listed) result.peers.push({...label(peer),basis:basis(current,peer),
      downloads:peer.downloads,bilingual:peer.bilingual})
  }
  if (current?.downloads && permissions.publish) {
    const candidates = await (await database(req)).all<{id:number}>(sql`SELECT id FROM documents
      WHERE site_id=${+siteId} AND publication_state='approved' AND withdrawn_at IS NULL AND access_mode='download'`)
    const ids = candidates.filter(c => can(req.user,'publish',siteId,'documents',c.id)).map(c => c.id)
    for (const locale of ['zh','en'] as const) {
      if (locale === 'en' && !current.bilingual) continue
      const files = await approvedFiles(req.payload,siteId,locale,ids,req)
      result.files.push(...files.map(item => item.file))
    }
  }
  const ids = [...new Set(rows.flatMap(({data}) => [data.source.id,data.target.id]))]
  const zh = ids.some(i => !directory.has(i)) ? await sharingSites(req.payload,'zh',ids,req) : directory
  const en = rows.some(row => row.data.resource?.locale === 'en') ? await sharingSites(req.payload,'en',ids,req) : zh
  for (const grant of rows) {
    const sites = grant.data.resource?.locale === 'en' ? en : zh
    result.rows.push(project(grant,await status(req,grant.data,sites)))
  }
  check(req,siteId,'read')
  return {...result}
}

function text(value:unknown, max = 300) {
  if (!validPhotoText(value,max)) fail('FORMAT')
  return value.trim()
}

function register(body:Obj, action:SharingAction, source:Party, target:Party, now:string):Content {
  const { expiresAt } = body
  if (expiresAt !== null && !isoExpiry(expiresAt)) fail('FORMAT')
  if (expiresAt ? expiresAt <= now : action !== 'link') return blocked('请选择未来的许可截止时间。')
  let resource:Resource | null = null
  if (action !== 'link') {
    if (body.placement !== 'downloads') fail('FORMAT')
    resource = {placement:body.placement,locale:language(body.locale),code:text(body.code,100),edition:text(body.edition,80),
      approval:null,acceptedAt:null,publishedAt:null}
  }
  return {source,target,note:text(body.note),expiresAt,createdAt:now,revoked:null,resource}
}

function sameScope(a:Content, b:Content, documentId:unknown) {
  // Separate approvals can use the same printed code and edition for
  // disjoint product forms. Never merge those originals by their labels.
  if (documentId !== undefined && a.resource?.approval && a.resource.approval.id !== documentId) return false
  return a.source.id === b.source.id && a.source.owner === b.source.owner && a.source.slug === b.source.slug &&
    a.target.id === b.target.id && a.target.owner === b.target.owner && a.target.slug === b.target.slug &&
    a.resource?.locale === b.resource?.locale && a.resource?.code === b.resource?.code &&
    a.resource?.edition === b.resource?.edition && activeGrant(a)
}

async function start(req:PayloadRequest, siteId:string, body:Obj, action:SharingAction, now:string) {
  const peerId = id(body.peerId)
  if (peerId === siteId) fail('FORMAT')
  const sites = await sharingSites(req.payload,'zh',{directoryFor:siteId},req)
  const self = sites.get(siteId), peer = sites.get(peerId)
  if (!self || !peer?.listed) return blocked(unavailable)
  if (body.basis !== basis(self,peer)) return stale()
  const data = action === 'request' ? register(body,action,party(peer),party(self),now) :
    register(body,action,party(self),party(peer),now)
  if ((await owned(req,siteId)).some(row => sameScope(row.data,data,body.documentId)))
    return blocked('已有同一方向、同一位置的有效记录，请先核对原记录。')
  return data
}

async function approve(req:PayloadRequest, data:Content, body:Obj, locale:SharingLocale) {
  const resource = data.resource
  if (!resource || resource.approval || !data.expiresAt) return stale()
  const [live] = await approvedFiles(req.payload,data.source.id,locale,[positive(body.documentId)],req)
  if (!live || live.file.code !== resource.code || live.file.edition !== resource.edition ||
      live.file.revision !== positive(body.revision)) return blocked(missing)
  if (live.file.expiresAt && data.expiresAt > live.file.expiresAt) return blocked('许可不能晚于核准原件的有效期。')
  resource.approval = {...live.file,digest:live.digest,at:new Date().toISOString()}
}

async function advance(req:PayloadRequest, site:string, body:Obj, action:SharingAction, data:Content) {
  if (data.revoked) return stale()
  if (action === 'revoke') {
    // Either party may stop a document even if the site or original is down.
    data.revoked = {siteId:site,reason:text(body.reason),at:new Date().toISOString()}
    return
  }
  const resource = data.resource
  const locale = resource?.locale ?? 'zh'
  const sites = await sharingSites(req.payload,locale,[data.source.id,data.target.id],req)
  const problem = await status(req,data,sites)
  if (problem) return blocked(problem)
  if (action === 'offer') {
    if (site !== data.source.id) fail('DENIED')
    await approve(req,data,body,locale)
  } else if (action === 'accept' || action === 'publish') {
    if (site !== data.target.id) fail('DENIED')
    if (!resource?.approval || resource.publishedAt) return stale()
    const now = new Date().toISOString()
    if (action === 'accept' && !resource.acceptedAt) resource.acceptedAt = now
    else if (action === 'publish' && resource.acceptedAt) resource.publishedAt = now
    else return stale()
  }
  if (!activeGrant(data)) return blocked('许可已到期。')
}

async function store(req:PayloadRequest, siteId:string, before:Grant | undefined, data:Content):Promise<SharingReceipt> {
  const db = await database(req)
  const value = JSON.stringify(data), kind = data.resource ? 'document' : 'link'
  const {source,target} = data
  const saved = await firstRow<{id:number;version:number}>(db,before ?
    sql`UPDATE site_sharing SET content=${value},version=version+1
      WHERE id=${before.id} AND version=${before.version} AND site_id=${source.id} AND target_id=${target.id}
        AND kind=${kind} RETURNING id,version` :
    sql`INSERT INTO site_sharing (site_id,target_id,kind,content,version)
      VALUES (${source.id},${target.id},${kind},${value},1) RETURNING id,version`)
  if (!saved || saved.version !== (before?.version ?? 0)+1) return stale()
  const [written] = await owned(req,siteId,saved.id)
  if (!written || written.version !== saved.version || JSON.stringify(written.data) !== value) fail('RETRY_LATER')
  return {siteId,id:saved.id,version:saved.version}
}

export async function writeSharing(req:PayloadRequest, siteId:string, body:Obj):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const action = operation(body.action), create = body.id === null
  if (body.confirmed !== true || create && (body.version !== 0 || !['request','offer','link'].includes(action)) ||
      !create && (action === 'link' || action === 'request')) fail('FORMAT')
  fields(body,['action','requestId','id','version','confirmed',...(create ? ['peerId','basis','note','expiresAt'] : []),
    ...(create && action !== 'link' ? ['locale','placement','code','edition'] : []),
    ...(action === 'offer' ? ['documentId','revision'] : []),...(action === 'revoke' ? ['reason'] : [])])
  check(req,siteId,action,body.documentId)
  await documentById(req,'site',siteId)
  const actorId = req.user.id, requestId = key(body.requestId), path = 'sites/'+siteId+'/sharing'
  const claim = await beginRequest(req,{actorId,requestId,operation:path,inputHash:signature(path,body)})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'pending') return {status:202,body:{requestId,state:'pending'}}
  if (claim.state === 'ready') return {status:200,body:replaySharing(req,siteId,record(claim.result))}
  const before = create ? undefined : (await owned(req,siteId,positive(body.id)))[0]
  if (!create && !before) fail('NOT_FOUND')
  if (before && before.version !== positive(body.version)) return stale()
  const data = before?.data ?? await start(req,siteId,body,action,new Date().toISOString())
  await advance(req,siteId,body,action,data)
  const receipt = await store(req,siteId,before,data)
  await appendEvent(req,{actorId,requestId,siteId,objectKind:'sharing',objectId:receipt.id,action:'sharing-'+action,
    fromRev:before?.version ?? null,toRev:receipt.version,outcome:'success',
    details:JSON.stringify({source:data.source.id,target:data.target.id,expiresAt:data.expiresAt,
      placement:data.resource?.placement,locale:data.resource?.locale,edition:data.resource?.edition,reason:data.revoked?.reason})})
  await completeRequest(req,{actorId,requestId,siteId,result:{kind:'sharing',action,receipt,
    ...(action === 'offer' && {documentId:body.documentId})}})
  check(req,siteId,action,body.documentId)
  return {status:200,body:receipt}
}
