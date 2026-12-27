import type { PayloadRequest } from 'payload'
import { documentById, fail, id, key, positive, record, signature, type Obj, type Reply } from './command-utils'
import { readProject, replayProject, writeProject } from './project-handover'
import { projectTransfer, type ProjectKind } from './project-store'
import { readProof, replayProof, writeProof } from './proof-command'
import { grantStamp } from './publication-access'
import { readRedesign, replayRedesign, writeRedesign } from './redesign-command'
import { appendEvent, beginRequest, completeRequest } from './store'

export function isProjectKind(kind:unknown):kind is ProjectKind {
  return kind === 'project' || kind === 'proof' || kind === 'redesign'
}

function actionOf(value:unknown) {
  if (typeof value !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(value)) fail('FORMAT')
  return value
}

// Receipts never include a draft, comment, review token or handover details.
// Both recovery by request ID and same-input retries re-enter the live scope.
export async function replayProjectCommand(req:PayloadRequest,operation:string,site:unknown,input:unknown) {
  const stored = record(input)
  const siteId = id(site)
  const {kind,recordId,message} = stored
  const action = actionOf(stored.action)
  if (!isProjectKind(kind) || operation !== 'sites/'+siteId+'/'+kind+'/write' || stored.siteId !== siteId ||
      typeof recordId !== 'string' || typeof message !== 'string') fail('NOT_FOUND')
  await documentById(req,'site',siteId)
  if (stored.grant !== grantStamp(req.user,siteId) || stored.transfer !== await projectTransfer(req,siteId)) fail('NOT_FOUND')
  if (kind === 'proof') await replayProof(req,siteId,recordId,action)
  else if (kind === 'redesign') await replayRedesign(req,siteId,recordId,action)
  else replayProject(req,siteId,recordId,action)
  return {siteId,recordId,version:positive(stored.version),eventId:id(stored.eventId),message}
}

type WriteResult = {recordId:string; version:number; message:string; details?:Obj}

export async function projectCommand(req:PayloadRequest,siteId:string,kind:ProjectKind,method:string,input:unknown):Promise<Reply> {
  const raw = record(input)
  await documentById(req,'site',siteId)
  if (method === 'read') {
    const read = kind === 'project' ? readProject : kind === 'proof' ? readProof : readRedesign
    return {status:200,body:await read(req,siteId,raw)}
  }
  if (method !== 'write') fail('NOT_FOUND')
  const {requestId:clientKey,...body} = raw
  const requestId = key(clientKey)
  const actorId = req.user!.id
  const operation = 'sites/'+siteId+'/'+kind+'/write'
  const action = actionOf(body.action)
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,body)})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'ready') return {status:200,body:await replayProjectCommand(req,operation,siteId,claim.result)}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const transfer = await projectTransfer(req,siteId)
  const write = kind === 'project' ? writeProject : kind === 'proof' ? writeProof : writeRedesign
  const result:WriteResult = await write(req,siteId,body,requestId)
  const {recordId,version,message} = result
  const eventId = await appendEvent(req,{actorId,siteId,requestId,objectKind:kind,objectId:recordId,
    action:kind+'-'+action,fromRev:version-1 || null,toRev:positive(version),outcome:'success',
    ...(result.details && {details:JSON.stringify(result.details)})})
  const receipt = {siteId,recordId,version,message,eventId}
  await completeRequest(req,{actorId,requestId,siteId,result:{...receipt,kind,action,transfer,grant:grantStamp(req.user,siteId)}})
  return {status:200,body:receipt}
}
