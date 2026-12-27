import type { Payload, Where } from 'payload'
import { liveSite, moduleEnabled } from '../../access/publicSite'
import { searchThumbnail, type SearchHit } from '../../components/site/search-model'
import type { Site } from '../../payload-types'
import { publicBrand } from '../builder/brand-identity'
import { brandProjection } from '../builder/editorial-image'
import { publicImages } from '../builder/footage-public'
import { resolveImage, validImageBlock } from '../builder/image-slots'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { groupBinding, groupLayout, groupPageMatches } from '../design/group-layout'
import type { Locale } from '../design/public-model'
import { planLayout } from '../design/registry'
import type { IndexEntry } from '../discovery/projection'
import { bulletinProjection } from './bulletins'
import { expandModules } from './context'
import { newsCategory, postIdentity, visiblePost } from './news'
import { newsCovers } from './news-covers'
import { groupStoryCover } from './group-news'
import { productCovers } from './product-covers'
import { pageRouteEnabled } from './routes'

type Thumb = NonNullable<SearchHit['image']>
type RecordVersion = { id:number; site:unknown; updatedAt:string; _status?:unknown }

// Never add a record to the search result. Only the anonymous, already
// filtered page of hits can nominate a record and its exact published version.
export async function groupSearchImages(payload:Payload, site:Site, lang:Locale, hits:readonly IndexEntry[]) {
  const images = new Map<string,Thumb>()
  const products = hits.filter(row => row.kind === 'product' && moduleEnabled(site,'products'))
  const posts = hits.filter(row => row.kind === 'post' && moduleEnabled(site,'news') && newsCategory(row.category))
  const pages = hits.filter(row => row.kind === 'page')
  if (site.designVersion !== 'v1' || !(products.length || posts.length || pages.length)) return images
  const base = { overrideAccess:false, draft:false, depth:0, locale:lang, fallbackLocale:false,
    context:{ publicSiteScope:site.id }, pagination:false, limit:0 } as const
  const scope:Where = {and:[liveSite,{id:{equals:site.id}},{slug:{equals:site.slug}}]}
  const {docs:brands} = await payload.find({...base, collection:'sites', where:scope, limit:2,
    context:{...base.context,...brandProjection}, select:{brandIdentity:true,updatedAt:true}})
  const brand = brands[0]
  if (brands.length !== 1 || brand.id !== site.id || brand.updatedAt !== site.updatedAt ||
      (await publicBrand(payload,{...brand}))?.key !== 'group') return images

  const where = (rows:IndexEntry[]):Where => ({and:[{site:{equals:site.id}},{_status:{equals:'published'}},
    {id:{in:[...new Set(rows.map(hit => hit.id))]}}]})
  const current = (rows:IndexEntry[], doc:RecordVersion) => doc.site === site.id && doc._status === 'published' &&
    rows.some(hit => hit.id === doc.id && hit.updatedAt === doc.updatedAt)
  const identity = {site:true,_status:true,updatedAt:true} as const
  const [catalogue,articles,documents] = await Promise.all([
    products.length ? payload.find({...base,collection:'products',where:where(products),
      select:{...identity,name:true,image:true,imageRevision:true}}) : null,
    posts.length ? payload.find({...base,collection:'posts',where:where(posts),context:{...base.context,...bulletinProjection},
      select:{...postIdentity,updatedAt:true,coverImage:true,coverRevision:true,newsSource:true}}) : null,
    pages.length ? payload.find({...base,collection:'pages',where:where(pages),
      select:{...identity,title:true,slug:true,isHome:true,pageRole:true,leadMode:true,layout:true}}) : null,
  ])

  const items = (catalogue?.docs ?? []).filter(row => current(products,row) && hasVisiblePublicationText(row.name))
  const news = (articles?.docs ?? []).filter(row => current(posts,row) && newsCategory(row.category) &&
    row.bulletin == null && visiblePost(row,site.id,lang))
  const enabledModules = expandModules(site)
  const leads = (documents?.docs ?? []).flatMap(row => {
    if (!current(pages,row) || row.isHome || !row.pageRole || row.pageRole === 'home' ||
        !pageRouteEnabled(site,row.slug,false) || !hasVisiblePublicationText(row.title)) return []
    const plan = planLayout({layout:row.layout ?? [],pageRole:row.pageRole,leadMode:row.leadMode ?? 'auto',locale:lang,enabledModules})
    const block = plan.blocks[0]
    const template = groupLayout(plan.blocks,false,lang)
    if (!template?.sections[0]?.asset || !groupPageMatches(template,row.slug,row.pageRole) ||
        !block || plan.leadKey !== block.key || plan.finder || !validImageBlock(block.fields)) return []
    // Search has a single source. A suppressed device or a different approved
    // crop file cannot be filled by another device's rendition.
    const views = (['desk','tablet','phone'] as const).map(device => resolveImage(block.fields,'media',lang,device))
    const [view] = views
    if (views.some(item => item.unavailable || item.media !== view.media || item.alt !== view.alt)) return []
    return [{id:row.id,template,block,view}]
  })
  const media = [...new Set(leads.flatMap(({view}) => view.media ? [view.media] : []))]
  const [productPictures,newsPictures,files] = await Promise.all([
    productCovers(payload,site.id,lang,items), newsCovers(payload,site.id,lang,news), publicImages(payload,site.id,lang,media),
  ])
  for (const post of news) {
    const picture = groupStoryCover(post,lang,newsPictures.get(post.id))
    if (picture) newsPictures.set(post.id,picture)
  }
  const pagePictures = new Map<number,Thumb>()
  for (const {id,template,block,view} of leads) {
    const file = view.media && files.get(view.media)
    const photo = file && (!file.expiresAt || Date.parse(file.expiresAt) > Date.now())
      ? {src:file.src,alt:view.alt ?? file.alt} : undefined
    const { image } = groupBinding(template,block,{image:photo && {...photo,tablet:photo,phone:photo}})
    if (image && 'tablet' in image && image.src && hasVisiblePublicationText(image.alt) &&
        image.src === image.tablet?.src && image.src === image.phone?.src) {
      pagePictures.set(id,{src:image.src,alt:image.alt})
    }
  }

  // Media checks can span a withdrawal. Do not return an earlier cover if
  // its owner changed, expired, or stopped being public during the read.
  async function attach(rows:IndexEntry[], collection:'products'|'posts'|'pages', covers:ReadonlyMap<number,Thumb>) {
    if (!covers.size) return
    const {docs} = await payload.find({...base,collection,where:where(rows),select:identity})
    for (const hit of rows) {
      if (!docs.some(doc => doc.id === hit.id && current([hit],doc))) continue
      if (hit.kind === 'post' && !news.some(row => row.id === hit.id && visiblePost(row,site.id,lang))) continue
      const image = searchThumbnail(covers.get(hit.id),hit.kind === 'page' ? 'page' : hit.kind === 'product' ? 'product' : 'post')
      if (image) images.set(hit.href,image)
    }
  }
  await Promise.all([attach(products,'products',productPictures),attach(posts,'posts',newsPictures),attach(pages,'pages',pagePictures)])
  if (images.size) {
    const latest = await payload.find({...base,collection:'sites',where:scope,limit:2,select:{updatedAt:true}})
    if (latest.docs.length !== 1 || latest.docs[0].id !== site.id || latest.docs[0].updatedAt !== site.updatedAt) images.clear()
  }
  return images
}
