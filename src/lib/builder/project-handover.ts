import type { PayloadRequest } from 'payload'
import { fail, fields, id, signature, type Obj } from './command-utils'
import { mayTransfer, projectAccess, projectPeople } from './project-access'
import type { ProjectItem, ProjectProfile, ProjectView } from './project-contract'
import { projectTransfer, putRecord, readRecord } from './project-store'
import { initialTasks, projectEnvironment, projectItems, projectProfile, projectReferences, taskList } from './project-tasks'
import { grantStamp, responsible } from './publication-access'
import { releaseDigest } from './release-candidate'

const recordId = 'delivery'
type Handover = {
  fromId:string; toId:string; offeredAt:string; fromGrant:string; toGrant:string
  scope:string; references:string[]; acceptedAt?:string
}
type Sheet = {
  ownerId:string; profile:ProjectProfile; tasks:ProjectItem[]; offer?:Handover; last?:Handover
}
const stale = ():never => fail('STALE','/basis','交接范围、责任人或站点已变化，请重新核对。')

export function replayProject(req:PayloadRequest,siteId:string,target:string,action:string) {
  if (target !== recordId || !['save','claim','offer','accept','cancel'].includes(action)) fail('NOT_FOUND')
  if (!projectAccess(req.user,siteId) ||
      (action === 'offer' || action === 'claim') && !mayTransfer(req.user,siteId)) fail('DENIED')
}

async function sheet(req:PayloadRequest,siteId:string) {
  if (!projectAccess(req.user,siteId)) fail('DENIED')
  const actorId = String(req.user!.id)
  const row = await readRecord<Sheet>(req,siteId,'project',recordId)
  const version = row?.version ?? 0
  const data:Sheet = row?.data ?? {ownerId:'',profile:{goal:'',audience:'',scope:''},tasks:initialTasks()}
  const {ownerId,profile,offer,last} = data
  const people = await projectPeople(req,siteId,user => projectAccess(user,siteId))
  const eligible = new Set(people.map(person => person.id))
  if (!eligible.has(actorId)) fail('DENIED')
  const {environment,issues,revision} = await projectEnvironment(req,siteId)
  const refs = await projectReferences(req,siteId)
  const tasks = taskList(data.tasks,eligible,issues)
  const successorId = offer?.toId ?? ''
  const pending = refs.map(({key,link,label}) => ({key,link,label,ownerId}))
  const blockers:string[] = []
  if (!profile.goal || !profile.audience || !profile.scope) blockers.push('请补齐目标、关键访客和交付范围。')
  for (const task of tasks) if (task.problem) blockers.push(task.title+' · '+task.problem)
  const isOwner = ownerId === actorId
  const canTransfer = mayTransfer(req.user,siteId)
  const canClaim = !!ownerId && !eligible.has(ownerId) && canTransfer
  if (ownerId && !eligible.has(ownerId)) blockers.push('原负责人已不具备管理权限，请由有交接权的站管接管。')
  if (!offer && isOwner && !canTransfer) blockers.push('发起交接需要本站交接权，请联系授权人。')
  if (!offer && isOwner && people.length < 2) blockers.push('请先安排另一位有本站管理权限的接手人。')
  const transfer = await projectTransfer(req,siteId)
  const scopeFor = (rows:typeof refs) => releaseDigest(req,{purpose:'project-scope',siteId,transfer,revision,
    profile,tasks:data.tasks,rows,environment})
  const scope = scopeFor(refs)
  // An offer transfers references, never the underlying grants or work items.
  // Compare the recipient's own authorized task set, without reading as them.
  if (offer) {
    const from = await responsible(req,offer.fromId)
    const to = await responsible(req,offer.toId)
    if (offer.fromId !== ownerId || !from || !to || !mayTransfer(from,siteId) || !projectAccess(to,siteId) ||
        grantStamp(from,siteId) !== offer.fromGrant || grantStamp(to,siteId) !== offer.toGrant) {
      blockers.push('交接双方的授权已变化，请撤回后重新指定接手人。')
    }
    // The recipient may also have tasks of their own. They must see every
    // offered reference at its original version and confirm any extras too.
    const sent = new Set(offer.references)
    const offeredScope = actorId === successorId ? scopeFor(refs.filter(item => sent.has(item.key))) : scope
    if ((isOwner || actorId === successorId) && offer.scope !== offeredScope) {
      blockers.push('未结事项、站点版本或双方可见范围不一致，请撤回后重新核对。')
    }
  }
  const basis = signature('project-view',{scope,version,actorId,eligible:[...eligible].sort(),blockers})
  const handover = offer ?? last
  const view:ProjectView = {
    siteId,version,basis,profile,ownerId,successorId,people,environment,tasks,pending,blockers,
    state:offer ? 'offered' : last ? 'operating' : 'preparing',
    canEdit:!offer && (!ownerId || isOwner),canClaim,
    canOffer:!offer && isOwner && canTransfer && !blockers.length,
    canAccept:!!offer && actorId === successorId && !blockers.length,
    canCancel:!!offer && (isOwner || actorId === successorId),
    ...(handover && {handover:{fromId:handover.fromId,toId:handover.toId,offeredAt:handover.offeredAt,
      ...(handover.acceptedAt && {acceptedAt:handover.acceptedAt})}}),
  }
  return {view,data,actorId,scope,eligible,issues}
}

export async function readProject(req:PayloadRequest,siteId:string,body:Obj) {
  fields(body,[])
  return (await sheet(req,siteId)).view
}

export async function writeProject(req:PayloadRequest,siteId:string,body:Obj) {
  const {view,data,actorId,scope,eligible,issues} = await sheet(req,siteId)
  if (body.version !== view.version || body.basis !== view.basis) stale()
  const base = ['action','version','basis']
  let message:string
  const details:Obj = {previousOwner:data.ownerId || null,scope}
  switch (body.action) {
    case 'save': {
      fields(body,[...base,'profile','tasks'])
      if (!view.canEdit) fail('DENIED')
      const tasks = projectItems(body.tasks,eligible)
      for (const task of tasks) {
        if (task.done && issues.has(task.key)) fail('INVALID_PLAN','/tasks/'+task.key,issues.get(task.key))
      }
      data.profile = projectProfile(body.profile)
      data.tasks = tasks
      data.ownerId = actorId
      message = '已保存项目清单。'
      break
    }
    case 'claim': {
      fields(body,base)
      if (!view.canClaim) fail('DENIED')
      data.ownerId = actorId
      delete data.offer
      message = '已接管项目，请重新指定失效的清单责任人。'
      break
    }
    case 'offer': {
      fields(body,[...base,'successorId'])
      if (actorId !== data.ownerId || !mayTransfer(req.user,siteId)) fail('DENIED')
      if (!view.canOffer) fail('INVALID_PLAN','/tasks',view.blockers[0] ?? '请先处理当前交接。')
      const toId = id(body.successorId)
      if (actorId === toId || !eligible.has(toId)) fail('INVALID_PLAN','/successorId','请选择另一位本站负责人。')
      const to = await responsible(req,toId)
      if (!to || !projectAccess(to,siteId)) fail('STALE')
      data.offer = {fromId:actorId,toId,offeredAt:new Date().toISOString(),scope,references:view.pending.map(item => item.key),
        fromGrant:grantStamp(req.user,siteId),toGrant:grantStamp(to,siteId)}
      details.successorId = toId
      message = '已提交交接，接手人逐项确认前仍由你负责。'
      break
    }
    case 'cancel': {
      fields(body,base)
      if (!view.canCancel) fail('DENIED')
      details.successorId = data.offer?.toId
      delete data.offer
      message = '本次交接已取消，原负责人不变。'
      break
    }
    case 'accept': {
      fields(body,[...base,'confirmed'])
      const offer = data.offer
      if (!offer || offer.toId !== actorId || offer.fromId === actorId) fail('DENIED')
      if (!view.canAccept) stale()
      const keys = new Set([...view.tasks,...view.pending].map(item => item.key))
      const confirmed = body.confirmed
      if (!Array.isArray(confirmed) || confirmed.length !== keys.size ||
          !confirmed.every(value => typeof value === 'string' && keys.delete(value)) || keys.size) {
        fail('INVALID_PLAN','/confirmed','请逐项核对清单和未结事项。')
      }
      data.last = {...offer,acceptedAt:new Date().toISOString()}
      data.ownerId = actorId
      delete data.offer
      details.confirmed = confirmed
      details.offeredAt = offer.offeredAt
      message = '已接手项目并转入日常运营。原任务及账号权限保持不变。'
      break
    }
    default: fail('NOT_FOUND')
  }
  details.ownerId = data.ownerId
  const version = await putRecord(req,siteId,'project',recordId,view.version,data)
  return {recordId,version,message,details}
}
