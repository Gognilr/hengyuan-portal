import { isDeepStrictEqual } from 'node:util'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { documentProducts, registeredPdf } from '../trust/document-read'
import { approvedDocumentFile, targetLabels, validTargets } from '../trust/document-policy'
import { fail, fields, id, key, positive, record, signature, type Obj, type Reply } from './command-utils'
import type { DocumentCommand, DocumentDraft, DocumentReceipt } from './document-contract'
import { documentContext, documentLibrary, documentRows, invalidDocument, parseDocument, publicationIssues } from './document-records'
import { validPhotoText } from './editorial-image'
import { appendEvent, beginRequest, completeRequest, database, firstRow } from './store'

const actions = { save:'edit', approve:'publish', withdraw:'withdraw', restore:'restore' } as const
type Operation = DocumentCommand['action']
type DB = Awaited<ReturnType<typeof database>>
type Version = Awaited<ReturnType<typeof documentRows>>[number]
const stale = ():never => fail('STALE','/documents','该版资料已变化，请重新读取后核对。')

export async function readDocuments(req:PayloadRequest, siteId:string):Promise<Obj> {
  return { ...await documentLibrary(req,siteId) }
}

function requireAction(req:PayloadRequest, site:string, action:Operation, target?:number) {
  if (!Object.hasOwn(actions,action) || !can(req.user,actions[action],site,'documents',target)) fail('DENIED')
}

export function replayDocument(req:PayloadRequest, siteId:unknown, stored:Obj):Obj {
  const receipt = record(stored.receipt)
  const site = id(receipt.siteId), target = positive(receipt.id)
  if (site !== siteId || stored.kind !== 'document') fail('NOT_FOUND')
  requireAction(req,site,stored.action as Operation,stored.created === true ? undefined : target)
  return {siteId:site,id:target,revision:positive(receipt.revision)}
}

async function one(req:PayloadRequest, siteId:string, target:number, revision:number) {
  const rows = await documentRows(req,siteId,target)
  if (rows.length !== 1 || rows[0].row.id !== target) fail('NOT_FOUND')
  if ((rows[0].row.revision ?? 0) !== revision) return stale()
  return rows[0]
}

async function saveDraft(db:DB, siteId:number, before:Version | undefined, previousId:number | null,
  draft:DocumentDraft, digest:string | null) {
  // Reserve a fresh ID before projecting a new edition. Published IDs are never
  // reused, even when restoring a withdrawn edition or importing a legacy row.
  const revision = before ? positive(before.row.revision) : 0
  const inserted = before ? null : await firstRow<{id:number}>(db,sql`INSERT INTO documents
    (site_id,category,doc_code,publication_state,revision,previous_id)
    SELECT id,${draft.category},${draft.docCode},'pending',0,${previousId} FROM sites
    WHERE id=${siteId} RETURNING id`)
  const target = before?.row.id ?? inserted?.id
  if (!target) fail('RETRY_LATER')
  const saved = await firstRow<DocumentReceipt>(db,sql`UPDATE documents SET
    category=${draft.category},doc_code=${draft.docCode},version=${draft.version},language_tag=${draft.languageTag},
    source_ref=${draft.sourceRef},license=${draft.license},issued_at=${draft.issuedAt},expires_at=${draft.expiresAt},
    access_mode=${draft.accessMode},applicability=${JSON.stringify(draft.applicability)},
    file_id=${draft.fileId},file_digest=${digest},revision=revision+1,updated_at=${new Date().toISOString()}
    WHERE site_id=${siteId} AND id=${target} AND revision=${revision} AND publication_state='pending'
      AND withdrawn_at IS NULL AND published_at IS NULL RETURNING id,revision`)
  if (!saved || saved.revision !== revision + 1) return stale()
  for (const locale of ['zh','en'] as const) {
    const title = locale === 'zh' ? draft.title : draft.titleEn
    const summary = locale === 'zh' ? draft.summary : draft.summaryEn
    // Clear the unselected language as well. Never reuse localized text from
    // an earlier submission after switching a draft from bilingual to single.
    await db.run(sql`INSERT INTO documents_locales (_parent_id,_locale,title,summary)
      VALUES (${target},${locale},${title},${summary})
      ON CONFLICT(_locale,_parent_id) DO UPDATE SET title=excluded.title,summary=excluded.summary`)
  }
  return {siteId:String(siteId),id:target,revision:saved.revision}
}

async function originalDigest(req:PayloadRequest, siteId:number, draft:DocumentDraft) {
  if (!draft.fileId) return null
  const file = await registeredPdf(req,siteId,draft.fileId)
  if (!file) return invalidDocument('本站未登记此 PDF，或文件已损坏。请重新选择原件。','/fileId')
  return file.digest
}

async function checkScope(req:PayloadRequest, siteId:number, draft:DocumentDraft, publishing:boolean) {
  const products = await documentProducts(req.payload,siteId,'zh',req.transactionID)
  if (draft.applicability.length && !targetLabels(draft.category,draft.applicability,products))
    invalidDocument('请核对适用对象，不能借用其他站点或形态的原件。','/applicability')
  if (publishing && draft.languageTag !== 'zh' && draft.applicability.length &&
      !targetLabels(draft.category,draft.applicability,await documentProducts(req.payload,siteId,'en',req.transactionID))) {
    fail('PUBLISH_BLOCKED','/applicability','关联产品或形态尚无可用英文版。')
  }
  return products
}

// Distinct editions, languages and non-overlapping forms can coexist. A new
// upload never silently supersedes an active grant for the same edition.
async function assertIndependent(db:DB, site:number, draft:DocumentDraft) {
  if (draft.accessMode === 'internal') return
  const overlap = await firstRow(db,sql`SELECT id FROM documents d WHERE site_id=${site} AND
    doc_code=${draft.docCode} AND version=${draft.version} AND category=${draft.category}
    AND publication_state='approved' AND access_mode IN ('description','download') AND withdrawn_at IS NULL
    AND (expires_at IS NULL OR expires_at>${new Date().toISOString()})
    AND (language_tag='zh-en' OR ${draft.languageTag}='zh-en' OR language_tag=${draft.languageTag})
    AND (json_array_length(d.applicability)=0 OR ${draft.applicability.length}=0 OR EXISTS (
      SELECT 1 FROM json_each(d.applicability) a JOIN json_each(${JSON.stringify(draft.applicability)}) b
        ON json_extract(a.value,'$.productId')=json_extract(b.value,'$.productId')
       AND json_extract(a.value,'$.formKey') IS json_extract(b.value,'$.formKey')
    )) LIMIT 1`)
  if (overlap) fail('PUBLISH_BLOCKED','/version','同编号、版次、语种和适用对象已有生效记录，请选用新版次或先撤回原版。')
}

async function release(req:PayloadRequest, siteId:string, before:Version, body:Obj, context:Awaited<ReturnType<typeof documentContext>>) {
  const {row} = before
  if (row.publicationState !== 'pending' || row.withdrawnAt || row.publishedAt) return stale()
  if (body.confirmed !== true || body.digest !== (row.fileDigest ?? null)) return stale()
  if (!validTargets(row.applicability)) fail('PUBLISH_BLOCKED','/applicability','请重新登记适用对象。')
  const draft = parseDocument(before.draft)
  const products = await checkScope(req,+siteId,draft,true)
  const digest = await originalDigest(req,+siteId,draft)
  if (digest !== (row.fileDigest ?? null)) return stale()
  const errors = publicationIssues(draft,digest,context,products)
  if (errors.length) fail('PUBLISH_BLOCKED','/documents',errors.join(' '))
  const db = await database(req)
  await assertIndependent(db,+siteId,draft)
  const now = new Date().toISOString()
  const downloadable = draft.accessMode === 'download'
  const saved = await firstRow<{revision:number}>(db,sql`UPDATE documents SET
    publication_state='approved',published_at=${now},updated_at=${now},revision=revision+1,
    original_approval_revision=${downloadable ? draft.version : null},
    original_approval_issued_at=${downloadable ? draft.issuedAt : null},
    original_approval_media_id=${downloadable ? draft.fileId : null},
    original_approval_sha256=${downloadable ? digest : null}
    WHERE site_id=${+siteId} AND id=${row.id} AND publication_state='pending' AND revision=${row.revision}
      AND withdrawn_at IS NULL AND (expires_at IS NULL OR expires_at>${now})
      AND file_digest IS ${digest} AND file_id IS ${draft.fileId} RETURNING revision`)
  if (saved?.revision !== positive(row.revision)+1) return stale()
  return { siteId,id:row.id,revision:saved.revision }
}

async function withdraw(req:PayloadRequest, siteId:string, before:Version, reason:unknown) {
  if (!validPhotoText(reason)) invalidDocument('请说明撤回原因。','/reason')
  const {row} = before
  if (row.publicationState !== 'approved') return stale()
  // This is a restrictive operation. It must still work after module shutdown,
  // expiry, product removal or loss of the bytes. Never mutate shared media.
  const now = new Date().toISOString()
  const saved = await firstRow<{revision:number}>(await database(req),sql`UPDATE documents SET
    publication_state='withdrawn',withdrawn_at=${now},original_approval_sha256=NULL,updated_at=${now},revision=revision+1
    WHERE site_id=${+siteId} AND id=${row.id} AND revision=${row.revision} AND publication_state='approved'
      AND withdrawn_at IS NULL RETURNING revision`)
  if (saved?.revision !== positive(row.revision)+1) return stale()
  return {siteId,id:row.id,revision:saved.revision}
}

export async function writeDocument(req:PayloadRequest, siteId:string, body:Obj):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const {action,revision} = body
  if (action !== 'save' && action !== 'approve' && action !== 'restore' && action !== 'withdraw') fail('FORMAT')
  fields(body,['action','id','revision','requestId',...(action === 'save' ? ['draft','previousId'] :
    action === 'approve' ? ['confirmed','digest'] : action === 'withdraw' ? ['reason'] : [])])
  const target = action === 'save' && body.id === null ? undefined : positive(body.id)
  const previousId = action === 'save' && body.previousId !== null ? positive(body.previousId) : null
  if (typeof revision !== 'number' || revision < 0 || !Number.isSafeInteger(revision)) fail('FORMAT')
  const created = !target || action === 'restore'
  requireAction(req,siteId,action,created ? undefined : target)
  const context = await documentContext(req,siteId)
  const actorId = req.user.id, requestId = key(body.requestId), operation = 'sites/'+siteId+'/documents'
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,body)})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'pending') return {status:202,body:{requestId,state:'pending'}}
  if (claim.state === 'ready') return {status:200,body:replayDocument(req,siteId,record(claim.result))}
  const source = target ?? previousId
  const before = source ? await one(req,siteId,source,revision) : undefined
  const db = await database(req)
  let receipt:DocumentReceipt
  let expected:DocumentDraft
  if (action === 'save') {
    const parent = before?.row.previousId
    const visibleParent = parent && can(req.user,'read',siteId,'documents',parent) ? parent : null
    if (target && (before?.row.publicationState !== 'pending' || previousId !== visibleParent)) return stale()
    if (!target && (before?.row.publicationState === 'pending' || (!before && revision !== 0))) return stale()
    expected = parseDocument(body.draft)
    if (!can(req.user,'edit',siteId,'documents') && expected.fileId && expected.fileId !== before?.draft.fileId)
      fail('DENIED','/fileId','本次授权不能调取其他原件。')
    await checkScope(req,+siteId,expected,false)
    const digest = await originalDigest(req,+siteId,expected)
    receipt = await saveDraft(db,+siteId,target ? before : undefined,previousId,expected,digest)
  } else {
    if (!before) fail('NOT_FOUND')
    expected = before.draft
    if (action === 'approve') receipt = await release(req,siteId,before,body,context)
    else if (action === 'withdraw') receipt = await withdraw(req,siteId,before,body.reason)
    else {
      if (before.row.publicationState !== 'approved' && before.row.publicationState !== 'withdrawn') return stale()
      expected = { ...expected,accessMode:'internal',fileId:null,sourceRef:'',license:'',issuedAt:null,expiresAt:null }
      receipt = await saveDraft(db,+siteId,undefined,before.row.id,expected,null)
    }
  }
  const after = await one(req,siteId,receipt.id,receipt.revision)
  const state = action === 'approve' ? 'approved' : action === 'withdraw' ? 'withdrawn' : 'pending'
  if (after.row.publicationState !== state || !isDeepStrictEqual(after.draft,expected) ||
      (approvedDocumentFile(after.row) !== (state === 'approved' && expected.accessMode === 'download')))
    fail('RETRY_LATER')
  await appendEvent(req,{actorId,siteId,requestId,objectKind:'document',objectId:receipt.id,action:'document-'+action,
    fromRev:created ? null : revision,toRev:receipt.revision,outcome:'success',
    details:JSON.stringify({source:created ? source : null,version:expected.version,languageTag:expected.languageTag,
      ...(action === 'approve' && expected.accessMode === 'download' && {issuedSlug:context.slug}),
      ...(action === 'withdraw' && {reason:body.reason})})})
  await completeRequest(req,{actorId,siteId,requestId,result:{kind:'document',action,created,receipt}})
  requireAction(req,siteId,action,created ? undefined : target)
  return {status:200,body:receipt}
}
