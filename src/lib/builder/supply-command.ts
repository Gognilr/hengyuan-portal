import type { PayloadRequest } from 'payload'
import { can, siteIds } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { libraryPermissions } from '../site/context'
import { deliveryProjection } from '../site/delivery-projection'
import { validFormKey } from '../trust/document-policy'
import { channelOwner, type ChannelOwner } from './channel-access'
import { documentById, fail, fields, id, key, positive, record, scoped, signature, type Obj, type Reply } from './command-utils'
import { isoExpiry } from './editorial-image'
import { appendEvent, beginRequest, completeRequest, database } from './store'
import { supplyDraft, supplyIssue, supplyKey, type SupplyCommand, type SupplyEntry, type SupplyLibrary } from './supply-contract'
import { appendSupply, quoteSource, supplyForms, supplyHistory } from './supply-records'

const permissions = {save:'edit',publish:'publish',withdraw:'withdraw'} as const
const readable = (req:PayloadRequest,site:string,product:number) =>
  can(req.user,'read',site,'products',product) && can(req.user,'read',site,'supply',product)

function requireAction(req:PayloadRequest,site:string,product:number,action:SupplyCommand['action']) {
  if (!siteIds(req.user).includes(+site)) fail('NOT_FOUND')
  if (!Object.hasOwn(permissions,action) || !readable(req,site,product) ||
      !can(req.user,permissions[action],site,'supply',product)) fail('DENIED')
}

function form(value:unknown) {
  if (value !== '' && !validFormKey(value)) fail('FORMAT')
  return value
}

export function replaySupply(req:PayloadRequest,siteId:unknown,stored:Obj):Obj {
  const receipt = record(stored.receipt)
  const site = id(receipt.siteId), productId = positive(receipt.productId)
  if (site !== siteId || stored.kind !== 'supply') fail('NOT_FOUND')
  requireAction(req,site,productId,stored.action as SupplyCommand['action'])
  return {siteId:site,productId,formKey:form(receipt.formKey),id:positive(receipt.id),version:positive(receipt.version)}
}

function command(body:Obj):SupplyCommand {
  const {action,productVersion} = body
  fields(body,['requestId','action','id','productId','formKey','productVersion','version'].concat(
    action === 'save' ? ['draft'] : action === 'publish' ? ['confirmed'] : []))
  if (!isoExpiry(productVersion)) fail('FORMAT')
  const create = body.id === null && body.version === 0 && action === 'save'
  const target = {requestId:key(body.requestId),productId:positive(body.productId),formKey:form(body.formKey),
    productVersion,id:create ? null : positive(body.id),version:create ? 0 : positive(body.version)}
  if (action === 'save') {
    if (!supplyDraft(body.draft)) fail('FORMAT','/draft','请核对凭证、适用范围、公开渠道和有效期。')
    return {...target,action,draft:body.draft}
  }
  if (action === 'publish' && body.confirmed === true) return {...target,action,confirmed:true}
  if (action === 'withdraw') return {...target,action}
  fail('FORMAT')
}

async function context(req:PayloadRequest,siteId:string) {
  const site = await documentById(req,'site',siteId,'zh',false)
  const owner = await channelOwner(await database(req),siteId)
  if (!owner || String(owner.id) !== siteId) fail('NOT_FOUND')
  return {owner,enabled:!!owner.active && moduleEnabled(site,'products')}
}

async function products(req:PayloadRequest,siteId:string,productId?:number) {
  const {docs} = await req.payload.find({...scoped(req),collection:'products',context:{...deliveryProjection},draft:false,limit:0,pagination:false,
    sort:'id',where:{site:{equals:+siteId},...(productId && {id:{equals:productId}})},
    select:{site:true,name:true,forms:true,updatedAt:true,_status:true}})
  return docs.filter(p => p.site === +siteId && (!productId || p.id === productId) &&
    readable(req,siteId,p.id) && isoExpiry(p.updatedAt))
}

export async function readSupply(req:PayloadRequest,siteId:string):Promise<Obj> {
  if (!siteIds(req.user).includes(+siteId)) fail('NOT_FOUND')
  if (!libraryPermissions(req.user,+siteId).supply) fail('DENIED')
  const {owner,enabled} = await context(req,siteId)
  const docs = await products(req,siteId)
  const histories = await supplyHistory(await database(req),owner,docs.map(p => p.id))
  const library:SupplyLibrary = {siteId,entries:[]}
  const byId = new Map(docs.map(p => [p.id,p]))
  function include(product:typeof docs[number],target:Pick<SupplyEntry,'formKey'|'formName'|'producedAt'> & {productionRef:string},
    current:boolean) {
    const k = supplyKey(product.id,target.formKey)
    const history = histories.get(k) ?? []
    histories.delete(k)
    const active = current && product._status === 'published' && enabled
    if (!history.length && !active) return
    const {productionRef,...display} = target
    library.entries.push({ productId:product.id,productVersion:product.updatedAt,name:product.name || '#' + product.id,
      ...display,hasProduction:!!productionRef.trim(),active,history,canEdit:active && can(req.user,'edit',siteId,'supply',product.id),
      canPublish:active && can(req.user,'publish',siteId,'supply',product.id),
      canWithdraw:can(req.user,'withdraw',siteId,'supply',product.id) })
  }
  for (const product of docs) {
    for (const target of supplyForms(product.forms)) include(product,target,true)
  }
  // Keep removed forms available for audit and withdrawal. They cannot be
  // selected as the basis for a new approval.
  for (const k of histories.keys()) {
    const [productId,formKey] = k.split('/')
    const product = byId.get(+productId)
    if (product) include(product,{formKey,formName:formKey,productionRef:'',producedAt:''},false)
  }
  return library
}

async function change(req:PayloadRequest,owner:ChannelOwner,enabled:boolean,input:SupplyCommand,actorId:number) {
  const {action,productId,formKey,version,productVersion} = input
  const db = await database(req)
  const [product] = await products(req,String(owner.id),productId)
  if (!product) fail('NOT_FOUND')
  const history = (await supplyHistory(db,owner,[productId],formKey)).get(supplyKey(productId,formKey)) ?? []
  const head = history[0]
  if ((head?.version ?? 0) !== version || (head?.id ?? null) !== input.id)
    fail('STALE','/version','供应记录已更新，请重新核对。')
  const at = new Date().toISOString()
  if (action === 'withdraw') {
    const live = history.find(event => event.action !== 'save')
    if (live?.action !== 'publish') fail('STALE')
    return appendSupply(db,owner,{productId,formKey,productVersion:live.productVersion},version,
      {action,actorId,at,evidence:live.evidence})
  }
  const forms = supplyForms(product.forms)
  if (!enabled || product._status !== 'published' || !forms.some(item => item.formKey === formKey) ||
      product.updatedAt !== productVersion)
    fail('STALE','/productVersion','产品、交付形态或公开条件已改变，请重新读取。')
  if (action === 'publish' && (head?.action !== 'save' || head.productVersion !== productVersion))
    fail('STALE','/version','请先登记当前产品版本的独立依据。')
  const evidence = action === 'save' ? input.draft : head.evidence
  // A production record from another form is not an independent source either.
  for (const target of forms) {
    const issue = supplyIssue(evidence,target.productionRef,Date.parse(at))
    if (issue) fail(action === 'publish' ? 'PUBLISH_BLOCKED' : 'INVALID_PLAN','/draft',issue)
  }
  if (await quoteSource(db,owner.id,evidence.sourceRef)) {
    fail(action === 'publish' ? 'PUBLISH_BLOCKED' : 'INVALID_PLAN','/draft/sourceRef','请提供独立于报价的核准凭证。')
  }
  return appendSupply(db,owner,input,version,{action,actorId,at,evidence})
}

export async function writeSupply(req:PayloadRequest,siteId:string,body:Obj):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const input = command(body)
  const {requestId,action,productId} = input
  requireAction(req,siteId,productId,action)
  const {owner,enabled} = await context(req,siteId)
  const operation = 'sites/' + siteId + '/supply', actorId = positive(req.user.id)
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,{...input,owner:owner.owner})})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'pending') return {status:202,body:{state:'pending',requestId}}
  if (claim.state === 'ready') return {status:200,body:replaySupply(req,siteId,record(claim.result))}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const receipt = await change(req,owner,enabled,input,actorId)
  await appendEvent(req,{actorId,requestId,siteId,objectKind:'supply',objectId:productId,
    action:'supply-' + action,fromRev:input.version || null,toRev:receipt.version,outcome:'success',
    details:JSON.stringify({formKey:input.formKey,evidenceId:receipt.id})})
  await completeRequest(req,{actorId,requestId,siteId,result:{kind:'supply',action,receipt}})
  requireAction(req,siteId,productId,action)
  return {status:receipt.version === 1 ? 201 : 200,body:receipt}
}
