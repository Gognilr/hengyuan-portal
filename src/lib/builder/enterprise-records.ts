import { sql } from '@payloadcms/db-sqlite'
import type { Payload, PayloadRequest } from 'payload'
import { positiveId } from '../../access/policy'
import { liveSite, moduleEnabled } from '../../access/publicSite'
import { resolveDesign } from '../design/resolve'
import { addressableProducts, productPath } from '../site/product-routes'
import { encodeRouteSlug, pageRouteEnabled, validSlug } from '../site/routes'
import { channelOwner, type ChannelDB, type ChannelOwner } from './channel-access'
import { fail, language, positive, type Language } from './command-utils'
import { enterpriseDraft, factMetric, metricDisplay, type EnterpriseDraft, type EnterpriseKind,
  type EnterpriseOptions, type PublicFact } from './enterprise-contract'
import { linkedDestinations, localizedHref } from './navigation-destinations'
import { hasVisiblePublicationText } from './publication-language'
import { firstRow } from './store'

export type Edition = { version:number; draft:EnterpriseDraft; publishedAt:string }
export type RecordValue = { draft:EnterpriseDraft; live:Edition | null; previous:Edition[]; originalId?:number }
type Stored = { id:number; locale:Language; version:number; value:RecordValue }

export async function enterpriseOwner(db:ChannelDB,site:string) {
  const owner = await channelOwner(db,site)
  if (!owner || String(owner.id) !== site) fail('NOT_FOUND')
  return owner
}

// Include the transfer generation, even if a site returns to the original owner.
function scope(owner:ChannelOwner,kind:EnterpriseKind) {
  return sql`site_id=${String(owner.id)} AND kind=${kind} AND json_valid(content)
    AND json_extract(content,'$.owner')=${owner.owner}`
}

export async function enterpriseRows(db:ChannelDB,owner:ChannelOwner,kind:EnterpriseKind,id?:number) {
  const rows = await db.all<{id:number;locale:string;version:number;content:string}>(sql`
    SELECT id,locale,version,content FROM site_enterprise_records WHERE ${scope(owner,kind)}
    ${id ? sql`AND id=${id}` : sql``} ORDER BY id DESC`)
  return rows.map((row):Stored => {
    const value:RecordValue = JSON.parse(row.content).value
    if (!value || !enterpriseDraft(value.draft,kind) || !Array.isArray(value.previous)) fail('NOT_FOUND')
    return {id:positive(row.id),locale:language(row.locale),version:positive(row.version),value}
  })
}

export async function storeEnterprise(db:ChannelDB,owner:ChannelOwner,kind:EnterpriseKind,locale:Language,
  value:RecordValue,before?:Stored) {
  const siteId = String(owner.id)
  const factKey = factMetric(value.draft)?.key
  if (before && factMetric(before.value.draft)?.key !== factKey)
    fail('INVALID_PLAN','/draft/metric/key','共享数据的标识和类型已固定，请为其他数据新建记录。')
  const content = JSON.stringify({owner:owner.owner,value:{...value,originalId:before?.value.originalId ?? value.originalId}})
  const available = value.originalId
    ? sql`AND NOT EXISTS (SELECT 1 FROM site_enterprise_records WHERE ${scope(owner,kind)}
        AND locale=${locale} AND json_extract(content,'$.value.originalId')=${value.originalId})`
    : sql``
  // Reserve the key with the first draft, including after withdrawal. A later
  // record must not silently take over existing page references.
  const reserve = factKey
    ? sql`AND NOT EXISTS (SELECT 1 FROM site_enterprise_records WHERE ${scope(owner,kind)}
        AND locale=${locale} AND json_extract(content,'$.value.draft.metric.key')=${factKey})`
    : sql``
  // One live policy owns both the home lead and the culture article for a
  // given language. Drafting a replacement never displaces that release.
  const unique = value.live?.draft.type === 'culture' && value.live.version === (before?.version ?? 0)+1
    ? sql`AND NOT EXISTS (SELECT 1 FROM site_enterprise_records WHERE ${scope(owner,kind)}
        AND locale=${locale} AND id<>${before?.id ?? 0} AND json_extract(content,'$.value.live.draft.type')='culture')`
    : sql``
  const result = await firstRow<{id:number;version:number}>(db,before
    ? sql`UPDATE site_enterprise_records SET version=version+1,content=${content}
        WHERE ${scope(owner,kind)} AND locale=${locale} AND id=${before.id} AND version=${before.version}
        ${unique} RETURNING id,version`
    : sql`INSERT INTO site_enterprise_records (site_id,locale,kind,content,version)
        SELECT ${siteId},${locale},${kind},${content},1 WHERE 1 ${available} ${reserve} RETURNING id,version`)
  if (!result && !before && factKey)
    fail('INVALID_PLAN','/draft/metric/key','该标识或译文已存在，请编辑原记录，或为新数据更换标识。')
  if (!result && !before && value.originalId) fail('STALE','/originalId','该原稿已有译文，请重新读取。')
  if (!result || !positiveId(result.id) || result.version !== (before?.version ?? 0)+1)
    fail('STALE','/version',value.draft.type === 'culture' ? '请核对版本。同一语种仅可发布一份方针，请更新原记录或先撤回旧版。' : '资料已更新，请重新读取。')
  return {siteId,id:result.id,version:result.version}
}

// No working copy, unpublished source notes or historical editions are
// candidates for anonymous rendering.
export async function enterpriseReleases(db:ChannelDB,owner:ChannelOwner,locale:Language,page:number) {
  const rows = await db.all<{id:number;kind:EnterpriseKind;live:string}>(sql`
    SELECT id,kind,json_extract(content,'$.value.live') AS live FROM site_enterprise_records
    WHERE site_id=${String(owner.id)} AND locale=${locale} AND kind IN ('profiles','units') AND json_valid(content)
      AND json_extract(content,'$.owner')=${owner.owner} AND json_extract(content,'$.value.live.draft.confirmed')=1
      AND (json_extract(content,'$.value.live.draft.pageId')=${page} OR
        json_extract(content,'$.value.live.draft.homePageId')=${page} OR
        (kind='units' AND (json_extract(content,'$.value.live.draft.detailPageId')=${page} OR EXISTS (
          SELECT 1 FROM json_each(content,'$.value.live.draft.businesses') AS business
          WHERE json_extract(business.value,'$.detailPageId')=${page}))))
    ORDER BY json_extract(content,'$.value.live.draft.order'),id`)
  return rows.flatMap(row => {
    const live:Edition = JSON.parse(row.live)
    if (!positiveId(row.id) || !positiveId(live?.version) || !enterpriseDraft(live.draft,row.kind) ||
        !live.draft.confirmed || !live.draft.source || !live.draft.edition) return []
    return [{ id:row.id,version:live.version,draft:live.draft }]
  })
}

export async function releasedFacts(db:ChannelDB,owner:ChannelOwner,locale:Language):Promise<PublicFact[]> {
  if (!owner.active) return []
  const rows = await db.all<{id:number;live:string}>(sql`
    SELECT id,json_extract(content,'$.value.live') AS live FROM site_enterprise_records
    WHERE ${scope(owner,'profiles')} AND locale=${locale} AND json_extract(content,'$.value.live.draft.type')='fact'
      AND json_extract(content,'$.value.live.draft.confirmed')=1
      AND json_extract(content,'$.value.live.draft.metric.key')=json_extract(content,'$.value.draft.metric.key')
    ORDER BY json_extract(content,'$.value.live.draft.order'),id`)
  const unique = new Map<string,PublicFact | null>()
  for (const {id,live} of rows) {
    const {draft,version}:Edition = JSON.parse(live)
    if (!positiveId(id) || !positiveId(version) || !enterpriseDraft(draft,'profiles') ||
        !draft.confirmed || !draft.source || !draft.edition) continue
    const m = factMetric(draft)
    if (!m) continue
    unique.set(m.key,unique.has(m.key) ? null : {
      id,title:draft.title,order:draft.order,...m,display:metricDisplay(m),
    })
  }
  return [...unique.values()].filter((item):item is PublicFact => !!item)
}

// Resolve from public rows with no authenticated user or implicit translation fallback.
export async function enterpriseSite(payload:Payload,owner:ChannelOwner,locale:Language,req?:PayloadRequest) {
  if (!owner.active || !validSlug(owner.slug)) return
  const base = { ...(req?.transactionID && {req:{transactionID:req.transactionID}}),context:{publicSiteScope:owner.id},
    locale,depth:0,draft:false,overrideAccess:false,fallbackLocale:false } as const
  const { docs:[site] } = await payload.find({...base,collection:'sites',limit:1,
    where:{and:[liveSite,{id:{equals:owner.id}},{slug:{equals:owner.slug}}]},
    select:{slug:true,siteStatus:true,_status:true,name:true,shortName:true,enabledModules:true,
      designVersion:true,theme:true,themeVersion:true,updatedAt:true}})
  if (!site || site.id !== owner.id || site.slug !== owner.slug || site.updatedAt !== owner.updated ||
      site._status !== 'published' || site.siteStatus !== 'active' || resolveDesign(site).kind !== 'v1' ||
      locale === 'en' && (!moduleEnabled(site,'bilingual') || !hasVisiblePublicationText(site.name) ||
        !hasVisiblePublicationText(site.shortName))) return
  return {site,base}
}

export async function enterpriseOptions(payload:Payload,owner:ChannelOwner,locale:Language,
  include:{ products:boolean; sites:boolean; factsOnly?:boolean },req?:PayloadRequest):Promise<EnterpriseOptions> {
  const result:EnterpriseOptions = {locale,pages:[],sites:[],products:[],images:[]}
  const current = await enterpriseSite(payload,owner,locale,req)
  if (!current) return result
  result.siteAvailable = true
  if (include.factsOnly) return result
  const {site,base} = current
  const {docs} = await payload.find({...base,collection:'pages',limit:0,pagination:false,sort:'id',
    select:{site:true,title:true,_status:true,slug:true,pageRole:true,isHome:true},
    where:{and:[{site:{equals:owner.id}},{_status:{equals:'published'}}]}})
  const seen = new Set<string>(), duplicate = new Set<string>()
  for (const doc of docs) {
    const key = doc.isHome ? 'home' : doc.slug
    if (seen.has(key)) duplicate.add(key)
    seen.add(key)
  }
  for (const p of docs) {
    if (p.site !== owner.id || p._status !== 'published' || !p.pageRole || !!p.isHome !== (p.pageRole === 'home') ||
        duplicate.has(p.slug) || !hasVisiblePublicationText(p.title) || !pageRouteEnabled(site,p.slug,!!p.isHome)) continue
    result.pages.push({ id:p.id,title:p.title,home:!!p.isHome,
      href:localizedHref(owner.slug,p.isHome ? '/' : '/' + encodeRouteSlug(p.slug),locale) })
  }
  if (include.products && moduleEnabled(site,'products')) {
    const products = await payload.find({...base,collection:'products',limit:0,pagination:false,sort:'id',
      select:{site:true,name:true,_status:true,slug:true},
      where:{and:[{site:{equals:owner.id}},{_status:{equals:'published'}}]}}).catch(() => undefined)
    for (const product of addressableProducts(products?.docs ?? [],owner.id)) {
      const path = productPath(product.slug)
      if (path && hasVisiblePublicationText(product.name))
        result.products.push({id:product.id,title:product.name,href:localizedHref(owner.slug,path,locale)})
    }
  }
  if (include.sites) {
    const links = await linkedDestinations(payload,{...site},locale,req).catch(() => undefined)
    for (const item of links?.choices ?? []) {
      if (item.targetKind !== 'site' || !item.published || !positiveId(item.targetSiteId) ||
          item.targetSiteId === owner.id || !item.href.startsWith('/sites/') || !validSlug(item.href.slice(7)) ||
          !hasVisiblePublicationText(item.title)) continue
      result.sites.push({id:item.targetSiteId,title:item.title,href:item.href + (locale === 'en' ? '?lang=en' : '')})
    }
  }
  return result
}
