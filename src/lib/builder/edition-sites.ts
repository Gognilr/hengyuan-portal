import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest, Where } from 'payload'
import { hasPlatform, scopes } from '../../access/policy'
import { hasAsciiControl } from '../ascii-controls'
import { resolveDesign } from '../design/resolve'
import { documentById, fail, fields, id, key, positive, requireGrant, scoped, type Obj } from './command-utils'
import type { EditionPage, EditionReceipt, EditionSearch, EditionSite } from './edition-contract'
import { editionChoices } from './edition-draft'
import { changedSiteFields } from './operation-scope'
import { database, firstRow } from './store'

const pageSize = 10
const defaultQuota = 5
type Limits = { siteVersion:number; pageVersion:number; locked:boolean; quota:number; used:number; paused:boolean }
type PolicyRow = {
  site_id:number; site_status:string | null; site_version:number; page_version:number
  site_locked:number; page_locked:number; quota:number; used:number
}

// Call only with the authorized page of results or a single checked target.
// A pause updates the operational site row independently of any saved draft.
async function policies(req:PayloadRequest, sites:number[], pageId?:string) {
  const result = new Map<number,PolicyRow>()
  if (!sites.length) return result
  const db = await database(req)
  const rows = await db.all<PolicyRow>(sql`
    SELECT s.id AS site_id,s.site_status,
      COALESCE(p.version,0) AS site_version,COALESCE(pin.version,0) AS page_version,
      COALESCE(p.locked,0) AS site_locked,COALESCE(pin.locked,0) AS page_locked,
      COALESCE(p.quota,${defaultQuota}) AS quota,
      (SELECT COUNT(*) FROM edition_targets t WHERE t.site_id=s.id
        AND t.state IN ('pending','ready','failed','conflict')) AS used
    FROM sites s
      LEFT JOIN edition_policies p ON p.site_id=s.id AND p.page_id=0
      LEFT JOIN edition_policies pin ON pin.site_id=s.id AND pin.page_id=${pageId ? +pageId : null}
    WHERE s.design_version='v1' AND s.id IN (${sql.join(sites.map(site => sql`${site}`),sql`,`)})`)
  for (const row of rows) result.set(row.site_id,row)
  return result
}

export async function editionLimits(req:PayloadRequest,siteId:string,pageId?:string):Promise<Limits> {
  requireGrant(req,id(siteId),'site')
  const row = (await policies(req,[+siteId],pageId === undefined ? undefined : id(pageId))).get(+siteId)
  if (!row) fail('NOT_FOUND')
  return { siteVersion:row.site_version,pageVersion:row.page_version,
    locked:row.site_locked === 1 || row.page_locked === 1,quota:row.quota,used:row.used,
    paused:row.site_status !== 'active' && row.site_status !== 'staging' }
}

export async function reserveEditions(req:PayloadRequest,selection:{siteId:string;name:string}[]) {
  // loadJob has already proved that the complete selection is authorized.
  const rows = await policies(req,selection.map(item => +item.siteId))
  for (const item of selection) {
    const policy = rows.get(+item.siteId)
    if (!policy) fail('NOT_FOUND')
    if (policy.used > policy.quota) fail('INVALID_PLAN','/targets',item.name+'的在途作业已满，请先处理已有作业或调整配额。')
  }
}

async function siteSummary(req:PayloadRequest,site:EditionSite) {
  const draft = await documentById(req,'site',site.siteId,'all')
  const live = await documentById(req,'site',site.siteId,'all',false)
  const labels:Record<string,string> = {
    theme:'主题',themeVersion:'主题架构',shell:'页眉页脚与排版',brandPrimary:'主色',brandAccent:'辅助色',
    brandIdentity:'品牌标识',colorMode:'配色方式',catalogMode:'产品目录',enabledModules:'模块开关',
  }
  const changes:string[] = []
  const conflicts:string[] = []
  if (live._status === 'published') {
    const modified = changedSiteFields(live,draft).filter(k => Object.hasOwn(labels,k)).map(k => labels[k])
    changes.push(modified.length ? '与公开版不同的设置有'+modified.join('、')+'。' : '外观和模块设置与公开版一致。')
  } else changes.push('本站尚无公开版，以当前草稿为准。')
  const design = resolveDesign(draft)
  if (design.kind !== 'v1') conflicts.push('当前主题架构暂不支持批量切换。')
  else if (design.issues.length) conflicts.push('请先核对品牌色、对比度和排版设置。')
  if (site.state === 'paused') conflicts.push('本站暂停访问，不能采用新版本。')
  if (site.locked) conflicts.push('本站已锁版，将保留当前版本。')
  const installed = await (await database(req)).all<{kind:string;number:number;value:string;state:string}>(sql`
    SELECT c.kind,c.number,json_extract(c.manifest,'$.spec.to') AS value,c.state
    FROM edition_bindings b JOIN edition_jobs j ON j.id=b.job_id JOIN edition_catalog c ON c.id=j.edition_id
    WHERE b.site_id=${+site.siteId} AND b.slot IN ('theme//','module//') ORDER BY c.kind`)
  for (const row of installed) {
    const theme = row.kind === 'theme'
    const label = (theme ? '主题' : '产品目录')+'上次采用 v'+row.number
    const matches = row.value === (theme ? site.theme : site.catalogMode)
    changes.push(label+(matches ? '，当前设置一致。' : '，当前设置已调整。'))
    if (row.state === 'deprecated') conflicts.push(label+'，该版本已弃用。现有设置仍可保留。')
  }
  return {changes,conflicts}
}

export async function searchEditions(req:PayloadRequest,body:Obj):Promise<EditionSearch> {
  const input = fields(body,['search','page','siteId'])
  const { search } = input
  if (typeof search !== 'string' || search.length > 160 || hasAsciiControl(search) ||
      search.includes('\u0085') || search.includes('\u2028') || search.includes('\u2029')) fail('FORMAT')
  const requested = positive(input.page)
  const allowed = new Set<number>()
  if (input.siteId !== undefined) {
    const siteId = id(input.siteId)
    requireGrant(req,siteId,'site')
    allowed.add(+siteId)
  } else {
    if (!hasPlatform(req.user,'fleet')) fail('DENIED')
    for (const grant of scopes(req.user,'configure','sites')) {
      if (!grant.locale && (!grant.objectId || grant.objectId === grant.site)) allowed.add(grant.site)
    }
  }
  if (!allowed.size) return { sites:[],total:0,page:1 }
  const and:Where[] = [{ id:{in:[...allowed]} },{ designVersion:{equals:'v1'} }]
  const term = search.trim()
  if (term) {
    const slug = term.replace(/^\/?sites\//i,'').replace(/\/$/,'')
    and.push({ or:[{ name:{contains:term} },{ shortName:{contains:term} },{ slug:{contains:slug || term} }] })
  }
  const find = (page:number) => req.payload.find({
    ...scoped(req),collection:'sites',draft:true,where:{and},limit:pageSize,page,sort:'id',
    select:{name:true,shortName:true,slug:true,designVersion:true,theme:true,catalogMode:true},
  })
  let page = Math.min(requested,Math.ceil(allowed.size / pageSize))
  let result = await find(page)
  const last = Math.max(1,Math.ceil(result.totalDocs / pageSize))
  if (page > last) {
    page = last
    if (result.totalDocs) result = await find(page)
  }
  if (result.docs.some(site => !allowed.has(site.id) || site.designVersion !== 'v1')) fail('DENIED')
  const rows = await policies(req,result.docs.map(site => site.id))
  const sites:EditionSite[] = result.docs.map(site => {
    const row = rows.get(site.id)
    if (!row) fail('STALE')
    return { siteId:String(site.id),name:site.name || site.shortName || site.slug,slug:site.slug,
      version:row.site_version,locked:row.site_locked === 1,quota:row.quota,used:row.used,
      theme:site.theme,catalogMode:site.catalogMode ?? '',state:row.site_status ?? 'staging' }
  })
  if (input.siteId !== undefined && sites[0]) sites[0].summary = await siteSummary(req,sites[0])
  return { sites,total:result.totalDocs,page }
}

export async function editionPages(req:PayloadRequest,body:Obj):Promise<{pages:EditionPage[]}> {
  const siteId = id(fields(body,['siteId']).siteId)
  await editionLimits(req,siteId)
  const choices = await editionChoices(req,siteId)
  if (!choices.length) return { pages:[] }
  const db = await database(req)
  const rows = await db.all<{page_id:number;locked:number;version:number}>(sql`
    SELECT page_id,locked,version FROM edition_policies WHERE site_id=${+siteId}
      AND page_id IN (${sql.join(choices.map(page => sql`${+page.pageId}`),sql`,`)})`)
  const pins = new Map(rows.map(row => [String(row.page_id),row]))
  return { pages:choices.map(page => {
    const pin = pins.get(page.pageId)
    return { ...page,locked:pin?.locked === 1,version:pin?.version ?? 0 }
  }) }
}

export async function editionPolicy(
  req:PayloadRequest,action:'pin'|'policy',body:Obj,
):Promise<EditionReceipt & { changedQuota?:true }> {
  if (action !== 'pin' && action !== 'policy') fail('FORMAT')
  const { requestId,version,locked } = fields(body,['requestId','siteId','version','locked',action === 'pin' ? 'pageId' : 'quota'])
  key(requestId)
  const siteId = id(body.siteId)
  const pageId = action === 'pin' ? id(body.pageId) : undefined
  const quota = pageId ? defaultQuota : body.quota
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0 || version >= Number.MAX_SAFE_INTEGER ||
      typeof locked !== 'boolean' || typeof quota !== 'number' || !Number.isInteger(quota) || quota < 0 || quota > 100) fail('FORMAT')
  const prior = await editionLimits(req,siteId,pageId)
  if (pageId && !(await editionChoices(req,siteId)).some(page => page.pageId === pageId)) fail('NOT_FOUND')
  if (version !== (pageId ? prior.pageVersion : prior.siteVersion)) fail('STALE','/version','锁版或配额已更新，请刷新后核对。')
  const changedQuota = !pageId && prior.quota !== quota
  if (changedQuota && !hasPlatform(req.user,'fleet')) fail('DENIED')

  // Version zero means there is no policy yet. Keep unlocked rows so that
  // a lock/unlock cycle cannot make an old preflight current again.
  const db = await database(req)
  const target = pageId ? +pageId : 0
  const saved = await firstRow<{version:number}>(db,version === 0 ? sql`
    INSERT INTO edition_policies(site_id,page_id,locked,quota,version)
      VALUES(${+siteId},${target},${Number(locked)},${quota},1)
      ON CONFLICT(site_id,page_id) DO NOTHING RETURNING version` : sql`
    UPDATE edition_policies SET locked=${Number(locked)},quota=${quota},version=version+1
      WHERE site_id=${+siteId} AND page_id=${target} AND version=${version} RETURNING version`)
  if (saved?.version !== version + 1) fail('STALE')
  const message = pageId ? (locked ? '本页已锁版。' : '本页未单独锁版，仍遵循本站锁版设置。') :
    (locked ? '本站已锁版。' : '本站未锁版。') +
      (changedQuota ? `批量作业配额已调整为 ${quota}，仅影响新任务。` : '')
  return { siteId,version:saved.version,message,...(changedQuota && { changedQuota:true as const }) }
}
