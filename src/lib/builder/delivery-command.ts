import { isDeepStrictEqual } from 'node:util'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { withStudioAction } from '../../access/tenantAccess'
import { libraryPermissions } from '../site/context'
import { deliveryProjection } from '../site/delivery-projection'
import type { ChannelOwner } from './channel-access'
import { documentById, fail, fields, id, key, positive, record, scoped, signature, type Obj, type Reply } from './command-utils'
import { deliveryDraft, type DeliveryLibrary, type ProductDelivery } from './delivery-contract'
import { withDeliveryEdit } from './delivery-guard'
import { assertDelivery, checkDelivery, prepareDelivery, productDelivery, productStamp, productTitle,
  readProduct, sameArchive } from './delivery-records'
import { enterpriseOwner } from './enterprise-records'
import { appendEvent, beginRequest, completeRequest, database, firstRow, getRevision } from './store'
import { changeSubstance, substanceEntry, substanceRows } from './substance-records'

const actions = {save:'edit',publish:'publish',withdraw:'withdraw',restore:'restore'} as const
type Action = keyof typeof actions
function allowed(req:PayloadRequest,site:string,action:Action,productId?:number) {
  const right = actions[action]
  return can(req.user,right,site,'delivery',productId) && can(req.user,right,site,'products',productId)
}
function authorize(req:PayloadRequest,site:string,target:unknown,action:unknown,entry:number|null) {
  if ((target !== 'product' && target !== 'substance') || typeof action !== 'string' || !Object.hasOwn(actions,action) ||
      (target === 'product' && (!entry || action === 'withdraw'))) fail('FORMAT')
  if (!allowed(req,site,action as Action,target === 'product' ? positive(entry) : undefined)) fail('DENIED')
  return {target,action:action as Action}
}

export function replayDelivery(req:PayloadRequest,siteId:unknown,stored:Obj) {
  const receipt = record(stored.receipt)
  if (stored.kind !== 'delivery' || id(receipt.siteId) !== siteId) fail('NOT_FOUND')
  authorize(req,String(siteId),receipt.target,receipt.action,positive(receipt.id))
  return receipt
}

async function productHistory(req:PayloadRequest,site:string,product:number) {
  if (!allowed(req,site,'restore',product)) return []
  const history = await req.payload.findVersions({...scoped(req,'all'),context:{...deliveryProjection},
    collection:'products',where:{parent:{equals:product}},sort:'-id',limit:20})
  return history.docs.flatMap(row => {
    if (String(row.parent) !== String(product) || row.latest || row.version?.site !== +site) return []
    const source = record(row.version)
    return [{id:positive(Number(row.id)),label:[row.version._status === 'published' ? '发布版' : '草稿',
      row.createdAt.slice(0,16).replace('T',' ')+' UTC',String(productDelivery(source).forms.length)+' 个形态'].join(' · ')}]
  })
}

async function deliveryProduct(req:PayloadRequest,owner:ChannelOwner,product:number):Promise<ProductDelivery> {
  const site = String(owner.id)
  const current = await readProduct(req,site,product,true)
  const live = await readProduct(req,site,product,false)
  const fullReview = live._status !== 'published' || !sameArchive(live,current)
  const version = await versionNumber(req,owner.id,product)
  return {id:product,name:productTitle(current),slug:String(current.slug ?? ''),draft:productDelivery(current),
    revision:productStamp(owner,current,live,version),version,
    published:live._status === 'published',pending:current._status === 'draft',
    canEdit:allowed(req,site,'save',product),fullReview,
    canPublish:allowed(req,site,'publish',product) && current._status === 'draft' && !fullReview,
    versions:await productHistory(req,site,product)}
}

export async function readDelivery(req:PayloadRequest,siteId:string):Promise<DeliveryLibrary> {
  if (!libraryPermissions(req.user,+siteId).delivery) fail('DENIED')
  await documentById(req,'site',siteId)
  const db = await database(req)
  const owner = await enterpriseOwner(db,siteId)
  const entries = await substanceRows(db,owner)
  const full = can(req.user,'read',siteId,'products') && can(req.user,'read',siteId,'delivery')
  const products:ProductDelivery[] = []
  const found = await req.payload.find({...scoped(req,'all'),collection:'products',draft:true,
    select:{site:true},where:{site:{equals:+siteId}},pagination:false,limit:0,sort:'id'})
  for (const product of found.docs) {
    if (product.site !== +siteId || !can(req.user,'read',siteId,'products',product.id) ||
        !can(req.user,'read',siteId,'delivery',product.id)) continue
    products.push(await deliveryProduct(req,owner,product.id))
  }
  return {siteId,siteRevision:await getRevision(req,'site',siteId),kind:'delivery',products,
    editIdentity:allowed(req,siteId,'save'),publishIdentity:allowed(req,siteId,'publish'),
    withdrawIdentity:allowed(req,siteId,'withdraw'),restoreIdentity:allowed(req,siteId,'restore'),
    substances:full ? entries.map(substanceEntry) : [],
    choices:entries.flatMap(({id,value:{live}}) => live ? [{id,name:live.value.name.zh,cas:live.value.cas,version:live.version}] : [])}
}

async function versionNumber(req:PayloadRequest,site:number,product:number) {
  const row = await firstRow<{id:number}>(await database(req),sql`SELECT id FROM _products_v
    WHERE parent_id=${product} AND version_site_id=${site} AND latest=1 ORDER BY id DESC LIMIT 1`)
  return row?.id ?? 0
}

async function changeProduct(req:PayloadRequest,owner:ChannelOwner,product:number,action:Action,body:Obj,english:boolean) {
  const site = String(owner.id)
  const current = await readProduct(req,site,product,true)
  const live = await readProduct(req,site,product,false)
  const before = await versionNumber(req,owner.id,product)
  if (body.revision !== productStamp(owner,current,live,before)) fail('STALE','/revision','产品已更新，请重新打开后再操作。')
  const publish = action === 'publish'
  let patch:Obj = {}
  if (publish) {
    if (body.confirmed !== true || current._status !== 'draft' || live._status !== 'published' || !sameArchive(live,current)) {
      fail('PUBLISH_BLOCKED','/product','请到产品档案核对首次发布或其他待发布变更。')
    }
  } else {
    let value = body.draft
    if (action === 'restore') {
      const source = await req.payload.findVersionByID({...scoped(req,'all'),context:{...deliveryProjection},
        collection:'products',id:String(positive(body.versionId)),disableErrors:true})
      if (!source || source.latest || source.version?.site !== owner.id || String(source.parent) !== String(product)) fail('NOT_FOUND')
      value = productDelivery(record(source.version))
    }
    if (!deliveryDraft(value,true)) fail('INVALID_PLAN','/forms','请核对形态名称、图片版本、生产日期和依据。未知包装可以留空。')
    if (!english && action === 'save') {
      const prior = new Map(productDelivery(current).forms.map(f => [f.key,f]))
      const translated = ['name','packaging','inquiry'] as const
      if (value.forms.some(f => translated.some(k => f[k].en !== (prior.get(f.key)?.[k].en ?? '')))) {
        fail('DENIED','/forms','本站未开启英文维护，原有译文需保留。')
      }
    }
    patch = prepareDelivery(current,value,action === 'restore')
  }
  const expected = productDelivery({...current,...patch})
  if (expected.substanceId !== null && action !== 'restore') {
    const identity = (await substanceRows(await database(req),owner)).find(row => row.id === expected.substanceId)
    if (!identity?.value.live || identity.value.live.version !== body.identityVersion) {
      fail('STALE','/substanceId','物质依据已变化，请重新核对。')
    }
  }
  await checkDelivery(req,owner,expected)
  const apply = () => withDeliveryEdit(req,product,async () => {
    const previous = req.locale
    try {
      // Only this server-assembled array can write shared keys and both
      // translations. No untrusted archive fields enter the product patch.
      const {locale:_locale,...options} = scoped(req)
      if (!publish) req.locale = 'all'
      await req.payload.update({...options,collection:'products',id:product,draft:!publish,
        ...(publish && {locale:'zh' as const}),overrideLock:false,
        data:{...patch,_status:publish ? 'published' : 'draft'}})
    } finally { req.locale = previous }
  })
  if (action === 'publish' || action === 'restore') await withStudioAction(req,action,apply)
  else await apply()
  const after = await readProduct(req,site,product,true)
  const active = await readProduct(req,site,product,false)
  const version = await versionNumber(req,owner.id,product)
  if (version <= before || after._status !== (publish ? 'published' : 'draft')) fail('RETRY_LATER')
  assertDelivery(after,current,expected)
  if (publish) {
    if (active._status !== 'published') fail('RETRY_LATER')
    assertDelivery(active,current,expected)
  } else if (live._status === 'published' && !isDeepStrictEqual(active,live) ||
      live._status !== 'published' && active._status === 'published') fail('STALE')
  return {id:product,version,before}
}

export async function writeDelivery(req:PayloadRequest,siteId:string,body:Obj):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const entry = body.id === null ? null : positive(body.id)
  const {target,action} = authorize(req,siteId,body.target,body.action,entry)
  fields(body,['requestId','siteRevision','target','action','id',...(target === 'product' ?
    ['revision','identityVersion'] : ['version']),action === 'save' ? 'draft' : action === 'restore' ? 'versionId' : 'confirmed'])
  const actorId = req.user.id, requestId = key(body.requestId)
  const site = await documentById(req,'site',siteId)
  const english = record(site.enabledModules).bilingual === true
  const owner = await enterpriseOwner(await database(req),siteId)
  const operation = 'sites/'+siteId+'/delivery'
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,{...body,owner:owner.owner})})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'pending') return {status:202,body:{requestId,state:'pending'}}
  if (claim.state === 'ready') return {status:200,body:replayDelivery(req,siteId,record(claim.result))}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  if (positive(body.siteRevision) !== await getRevision(req,'site',siteId)) fail('STALE','/siteRevision','站点已变化，请重新打开。')
  const saved = target === 'product' ? await changeProduct(req,owner,positive(entry),action,body,english)
    : await changeSubstance(await database(req),owner,action,entry,body,english)
  const {id:objectId,version} = saved
  const from = 'before' in saved && typeof saved.before === 'number' ? saved.before : version-1
  await appendEvent(req,{actorId,requestId,siteId,objectKind:target,objectId,action:'delivery-'+action,
    fromRev:from || null,toRev:version,outcome:'success',
    ...(action === 'restore' && {details:JSON.stringify({versionId:positive(body.versionId)})})})
  const receipt = {siteId,target,action,id:objectId,version}
  await completeRequest(req,{actorId,requestId,siteId,result:{kind:'delivery',receipt}})
  authorize(req,siteId,target,action,objectId)
  return {status:entry === null ? 201 : 200,body:receipt}
}
