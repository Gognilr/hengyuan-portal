import type { Payload, PayloadRequest } from 'payload'
import { database } from './store'
import { positiveId } from '../../access/policy'
import type { Language } from './command-utils'
import type { BusinessLine, EnterpriseChoice, EnterpriseDraft, PublicFact, UnitDraft } from './enterprise-contract'
import { enterpriseOptions, enterpriseOwner, enterpriseReleases, enterpriseSite, releasedFacts } from './enterprise-records'
import { publicImages } from './footage-public'
export type { PublicFact } from './enterprise-contract'

// Page editing, preview and public pages all reference the same confirmed
// release. A page editor cannot use this projection to inspect working copies.
export async function publishedFacts(payload:Payload,site:number,locale:Language,req?:PayloadRequest):Promise<PublicFact[]> {
  if (!positiveId(site) || locale !== 'zh' && locale !== 'en' || req && req.payload !== payload) return []
  try {
    const db = req ? await database(req,true) : payload.db.drizzle
    const owner = await enterpriseOwner(db,String(site))
    if (!await enterpriseSite(payload,owner,locale,req)) return []
    const facts = await releasedFacts(db,owner,locale)
    if (!facts.length) return []
    const latest = await enterpriseOwner(db,String(site))
    return latest.active && latest.owner === owner.owner && latest.updated === owner.updated ? facts : []
  } catch {
    return []
  }
}

type Article = {
  id:number; title:string; body:string
  image?:{ src:string; alt:string }
}
export type PublicProfile = Article & {
  type:Exclude<EnterpriseDraft['type'],'unit'>
  principles?:string[]
  period?:string
}
export type PublicUnit = Article & Pick<UnitDraft,'unitType' | 'category' | 'group' | 'location'> & {
  detail?:string
  website?:{ title:string; href:string }
  businesses:(Pick<BusinessLine,'kind' | 'name' | 'contact'> & {
    product?:string; detail?:string; inquiry?:string
  })[]
}
type Contact = { id:number; title:string; directory:string; lines:{name:string;contact:string;href?:string}[] }
export type PublicEnterprise = { policy?:string[]; profiles:PublicProfile[]; units:PublicUnit[]; contacts:Contact[] }

async function projection(payload:Payload,site:number,page:number,locale:Language,req?:PayloadRequest) {
  const db = req ? await database(req) : payload.db.drizzle
  const owner = await enterpriseOwner(db,String(site))
  if (!owner.active) return
  const rows = await enterpriseReleases(db,owner,locale,page)
  if (!rows.length) return
  const ids = new Set(rows.flatMap(({draft}) => draft.pageId === page && draft.image ? [draft.image.id] : []))
  const photos = await publicImages(payload,site,locale,[...ids],req)
  const options = await enterpriseOptions(payload,owner,locale,{
    products:rows.some(({draft}) => draft.pageId === page && draft.type === 'unit' && draft.businesses.some(line => !!line.productId)),
    sites:rows.some(({draft}) => draft.pageId === page && draft.type === 'unit' && !!draft.targetSiteId),
  },req)
  const current = options.pages.find(p => p.id === page)
  if (!current) return
  // Image file checks can span a withdrawal, edit, or site transfer.
  const latest = await enterpriseOwner(db,String(site))
  if (!latest.active || latest.owner !== owner.owner || latest.updated !== owner.updated) return
  const live = new Map((await enterpriseReleases(db,latest,locale,page)).map(item => [item.id,item.version]))
  const output:PublicEnterprise = {profiles:[],units:[],contacts:[]}
  const link = (choices:EnterpriseChoice[],id:number | null) => choices.find(choice => choice.id === id)?.href
  for (const {id,version,draft} of rows) {
    if (live.get(id) !== version) continue
    if (current.home && draft.type === 'culture' && draft.homePageId === page &&
        options.pages.some(p => p.id === draft.pageId && !p.home)) output.policy = draft.principles
    // Unit details carry all the unit's contacts. A product or service
    // article only receives the directions explicitly assigned to its ID.
    if (draft.type === 'unit' && draft.pageId !== page) {
      const directory = link(options.pages,draft.pageId)
      if (!directory) continue
      const lines = draft.businesses.filter(line => draft.detailPageId === page || line.detailPageId === page)
        .map(line => ({name:line.name,contact:line.contact,
          href:line.contactPageId === page ? undefined : link(options.pages,line.contactPageId)}))
      if (lines.length) output.contacts.push({id,title:draft.title,directory:directory + '#unit-' + id,lines})
    }
    if (draft.pageId !== page) continue
    const {title,body} = draft
    const photo = draft.image && photos.get(draft.image.id)
    const image = photo && photo.revision === draft.image?.revision &&
      (!photo.expiresAt || Date.parse(photo.expiresAt) > Date.now()) ? {src:photo.src,alt:photo.alt || title} : undefined
    if (draft.type !== 'unit') {
      output.profiles.push({id,title,body,image,type:draft.type,
        ...(draft.type === 'culture' && {principles:draft.principles}),
        ...(draft.type === 'milestone' && {period:draft.period})})
      continue
    }
    // Never replace a missing relationship by a guess from the label, site
    // directory or company hierarchy. Keep the description and contact text.
    const {unitType,category,group,location} = draft
    const target = options.sites.find(choice => choice.id === draft.targetSiteId)
    output.units.push({id,title,body,image,unitType,category,group,location,
      detail:link(options.pages,draft.detailPageId),website:target && {title:target.title,href:target.href},
      businesses:draft.businesses.map(line => ({
        name:line.name,kind:line.kind,contact:line.contact,
        product:line.kind === 'product' ? link(options.products,line.productId) : undefined,
        detail:link(options.pages,line.detailPageId),inquiry:link(options.pages,line.contactPageId),
      }))})
  }
  return output
}

export async function publishedEnterprise(payload:Payload,site:number,page:number,locale:Language,req?:PayloadRequest) {
  if (!positiveId(site) || !positiveId(page) || locale !== 'zh' && locale !== 'en') return
  const result = await projection(payload,site,page,locale,req).catch(() => undefined)
  if (!result || !req) return result
  return enterprisePreview(result)
}

// Preview is read-only, even for the contact links of an already live unit.
export function enterprisePreview(data:PublicEnterprise):PublicEnterprise {
  return {...data,units:data.units.map(unit => ({...unit,detail:undefined,website:undefined,
    businesses:unit.businesses.map(({kind,name,contact}) => ({kind,name,contact}))})),
    contacts:data.contacts.map(item => ({...item,directory:'',
      lines:item.lines.map(({name,contact}) => ({name,contact}))}))}
}
