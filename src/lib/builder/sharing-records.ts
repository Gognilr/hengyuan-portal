import { sql } from '@payloadcms/db-sqlite'
import type { Payload, PayloadRequest } from 'payload'
import { positiveId } from '../../access/policy'
import { liveSite, moduleEnabled } from '../../access/publicSite'
import { resolveDesign } from '../design/resolve'
import { validSlug } from '../site/routes'
import { approvedDocumentFile, currentDocument } from '../trust/document-policy'
import { publicDocuments } from '../trust/document-read'
import { channelOwner, type ChannelDB } from './channel-access'
import { isoExpiry, validPhotoText } from './editorial-image'
import type { NavigationChoice } from './navigation-contract'
import { hasVisiblePublicationText } from './publication-language'
import type { SharingFile, SharingLocale, SharingPeer, SharingRow, SharingSite } from './sharing-contract'
import { database } from './store'

export type Party = SharingSite & { owner:string }
export type CurrentSite = Omit<SharingPeer,'basis'> & { owner:string; stamp:number; listed:boolean }
export type Approval = SharingFile & { digest:string; at:string }
export type Resource = {
  code:string; edition:string; locale:SharingLocale; placement:'downloads'
  approval:Approval | null; acceptedAt:string | null; publishedAt:string | null
}
export type Content = Pick<SharingRow,'note'|'expiresAt'|'createdAt'|'revoked'> &
  { source:Party; target:Party; resource:Resource | null }
export type Grant = { id:number; version:number; data:Content }
type Stored = { id:number; version:number; site_id:string; target_id:string; kind:string; content:string }

export function party({ id,name,slug,owner }:CurrentSite):Party {
  return { id,name,slug,owner }
}

const identifier = (v:unknown) => typeof v === 'string' && /^[1-9]\d*$/.test(v) && positiveId(+v)
function validParty(p:Party, id:string) {
  return !!p && identifier(id) && p.id === id && validSlug(p.slug) && validPhotoText(p.name) &&
    validPhotoText(p.owner)
}

// Each side advances a single row. A partial or mismatched approval never
// becomes a public link, even when old metadata still names an existing file.
function decode(row:Stored):Grant[] {
  try {
    const data:Content = JSON.parse(row.content)
    const { source,target,createdAt,expiresAt,note,resource,revoked } = data
    if (!positiveId(row.id) || !positiveId(row.version) || !validParty(source,row.site_id) ||
        !validParty(target,row.target_id) || source.id === target.id || !isoExpiry(createdAt) ||
        !validPhotoText(note) || (expiresAt !== null && (!isoExpiry(expiresAt) || expiresAt <= createdAt)) ||
        (revoked !== null && (!isoExpiry(revoked.at) || !validPhotoText(revoked.reason) ||
          ![source.id,target.id].includes(revoked.siteId)))) return []
    if (row.kind === 'link') {
      if (resource !== null || row.version !== (revoked ? 2 : 1)) return []
    } else {
      if (row.kind !== 'document' || !resource || !expiresAt) return []
      const { code,edition,locale,placement,approval,acceptedAt,publishedAt } = resource
      if (!validPhotoText(code,100) || !validPhotoText(edition,80) || (locale !== 'zh' && locale !== 'en') ||
          placement !== 'downloads' || (approval !== null && (!positiveId(approval.id) ||
          !positiveId(approval.revision) || !validPhotoText(approval.title,160) || approval.code !== code ||
          approval.edition !== edition || approval.locale !== locale || !isoExpiry(approval.at) ||
          approval.at < createdAt || approval.at >= expiresAt || !/^[a-f0-9]{64}$/.test(approval.digest) ||
          (approval.expiresAt !== null && (!isoExpiry(approval.expiresAt) || expiresAt > approval.expiresAt)) ||
          !Array.isArray(approval.targets) || !approval.targets.every(t => validPhotoText(t)))) ||
          (acceptedAt !== null && (!approval || !isoExpiry(acceptedAt) || acceptedAt < approval.at || acceptedAt >= expiresAt)) ||
          (publishedAt !== null && (!acceptedAt || !isoExpiry(publishedAt) || publishedAt < acceptedAt || publishedAt >= expiresAt))) return []
    }
    return [{id:row.id,version:row.version,data}]
  } catch { return [] }
}

export async function sharingRows(db:ChannelDB, site:string, scope:'manage'|'outgoing'|'incoming', id?:number) {
  if (!identifier(site)) return []
  const filter = scope === 'outgoing' ? sql`site_id=${site} AND kind='link'` :
    scope === 'incoming' ? sql`target_id=${site} AND kind='document'` :
    sql`(site_id=${site} OR (target_id=${site} AND kind='document'))`
  const rows = await db.all<Stored>(sql`SELECT id,site_id,target_id,kind,content,version FROM site_sharing
    WHERE ${filter} ${id === undefined ? sql`` : sql`AND id=${id}`} ORDER BY id DESC`)
  return rows.flatMap(decode)
}

export function activeGrant(data:Content, now = Date.now()) {
  return !data.revoked && (!data.expiresAt || Date.parse(data.expiresAt) > now)
}

// Discovery uses only published directory entries. Re-resolve both explicitly
// selected parties, including the ownership generation, in the caller's scope.
export async function sharingSites(payload:Payload, locale:SharingLocale,
  selection:string[] | { directoryFor:string }, req?:PayloadRequest) {
  const sites = new Map<string,CurrentSite>()
  if (Array.isArray(selection) && !selection.length) return sites
  const options = { locale,fallbackLocale:false as const,depth:0,draft:false,overrideAccess:false,
    ...(req?.transactionID && {req:{transactionID:req.transactionID}}) }
  const { docs } = await payload.find({...options,collection:'sites',pagination:false,limit:0,sort:'id',
    where:{ and:[liveSite,Array.isArray(selection) ? { id:{in:selection.map(Number)} } :
      {or:[{listed:{equals:true}},{id:{equals:+selection.directoryFor}}]}] },
    select:{slug:true,listed:true,name:true,shortName:true,designVersion:true,theme:true,themeVersion:true,
      enabledModules:true,updatedAt:true,siteStatus:true,_status:true}})
  const db = req ? await database(req,true) : payload.db.drizzle
  for (const row of docs) {
    if (row.siteStatus !== 'active' || row._status !== 'published' || row.designVersion !== 'v1' ||
        resolveDesign(row).kind !== 'v1' || !validSlug(row.slug) || !validPhotoText(row.name) ||
        !hasVisiblePublicationText(row.name) || locale === 'en' &&
          (!moduleEnabled(row,'bilingual') || !hasVisiblePublicationText(row.shortName))) continue
    const id = String(row.id)
    const current = await channelOwner(db,id)
    if (!current?.active || current.slug !== row.slug) continue
    sites.set(id,{id,slug:row.slug,name:row.name,owner:current.owner,listed:row.listed === true,
      downloads:moduleEnabled(row,'downloads'),bilingual:moduleEnabled(row,'bilingual'),stamp:Date.parse(row.updatedAt)})
  }
  return sites
}

export function endpoints(data:Content, sites:Map<string,CurrentSite>) {
  const match = (p:Party) => {
    const site = sites.get(p.id)
    return site && site.owner === p.owner && site.slug === p.slug ? site : undefined
  }
  const source = match(data.source), target = match(data.target)
  if (!source || !target) return
  if (data.resource ? !source.downloads || !target.downloads ||
      data.resource.locale === 'en' && (!source.bilingual || !target.bilingual) : !target.listed) return
  return {source,target}
}

export async function destinationStamp(payload:Payload, site:CurrentSite, locale:SharingLocale, req?:PayloadRequest) {
  const {docs} = await payload.find({collection:'pages',locale,fallbackLocale:false,depth:0,draft:false,
    overrideAccess:false,context:{publicSiteScope:+site.id},limit:2,...(req?.transactionID && {req:{transactionID:req.transactionID}}),
    where:{and:[{site:{equals:+site.id}},{_status:{equals:'published'}},
      {or:[{isHome:{equals:true}},{slug:{equals:'home'}}]}]},
    select:{site:true,slug:true,title:true,updatedAt:true,isHome:true,pageRole:true}})
  const home = docs[0]
  if (docs.length !== 1 || home.site !== +site.id || home.slug !== 'home' || !home.isHome ||
      home.pageRole !== 'home' || !hasVisiblePublicationText(home.title)) return
  const stamp = Math.max(site.stamp,Date.parse(home.updatedAt))
  if (positiveId(stamp)) return stamp
}

export async function outgoingSites(payload:Payload, siteId:string, slug:unknown, locale:SharingLocale, req?:PayloadRequest) {
  const db = req ? await database(req,true) : payload.db.drizzle
  const grants = (await sharingRows(db,siteId,'outgoing')).filter(g => activeGrant(g.data))
  const choices:(NavigationChoice & {stamp:number})[] = []
  if (!grants.length) return choices
  const sites = await sharingSites(payload,locale,[siteId,...grants.map(g => g.data.target.id)],req)
  for (const { data,id,version } of grants) {
    const pair = endpoints(data,sites)
    if (!pair || pair.source.slug !== slug) continue
    const stamp = await destinationStamp(payload,pair.target,locale,req)
    if (!stamp) continue
    const [live] = await sharingRows(db,siteId,'outgoing',id)
    if (live?.version === version && activeGrant(live.data)) choices.push({targetKind:'site' as const,targetSiteId:+pair.target.id,
      title:pair.target.name,href:'/sites/'+pair.target.slug,published:true,stamp:Math.max(stamp,Date.parse(data.createdAt))})
  }
  return choices
}

export async function approvedFiles(payload:Payload, siteId:string, locale:SharingLocale,
  ids:number[], req?:PayloadRequest) {
  const docs = await publicDocuments(payload,+siteId,locale,{ ids,transactionID:req?.transactionID })
  return docs.flatMap(({row,available,targets}) => {
    if (!available || !approvedDocumentFile(row) || !currentDocument(row,+siteId,locale) ||
        !positiveId(row.revision) || !row.fileDigest || !validPhotoText(row.title,160) ||
        !validPhotoText(row.version,80) || !hasVisiblePublicationText(row.title)) return []
    const file:SharingFile = {id:row.id,revision:row.revision,locale,title:row.title,code:row.docCode,
      edition:row.version,targets,expiresAt:row.expiresAt ?? null}
    return [{file,digest:row.fileDigest,row}]
  })
}

export function sameApproval(approval:Approval, live:Awaited<ReturnType<typeof approvedFiles>>[number]) {
  const {file,digest} = live
  return approval.id === file.id && approval.revision === file.revision && approval.locale === file.locale &&
    approval.edition === file.edition && approval.code === file.code && approval.digest === digest
}
