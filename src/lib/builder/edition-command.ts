import type { PayloadRequest } from 'payload'
import { hasPlatform } from '../../access/policy'
import { fail, id, key, positive, record, signature, type Reply } from './command-utils'
import { readCatalog, writeCatalog } from './edition-catalog'
import type { EditionAction, EditionReceipt } from './edition-contract'
import { EditionAttemptError, operateRow } from './edition-execution'
import { controlJob, createJob, fleet, loadJob, mayRestore, readJob, readJobs } from './edition-jobs'
import { editionLimits, editionPages, editionPolicy, searchEditions } from './edition-sites'
import { appendEvent, beginRequest, completeRequest } from './store'

export { EditionAttemptError }
const catalog = ['register','publish','deprecate']
const jobs = ['create','pause','resume','expand','claim']
const rowActions:EditionAction[] = ['check','skip','pilot','apply','retry','restore']
const onRow = (action:string):action is EditionAction => rowActions.some(value => value === action)
const readActions = ['catalog','search','choices','jobs','job']
export const editionRead = (action:string) => readActions.includes(action)
export const editionDraft = (action:string) => ['pilot','apply','retry','restore'].includes(action)

// Request receipts contain no raw proposal, grant or draft. Both /requests
// and same-key retries re-enter the current site and operation boundaries.
export async function replayEdition(req:PayloadRequest,operation:string,siteId:unknown,input:unknown):Promise<EditionReceipt> {
  const stored = record(input)
  const action = stored.action
  if (stored.kind !== 'edition' || typeof action !== 'string' || operation !== 'editions/'+action) fail('NOT_FOUND')
  const receipt = record(stored.receipt)
  if (siteId !== (receipt.siteId ?? 'platform') || typeof receipt.message !== 'string') fail('NOT_FOUND')
  const base = {message:receipt.message,version:positive(receipt.version)}
  if (catalog.includes(action)) {
    if (siteId !== 'platform' || !hasPlatform(req.user,'editions')) fail('DENIED')
    return {...base,editionId:id(receipt.editionId)}
  }
  if (action === 'policy' || action === 'pin') {
    const target = id(siteId)
    if (stored.changedQuota) fleet(req)
    await editionLimits(req,target)
    if (action === 'pin') {
      const pageId = id(stored.pageId)
      const {pages} = await editionPages(req,{siteId:target})
      if (!pages.some(p => p.pageId === pageId)) fail('DENIED')
    }
    return {...base,siteId:target}
  }
  const jobId = id(receipt.jobId)
  if (onRow(action)) {
    const target = id(siteId)
    const data = await loadJob(req,jobId,target)
    if (action === 'restore' && !mayRestore(req,data.items[0])) fail('DENIED')
    return {...base,jobId,siteId:target}
  }
  if (!jobs.includes(action) || siteId !== 'platform' || !(await loadJob(req,jobId)).full) fail('DENIED')
  return {...base,jobId}
}

export async function editionCommand(req:PayloadRequest,action:string,input:unknown,
  failure?:EditionAttemptError):Promise<Reply> {
  const body = record(input)
  switch (action) {
    case 'catalog': return {status:200,body:await readCatalog(req,body)}
    case 'search': return {status:200,body:await searchEditions(req,body)}
    case 'choices': return {status:200,body:await editionPages(req,body)}
    case 'jobs': return {status:200,body:await readJobs(req,body)}
    case 'job': return {status:200,body:await readJob(req,body)}
  }
  if (!catalog.includes(action) && !jobs.includes(action) && !onRow(action) && action !== 'policy' && action !== 'pin') {
    fail('NOT_FOUND')
  }
  const requestId = key(body.requestId)
  const actorId = req.user!.id
  const operation = 'editions/'+action
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,body)})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'ready') return {status:200,body:await replayEdition(req,operation,body.siteId ?? 'platform',claim.result)}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  let result:EditionReceipt & {changedQuota?:true}
  if (onRow(action)) result = await operateRow(req,action,body,requestId,failure)
  else if (action === 'policy' || action === 'pin') result = await editionPolicy(req,action,body)
  else if (catalog.includes(action)) result = await writeCatalog(req,action,body)
  else if (action === 'create') result = await createJob(req,body)
  else result = await controlJob(req,action,body)

  const {changedQuota,...receipt} = result
  const siteId = receipt.siteId ?? 'platform'
  if (!onRow(action)) {
    const objectId = receipt.editionId ?? receipt.jobId ?? (action === 'pin' ? id(body.pageId) : siteId)
    await appendEvent(req,{actorId,requestId,siteId,objectKind:receipt.editionId ? 'edition' :
      receipt.jobId ? 'edition-job' : action === 'pin' ? 'edition-page-lock' : 'edition-policy',
      objectId,action:'edition-'+action,fromRev:receipt.version-1 || null,toRev:receipt.version,outcome:'success',
      ...(receipt.siteId && {details:JSON.stringify({locked:body.locked,...(changedQuota && {quota:body.quota})})})})
  }
  await completeRequest(req,{actorId,requestId,siteId,result:{
    kind:'edition',action,receipt,...(action === 'pin' && {pageId:body.pageId}),...(changedQuota && {changedQuota}),
  }})
  return {status:200,body:receipt}
}
