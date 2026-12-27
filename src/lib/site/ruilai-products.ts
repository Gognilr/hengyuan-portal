import { cache } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { RuilaiLinks, RuilaiOwner } from '../../components/site/ruilai-d/model'
import type { Locale } from '../design/public-model'
import type { Product } from '../../payload-types'
import { publicImages } from '../builder/footage-public'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { e9Id, e9Scope, projectApplications, publicFormNames } from './applications'
import { addressableProducts, productFormHref, productPath } from './product-routes'
import { pageRouteEnabled } from './routes'
import { productCovers } from './product-covers'
import { substanceIndex } from './delivery-read'

type Uses = NonNullable<RuilaiLinks['uses']>
type ProductLinks = Pick<RuilaiLinks,'maleic'|'solid'|'isobutane'|'propane'|'c5'|'maleicIdentity'>
type StoryLinks = Pick<RuilaiLinks,'wind'|'yacht'|'coating'>

function scope(site:RuilaiOwner,lang:Locale) {
  if (site.designVersion==='v1' && site.identity?.key==='ruilai') return e9Scope(site,lang)
}

const anonymous = (id:number,lang:Locale) => ({
  draft:false, depth:0, overrideAccess:false, locale:lang, fallbackLocale:false,
  context:{publicSiteScope:id}, limit:0, pagination:false,
} as const)

// Read the whole published set before eliminating duplicates. An application
// can remain accessible after its last related product has been withdrawn.
export async function readRuilaiApplications(site:RuilaiOwner,lang:Locale):Promise<Uses> {
  const owner = scope(site,lang)
  if (!owner) return []
  const payload = await getPayload({config})
  const base = anonymous(owner.siteId,lang)
  const {docs} = await payload.find({...base,collection:'pages',sort:'id',
    where:{site:{equals:owner.siteId},_status:{equals:'published'},slug:{like:'applications/'}},
    select:{site:true,slug:true,title:true,_status:true,isHome:true,featureKind:true,pageHero:{summary:true}}})
  const entries = projectApplications({site,locale:lang,pages:docs,products:[]}).applications
  if (!entries.length) return []
  const redirects = await payload.find({...base,collection:'redirects',context:{...base.context,discoveryRedirect:true},
    where:{site:{equals:owner.siteId},active:{equals:true},from:{in:docs.map(row=>'/'+row.slug)}},
    select:{site:true,from:true}})
  const paths = new Map(docs.map(row=>[row.id,row.slug]))
  return entries.flatMap(({id,href,title,summary})=>{
    const slug = paths.get(id)
    return slug && hasVisiblePublicationText(title) && pageRouteEnabled(site,slug,false) &&
      !redirects.docs.some(row=>row.site===owner.siteId && row.from==='/'+slug)
      ? [{id,href,title,summary,slug}] : []
  })
}

// These slots only choose the R14 artwork. Product relationships always come
// from projectApplications, never from a title, a slug or this presentation map.
export function ruilaiUseLinks(uses:Uses = []):StoryLinks {
  const unique = (paths:string[],titles:string[]) => {
    const named = uses.filter(row=>paths.includes(row.slug))
    const matches = named.length ? named : uses.filter(row=>titles.includes(row.title))
    return matches.length===1 ? matches[0].href : undefined
  }
  return {
    wind:unique(['applications/wind','applications/wind-blades','applications/wind-blade'],['风电叶片','Wind blades']),
    yacht:unique(['applications/yacht','applications/boatbuilding','applications/marine'],['船艇制造','Boatbuilding']),
    coating:unique(['applications/coating','applications/coatings','applications/protective-coatings'],['防护涂料','Protective coatings']),
  }
}

const productSlots = cache(async (id:number,slug:string,lang:Locale):Promise<ProductLinks> => {
  const payload = await getPayload({config})
  const {docs} = await payload.find({...anonymous(id,lang),collection:'products',
    where:{site:{equals:id},_status:{equals:'published'}},
    select:{site:true,slug:true,name:true,_status:true,entryKind:true,substanceId:true,forms:{key:true,name:true}}})
  const products = addressableProducts(docs,id).filter(row=>row.entryKind!=='service' && hasVisiblePublicationText(row.name))
  const substances = await substanceIndex(payload,id,lang,products)
  const origin = '/sites/'+slug
  function slot(slugs:string[],name:RegExp,cas?:string) {
    const candidates = products.filter(row=>{
      if (!slugs.includes(row.slug) || !name.test(row.name.trim())) return false
      const substance = substances.get(row.substanceId ?? 0)
      if (row.substanceId && !substance) return false
      return !substance?.cas || substance.cas===cas
    })
    const row = candidates.length===1 ? candidates[0] : undefined
    const path = row && productPath(row.slug)
    return row && path ? {row,href:origin+path+(lang==='en'?'?lang=en':'')} : undefined
  }
  const maleic = slot(['sg','maleic-anhydride'],/^(?:顺酐|顺丁烯二酸酐|maleic anhydride)(?:$|[ （(])/i,'108-31-6')
  const identity = substances.get(maleic?.row.substanceId ?? 0)
  const forms = [...publicFormNames(maleic?.row.forms)].filter(([,name])=>
    /^(?:固酐|固态顺酐|solid maleic anhydride|solid form)(?:$|[ ·（(])/i.test(name))
  return {
    maleic:maleic?.href,
    maleicIdentity:identity?.cas==='108-31-6'
      ? {cas:identity.cas,formula:identity.formula,mass:'98.06'} : undefined,
    solid:maleic && forms.length===1 ? productFormHref(maleic.href,forms[0][0]) : undefined,
    isobutane:slot(['ydw','isobutane'],/^(?:异丁烷|isobutane)(?:$|[ （(])/i,'75-28-5')?.href,
    propane:slot(['bw','propane'],/^(?:丙烷|propane)(?:$|[ （(])/i,'74-98-6')?.href,
    c5:slot(['tw','c5','c5-fraction'],/^(?:碳五|c5)(?:$|[ （(])/i)?.href,
  }
})

export async function readRuilaiProducts(site:RuilaiOwner,lang:Locale):Promise<ProductLinks> {
  const owner = scope(site,lang)
  return owner?.productsEnabled ? productSlots(owner.siteId,site.slug,lang) : {}
}

// An editorial replacement takes precedence, including a withdrawn or
// out-of-date binding. Never substitute the parent picture for a form.
export async function readRuilaiCovers(site:RuilaiOwner,lang:Locale,products:readonly Product[]) {
  const images = new Map<string,{src:string;alt:string}|null>()
  const owner = scope(site,lang)
  if (!owner?.productsEnabled) return images
  const publicRows = addressableProducts(products,owner.siteId)
  const parents = publicRows.filter(row=>row.image!=null || row.imageRevision!=null)
  const forms = publicRows.flatMap(row=>{
    const active = publicFormNames(row.forms)
    return (row.forms ?? []).flatMap(form=>active.has(form.key) && (form.image!=null || form.imageRevision!=null)
      ? [{form,key:row.id+'/'+form.key}] : [])
  })
  if (!parents.length && !forms.length) return images
  const payload = await getPayload({config})
  const ids = new Set(forms.flatMap(({form})=>e9Id(form.image) ? [Number(form.image)] : []))
  const [covers,photos] = await Promise.all([
    productCovers(payload,owner.siteId,lang,parents),publicImages(payload,owner.siteId,lang,[...ids]),
  ])
  for (const row of parents) {
    const image = covers.get(row.id)
    images.set(row.id+'/',image ? {src:image.src,alt:image.alt || row.name} : null)
  }
  for (const {form,key} of forms) {
    const photo = photos.get(form.image ?? 0)
    images.set(key,photo && photo.revision===form.imageRevision &&
      (!photo.expiresAt || Date.parse(photo.expiresAt)>Date.now()) ? {src:photo.src,alt:photo.alt || form.name} : null)
  }
  return images
}
