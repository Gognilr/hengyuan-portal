import { createHash } from 'node:crypto'
import { getPayload, type PayloadRequest, type Where } from 'payload'
import type { Page, Site } from '../../payload-types'
import { can, positiveId, scopes } from '../../access/policy'
import { publicCopyright } from '../builder/filing-contract'
import { publicChannels } from '../builder/channel-public'
import { rankNews, type NewsRules } from '../builder/news-contract'
import { publicNewsRules } from '../builder/news-display-store'
import config from '@payload-config'
import type { PortalPageProps, PortalSite, PortalMenu, PortalItem, PortalSearch, PlacedImage, ImageView, BlockBinding, Locale } from '../design/public-model'
import { displayFor, positionsFootage, pickKeys, publicDisplay, editorial, usesContacts, usesMemberDirectory } from '../design/showcase'
import { displayDepartments } from '../builder/display-options'
import { publishedFacts } from '../builder/enterprise-public'
import { selectedSpecifications } from '../design/portable-sections'
import { specificationProducts } from './section-specifications'
import { productShowcase } from './product-showcase'
import { publicContacts } from '../intake/public'
import { isProductGrid, newsLayoutFor, planLayout, type ProductGrid } from '../design/registry'
import { ruilaiLayout } from '../design/ruilai-layout'
import { ruilaiLinks } from './ruilai-read'
import { carbonLayout } from '../design/carbon-layout'
import { carbonDirectory, carbonFeature, carbonLinks } from './carbon-read'
import { groupBinding, groupLayout, groupPageMatches } from '../design/group-layout'
import { enterprisePreview, publishedEnterprise } from '../builder/enterprise-public'
import { resolveDesign } from '../design/resolve'
import { record, records, words } from '../design/text'
import { sharedDocuments } from '../builder/sharing-public'
import { getSiteBySlug, getSitePage, getSiteJobs, getSiteCertificates, getSiteDocuments } from '../portal-data'
import { relId } from '../trust/records'
import { canReadPage, expandModules } from './context'
import { approvedDestinations } from '../builder/navigation-destinations'
import { visitorMenu } from './public-navigation'
import { encodeRouteSlug, pageRouteEnabled, readablePageSlug, routeEnabled, validSlug } from './routes'
import { publicModulePath } from './module-path'
import { newsCategory, newsDate, newsLabel, postIdentity, visiblePost } from './news'
import { bulletinColumns, bulletinProjection, bulletinWindow, eligibleBulletins, noticeFields } from './bulletins'
import { newsCovers } from './news-covers'
import { groupNewsDate, groupNewsLabel, groupStoryCover } from './group-news'
import { carbonStoryCover } from './carbon-stories'
import { ruilaiNewsLabel, ruilaiStoryCover } from './ruilai-news'
import { publicGroupLinks } from './group-links'
import { projectApplications } from './applications'
import { catalogueFacets, catalogueTerms, catalogueTree, catalogueView, selectCatalogue, type CatalogueCategory, type CatalogueView } from './catalogue-contract'
import { listingHref } from '../../components/site/operation-paths'
import { productCovers } from './product-covers'
import { addressableProducts, productPath } from './product-routes'
import { liveSite } from '../../access/publicSite'
import { privateMediaDir } from '../../access/mediaStorage'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { photoProjection, validPhotoText } from '../builder/editorial-image'
import { availableSiteImage, readSiteImageMap, siteImageCandidate, siteImageSelect, type SiteImageChoice } from '../builder/media-picker'
import { scoped, type Issue } from '../builder/command-utils'
import { imageIssues } from '../builder/page-images'
import { getRevision } from '../builder/store'
import { resolveImage, slotsOf } from '../builder/image-slots'

type Row = Readonly<Record<string,unknown>>
type ProductIndex = { key:string; view:CatalogueView; gallery:boolean; grid?:ProductGrid; limit:number }
const num = (v: unknown) => Number(relId(v))
function dimensions(width: unknown, height: unknown) {
  if (typeof width !== 'number' || !Number.isSafeInteger(width) || width < 1 ||
      typeof height !== 'number' || !Number.isSafeInteger(height) || height < 1) return {}
  return { width, height }
}
const publicFields = ['blockType','blockKey','version','variant','motion','tone','density','title','body','source','limit','showcase']

type View = ReturnType<typeof resolveImage>
type Selection = {
  desk: View; tablet: View; phone: View
  location?: { key: 'left' | 'right'; title: string; target?: number }
}

function selectedImages(block: Row, lang: Locale) {
  const result: Selection[] = []
  for (const slot of slotsOf(block)) {
    let location: Selection['location']
    if (slot !== 'media') {
      const key = slot === 'locations.left.media' ? 'left' : 'right'
      const rows = records(block.locations).filter(row => row.key === key)
      const title = words(record(rows[0]?.title)?.[lang])
      if (rows.length !== 1 || !hasVisiblePublicationText(title)) continue
      const target = rows[0].targetPageId
      location = { key, title, target: typeof target === 'number' && Number.isSafeInteger(target) && target > 0 ? target : undefined }
    }
    result.push({ location, desk: resolveImage(block, slot, lang, 'desk'),
      tablet: resolveImage(block, slot, lang, 'tablet'), phone: resolveImage(block, slot, lang, 'phone') })
  }
  return result
}

function placedImage(selection: Selection, media: ReadonlyMap<number, ImageView>, used:Set<number>): PlacedImage | undefined {
  function view(choice: View): ImageView | null {
    const file = choice.media && !choice.unavailable ? media.get(choice.media) : undefined
    if (!file || !choice.media) return null
    const alt = words(choice.alt ?? file.alt)
    if (!hasVisiblePublicationText(alt) || !validPhotoText(alt,160)) return null
    used.add(choice.media)
    return { ...file, alt, focalX: choice.x, focalY: choice.y }
  }
  const desk = view(selection.desk), tablet = view(selection.tablet), phone = view(selection.phone)
  if (!desk && !tablet && !phone) return
  return desk ? { ...desk, tablet, phone } : { src: null, alt: '', tablet, phone }
}

/** Never hand raw nested relationships or user-supplied URLs to a client. The new
 * v1 compiler emits five native block types. Legacy content remains on its own route. */
function fields(input: Row) {
  return Object.fromEntries(publicFields.filter(k => input[k] != null).map(k =>
    [k,k==='showcase' ? publicDisplay(input[k]) : input[k]]))
}

type ProjectedSite = Site & Pick<PortalSite,'identity'|'registration'|'filingPending'>
type PreviewInput = { req:PayloadRequest; site:ProjectedSite; page:Page }
type Projection = {
  layoutProblems?: string[]
  props:PortalPageProps
  dependencies:unknown
  pageRevisions:Record<string,number>
  media:Map<number,SiteImageChoice>
  imageLanguageIssues:Issue[]
}

/** Called only with the authorized saved page and strict-language site. The
 * caller binds and rechecks the candidate before issuing any resource URL. */
export async function projectPreview(req:PayloadRequest, site:ProjectedSite, page:Page, lang:Locale,
  action:'preview'|'publish'|'edit' = 'preview'):
  Promise<Projection | null> {
  if (!positiveId(site.id) || !positiveId(page.id) || num(page.site) !== site.id ||
      !can(req.user,action,site.id,'pages',page.id,lang) || !canReadPage(req.user,site.id,page.id,lang) ||
      !pageRouteEnabled(site,page.slug,!!page.isHome) || (lang === 'en' && !site.enabledModules?.bilingual)) return null
  return readPortalProjection(site.slug,page.slug,lang,false,false,{req,site,page})
}

// The comparison frame reads anonymously. Its version marker must depend
// solely on published records, never on a draft or an editor's session.
export function publicPageStamp(site:Pick<Site,'id'|'updatedAt'>, page:Pick<Page,'id'|'updatedAt'>, lang:Locale) {
  return createHash('sha256').update(JSON.stringify([site.id,site.updatedAt,page.id,page.updatedAt,lang])).digest('hex')
}

export async function getPublicSitePage(slug: string, path: string, lang: Locale):
  Promise<(PortalPageProps & {publicPageId:number;publicVersion:string}) | null> {
  if (!readablePageSlug(path,path === 'home')) return null
  const result = await readPortalProjection(slug,path,lang,false)
  return result && positiveId(result.pageId) && result.publicVersion
    ? {...result.props,publicPageId:result.pageId,publicVersion:result.publicVersion} : null
}

/** Dedicated routes have no CMS Page. The caller still has to authorize and
 * read the actual record on a detail route; this returns chrome only. */
export async function getPublicSiteShell(slug: string, lang: Locale, path: string): Promise<PortalSite | null> {
  const route = publicModulePath(path)
  if (!route) return null
  // The two existing V1 list routes retain their original shell behavior.
  // Newly wired specialist routes use explicitly published localized branding.
  const strictModule = path !== '/products' && path !== '/news'
  // Keep the framework's original segment for identity. Encode only when
  // emitting links, including when the original segment contains Unicode.
  return (await readPortalProjection(slug, path.slice(1), lang, true, strictModule))?.props.site ?? null
}

/** No Page (including the failed resource) can authorize error-page chrome.
 * The empty path is reserved for this anonymous, shell-only projection. */
export async function getPublicErrorShell(slug:string, lang:Locale): Promise<PortalSite | null> {
  return (await readPortalProjection(slug,'',lang,true,true))?.props.site ?? null
}

// The navigation preview overlays only a server-resolved menu on the public
// home route. Neither the draft homepage nor its draft files are read here.
type MenuPreview = { siteId:number; updatedAt:string; navigation:Record<string,unknown>[] }
export async function projectNavigationPreview(slug:string,lang:Locale,overlay:MenuPreview) {
  return readPortalProjection(slug,'home',lang,false,false,undefined,overlay)
}

async function readPortalProjection(slug: string, path: string, lang: Locale, moduleList: boolean,
  strictModule = false, preview?:PreviewInput, overlay?:MenuPreview): Promise<(Projection & { pageId:number|null;publicVersion?:string }) | null> {
  if (!validSlug(slug)) return null
  const errorShell = moduleList && path === ''
  const loaded:ProjectedSite | null = preview ? preview.site : errorShell
    ? await getSiteBySlug(slug,lang) : await getSiteBySlug(slug,lang,undefined,path)
  if (loaded?.designVersion !== 'v1' || loaded.slug !== slug || resolveDesign(loaded).kind !== 'v1' || !routeEnabled(loaded,path)) return null
  if (overlay && (loaded.id !== overlay.siteId || loaded.updatedAt !== overlay.updatedAt ||
      loaded.siteStatus !== 'active' || loaded._status !== 'published')) return null
  const site = loaded
  const page:Omit<Page,'id'|'updatedAt'|'createdAt'> & {id:number|null;updatedAt?:string} = moduleList
    ? { id: null, site: site.id, slug:path, title:'', pageRole:'standard', layout:[] }
    : preview ? preview.page : await getSitePage(site.id,path,lang,undefined,slug,true)
  if (!page || !page.pageRole || num(page.site) !== site.id || page.slug !== path || (page.pageRole === 'home') !== (path === 'home') ||
      (!moduleList && (!!page.isHome !== (path === 'home') || (!preview && page._status !== 'published')))) return null

  const payload = preview?.req.payload ?? await getPayload({config})
  const req = preview?.req
  const media = new Map<number,SiteImageChoice>()
  const imageLanguageIssues:Issue[] = []
  const pageRevisions:Record<string,number> = {}
  const channels:Record<string,number> = {}
  const referencesUsed:unknown[] = []
  const dependencies = {channels, references:referencesUsed}
  const publicVersion = !preview && page.id && page.updatedAt
    ? publicPageStamp(site,{id:page.id,updatedAt:page.updatedAt},lang) : undefined
  const root = '/sites/' + slug
  const currentPath = path === 'home' ? '' : '/' + encodeRouteSlug(path)
  const href = (relative: string) => root + relative + (lang === 'en' ? '?lang=en' : '')
  const enabledModules = expandModules(site)
  // Share only the transaction with public lookups, never the actor, headers,
  // draft flags or request context. Each lookup starts with a fresh local req.
  const anonymous = () => req?.transactionID ? {req:{transactionID:req.transactionID}} : {}
  const base = {
    overrideAccess:false, context:{publicSiteScope:site.id}, locale:lang,
    fallbackLocale:false, draft:false, depth:0,
  } as const
  async function live() {
    if (!req) return site
    const {docs} = await payload.find({...anonymous(),...base,collection:'sites',limit:1,
      where:{and:[liveSite,{id:{equals:site.id}},{slug:{equals:slug}}]},
      select:{slug:true,siteStatus:true,_status:true,enabledModules:true,designVersion:true,
        name:true,shortName:true,updatedAt:true}})
    const row = docs[0]
    if (!row || row.id !== site.id || row.slug !== slug || row.siteStatus !== 'active' ||
        row._status !== 'published' || row.designVersion !== 'v1' ||
        (lang === 'en' && (!row.enabledModules?.bilingual || !hasVisiblePublicationText(row.name) ||
          !hasVisiblePublicationText(row.shortName)))) return null
    referencesUsed.push(['site',row.id,row.updatedAt])
    return row
  }
  const visitor = await live()
  const disabledReason = lang === 'en' ? 'This destination is not publicly available.' : '目标尚未公开或当前语言不可用，预览中无法跳转。'
  async function publishedBrand(locale: Locale) {
    const { docs } = await payload.find({
      collection: 'sites', locale, fallbackLocale: false, draft: false, depth: 0, limit: 1, overrideAccess: false,
      where: { and: [liveSite, { id: { equals: site.id } }, { slug: { equals: slug } }] },
      select: { name: true, shortName: true, navigation: true, contact: true, footer: true, updatedAt: true },
    })
    const brand = docs[0]
    if (!brand) return null
    return brand.id === site.id && brand.updatedAt === site.updatedAt &&
      hasVisiblePublicationText(brand.name) && (locale === 'zh' || hasVisiblePublicationText(brand.shortName)) ? brand : null
  }
  const localizedBrand = strictModule ? await publishedBrand(lang) : null
  if (strictModule && !localizedBrand) return null
  const brand = localizedBrand ?? site
  const starterKey = page.isHome && !site.identity?.key && site.starterVersion === 1 ? site.starterKey ?? undefined : undefined
  const shell = {
    designVersion: 'v1', theme: site.theme, themeVersion: site.themeVersion, shell: site.shell,
    ...(starterKey && {starterKey,tagline:words(site.tagline)}),
    colorMode: site.colorMode, brandPrimary: site.brandPrimary, brandAccent: site.brandAccent,
    name: words(brand.name), shortName: words(brand.shortName), enabledModules,
    searchScope: !overlay && !preview && enabledModules.search === true ? slug : undefined,
    identity:site.identity, registration:site.registration, filingPending:site.filingPending,
    channels:await publicChannels(payload,site,lang,moduleList || !hasVisiblePublicationText(page.title) ? undefined : page,!!preview,
      req ? {req,revisions:channels,media} : undefined),
    contact: { phone:words(brand.contact?.phone), email:words(brand.contact?.email),
      address:words(brand.contact?.address), hours:words(brand.contact?.workHours) },
    footerText:publicCopyright(brand.footer?.copyright),
  }
  const missing = !moduleList && lang === 'en' && !hasVisiblePublicationText(page.title)
  const permitted: Where = { and: [{site:{equals:site.id}},{_status:{equals:'published'}}] }
  const plan = planLayout({ layout: missing ? [] : page.layout ?? [], pageRole:page.pageRole, locale:lang,
    catalogStarter:starterKey === 'catalog',
    leadMode:page.leadMode ?? 'auto', enabledModules })
  const chosenLayout = site.identity?.key === 'group' && plan.leadKey && !plan.finder
    ? groupLayout(plan.blocks,!!page.isHome,lang) : undefined
  const ruilaiTemplate = site.identity?.key==='ruilai' && plan.leadKey && !plan.finder
    ? ruilaiLayout(plan.blocks,lang,{slug:page.slug,role:page.pageRole}) : undefined
  const carbonTemplate = site.identity?.key === 'carbon' && plan.leadKey && !plan.finder
    ? carbonLayout(plan.blocks,lang,{slug:page.slug,role:page.pageRole}) : undefined
  if (carbonTemplate?.scene==='CD32' && !enabledModules.procurement) return null
  if (ruilaiTemplate?.scene==='RD11' && !enabledModules.procurement) return null
  const template = chosenLayout && groupPageMatches(chosenLayout,page.slug,page.pageRole) ? chosenLayout : undefined
  // Check the original rows once. The visitor DTO intentionally omits IDs,
  // manual targets and media placement records needed for this preflight.
  const result = (props:PortalPageProps) => ({ props,pageId:page.id,publicVersion,media,pageRevisions,dependencies,imageLanguageIssues,
    ...(preview && {layoutProblems:plan.issues.filter(issue => issue.severity === 'error').map(issue => issue.message)}) })
  const references = new Set<number>()
  const images = new Set<number>()
  const selections = new Map<string, Selection[]>()
  function collect(set: Set<number>, value: unknown) {
    const id = num(value)
    if (Number.isSafeInteger(id) && id > 0) set.add(id)
  }
  const local = (row:Row) => row.targetKind !== 'external' && row.targetKind !== 'site'
  const navigation = records(overlay?.navigation ?? brand.navigation).filter(row => row.hidden !== true && (!errorShell || local(row)))
    .map<Row>(row => errorShell ? {...row,children:records(row.children).filter(local)} : row)
  const contactPages = new Set<number>()
  for (const item of navigation) {
    if (!words(item.label)) continue
    if (item.targetKind === 'page') collect(references,item.pageId)
    for (const child of records(item.children)) {
      if (child.hidden !== true && child.targetKind === 'page' && words(child.label)) collect(references,child.pageId)
    }
  }
  const listLimits:Record<string,number> = Object.create(null)
  for (const b of plan.blocks) {
    const f = b.fields
    const selected = plan.finder && !plan.finderIndexKey && b.key === plan.leadKey ? [] : selectedImages(f, lang)
    if (selected.length) selections.set(b.key, selected)
    for (const choice of selected) {
      for (const view of [choice.desk, choice.tablet, choice.phone]) {
        if (!view.unavailable) collect(images, view.media)
      }
      collect(references, choice.location?.target)
    }
    if (b.type === 'intro' && b.variant !== 'locations') collect(references,f.targetPageId)
    if (b.type === 'contentList') {
      const source = words(f.source)
      listLimits[source] = Math.max(listLimits[source] ?? 0,Number(f.limit))
      if (f.source === 'manual') for (const row of records(f.items).slice(0,req ? Number(f.limit) : undefined)) {
        collect(references,row.pageId)
      }
    }
  }
  // A link becomes live only through a visitor read. A separate, scoped lookup
  // below may supply an authorized label, but never another page's draft URL.
  const targets = new Map<number,PortalItem>()
  const views = new Map<number,ImageView>()
  const lists: Record<string,PortalItem[]> = Object.create(null)
  const pageLimit = listLimits.pages ?? 0
  const pageSelect = {site:true,slug:true,isHome:true,pageRole:true,title:true,_status:true,updatedAt:true} as const
  let publicHome = !req && !errorShell
  if (visitor && (req || references.size || pageLimit || errorShell)) {
    const requested:Where[] = []
    if (references.size) requested.push({id:{in:[...references]}})
    if (req || errorShell) requested.push({isHome:{equals:true}})
    if (errorShell) requested.push({slug:{equals:'home'}})
    const {docs} = await payload.find({...anonymous(),...base,collection:'pages',
      where:pageLimit ? permitted : {and:[permitted,{or:requested}]},
      limit:0,pagination:false,sort:'id',select:pageSelect})
    lists.pages = []
    const ambiguousHome = errorShell && docs.filter(doc => doc.isHome || doc.slug === 'home').length !== 1
    for (const doc of docs) {
      if (errorShell && (!doc.pageRole || (ambiguousHome && doc.isHome))) continue
      if (num(doc.site) !== site.id || doc._status !== 'published' || !hasVisiblePublicationText(doc.title) ||
          (doc.pageRole === 'home') !== !!doc.isHome || !pageRouteEnabled(site,doc.slug,!!doc.isHome) ||
          !pageRouteEnabled(visitor,doc.slug,!!doc.isHome)) continue
      const inList = doc.id !== page.id && lists.pages.length < pageLimit
      if (!inList && !references.has(doc.id) && !doc.isHome) continue
      const target = {title:doc.title,href:href(doc.isHome?'':'/'+encodeRouteSlug(doc.slug))}
      if (doc.isHome) publicHome = true
      if (inList) lists.pages.push(target)
      targets.set(doc.id,target)
      if (doc.pageRole === 'contact') contactPages.add(doc.id)
      if (req) {
        references.add(doc.id)
        referencesUsed.push(['page',doc.id,doc.updatedAt])
      }
    }
  }
  if (req) {
    // Before first publication a pages index can only draw from this language's
    // authorized first-release set. On a live site the index stays public.
    const firstIndex = !visitor && site.siteStatus === 'staging' && pageLimit > 0
    const allowed = [...references].filter(id => canReadPage(req.user,site.id,id,lang))
    const candidates:Where[] = []
    if (allowed.length) candidates.push({id:{in:allowed}})
    if (!publicHome) candidates.push({isHome:{equals:true}})
    if (firstIndex || candidates.length) {
      const {docs} = await payload.find({...scoped(req,lang),collection:'pages',draft:true,
        where:{and:[{site:{equals:site.id}},...(firstIndex ? [] : [{or:candidates}])]},
        limit:0,pagination:false,sort:'id',select:pageSelect})
      const index:PortalItem[] = []
      for (const doc of docs) {
        if (num(doc.site) !== site.id || !canReadPage(req.user,site.id,doc.id,lang)) continue
        const visible = hasVisiblePublicationText(doc.title) && (doc.pageRole === 'home') === !!doc.isHome &&
          pageRouteEnabled(site,doc.slug,!!doc.isHome)
        const inList = visible && firstIndex && doc.id !== page.id && index.length < pageLimit
        if (!inList && !references.has(doc.id) && !doc.isHome) continue
        if (doc.id !== page.id) pageRevisions['page/' + doc.id] = await getRevision(req,'page',doc.id)
        if (!visible || targets.has(doc.id)) continue
        const disabled = {title:doc.title,disabledReason}
        if (inList) index.push(disabled)
        if (doc.pageRole === 'contact') contactPages.add(doc.id)
        targets.set(doc.id,disabled)
        referencesUsed.push(['unpublished',doc.id,doc.updatedAt])
      }
      if (firstIndex) lists.pages = index
    }
  }
  const imageView = (image:SiteImageChoice) => ({
    src:image.src,alt:image.alt,...dimensions(image.width,image.height),
  })
  const selectedMedia = req ? await readSiteImageMap(req,String(site.id),lang,images) : undefined
  if (selectedMedia) {
    // Report untranslated images before narrowing the file capability to the
    // views that actually pass alt-text and placement checks.
    imageLanguageIssues.push(...imageIssues(records(page.layout),selectedMedia,lang)
      .filter(issue => issue.code === 'MISSING_TRANSLATION'))
    for (const [id,image] of selectedMedia) views.set(id,imageView(image))
  } else if (images.size) {
    const {docs} = await payload.find({...base, context:{...base.context,...photoProjection},
      collection:'media',where:{id:{in:[...images]}},limit:0,pagination:false,select:siteImageSelect})
    const project = async (file: typeof docs[number]) => {
      if (!images.has(file.id)) return
      const candidate = siteImageCandidate(file, String(site.id), lang)
      if (!candidate) return
      try {
        const image = await availableSiteImage(privateMediaDir(), candidate)
        if (image) views.set(file.id,imageView(image))
      } catch {
        // Missing or unreadable originals leave this placement in its text state.
      }
    }
    // Each file is checked against its recorded digest once per request.
    for (let i = 0; i < docs.length; i += 8) await Promise.all(docs.slice(i, i + 8).map(project))
  }
  // A staging site may already have independently approved products/posts.
  // Keep the same published filter and ordering; never draw from queue drafts.
  function listScope(collection:'products'|'product-categories'|'posts') {
    if (visitor) return {...anonymous(),...base}
    if (!req || site.siteStatus === 'paused' ||
        !scopes(req.user,'read',collection).some(g => g.site === site.id && (!g.locale || g.locale === lang))) return
    return {...scoped(req,lang),draft:false as const}
  }
  const productLists = new Map<string,PortalItem[]>()
  const categoryLinks:PortalMenu[] = []
  const options: {value:string;label:string}[] = []
  let hasServices = false
  const finderEnabled = !missing && (plan.finder || plan.blocks.some(b=>displayFor(b)?.kind==='usageFinder'))
  const indexes = plan.blocks.flatMap<ProductIndex>(block => {
    const {fields:f} = block
    if (block.type === 'featuredProducts') {
      return [{key:block.key,view:{featuredOnly:true},gallery:true,limit:positiveId(f.maxItems) ? f.maxItems : 6}]
    }
    if (block.type !== 'contentList' || f.source !== 'products') return []
    const view = catalogueView(f.catalogView)
    if (!view) return []
    const grid = isProductGrid(block.variant) ? block.variant : undefined
    const gallery = !!grid || block.variant === 'gallery' || (page.leadMode === 'gallery' && block === plan.blocks[0])
    return [{key:block.key,view,gallery,grid,limit:Number(f.limit)}]
  })
  const products = (indexes.length || finderEnabled) && enabledModules.products &&
    (!visitor || visitor.enabledModules?.products === true) ? listScope('products') : undefined
  if (products) {
    // Check the complete owner set before language, category or display limits.
    // An exact duplicate with a missing translation is still ambiguous.
    const {docs} = await payload.find({...products,collection:'products',where:permitted,
      sort:['name','id'],limit:0,pagination:false,select:{site:true,slug:true,name:true,_status:true,updatedAt:true,
        applications:true,summary:true,entryKind:true,featured:true,catalogueOrder:true,featuredOrder:true,category:true,
        ...((plan.finderIndexKey || indexes.some(index=>index.grid)) && {seriesCode:true as const}),
        image:true,imageRevision:true,focalX:true,focalY:true,mobileFocalX:true,mobileFocalY:true,
        ...(finderEnabled && visitor && {forms:{key:true as const,name:true as const}})}})
    const rows = addressableProducts(docs,site.id).filter(row => hasVisiblePublicationText(row.name) &&
      (visitor || req && can(req.user,'read',site.id,'products',row.id,lang)))
    const categories:(CatalogueCategory & {slug:string})[] = []
    const categoryScope = rows.length && (plan.finderIndexKey || indexes.some(({view,grid}) =>
      view.categoryId || view.order === 'category' || grid === 'categoryFourCol'))
      ? listScope('product-categories') : undefined
    if (categoryScope) {
      const categoryRows = await payload.find({...categoryScope,collection:'product-categories',
        where:{site:{equals:site.id}},sort:['sortOrder','id'],limit:0,pagination:false,
        select:{site:true,name:true,slug:true,parentId:true,sortOrder:true}})
      for (const category of categoryRows.docs) {
        if (num(category.site) === site.id && words(category.slug) && hasVisiblePublicationText(category.name) &&
            (visitor || req && can(req.user,'read',site.id,'product-categories',category.id))) {
          categories.push({...category,slug:words(category.slug)})
        }
      }
      if (plan.finderIndexKey) {
        for (const {category,path} of catalogueTree(categories).values()) {
          const label = path.map(row => words(row.name)).join(' / ')
          if (req) referencesUsed.push(['category',category.id,category.slug,label,category.sortOrder])
          categoryLinks.push(req || overlay ? {label,href:'',disabledReason}
            : {label,href:listingHref(root+'/products',lang,{category:category.slug})})
        }
      }
    }
    const cardCategories = indexes.some(index=>index.grid === 'categoryFourCol') ? catalogueTree(categories) : undefined
    const selectedIndexes = indexes.map(index => ({...index,
      rows:selectCatalogue(rows,categories,index.view,lang).slice(0,index.limit)}))
    // A rows-only block cannot mint a grant, even when another block uses the
    // same product. Resolve the union of the independently selected galleries.
    const illustrated = selectedIndexes.flatMap(index => index.gallery ? index.rows : [])
    const covers = await productCovers(payload,site.id,lang,illustrated,req ? {req,media} : undefined)
    for (const index of selectedIndexes) {
      productLists.set(index.key,index.rows.map(row => {
        if (req) referencesUsed.push(['product',index.key,row.id,row.updatedAt])
        const category = index.grid === 'categoryFourCol' ? cardCategories?.get(num(row.category))?.category : undefined
        if (req && category) referencesUsed.push(['category',category.id,category.slug,category.name,category.sortOrder])
        return {title:row.name,summary:words(row.summary),image:index.gallery ? covers.get(row.id) : undefined,
          ...(category && {eyebrow:words(category.name)}),
          ...((index.grid || index.key === plan.finderIndexKey) && row.entryKind !== 'service' && 'seriesCode' in row &&
            {seriesCode:words(row.seriesCode)}),
          ...(visitor ? {href:href(productPath(row.slug)!)} : {disabledReason})}
      }))
    }
    if (finderEnabled && rows.length) {
      hasServices = rows.some(row => row.entryKind === 'service')
      // A topic may apply to one delivery form only. Use the same published
      // relationship graph and distinct page: IDs as the full catalogue.
      if (visitor) {
        const pages = await payload.find({...anonymous(),...base,collection:'pages',limit:0,pagination:false,sort:'id',
          where:{and:[permitted,{featureKind:{equals:'application'}}]},
          select:{site:true,_status:true,featureKind:true,relatedProducts:true,slug:true,title:true,
            applicationForms:true,isHome:true,pageHero:{summary:true}}})
        const graph = projectApplications({site:visitor,locale:lang,pages:pages.docs,products:rows})
        for (const topic of graph.applications) {
          if (topic.products.length) options.push({value:'page:'+topic.id,
            label:[topic.title,topic.summary,'#'+topic.id].filter(Boolean).join(' · ')})
        }
      }
      for (const {key,label} of catalogueFacets(rows)) {
        if (hasVisiblePublicationText(label)) options.push({value:key,label})
      }
    }
  }
  // Resolve shared references once per site and language. All placements use
  // the same immutable projection. Only selected rows enter the page model.
  const shows = plan.blocks.flatMap(b=>displayFor(b) ?? [])
  const certificates = shows.some(s=>s.kind==='honorsCredentials') && enabledModules.certificates &&
    visitor?.enabledModules?.certificates ? await getSiteCertificates(site.id,lang) : []
  const library = shows.some(s=>s.kind==='resourceSearch') && enabledModules.downloads &&
    visitor?.enabledModules?.downloads && !req && !overlay &&
    ((await getSiteDocuments(site.id,lang)).length || (await sharedDocuments(payload,String(site.id),slug,lang)).length)
    ? root+'/downloads' : undefined
  const facts = shows.some(s=>s.facts?.length) ? await publishedFacts(payload,site.id,lang,req) : []
  const departments = shows.some(s=>usesContacts(s.kind)) ?
    req ? await displayDepartments(req,{...site},lang) : await publicContacts(site.id,lang) : []
  const specificationIds = new Set(shows.flatMap(s=>s.specification ? [Number(s.specification.productId)] : []))
  const specificationRows = specificationIds.size && enabledModules.products && (!visitor || visitor.enabledModules?.products===true)
    ? await specificationProducts(payload,site.id,lang,specificationIds,req) : []
  const sampleLimit = Math.max(0,...shows.map(s=>s.kind==='samples' ? s.sampleLimit??5 : 0))
  const showcase = sampleLimit>0 && enabledModules.products && (!visitor || visitor.enabledModules?.products===true)
    ? await productShowcase(visitor ?? site,lang,req,media,false,sampleLimit) : undefined
  const featured = showcase?.featured ?? []
  const sources=shows.some(s=>s.citation) && (visitor || req)
    ? await approvedDestinations(payload,{id:site.id,slug:site.slug},lang,req) : undefined
  if(req && sources) referencesUsed.push(['sources',sources.revision,sources.choices.map(r=>[r.linkId,r.href])])
  const articleIds = new Set(shows.flatMap(s=>s.article ? [s.article] : []))
  const articles = new Map<number,PortalMenu>()
  let newsRules:NewsRules|undefined
  const notices:Record<'notices'|'tenders',PortalItem[]>={notices:[],tenders:[]}
  const needBulletins=shows.some(s=>s.kind==='notices'||s.kind==='tenders') ||
    plan.blocks.some(b=>b.variant==='procurementSplit' && b.fields.source==='procurement')
  const openJobs:PortalItem[]=[]
  if (!req && !overlay && shows.some(s=>s.kind==='hiring') && visitor?.enabledModules?.careers && enabledModules.careers) {
    for (const row of await getSiteJobs(site.id,lang)) {
      if (row.status!=='open'||row.isExpired||!(Date.parse(row.deadline)>Date.now())||
          row.opensAt && !(Date.parse(row.opensAt)<=Date.now())) continue
      openJobs.push({title:row.title,href:href('/careers')+(lang==='en'?'&':'?')+'job='+row.id})
    }
  }
  const publicNotices:PortalItem[] = []
  for (const topic of ['news','procurement'] as const) {
    const disclosures = template?.scene === 'GD47' && topic === 'procurement'
    if (!enabledModules[topic] || (!listLimits[topic] && !disclosures && !(needBulletins && topic==='procurement') && !(topic==='news' && articleIds.size))) continue
    const posts = listScope('posts')
    if (!posts) continue
    const categories = topic === 'news' ? ['company_news','industry_news'] : ['procurement','disclosure']
    const {docs} = await payload.find({...posts,collection:'posts',where:{and:[permitted,{category:{in:categories}}]},
      ...(visitor && topic === 'procurement' && {context:{...base.context,...bulletinProjection}}),
      sort:['-publishedAt','-id'],limit:0,pagination:false,select:{...noticeFields,...postIdentity,summary:true,
        updatedAt:true,recommended:true,coverImage:true,coverRevision:true,newsSource:true}})
    const candidates = !visitor && topic === 'procurement' ? eligibleBulletins(docs,site.id,lang) : docs
    const rows = candidates.filter(post => visiblePost(post,site.id,lang) && categories.includes(post.category) &&
      (visitor || req && can(req.user,'read',site.id,'posts',post.id,lang)))
    if (needBulletins && topic==='procurement') {
      for(const row of rows) {
        const key=row.category==='disclosure'?'notices':'tenders'
        if(bulletinWindow(row,lang)?.archived || notices[key].length>=12) continue
        notices[key].push({title:row.title,date:newsDate(row.publishedAt),
          ...(!req && !overlay && visitor ? {href:href('/news/'+encodeURIComponent(row.slug))} : {disabledReason})})
        if(req) referencesUsed.push(['notice',row.id,row.updatedAt])
      }
      if(!listLimits[topic]&&!disclosures) continue
    }
    if (disclosures) {
      for (const row of rows) {
        if (row.category !== 'disclosure') continue
        if (req) referencesUsed.push(['disclosure',row.id,row.updatedAt])
        publicNotices.push({title:row.title,date:newsDate(row.publishedAt),
          summary:bulletinWindow(row,lang)?.archived ? undefined : words(row.summary),
          ...(!req && !overlay && visitor ? {href:href('/news/'+encodeURIComponent(row.slug))} : {disabledReason})})
      }
      if (!listLimits[topic]) continue
    }
    if (topic === 'news') {
      for (const row of rows) if (articleIds.has(row.id)) {
        const target = !req && !overlay && visitor ? {href:href('/news/'+encodeURIComponent(row.slug))} : {href:'',disabledReason}
        articles.set(row.id,{label:row.title,...target})
        if (req) referencesUsed.push(['related-news',row.id,row.updatedAt])
      }
      if (!listLimits[topic]) continue
      newsRules = await publicNewsRules(payload,site.id,req)
      if (req) referencesUsed.push(['news-rules',newsRules ?? null])
    }
    const rules = topic === 'news' ? newsRules : undefined
    const selected = (topic === 'news' ? rankNews(rows,rules) : rows).slice(0,rules?.limit ?? listLimits[topic])
    const layouts = plan.blocks.filter(b=>b.fields.source==='news').map(b=>newsLayoutFor(b.variant) ??
      rules?.layout ?? (site.identity?.key ? 'lead' : b.variant==='gallery' ? 'cards' : 'list'))
    const layout = layouts.includes('cards') ? 'cards' : layouts.includes('lead') ? 'lead' : 'list'
    const illustrated = topic !== 'news' || layout === 'list' ? []
      : layout === 'lead' ? selected.slice(0,1) : selected
    const covers = await newsCovers(payload,site.id,lang,illustrated,req ? {req,media} : undefined)
    const groupNews = topic === 'news' && site.identity?.key === 'group'
    const ruilaiNews = topic==='news' && site.identity?.key==='ruilai'
    const artwork = groupNews ? groupStoryCover : ruilaiNews ? ruilaiStoryCover :
      topic==='news' && site.identity?.key==='carbon' ? carbonStoryCover : undefined
    if (artwork) for (const post of illustrated) {
      const cover = artwork(post,lang,covers.get(post.id))
      if (cover) covers.set(post.id,cover)
    }
    lists[topic] = selected.map(post => {
      if (req) referencesUsed.push([topic,post.id,post.updatedAt])
      return {title:post.title,summary:bulletinWindow(post,lang)?.archived ? '' : words(post.summary),
        date:topic !== 'news' ? post.publishedAt : rules?.showDate === false ? undefined :
          groupNews ? groupNewsDate(post.publishedAt,lang) : newsDate(post.publishedAt),
        eyebrow:newsCategory(post.category) && rules?.showCategory !== false ?
          groupNews ? groupNewsLabel(post,lang) : ruilaiNews ? ruilaiNewsLabel(post,lang) : newsLabel(post.category,lang) : undefined,
        image:covers.get(post.id),
        ...(visitor ? {href:href('/news/'+encodeURIComponent(post.slug))} : {disabledReason})}
    })
  }
  function action(id:number,label?:string): PortalMenu | undefined {
    if (!positiveId(id)) return req && label ? {label,href:'',disabledReason} : undefined
    const target = targets.get(id)
    if (target?.href) return { label:label || target.title,href:target.href }
    if (req) return { label:label || target?.title || (lang === 'en' ? 'Linked page' : '目标页面'),
      href:'',disabledReason }
  }
  const menu = await visitorMenu({payload,site:{...site},slug,lang,path,pageId:page.id,req,
    visitor:visitor ? {...visitor} : null,navigation,contacts:contactPages,disabledReason,action,preview:!!overlay})
  const groupMenu = template || carbonTemplate || ruilaiTemplate || shows.length ? menu.flatMap(row => [row,...row.children]) : []
  function menuTarget(target:string) {
    const item = groupMenu.find(row => !row.disabledReason && !row.approvedExternal &&
      row.href === href('/'+encodeRouteSlug(target)))
    if (item) return req || overlay ? {label:item.label,href:'',disabledReason} : {label:item.label,href:item.href}
  }
  const parent = page.isHome ? undefined : menu.find(item => !item.current && !item.disabledReason &&
    !item.approvedExternal && item.href !== href('') && item.children.some(child => child.current))
  const breadcrumbs = parent ? [{label:lang === 'en' ? 'Home' : '首页',href:href('')},
    {label:parent.label,href:parent.href},{label:words(page.title),href:href(currentPath),current:true}] : undefined
  // The directory uses the same published target projection as the header,
  // including localized labels, renamed paths and disabled-module filtering.
  const chrome = { ...shell,navigation:menu,footerLinks:menu,
    home:publicHome ? href('') : '', ...(!publicHome && !errorShell && {homeDisabledReason:disabledReason}) }
  const destinations = site.identity?.key==='ruilai' && !preview && !overlay
    ? await ruilaiLinks(payload,site,lang,chrome.home,menu,!!shell.searchScope) : undefined
  const originalPage = missing && destinations ? await getSitePage(site.id,path,'zh',undefined,slug,true) : undefined
  const originalTitle = originalPage && originalPage.id===page.id && originalPage.slug===path &&
    originalPage._status==='published' && hasVisiblePublicationText(originalPage.title) ? words(originalPage.title) : undefined
  if (missing) return result({
    lang,site:destinations ? {...chrome,ruilaiLinks:destinations} : chrome,page:{ pageRole:page.pageRole,title:'',layout:[],
      state:'missing-translation',back:req ? {label:'查看中文版',href:'',disabledReason:'请在工作室重新打开中文预览。'}
        : { label:originalTitle || '查看中文版',href:root+currentPath } },
  })
  const used = new Set<number>()
  const bindings: Record<string,BlockBinding> = Object.create(null)
  const layout = plan.blocks.map(b => {
    const f = b.fields
    const out: BlockBinding = page.isHome && validSlug(b.key) ? {anchor:'section-'+b.key} : {}
    for (const selected of selections.get(b.key) ?? []) {
      const image = placedImage(selected,views,used)
      if (selected.location) {
        const { key, title, target } = selected.location
        out.locations = { ...out.locations, [key]: { title, image,
          action:target ? action(target,title) : undefined } }
      } else if (image) out.image = image
    }
    if (b.type === 'intro' && b.variant !== 'locations' && f.targetPageId != null) {
      out.action = action(num(f.targetPageId))
    }
    if (b.type === 'contentList') {
      const items = f.source === 'manual' ? records(f.items).flatMap(item => {
        const dest = action(num(item.pageId),words(item.label))
        return dest ? [{title:dest.label,href:dest.href,disabledReason:dest.disabledReason}] : []
      }) : f.source === 'products' ? productLists.get(b.key) ?? [] : lists[words(f.source)] ?? []
      const rules = f.source === 'news' ? newsRules : undefined
      out.items = f.source==='procurement' && b.variant==='procurementSplit'
        ? bulletinColumns(notices,Number(f.limit)) : items.slice(0,rules?.limit ?? Number(f.limit))
      if (b.key === plan.finderIndexKey && categoryLinks.length) out.categories = categoryLinks
      if (f.source === 'news') out.news = {brand:site.identity?.key,layout:newsLayoutFor(b.variant) ?? rules?.layout ??
        (site.identity?.key ? 'lead' : b.variant === 'gallery' ? 'cards' : 'list')}
      if (req && !out.items.length && !visitor && f.source !== 'manual' && f.source !== 'products') out.directory = {
        message:lang === 'en' ? 'No public items are available yet.' : '当前列表尚无可公开访问的内容。',
      }
    }
    const show = displayFor(b)
    if (show) {
      if (show.facts?.length) out.highlights=pickKeys(show.facts,facts).map(({key,title,prefix,value,unit,suffix,scope,display})=>
        ({key,title,prefix,value,unit,suffix,scope,display}))
      if(show.citation && !req && !overlay) {
        const source=sources?.choices.find(r=>r.linkId===show.citation)
        if(source) out.citation={label:source.title,href:source.href}
      }
      if(show.kind==='tenders'||show.kind==='notices') {
        out.items=notices[show.kind]
        if(notices[show.kind].length && !req && !overlay && visitor?.enabledModules?.procurement) out.secondary={
          label:lang==='en'?'All notices':'全部公告及归档',href:href('/news')+(lang==='en'?'&':'?')+
            'tab='+(show.kind==='tenders'?'procurement':'disclosure')}
      }
      if(show.kind==='hiring') out.items=openJobs
      if(show.destination) {
        const to=show.destination
        const labels={products:['产品目录','Products'],news:['新闻中心','News'],careers:['人才招聘','Careers']}
        out.action=enabledModules[to] && visitor?.enabledModules?.[to] ?
          {label:labels[show.destination][lang==='en'?1:0],...(!req&&!overlay?
            {href:href('/'+to)}:
            {href:'',disabledReason})} : undefined
      }
      if (usesContacts(show.kind)) out.departments=show.contacts?.length ? pickKeys(show.contacts,departments) : departments
      if (show.article) out.action=articles.get(show.article)
      if (out.action && show.button?.trim()) out.action={...out.action,label:show.button.trim()}
      if ((req || overlay) && out.action) out.action={label:out.action.label,href:'',disabledReason}
      if (show.kind==='resourceSearch' && library) out.documentLibrary=library
      if (show.kind==='honorsCredentials') {
        out.credentials=certificates.filter(row=>show.categories?.includes(row.category==='system'?'iso':row.category)).slice(0,8)
        if (req) referencesUsed.push(['certificates',b.key,out.credentials])
      }
      if (show.specification) {
        const product = specificationRows.find(p=>String(p.id)===show.specification?.productId)
        const sheet = selectedSpecifications(show.specification,product?.sheets)
        if (product && sheet) {
          const path = productPath(product.slug)
          out.specification = {name:product.name,sheet,...(!req && !overlay && path ? {href:href(path)} : {})}
          if (req) referencesUsed.push(['product',b.key,product.id,product.revision,sheet.id,sheet.version])
        }
      }
      if (show.kind==='samples') out.samples=featured.slice(0,show.sampleLimit??5).map(row=>({
        title:row.name,summary:row.summary,seriesCode:row.seriesCode,
        image:row.sample?.image ?? row.image,caption:row.sample?.particleSize,
        ...(!req && !overlay ? {href:row.href} : {disabledReason}),
      }))
      if (req) referencesUsed.push(['display',b.key,out.highlights ?? [],out.departments ?? [],
        show.kind==='samples' ? featured.map(p=>[p.id,p.revision]) : []])
    }
    if (shows.length && f.source==='news') out.secondary=menuTarget('news')
    if (show?.kind==='samples' && !show.article && !out.action) out.action=menuTarget('products')
    if (show?.kind==='aside') {
      const tender = groupMenu.find(row=>!row.approvedExternal && !row.disabledReason &&
        row.href===href('/news')+(lang==='en'?'&':'?')+'tab=procurement')
      if (tender && tender.href!==out.action?.href && !req && !overlay) out.secondary={label:tender.label,href:tender.href}
    }
    if ((req || overlay) && shows.length && out.items) out.items=out.items.map(row=>({...row,href:'',disabledReason}))
    if (template?.scene === 'GD47' && b.key === 'gd47-lead') out.items = publicNotices
    const selectedTemplate = template ?? carbonTemplate ?? ruilaiTemplate
    bindings[b.key] = selectedTemplate ? groupBinding(selectedTemplate,b,out,undefined,menuTarget) : out
    if (b.type === 'featuredProducts') {
      out.items = productLists.get(b.key) ?? []
      return {...fields(f),blockKey:b.key,heading:words(f.heading),eyebrow:words(f.eyebrow),
        description:words(f.description),maxItems:positiveId(f.maxItems) ? f.maxItems : 6}
    }
    if (b.type === 'contentList' && f.source === 'news' && newsRules) {
      return {...fields(f),limit:newsRules.limit}
    }
    // Retain the planned slot through PortalPage's second layout pass. Its
    // relationship is resolved separately against the current intake policy.
    if (b.type === 'embeddedForm') return {
      ...fields(f), blockKey:b.key, eyebrow:words(f.eyebrow), heading:words(f.heading),
    }
    return fields(f)
  })
  // Missing alt text, suppressed views, hidden blocks and unused overrides
  // must not confer access to their files, even for a valid preview token.
  for (const id of used) {
    const choice = selectedMedia?.get(id)
    if (choice) media.set(id,choice)
  }
  for (const [id,image] of [...media].sort(([a],[b]) => a-b)) {
    referencesUsed.push(['media',id,image.revision,image.license,image.expiresAt])
  }
  const alternateLanguage = lang === 'zh' ? 'en' : 'zh'
  let alternate: PortalMenu | undefined
  if ((req || overlay) && enabledModules.bilingual) {
    alternate = {label:lang === 'zh' ? 'English' : '中文',href:'',
      disabledReason:lang === 'en' ? 'Switch languages in the studio to open a new preview.' : '请在工作室切换语言并重新获取预览。'}
  }
  if (errorShell && enabledModules.bilingual) {
    // A missing resource has no translated URL. Offer only a verified home.
    const home = await getSitePage(site.id,'home',alternateLanguage,undefined,slug,true)
    if (home?.isHome && home.slug === 'home' && home.pageRole === 'home' &&
        hasVisiblePublicationText(home.title) && await publishedBrand(alternateLanguage)) {
      alternate = {label:lang === 'zh' ? 'English' : '中文',href:root + (lang === 'zh' ? '?lang=en' : '')}
    }
  } else if (!preview && !overlay && enabledModules.bilingual) {
    const translated = moduleList ? null : await getSitePage(site.id,path,alternateLanguage,undefined,slug,true)
    const ready = (!strictModule && alternateLanguage === 'zh') || await publishedBrand(alternateLanguage)
    if (ready && (moduleList || (translated?.id === page.id && hasVisiblePublicationText(translated.title)))) {
      alternate = {label:lang==='zh' ? 'English' : '中文',
        href:root+currentPath+(lang==='zh'?'?lang=en':'')}
    }
  }
  const terms = catalogueTerms(site,lang,hasServices)
  const finder:PortalSearch|undefined = finderEnabled ? {
    action:req || overlay ? '' : root+'/products',label:terms.search,
    ...(plan.finderIndexKey && {itemLabel:terms.item}),
    fields:options.length ? [{name:'use',label:terms.use,options}] : undefined,
    ...((req || overlay) && {disabledReason:!visitor?.enabledModules?.products ? disabledReason :
      lang === 'en' ? 'Search is unavailable in read-only preview.' : '只读预览不可提交查询。'}),
  } : undefined
  if (finder && enabledModules.products && (!visitor || visitor.enabledModules?.products)) {
    for (const block of plan.blocks) {
      if (displayFor(block)?.kind==='usageFinder' && bindings[block.key]) bindings[block.key].finder=finder
    }
  }
  const directories = plan.blocks.filter(block=>usesMemberDirectory(displayFor(block)))
  const published = (template || directories.length) && page.id ? await publishedEnterprise(payload,site.id,page.id,lang,req) : undefined
  const enterprise = overlay && published ? enterprisePreview(published) : published
  for (const block of directories) {
    bindings[block.key].members = enterprise?.units ?? []
    if (req) referencesUsed.push(['members',block.key,bindings[block.key].members])
  }
  const group = template && {scene:template.scene,preview:!!(preview || overlay),enterprise}
  const groupLinks = site.identity?.key === 'group' && !req && !overlay
    ? await publicGroupLinks(payload,site,lang,path,template?.scene) : undefined
  const ruilai = ruilaiTemplate && {scene:ruilaiTemplate.scene,preview:!!(preview || overlay)}
  const homeLayout=moduleList && !errorShell && visitor && lang==='zh'
    ? await getSitePage(site.id,'home',lang,undefined,slug,true) : null
  const siteEdition=homeLayout?.isHome && homeLayout._status==='published' && homeLayout.pageRole==='home'
    ? planLayout({layout:homeLayout.layout??[],pageRole:'home',locale:lang,enabledModules,leadMode:homeLayout.leadMode??'auto'}) : null
  const fullCover = (!!plan.leadKey && shows.length>0 && displayFor(plan.blocks[0])?.kind==='cover') ||
    shows.some(s=>editorial(s.kind)) || !!(siteEdition?.leadKey && !siteEdition.issues.length && displayFor(siteEdition.blocks[0])?.kind==='cover')
  const carbonSite = !fullCover && site.identity?.key === 'carbon'
  const directory = carbonSite && visitor && enabledModules.products && visitor.enabledModules?.products === true &&
    (!req || carbonTemplate?.slug==='home') ? await carbonDirectory({...visitor,identity:site.identity},lang,req) : {records:[],categories:[]}
  const links = carbonSite && !req && !overlay
    ? await carbonLinks(payload,site,lang,chrome.home,menu,directory,!!shell.searchScope,path,carbonTemplate?.scene)
    : carbonTemplate ? {home:'',categories:directory.categories.map(c=>({...c,href:''}))} : undefined
  const feature = carbonTemplate?.slug==='home' ? carbonFeature(directory.records) : undefined
  if (req && carbonTemplate?.slug==='home') {
    referencesUsed.push(['carbon-categories',directory.categories.map(({slug,label})=>[slug,label])])
    for (const row of directory.records) referencesUsed.push(['product','cd-compare',row.id,row.revision])
  }
  const carbon = carbonTemplate && {scene:carbonTemplate.scene,preview:!!(preview || overlay),
    feature:feature && (req || overlay ? {...feature,href:'',samples:[]} : feature)}
  const coverNavigation = fullCover && showcase && !req && !overlay ? menu.map(row=>{
    if (row.approvedExternal || row.disabledReason || row.href!==href('/products') || row.children?.length) return row
    return {...row,children:showcase.categories.slice(0,8).map(({href,label})=>({href,label}))}
  }) : menu
  return result({lang,site:{...chrome,navigation:coverNavigation,alternate,...((fullCover || shows.length>0) && {fullCover,displayMode:req || overlay ? 'preview' as const : 'live' as const}),...(destinations && {ruilaiLinks:destinations}),...(groupLinks && {groupLinks}),...(links && {carbonLinks:links})},
    page:{title:words(page.title),breadcrumbs,pageRole:page.pageRole,leadMode:page.leadMode??'auto',layout,
      ...(positionsFootage(page.layout) && {positionsFootage:true}),
      ...(group && {group}),...(carbon && {carbon}),...(ruilai && {ruilai}),
      ...(directories.length>0 && !req && !overlay && {enterpriseSupplement:enterprise ? {...enterprise,units:[]} : null}),
      ...(plan.finder && finder && {finder}),description:words(page.pageHero?.summary),eyebrow:words(page.pageHero?.eyebrow)},bindings})
}
