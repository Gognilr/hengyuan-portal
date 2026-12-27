import type { Payload } from 'payload'
import type { Product, Site } from '../../payload-types'
import { moduleEnabled } from '../../access/publicSite'
import { knownProduction } from '../builder/delivery-contract'
import type { ChannelDB } from '../builder/channel-access'
import { publicImages } from '../builder/footage-public'
import { publicSubstances } from '../builder/substance-public'
import { documentLink, documentProjection, validTargets } from '../trust/document-policy'
import { publicDocuments } from '../trust/document-read'
import { e9Id, e9Text, publicFormNames, type E9Locale } from './applications'
import { productFormHref, productPath } from './product-routes'
import { publishedProductOwners } from './product-read'

export function substanceIndex(payload:Payload, siteId:number, locale:E9Locale,
  products:readonly Pick<Product,'substanceId'>[],db?:ChannelDB) {
  const ids = new Set<number>()
  for (const product of products) {
    const id = e9Id(product.substanceId)
    if (id) ids.add(id)
  }
  return publicSubstances(payload,siteId,[...ids],locale,db)
}

/** Search approved identities and form labels without inheriting the parent
 * product's summary or reading the production and supply evidence. */
export async function searchDeliveries(payload:Payload,site:Site,locale:E9Locale,query:string) {
  if (!moduleEnabled(site,'products') || !moduleEnabled(site,'search')) return []
  const {docs} = await payload.find({collection:'products',locale,fallbackLocale:false,depth:0,
    draft:false,overrideAccess:false,context:{publicSiteScope:site.id},limit:0,pagination:false,sort:['name','id'],
    where:{and:[{site:{equals:site.id}},{_status:{equals:'published'}},
      {or:[{substanceId:{exists:true}},{'forms.name':{contains:query}}]}]},
    select:{site:true,slug:true,name:true,_status:true,substanceId:true,forms:{key:true,name:true}}})
  const [substances,owners] = await Promise.all([
    substanceIndex(payload,site.id,locale,docs),
    publishedProductOwners(payload,site.id,locale,docs.map(row => row.slug)),
  ])
  const term = query.toLocaleLowerCase()
  const matches = (value?:string) => value?.toLocaleLowerCase().includes(term)
  const en = locale === 'en'
  const hits = []
  for (const row of docs) {
    const path = productPath(row.slug)
    if (row.site !== site.id || row._status !== 'published' || !path ||
        !row.name?.trim() || owners.get(row.slug) !== row.id) continue
    const href = '/sites/' + encodeURIComponent(site.slug) + path + (en ? '?lang=en' : '')
    const sub = substances.get(row.substanceId ?? 0)
    const identity = [sub?.name,sub?.cas,sub?.formula].some(matches)
    const cas = sub?.cas && 'CAS ' + sub.cas
    if (identity) hits.push({type:'product',badge:en ? 'Product' : '核心产品',title:row.name,
      subtitle:[sub?.name,cas].filter(Boolean).join(' · '),href})
    for (const [key,title] of publicFormNames(row.forms)) {
      if (identity || matches(title)) hits.push({type:'product',badge:en ? 'Delivery form' : '交付形态',title,
        subtitle:[row.name,cas].filter(Boolean).join(' · '),href:productFormHref(href,key)})
    }
    if (hits.length >= 8) break
  }
  return hits.slice(0,8)
}

async function filesForTarget(payload:Payload, site:Site, locale:E9Locale, productId:number, formKey:string | null) {
  if (!moduleEnabled(site,'downloads')) return
  const target = {productId,formKey}
  const matches = (value:unknown) => validTargets(value) &&
    value.some(t => t.productId === productId && t.formKey === formKey)
  // Narrow the list before opening any licensed bytes. publicDocuments still
  // verifies the live grant, exact target registry, locale and original digest.
  const {docs} = await payload.find({collection:'documents',locale,fallbackLocale:false,depth:0,
    draft:false,overrideAccess:false,context:{publicSiteScope:site.id,...documentProjection},
    limit:0,pagination:false,select:{applicability:true},where:{site:{equals:site.id}}})
  const ids = docs.filter(row => matches(row.applicability)).map(row => row.id)
  if (!ids.length) return []
  const files = await publicDocuments(payload,site.id,locale,{ids})
  return files.flatMap(({row,available}) => row.version && matches(row.applicability) ? [{
    id:row.id,title:row.title,summary:row.summary,code:row.docCode,version:row.version,
    category:row.category,language:row.languageTag,
    href:available ? documentLink(site.slug,row.id,row.version,locale,target) : undefined,
  }] : [])
}

/** The only values sent to rendering are the approved identity, the exact
 * selection's public facts, and separately re-authorized document links. */
export async function deliveryDetails(payload:Payload, site:Site, locale:E9Locale,
  product:Pick<Product,'id'|'substanceId'|'forms'>, formKey?:string) {
  const form = formKey ? product.forms?.find(row => row?.key === formKey) : undefined
  const imageId = e9Id(form?.image)
  const [substances,images,documents] = await Promise.all([
    substanceIndex(payload,site.id,locale,[product]),
    imageId ? publicImages(payload,site.id,locale,[imageId]) : undefined,
    filesForTarget(payload,site,locale,product.id,formKey ?? null),
  ])
  const photo = imageId && images?.get(imageId)
  return {
    substance:substances.get(e9Id(product.substanceId) ?? 0),
    packaging:e9Text(form?.packaging,2000),inquiry:e9Text(form?.inquiry,2000),
    producedAt:knownProduction(form?.producedAt,form?.productionRef) ? form?.producedAt : undefined,
    image:photo && form && photo.revision === form.imageRevision &&
      (!photo.expiresAt || Date.parse(photo.expiresAt) > Date.now())
      ? {src:photo.src,alt:photo.alt || form.name,width:photo.width,height:photo.height} : undefined,
    documents,
  }
}
