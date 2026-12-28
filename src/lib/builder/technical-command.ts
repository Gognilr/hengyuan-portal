import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { withStudioAction } from '../../access/tenantAccess'
import { libraryPermissions } from '../site/context'
import { carbonReference } from '../site/materials/carbon-reference'
import { technicalProjection } from '../site/materials/technical-access'
import { technicalDraft, technicalIssue } from '../site/materials/technical-validation'
import type { TechnicalDraft } from '../site/materials/technical-contract'
import { fail, fields, id, key, language, positive, record, scoped, signature, type Obj, type Reply } from './command-utils'
import { productTitle, readProduct, versionNumber } from './delivery-records'
import { appendEvent, beginRequest, completeRequest, getRevision } from './store'
import type { TechnicalLibrary, TechnicalProduct } from './technical-contract'
import { checkTechnicalImages, technicalData, withTechnicalEdit } from './technical-guard'
import { sameProduct, sampleOriginals, technicalImpacts, technicalScope, technicalSnapshot, translationChanges,
  type TechnicalScope } from './technical-records'

const rights = {save:'edit',publish:'publish',restore:'restore',read:'read'} as const
function allowed(req:PayloadRequest,site:string,product:number,act:keyof typeof rights) {
  return ['products','technical'].every(kind=>can(req.user,'read',site,kind,product) &&
    can(req.user,rights[act],site,kind,product))
}
function authorize(req:PayloadRequest,site:string,product:number,action:unknown) {
  if (action!=='save' && action!=='publish' && action!=='restore') fail('FORMAT')
  if (!allowed(req,site,product,action)) fail('DENIED')
  return action
}

export function replayTechnical(req:PayloadRequest,siteId:unknown,stored:Obj) {
  const receipt = record(stored.receipt)
  if (stored.kind!=='technical' || id(receipt.siteId)!==siteId) fail('NOT_FOUND')
  authorize(req,String(siteId),positive(receipt.id),receipt.action)
  return receipt
}

async function history(req:PayloadRequest,site:string,product:number) {
  if (!allowed(req,site,product,'restore')) return []
  const result = await req.payload.findVersions({...scoped(req,'all'),context:{...technicalProjection},
    collection:'products',where:{parent:{equals:product}},limit:20,sort:'-id'})
  return result.docs.flatMap(row=>{
    if (row.latest || String(row.parent)!==String(product) || row.version?.site!==+site ||
      row.version.entryKind==='service') return []
    const draft = technicalData(record(row.version))
    return [{id:positive(Number(row.id)),label:[row.version._status==='published' ? '发布版' : '草稿',
      row.createdAt.slice(0,16).replace('T',' ')+' UTC',draft.sheets.length+' 张技术表'].join(' · ')}]
  })
}

async function editor(req:PayloadRequest,scope:TechnicalScope,product:number):Promise<TechnicalProduct> {
  const site = String(scope.owner.id)
  const {current,live,options,version,revision,documents,recommendations} = await technicalSnapshot(req,scope,product)
  const draft = technicalData(current)
  const published = live._status==='published' ? technicalData(live) : null
  const fullReview = !published || !sameProduct(live,current)
  const canEdit = allowed(req,site,product,'save')
  const referenceDraft = scope.pack==='carbon' && canEdit && !draft.sheets.length && !draft.methods.length &&
    options.applications.some(a=>a.label.zh==='接头用') && options.applications.some(a=>a.label.zh==='电极用') ?
    carbonReference(options.applications,scope.english,await sampleOriginals(req,site)) : undefined
  return {id:product,name:productTitle(current),slug:String(current.slug ?? ''),version,revision,...options,
    draft,live:published,referenceDraft,fullReview,published:!!published,pending:current._status==='draft',canEdit,
    canPublish:!fullReview && current._status==='draft' && allowed(req,site,product,'publish'),
    versions:await history(req,site,product),documents,recommendations,
    impacts:technicalImpacts(published,draft,scope.english,recommendations,documents)}
}

export async function readTechnical(req:PayloadRequest,siteId:string):Promise<TechnicalLibrary> {
  if (!libraryPermissions(req.user,+siteId).technical) fail('DENIED')
  const scope = await technicalScope(req,siteId)
  const products:TechnicalProduct[] = []
  const found = await req.payload.find({...scoped(req,'all'),collection:'products',draft:true,
    select:{site:true,entryKind:true},where:{site:{equals:+siteId}},pagination:false,limit:0,sort:'id'})
  for (const row of found.docs) {
    if (row.site!==+siteId || row.entryKind==='service' || !allowed(req,siteId,row.id,'read')) continue
    products.push(await editor(req,scope,row.id))
  }
  return {kind:'technical',siteId,siteRevision:await getRevision(req,'site',siteId),products}
}

async function historicalDraft(req:PayloadRequest,site:string,product:number,version:unknown) {
  const source = await req.payload.findVersionByID({...scoped(req,'all'),context:{...technicalProjection},
    collection:'products',id:String(positive(version)),disableErrors:true})
  if (!source || source.latest || source.version?.site!==+site || String(source.parent)!==String(product) ||
      source.version.entryKind==='service') fail('NOT_FOUND')
  return technicalData(record(source.version))
}

type Snapshot = Awaited<ReturnType<typeof technicalSnapshot>>
function checkReferences(draft:TechnicalDraft,base:Snapshot,previous:TechnicalDraft,restore:boolean) {
  for (const ref of draft.references) {
    const old = previous.references.find(r=>r.sheetId===ref.sheetId && r.kind===ref.kind && r.targetId===ref.targetId)
    if (isDeepStrictEqual(old,ref)) continue
    const targets = ref.kind==='document' ? base.documents : base.recommendations
    if (!targets.some(row=>row.id===ref.targetId && row.available)) {
      fail('INVALID_PLAN','/references','引用已变更或不可用，请重新核对本站页面或核准原件。')
    }
    const table = draft.sheets.find(s=>s.id===ref.sheetId)
    if (!restore && ref.version!==table?.version && ref.version!==old?.version) {
      fail('INVALID_PLAN','/references','请使用所选技术表的实际版本。')
    }
  }
}

async function update(req:PayloadRequest,scope:TechnicalScope,product:number,body:Obj) {
  const site = String(scope.owner.id)
  const action = authorize(req,site,product,body.action)
  const base = await technicalSnapshot(req,scope,product)
  const {current,live,options,version:before} = base
  if (base.revision!==body.revision) fail('STALE','/revision','产品、引用位置或授权已变化，请重开后核对。')
  const publish = action==='publish'
  if (publish && (body.confirmed!==true || current._status!=='draft' || live._status!=='published' || !sameProduct(live,current))) {
    fail('PUBLISH_BLOCKED','/product','首次发布或另有档案改动，请在产品档案核对整版。')
  }
  const old = technicalData(current)
  const prior = live._status==='published' ? technicalData(live) : undefined
  const draft = publish ? old : action==='restore' ? await historicalDraft(req,site,product,body.versionId) : body.draft
  if (!technicalDraft(draft)) fail('INVALID_PLAN','/technicalData','技术表字段或大小不符合要求。')
  const issue = technicalIssue(draft,options,publish,prior)
  if (issue) fail(publish ? 'PUBLISH_BLOCKED' : 'INVALID_PLAN','/technicalData',issue)
  if (!scope.english && !publish && translationChanges(old,draft)) fail('DENIED','/language','未开启英文维护，需保留原有译文。')
  checkReferences(draft,base,publish ? prior ?? old : old,action==='restore')
  await checkTechnicalImages(req,site,draft)
  const apply = () => withTechnicalEdit(req,product,async()=>{
    const {locale,fallbackLocale,context} = req
    try {
      const options = scoped(req)
      await req.payload.update({...options,locale:language(options.locale),collection:'products',id:product,overrideLock:false,draft:!publish,
        data:publish ? {_status:'published'} : {_status:'draft',technicalData:JSON.parse(JSON.stringify(draft))}})
    } finally { Object.assign(req,{locale,fallbackLocale,context}) }
  })
  if (action==='save') await apply()
  else await withStudioAction(req,action,apply)
  // Compare the whole product including both languages and the separately
  // authorized delivery fields. Any divergence aborts the builder transaction.
  const after = await readProduct(req,site,product,true)
  const active = await readProduct(req,site,product,false)
  const version = await versionNumber(req,scope.owner.id,product)
  const matches = (p:Obj) => sameProduct(p,current) && isDeepStrictEqual(technicalData(p),draft)
  if (version<=before || after._status!==(publish ? 'published':'draft') || !matches(after) ||
      (publish ? active._status!=='published' || !matches(active) :
        live._status==='published' ? !isDeepStrictEqual(live,active) : active._status==='published')) {
    fail('STALE','/technicalData','保存结果或其他档案字段与原版本不符，已取消操作。')
  }
  return {version,before}
}

export async function writeTechnical(req:PayloadRequest,siteId:string,body:Obj):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const product = positive(body.id)
  const action = authorize(req,siteId,product,body.action)
  fields(body,['requestId','siteRevision','id','revision','action',action==='save' ? 'draft' : action==='restore' ? 'versionId' : 'confirmed'])
  if (action==='save' && !technicalDraft(body.draft)) fail('INVALID_PLAN','/technicalData','请核对原文、单位与表格结构。')
  const actorId = req.user.id, requestId = key(body.requestId)
  const scope = await technicalScope(req,siteId)
  const operation = 'sites/'+siteId+'/technical'
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,{...body,owner:scope.owner.owner})})
  if (claim.state==='conflict') fail('KEY_REUSED')
  if (claim.state==='pending') return {status:202,body:{requestId,state:'pending'}}
  if (claim.state==='ready') return {status:200,body:replayTechnical(req,siteId,record(claim.result))}
  if (claim.state!=='claimed') fail('RETRY_LATER')
  if (positive(body.siteRevision)!==await getRevision(req,'site',siteId)) fail('STALE','/siteRevision','站点已更新，请重新读取。')
  const {version,before} = await update(req,scope,product,body)
  const receipt = {siteId,id:product,action,version}
  await appendEvent(req,{actorId,requestId,siteId,objectKind:'product',objectId:product,action:'technical-'+action,
    fromRev:before || null,toRev:version,outcome:'success',
    ...(action==='restore' && {details:JSON.stringify({versionId:positive(body.versionId)})})})
  await completeRequest(req,{actorId,requestId,siteId,result:{kind:'technical',receipt}})
  authorize(req,siteId,product,action)
  return {status:200,body:receipt}
}
