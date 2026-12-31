import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { hasPlatform } from '../../access/policy'
import { requestMap } from '../../access/request-map'
import { withStudioAction } from '../../access/tenantAccess'
import { resolveDesign } from '../design/resolve'
import { documentById, fail, fields, positive, record, requireGrant, type Obj } from './command-utils'
import { simulatedHost } from './domain-store'
import { domainFilingSource, filingOpeningIssues, filingPatch, filingProjection, matchesDomainFiling } from './filing'
import { filingInputs } from './filing-contract'
import { publishSiteProjection } from './navigation-release'
import { omitFields } from './omit-fields'
import { siteReleaseProjection } from './operation-scope'
import { siteLanguageIssues } from './publication-language'
import { requireLifecycle } from './site-lifecycle'
import { getRevision, isBuilderTransaction } from './store'

const path = '/site/filing'
type Binding = { siteId:string; previous:unknown; host:string | null; filing:Obj | null }
const writes = requestMap<Binding>('domain-writes')

// A publish command alone does not authorize a domain change. Bind the exact
// host and reviewed S10 record to this one site update in the outer transaction.
export function domainWriteAllowed(req:PayloadRequest, site:Obj, previous:unknown) {
  const grant = writes.get(req)
  return !!grant && String(site.id) === grant.siteId && grant.previous === previous &&
    site._status === 'published' && site.siteStatus === 'active' && site.designVersion === 'v1' &&
    site.domain === grant.host && isDeepStrictEqual(site.filing,grant.filing)
}

async function current(req:PayloadRequest, siteId:string) {
  if (!await isBuilderTransaction(req)) fail('DENIED')
  requireLifecycle(req)
  requireGrant(req,siteId,'site','configure')
  requireGrant(req,siteId,'site','publish')
  const site = await documentById(req,'site',siteId,'all',false)
  if (site._status !== 'published' || site.siteStatus !== 'active') {
    fail('PUBLISH_BLOCKED','/site/siteStatus','请先发布本站或恢复访问，再处理域名。')
  }
  return site
}

async function checked(req:PayloadRequest, site:Obj, host:string, candidate:Obj) {
  if (!simulatedHost(host)) fail('DENIED')
  const { filing } = fields(candidate,['source','filing'])
  if (!matchesDomainFiling(candidate,site.filing) || filingProjection(filing).domain !== host) {
    fail('STALE',path,'备案原文、复核状态或适用域名已变化，请按拟接入域名重新核对。')
  }
  const [issue] = await filingOpeningIssues(req,{ ...site,domain:host,filing })
  if (issue) fail('PUBLISH_BLOCKED',path,issue.message)
  return record(filing)
}

// First attachment may require an ICP or police registration that could not
// be reviewed for the unbound site. Use exactly the S10 inputs and checks.
export async function reviewDomainFiling(req:PayloadRequest, siteId:string, host:string, basis:string,
  data?:unknown):Promise<Obj> {
  const live = await current(req,siteId)
  if (!simulatedHost(host)) fail('DENIED')
  if (typeof basis !== 'string' || !basis.trim()) fail('INVALID_PLAN',path,'请填写拟接入域名的备案核对依据。')
  if (data === undefined) {
    const existing = filingProjection(live.filing)
    if (existing.state !== 'reviewed') {
      fail('INVALID_PLAN',path,'请先在“备案与版权”维护并发布备案资料，或为拟接入域名填写完整资料。')
    }
    const [issue] = await filingOpeningIssues(req,live)
    if (issue) fail('PUBLISH_BLOCKED',path,issue.message)
    data = { ...omitFields(existing,'state','reviewedAt'),domain:host,basis }
  }
  const input = fields(data,filingInputs)
  if (input.domain !== host || input.basis !== basis) fail('INVALID_PLAN',path,'请核对适用域名和复核依据。')
  const filing = await filingPatch(req,{ ...live,domain:host },{ action:'review',data:input })
  return { source:domainFilingSource(live.filing),filing }
}

export async function checkDomainFiling(req:PayloadRequest, siteId:string, host:string, filing:Obj):Promise<void> {
  await checked(req,await current(req,siteId),host,filing)
}

export async function refreshDomainFiling(req:PayloadRequest, siteId:string, host:string):Promise<Obj> {
  const live = await current(req,siteId)
  if (!host || live.domain !== host) fail('STALE',path,'当前主域已变化，请重新核对。')
  const candidate = { source:domainFilingSource(live.filing),filing:live.filing }
  await checked(req,live,host,candidate)
  return candidate
}

export async function publishDomain(req:PayloadRequest, siteId:string, baseRevision:number,
  host:string | null, filing:Obj | null):Promise<number> {
  const live = await current(req,siteId)
  if (writes.has(req) || (host === null) !== (filing === null)) fail('FORMAT')
  if (live.domain && (typeof live.domain !== 'string' || !simulatedHost(live.domain))) {
    fail('PUBLISH_BLOCKED','/domain','本机模拟不能接管或撤下原有的正式域名。')
  }
  if (positive(baseRevision) !== await getRevision(req,'site',siteId)) {
    fail('STALE','/baseRevision','站点版本已变化，请重新核对主域变更。')
  }
  let next:Obj | null
  if (host === null) {
    if (!live.domain) fail('STALE','/domain','当前没有可撤下的主域。')
    if (live.filing == null) next = null
    else if (filingProjection(live.filing).state === 'withdrawn') next = record(live.filing)
    else next = await filingPatch(req,{ ...live,domain:null },{ action:'withdraw' })
    const [issue] = await filingOpeningIssues(req,{ ...live,domain:null,filing:next })
    if (issue) fail('PUBLISH_BLOCKED',path,issue.message)
  } else {
    next = await checked(req,live,host,record(filing))
  }
  const latest = await documentById(req,'site',siteId,'all')
  const plan = siteReleaseProjection(live,latest,{scope:'domain',domain:host,filing:next})
  if (plan.conflicts.includes('filing')) fail('STALE',path,'请先在“备案与版权”处理未发布的备案改动。')
  if (plan.conflicts.length || (plan.pending.some(key => key === 'listed' || key === 'directoryGroup') &&
      !hasPlatform(req.user,'directory'))) {
    fail('STALE','/domain','无法保留其他站点改动，请先单独处理相应草稿。')
  }
  const design = resolveDesign(live)
  if (design.kind !== 'v1' || design.issues.some(issue => issue.code !== 'low-contrast')) {
    fail('PUBLISH_BLOCKED','/site/theme','请先核对站点的公开外观配置。')
  }
  for (const locale of ['zh','en'] as const) {
    if (locale === 'en' && record(live.enabledModules).bilingual !== true) continue
    const site = await documentById(req,'site',siteId,locale,false)
    const [issue] = siteLanguageIssues(site,locale,true)
    if (issue) fail('PUBLISH_BLOCKED',issue.path,issue.message)
  }
  return withStudioAction(req,'publish',async () => {
    writes.set(req,{ siteId,previous:live.domain ?? null,host,filing:next })
    try { return await publishSiteProjection(req,siteId,baseRevision,plan) }
    finally { writes.delete(req) }
  })
}
