import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { pageRouteEnabled } from '../site/routes'
import { accountIssues, changeAccount } from './channel-accounts'
import { channelOwner, requireChannel, type ChannelAction } from './channel-access'
import { linkIssues, parseLinkGroups, publicWebAddress } from './channel-links'
import { channelRecord, persistChannel } from './channel-records'
import type { ChannelContent, ChannelKind, ChannelReview } from './channels-contract'
import { documentById, fail, fields, positive, record, signature, type Obj } from './command-utils'
import { readSiteImageMap } from './media-picker'
import { appendEvent, database } from './store'
import { publicDestinations } from './workbench-cover'

const stale = (): never => fail('STALE','/channels','内容、主体、授权或展示位置已变化，请重新核对。')
const invalid = (message:string): never => fail('INVALID_PLAN','/channels',message)

export function channelAction(operation: unknown): ChannelAction {
  if (operation === 'toggle') return 'configure'
  if (operation === 'publish' || operation === 'restore') return operation
  if (operation === 'submit' || operation === 'discard') return 'edit'
  return fail('FORMAT')
}

// Use the public directory projection, not the list of sites that a manager
// happens to be able to administer. A suggestion conveys no membership.
async function listedSites(req: PayloadRequest, siteId: string) {
  const { docs } = await req.payload.find({ req:{ transactionID:req.transactionID }, overrideAccess:false,
    collection:'sites', locale:'zh', fallbackLocale:false, depth:0, draft:false, pagination:false, limit:0,
    where:{ and:[{ id:{ not_equals:+siteId } },{ listed:{ equals:true } },
      { siteStatus:{ equals:'active' } },{ _status:{ equals:'published' } }] },
    select:{ name:true,slug:true,domain:true,listed:true,designVersion:true,theme:true,themeVersion:true,
      siteStatus:true,_status:true,enabledModules:true,updatedAt:true,coverImageUrl:true } })
  const approved = await publicDestinations(req,docs)
  return docs.flatMap(site => {
    if (!site.domain || !site.name || !site.listed || !approved.has(site.id) || /[/?#:@]/.test(site.domain)) return []
    const href = publicWebAddress('https://' + site.domain)
    return href ? [{ name:site.name,href }] : []
  })
}

async function availablePositions(req: PayloadRequest, siteId: string, site: Obj) {
  const positions = [{ id:'footer',label:'全站页脚' }]
  const { docs } = await req.payload.find({ req:{ transactionID:req.transactionID },
    overrideAccess:false, context:{ publicSiteScope:+siteId }, collection:'pages',locale:'zh',
    fallbackLocale:false,depth:0,draft:false,pagination:false,limit:0,sort:'id',
    where:{ and:[{ site:{ equals:+siteId } },{ _status:{ equals:'published' } }] },
    select:{ site:true,title:true,pageRole:true,isHome:true,slug:true,_status:true } })
  for (const page of docs) {
    if (page.site !== +siteId || page._status !== 'published' || page.isHome || page.pageRole === 'home' ||
        !page.title?.trim() || !pageRouteEnabled(site,page.slug,false)) continue
    const label = page.title + '（/' + page.slug + '）'
    if (page.pageRole === 'contact') positions.push({ id:'contact:' + page.id,label:'联系页 · ' + label })
    positions.push({ id:'sidebar:' + page.id,label:'侧栏 · ' + label })
  }
  return positions
}

async function review(req: PayloadRequest, siteId: string, kind: ChannelKind, includeSites: boolean) {
  const permissions = requireChannel(req,siteId,kind)
  const site = await documentById(req,'site',siteId,'zh',false)
  const db = await database(req)
  const owner = await channelOwner(db,siteId)
  if (!owner || owner.id !== +siteId || owner.slug !== site.slug) return stale()
  const { state,revision } = await channelRecord(db,owner,kind)
  const { live,previous } = state, draft = state.draft ?? live
  if (!permissions.configure && !live.enabled && !(state.draft && permissions.publish) &&
      !(previous && permissions.restore)) fail('NOT_FOUND')
  if (!permissions.configure && (!live.enabled || !draft.enabled)) permissions.edit = false
  const subject = owner.subject?.trim() ?? ''
  const bilingual = record(site.enabledModules).bilingual === true
  const accounts = kind === 'accounts'
  const positions = accounts ? await availablePositions(req,siteId,site) : []
  const allowed = new Set(positions.map(row => row.id))
  const ids = [draft,live,previous].flatMap(row => row?.accounts.flatMap(a => a.mediaId ? [a.mediaId] : []) ?? [])
  const images = await readSiteImageMap(req,siteId,'zh',ids)
  function issues(next: ChannelContent, restoring = false) {
    const now = Date.now()
    const blockers: string[] = [], warnings: string[] = []
    if (!owner?.active) blockers.push('本站尚未公开或已暂停。可以维护草稿，启用网站后再发布。')
    if (next.enabled) {
      if (accounts) {
        const result = accountIssues(next.accounts,live.enabled && !restoring ? live.accounts : [],allowed,subject,images,now)
        blockers.push(...result.blockers)
        warnings.push(...result.warnings)
      } else {
        blockers.push(...linkIssues(next.groups,now))
        for (const group of next.groups) for (const item of group.links) {
          if (item.status !== 'verified' && item.status !== 'paused') warnings.push('「' + item.label + '」等待复查，暂不展示。')
        }
      }
      if (!bilingual && (next.accounts.some(a => a.locale === 'en') ||
          next.groups.some(g => g.links.some(l => l.locale === 'en')))) warnings.push('英文版已关闭，英文配置不会展示。')
    }
    return { blockers,warnings }
  }
  const report = issues(draft)
  const restoreIssues = previous ? issues(previous,true).blockers : []
  const basis = signature('channel-review',{ siteId,kind,revision,owner,positions,bilingual,state,
    images:[...images.values()].map(image => [image.id,image.revision,image.expiresAt]).sort((a,b) => Number(a[0])-Number(b[0])),
    report,restoreIssues })
  const view: ChannelReview = {
    siteId,kind,revision,basis,subject,bilingual,permissions,live,draft,previous,positions,images:[...images.values()],
    sites:includeSites && !accounts && permissions.edit ? await listedSites(req,siteId) : [],
    pending:state.draft !== null, ...report, restoreIssues,
    ...(state.approved && { approved:state.approved }), ...(state.submitted && { submitted:state.submitted }),
  }
  return { view,db,owner,state,allowed }
}

export async function readChannels(req: PayloadRequest, siteId: string, kind: ChannelKind) {
  return (await review(req,siteId,kind,true)).view
}

export async function changeChannel(req: PayloadRequest, siteId: string, kind: ChannelKind, body: Obj, requestId: string) {
  const { operation, baseRevision, basis } = body
  const action = channelAction(operation)
  const names = ['requestId','baseRevision','basis','operation']
  if (operation === 'toggle') names.push('enabled')
  if (operation === 'submit') names.push('change')
  fields(body,names)
  const { view,db,owner,state,allowed } = await review(req,siteId,kind,false)
  const { draft,live,previous,permissions,revision } = view
  if (positive(baseRevision) !== revision || basis !== view.basis) return stale()
  if (!permissions[action]) fail('DENIED')
  const stamp = { actor:String(req.user!.id),at:new Date().toISOString() }
  const before = state.draft ?? state.live
  if (operation === 'publish') {
    if (!state.draft || !state.submitted) return invalid('没有待核准的草稿。')
    if (view.blockers.length) fail('PUBLISH_BLOCKED','/channels',view.blockers.join(' '))
    state.previous = state.approved ? live : null
    state.live = state.draft
    state.approved = stamp
    state.draft = state.submitted = null
  } else if (operation === 'discard') {
    if (!state.draft) return invalid('没有可撤销的草稿。')
    if (draft.enabled !== live.enabled && !permissions.configure) fail('DENIED')
    state.draft = state.submitted = null
  } else {
    let next: ChannelContent
    if (operation === 'restore') {
      if (state.draft || !previous) return invalid('请先处理待发布草稿，再选择上一个公开版本。')
      if (previous.enabled !== live.enabled && !permissions.configure) fail('DENIED')
      if (view.restoreIssues.length) return invalid(view.restoreIssues.join(' '))
      next = previous
    } else if (operation === 'toggle') {
      if (typeof body.enabled !== 'boolean' || body.enabled === draft.enabled) fail('FORMAT')
      next = { ...draft, enabled:body.enabled }
    } else {
      if (!draft.enabled) return invalid('请先启用本站展示位置。')
      if (kind === 'links') {
        const change = fields(body.change,['type','groups'])
        if (change.type !== 'links') fail('FORMAT')
        const groups = parseLinkGroups(change.groups,true)
        if (!view.bilingual) {
          const en = (rows: typeof groups) => rows.flatMap(group => group.links.filter(link => link.locale === 'en'))
          if (!isDeepStrictEqual(en(groups),en(draft.groups))) return invalid('本站未开启英文版，不能更改英文链接。')
        }
        next = { ...draft,groups }
      } else {
        const accounts = changeAccount(draft.accounts,body.change,allowed,view.subject,view.bilingual)
        const ids = accounts.flatMap(row => row.mediaId ? [row.mediaId] : [])
        const images = await readSiteImageMap(req,siteId,'zh',ids)
        const issues = accountIssues(accounts,draft.accounts,allowed,view.subject,images,Date.now())
        if (issues.blockers.length) return invalid(issues.blockers.join(' '))
        next = { ...draft,accounts }
      }
    }
    if (isDeepStrictEqual(next,draft)) return invalid('没有需要保存的变更。')
    state.draft = isDeepStrictEqual(next,live) ? null : next
    state.submitted = state.draft ? stamp : null
  }
  const nextRevision = await persistChannel(db,owner,kind,revision,state)
  const after = state.draft ?? state.live
  const audit = (row: ChannelContent) => kind === 'accounts'
    ? row.accounts.map(a => ({ id:a.id,positions:a.positions,mediaId:a.mediaId,revision:a.mediaRevision,locale:a.locale }))
    : row.groups.flatMap(g => g.links.map(a => ({ group:g.id,id:a.id,status:a.status,locale:a.locale })))
  const eventId = await appendEvent(req,{ actorId:req.user!.id,siteId,requestId,objectKind:'site-channel',objectId:kind,
    fromRev:revision,toRev:nextRevision,action:'channel-' + String(operation),outcome:'success',
    details:JSON.stringify({ enabled:after.enabled,before:audit(operation === 'publish' ? live : before),after:audit(after) }) })
  return { siteId,result:{ revision:nextRevision,eventId,issues:[] } }
}
