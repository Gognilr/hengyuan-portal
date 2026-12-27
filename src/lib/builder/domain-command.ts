import { randomUUID } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import { can, hasPlatform } from '../../access/policy'
import { moduleEnabled, resolvePublicSite } from '../../access/publicSite'
import { hasAsciiControl } from '../ascii-controls'
import { localDomainMode } from '../site/domain-mode'
import { validSlug } from '../site/routes'
import { documentById, fail, fields, id, key, positive, record, requireGrant, signature, type Obj, type Reply } from './command-utils'
import { domainModes, domainRoles, type DomainAction, type DomainMode, type DomainRole } from './domain-contract'
import { entranceReady, expiryState, registrationDate } from './domain-public'
import { checkDomainFiling, publishDomain, refreshDomainFiling, reviewDomainFiling } from './domain-release'
import {
  domainHost, domainLedger, ownsDomain, quarantineEnd, releaseDomain, replaceDomainProof, reserveDomain, simulatedHost,
  writeLedger, type Binding,
} from './domain-store'
import { cooled, domainRow, domainView, observe, onlinePrimary, primaryOf, type DomainContext } from './domain-workflow'
import { domainFilingSource, publicDomainFiling } from './filing'
import { projectTransfer } from './project-store'
import { grantStamp, responsible } from './publication-access'
import { firstPageLanguageIssues, siteLanguageIssues } from './publication-language'
import { appendEvent, beginRequest, completeRequest, database, getRevision } from './store'
import { withTlsView } from './tls-view'

function access(req:PayloadRequest,siteId:string) {
  requireGrant(req,siteId,'site')
  const operate = hasPlatform(req.user,'site.lifecycle')
  return {operate,publish:operate && can(req.user,'publish',siteId,'sites',siteId)}
}

function invalid(message:string):never {
  fail('INVALID_PLAN','/domains',message)
}
function stale():never {
  fail('STALE','/domains','域名、授权或站点版本已变化，请刷新后重新核对。')
}
function line(value:unknown,max:number) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || hasAsciiControl(value) ||
      /[\p{Cc}\p{Cs}\p{Cf}\p{Zl}\p{Zp}<>]/u.test(value)) fail('FORMAT','/domains','请填写有效的单行文字。')
  return value.trim()
}
function applicant(req:PayloadRequest,siteId:string) {
  return {actorId:String(req.user!.id),grant:grantStamp(req.user,siteId)}
}

async function currentApplication(req:PayloadRequest,siteId:string,row:Binding) {
  const author = row.applicant && await responsible(req,row.applicant.actorId)
  if (!author || !row.applicant || !can(author,'configure',siteId,'sites',siteId) ||
      row.applicant.grant !== grantStamp(author,siteId)) {
    invalid('原申请授权已变化，请撤回或退回后由当前负责人重新申请。')
  }
}

async function context(req:PayloadRequest,siteId:string):Promise<DomainContext> {
  const rights = access(req,siteId)
  const live = await documentById(req,'site',siteId,'all',false)
  const revision = await getRevision(req,'site',siteId)
  const ledger = await domainLedger(req,siteId,await projectTransfer(req,siteId))
  const simulation = localDomainMode()
  const primary = ledger.book.entries.find(row => row.route === 'primary')
  const liveReviewed = !!primary && simulation && primary.host === live.domain &&
    await ownsDomain(await database(req),siteId,ledger.transfer,primary) &&
    await publicDomainFiling(req.payload,+siteId,primary.host)
  return {...ledger,...rights,simulation,live,revision,liveReviewed,now:Date.now()}
}

// Server-only handoff for the certificate desk. Read afresh in the caller's
// authorized builder transaction. Pausing a site does not revoke custody.
// A new binding never inherits the ID of a detached or transferred host.
export async function domainCertificateBindings(req:PayloadRequest,siteId:string) {
  if (!access(req,id(siteId)).operate) fail('DENIED')
  const {book,transfer,version} = await domainLedger(req,siteId,await projectTransfer(req,siteId))
  const site = await documentById(req,'site',siteId,'zh',false)
  const targets = []
  if (localDomainMode()) {
    const db = await database(req)
    for (const row of book.entries) {
      if (row.route === 'pending' || row.route === 'cooling' || row.control !== 'verified' ||
          !simulatedHost(row.host) || !await ownsDomain(db,siteId,transfer,row)) continue
      const {host,bindingId,mode,contact,dns,route} = row
      targets.push({host,bindingId,mode,contact,dns,route,registration:expiryState(row,Date.now())})
    }
  }
  return {siteId,transfer,version,paused:site.siteStatus === 'paused',targets}
}

async function apply(req:PayloadRequest,ctx:DomainContext,host:string,input:Obj) {
  const {role,mode,contact} = fields(input,['role','mode','contact'])
  if (typeof role !== 'string' || !Object.hasOwn(domainRoles,role) ||
      typeof mode !== 'string' || !Object.hasOwn(domainModes,mode)) fail('FORMAT')
  const entries = ctx.book.entries.filter(entry => !cooled(entry,ctx.now))
  if (entries.some(entry => entry.host === host)) invalid('本站已有此主机名的申请、绑定或冷却记录，请查看该记录。')
  if (entries.length >= 100) invalid('请先处理本站现有的域名记录。')
  const row:Binding = {
    host,role:role as DomainRole,mode:mode as DomainMode,contact:line(contact,80),
    route:'pending',request:'bind',bindingId:randomUUID(),applicant:applicant(req,ctx.siteId),
    control:'unknown',dns:'unknown',coverage:'unknown',trial:null,filing:null,
    expiresOn:null,checkedAt:null,source:null,observedAt:null,coolingUntil:null,
  }
  await reserveDomain(req,ctx,row,new Date(ctx.now).toISOString(),false)
  ctx.book.entries = [...entries,row]
  return '已申请绑定'+domainRoles[row.role]
}

async function confirmEntrance(req:PayloadRequest,ctx:DomainContext,row:Binding) {
  if (!validSlug(ctx.live.slug) || !entranceReady(row,Date.now()) ||
      !await ownsDomain(await database(req),ctx.siteId,ctx.transfer,row)) stale()
  if (row.route === 'primary') row.filing = await refreshDomainFiling(req,ctx.siteId,row.host)
  if (!row.filing) stale()
  await checkDomainFiling(req,ctx.siteId,row.host,row.filing)
}

// Read the anonymous, published versions, without a studio user, preview or
// locale fallback. This is a local routing precondition, not a network probe.
async function confirmDestination(req:PayloadRequest,ctx:DomainContext) {
  const live = await resolvePublicSite(req.payload,{siteSlug:ctx.live.slug,siteId:ctx.siteId})
  if (!live || live.designVersion !== 'v1' || live.updatedAt !== ctx.live.updatedAt) stale()
  for (const locale of ['zh','en'] as const) {
    if (locale === 'en' && !moduleEnabled(live,'bilingual')) continue
    const site = await documentById(req,'site',ctx.siteId,locale,false)
    const {docs} = await req.payload.find({
      collection:'pages',locale,fallbackLocale:false,draft:false,overrideAccess:false,depth:0,limit:2,
      context:{publicSiteScope:live.id},
      where:{and:[{site:{equals:live.id}},{_status:{equals:'published'}},{or:[{isHome:{equals:true}},{slug:{equals:'home'}}]}]},
      select:{site:true,_status:true,title:true,slug:true,isHome:true,pageRole:true,layout:true},
    })
    const home = docs[0]
    if (docs.length !== 1 || home.site !== live.id || home._status !== 'published' ||
        home.slug !== 'home' || home.isHome !== true || home.pageRole !== 'home' ||
        firstPageLanguageIssues(record(home),locale).length || siteLanguageIssues(site,locale,true).length) {
      fail('PUBLISH_BLOCKED','/domains','请先核对本站已发布的'+(locale === 'zh' ? '中文' : '英文')+'首页、站名和菜单。')
    }
  }
}

async function changePrimary(req:PayloadRequest,ctx:DomainContext,row:Binding,redirectOld:boolean,rollback:boolean) {
  const previous = primaryOf(ctx)
  if (previous === row || (previous && previous.host !== ctx.live.domain) ||
      (rollback && (!previous || ctx.book.previous !== row.host))) stale()
  if (row.request === 'primary') await currentApplication(req,ctx.siteId,row)
  await confirmEntrance(req,ctx,row)
  await confirmDestination(req,ctx)
  if (redirectOld) {
    if (!previous || !onlinePrimary(ctx) || previous.request === 'detach') {
      invalid('原主域未通过当前核对，不能开启旧址跳转。可取消跳转并隔离旧入口。')
    }
    await confirmEntrance(req,ctx,previous)
  }
  const revision = await publishDomain(req,ctx.siteId,ctx.revision,row.host,row.filing)
  const published = await refreshDomainFiling(req,ctx.siteId,row.host)
  // Old aliases have no independent redirect target. They always resolve
  // straight to the one published primary or are isolated on invalidation.
  if (previous) {
    previous.route = redirectOld ? 'alias' : 'inactive'
    previous.role = 'alias'
    if (previous.filing && ctx.liveReviewed && previous.filing.source === domainFilingSource(ctx.live.filing)) {
      previous.filing.source = domainFilingSource(published.filing)
    }
  }
  row.route = 'primary'
  row.role = 'primary'
  row.filing = published
  row.request = null
  row.applicant = null
  ctx.book.previous = previous?.host ?? null
  ctx.revision = revision
  if (!entranceReady(row,Date.now()) || (redirectOld && previous && !entranceReady(previous,Date.now()))) stale()
  return '本机模拟 · '+(rollback ? '已回退到原主域' : '已切换主域')+
    (previous ? redirectOld ? '，旧址直接转向新主域' : '，原入口已隔离' : '')
}

async function detach(req:PayloadRequest,ctx:DomainContext,row:Binding,reason:string) {
  await currentApplication(req,ctx.siteId,row)
  if (row.route === 'primary') {
    if (ctx.live.domain !== row.host) stale()
    if (ctx.book.entries.some(item => item.route === 'alias')) invalid('请先切换主域或逐一解除别名，避免旧址失去目标。')
    ctx.revision = await publishDomain(req,ctx.siteId,ctx.revision,null,null)
    ctx.book.previous = null
  }
  if (ctx.book.previous === row.host) ctx.book.previous = null
  row.route = 'cooling'
  delete row.tls
  row.applicant = null
  row.request = null
  row.coolingUntil = quarantineEnd(ctx.now)
  row.control = 'unknown'
  row.coverage = 'unknown'
  row.trial = null
  row.filing = null
  return '本机模拟 · 已解绑，待清理遗留解析。外链与旧流量核对结果为'+reason
}

async function mutate(req:PayloadRequest,ctx:DomainContext,host:string,action:DomainAction['action'],input:Obj) {
  if (action === 'apply') return apply(req,ctx,host,input)
  const row = ctx.book.entries.find(entry => entry.host === host)
  if (!row || cooled(row,ctx.now)) stale()
  const options = domainRow(ctx,row)
  if (!options.actions.includes(action)) fail('DENIED','/action','当前权限或接入状态不允许此操作，请刷新后核对。')
  if (row.route !== 'pending' && !await ownsDomain(await database(req),ctx.siteId,ctx.transfer,row)) stale()
  if (action === 'expiry') {
    const {expiresOn,source} = fields(input,['expiresOn','source'])
    if (!registrationDate(expiresOn)) fail('FORMAT','/expiresOn','请核对域名注册到期日。')
    const expired = expiryState(row,ctx.now) === 'expired'
    row.expiresOn = expiresOn
    row.source = line(source,160)
    row.checkedAt = new Date(ctx.now).toISOString()
    if (expired || expiryState(row,ctx.now) === 'expired') {
      row.trial = null
      row.coverage = 'unknown'
    }
    return '已人工核对域名注册期限，登记到期日为 '+expiresOn
  }
  if (action === 'filing') {
    const {basis,data} = fields(input,['basis','data'])
    row.filing = await reviewDomainFiling(req,ctx.siteId,host,line(basis,500),data)
    row.trial = null
    return '已按拟用域名重新核对备案'
  }
  if (action === 'observe') {
    const {event} = fields(input,['event'])
    const preset = options.events.find(name => name === event)
    if (!preset) fail('FORMAT','/event','当前记录不支持此本机事件。')
    if (preset === 'trial' || preset === 'mismatch') await confirmEntrance(req,ctx,row)
    if (preset === 'trial') await confirmDestination(req,ctx)
    if (preset === 'lost') await replaceDomainProof(req,ctx,row,randomUUID())
    const message = observe(row,ctx,preset)
    if (preset === 'cleared') await releaseDomain(req,ctx,row)
    return message
  }
  if (action === 'switch') {
    const {redirectOld} = fields(input,['redirectOld'])
    if (typeof redirectOld !== 'boolean') fail('FORMAT')
    return changePrimary(req,ctx,row,redirectOld,false)
  }
  if (action === 'detach') {
    const {reason} = fields(input,['reason'])
    return detach(req,ctx,row,line(reason,240))
  }
  fields(input,[])
  switch (action) {
    case 'cancel': case 'reject':
      if (row.route === 'pending') ctx.book.entries = ctx.book.entries.filter(item => item !== row)
      row.request = null
      row.applicant = null
      return action === 'cancel' ? '已撤回申请' : '运维已退回申请'
    case 'requestDetach': case 'requestPrimary':
      row.request = action === 'requestDetach' ? 'detach' : 'primary'
      row.applicant = applicant(req,ctx.siteId)
      return action === 'requestDetach' ? '已申请解绑' : '已申请改为主域'
    case 'approve':
      await currentApplication(req,ctx.siteId,row)
      await reserveDomain(req,ctx,row,new Date(ctx.now).toISOString(),true)
      row.route = 'reserved'
      row.request = null
      row.applicant = null
      return '本机模拟 · 已占位，等待控制权验证'
    case 'activateAlias': {
      const target = primaryOf(ctx)
      if (!target || target.host === host || !onlinePrimary(ctx)) stale()
      await confirmEntrance(req,ctx,target)
      await confirmEntrance(req,ctx,row)
      await confirmDestination(req,ctx)
      row.route = 'alias'
      return '本机模拟 · 已启用别名，直达 '+target.host
    }
    case 'rollback': return changePrimary(req,ctx,row,false,true)
    default: fail('FORMAT')
  }
}

export async function replayDomain(req:PayloadRequest,operation:string,site:unknown,input:unknown) {
  const siteId = id(site)
  const stored = record(input)
  const {operate,publish} = access(req,siteId)
  const transfer = await projectTransfer(req,siteId)
  if (operation !== 'sites/'+siteId+'/domains' || stored.siteId !== siteId || stored.kind !== 'domains' ||
      stored.grant !== grantStamp(req.user,siteId) || (stored.operate && !operate) ||
      (stored.publish && !publish) || stored.transfer !== transfer) fail('NOT_FOUND')
  await documentById(req,'site',siteId)
  const ledger = await domainLedger(req,siteId,transfer)
  // Never present an earlier binding receipt as the current result after
  // an unbind, a re-claim, or a later operational decision.
  if (ledger.version !== stored.version || stored.revision !== await getRevision(req,'site',siteId)) stale()
  return {siteId,eventId:id(stored.eventId),version:positive(stored.version),revision:positive(stored.revision)}
}

// The home page needs no DNS challenges, contacts, jobs or operator detail.
export async function domainOverview(req:PayloadRequest,siteId:string):Promise<Reply> {
  const ctx = await context(req,siteId)
  const view = await withTlsView(req,ctx,domainView(ctx),true)
  const primary = view.rows.find(row => row.route === 'primary')
  const expiry = primary ? ' · 域名注册到期日 '+(primary.expiresOn ?? '未知') : ''
  return {status:200,body:{siteId,revision:ctx.revision,summary:view.summary+expiry}}
}

export async function domainCommand(req:PayloadRequest,siteId:string,method:string,input:unknown):Promise<Reply> {
  const ctx = await context(req,siteId)
  if (method === 'GET') return {status:200,body:await withTlsView(req,ctx,domainView(ctx))}
  if (method !== 'POST') fail('NOT_FOUND')
  const {requestId:clientKey,baseRevision,version,host:raw,action,...args} = record(input)
  const requestId = key(clientKey)
  const actorId = req.user!.id
  const operation = 'sites/'+siteId+'/domains'
  const host = domainHost(raw)
  if (!host) fail('FORMAT','/host','请填写精确主机名，不含通配符、协议、端口或路径。')
  if (action === 'apply' && simulatedHost(host) && ('_qianyu.'+host).length > 253) {
    fail('FORMAT','/host','主机名过长，无法创建专用验证记录。')
  }
  if (typeof action !== 'string') fail('FORMAT')
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,record(input))})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'ready') return {status:200,body:await replayDomain(req,operation,siteId,claim.result)}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  if (positive(baseRevision) !== ctx.revision || positive(version) !== ctx.version) stale()
  const siteRequest = ['apply','cancel','requestDetach','requestPrimary'].includes(action)
  if (!siteRequest && !ctx.operate) fail('DENIED')
  if (!siteRequest && action !== 'reject' && (!ctx.simulation || !simulatedHost(host))) fail('DENIED')
  const before = primaryOf(ctx)?.host ?? null
  const message = await mutate(req,ctx,host,action as DomainAction['action'],args)
  const current = access(req,siteId)
  if (current.operate !== ctx.operate || current.publish !== ctx.publish ||
      await getRevision(req,'site',siteId) !== ctx.revision) stale()
  ctx.book.history.unshift({host,message,at:new Date(ctx.now).toISOString()})
  ctx.book.history = ctx.book.history.slice(0,50)
  const next = await writeLedger(req,ctx)
  const details = JSON.stringify({environment:'local',host,before,after:primaryOf(ctx)?.host ?? null,message,
    ...(action === 'observe' && {event:args.event}),baseRevision,revision:ctx.revision})
  const eventId = await appendEvent(req,{actorId,siteId,requestId,action:'domain-'+action,objectKind:'domain',
    objectId:siteId,fromRev:ctx.version,toRev:next,outcome:'success',details})
  const receipt = {siteId,eventId,version:next,revision:ctx.revision}
  await completeRequest(req,{actorId,siteId,requestId,result:{...receipt,kind:'domains',grant:grantStamp(req.user,siteId),
    transfer:ctx.transfer,operate:!siteRequest,publish:!siteRequest && ctx.publish}})
  return {status:200,body:receipt}
}
