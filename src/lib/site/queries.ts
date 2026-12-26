import { getPayload, type Where } from 'payload'
import { publicCopyright } from '../builder/filing-contract'
import { publicChannels } from '../builder/channel-public'
import config from '@payload-config'
import type { PortalPageProps, PortalSite, PortalMenu, PortalItem, PlacedImage, ImageView, BlockBinding, Locale } from '../design/public-model'
import { planLayout } from '../design/registry'
import { resolveDesign } from '../design/resolve'
import { record, records, words } from '../design/text'
import { getSiteBySlug, getSitePage } from '../portal-data'
import { relId } from '../trust/records'
import { expandModules } from './context'
import { dedicated, encodeRouteSlug, pageRouteEnabled, readablePageSlug, routeEnabled, validSlug } from './routes'
import { publicModulePath } from './module-path'
import { liveSite } from '../../access/publicSite'
import { privateMediaDir } from '../../access/mediaStorage'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { photoProjection } from '../builder/editorial-image'
import { availableSiteImage, siteImageCandidate, siteImageSelect } from '../builder/media-picker'
import { resolveImage, slotsOf } from '../builder/image-slots'

type Row = Readonly<Record<string,unknown>>
const num = (v: unknown) => Number(relId(v))
function dimensions(width: unknown, height: unknown) {
  if (typeof width !== 'number' || !Number.isSafeInteger(width) || width < 1 ||
      typeof height !== 'number' || !Number.isSafeInteger(height) || height < 1) return {}
  return { width, height }
}
const publicFields = ['blockType','blockKey','version','variant','motion','tone','density','title','body','source','limit']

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

function placedImage(selection: Selection, media: ReadonlyMap<number, ImageView>): PlacedImage | undefined {
  function view(choice: View): ImageView | null {
    const file = choice.media && !choice.unavailable ? media.get(choice.media) : undefined
    if (!file) return null
    const alt = words(choice.alt ?? file.alt)
    return hasVisiblePublicationText(alt) ? { ...file, alt, focalX: choice.x, focalY: choice.y } : null
  }
  const desk = view(selection.desk), tablet = view(selection.tablet), phone = view(selection.phone)
  if (!desk && !tablet && !phone) return
  return desk ? { ...desk, tablet, phone } : { src: null, alt: '', tablet, phone }
}

/** Never hand raw nested relationships or user-supplied URLs to a client. The new
 * v1 compiler emits five native block types. Legacy content remains on its own route. */
function fields(input: Row) {
  return Object.fromEntries(publicFields.filter(k => input[k] != null).map(k => [k,input[k]]))
}

export async function getPublicSitePage(slug: string, path: string, lang: Locale, preview?: string):
  Promise<PortalPageProps | null> {
  if (!readablePageSlug(path,path === 'home')) return null
  return readPortalProjection(slug,path,lang,false,preview)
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
  return (await readPortalProjection(slug, path.slice(1), lang, true, undefined, strictModule))?.site ?? null
}

async function readPortalProjection(slug: string, path: string, lang: Locale, moduleList: boolean, preview?: string,
  strictModule = false): Promise<PortalPageProps | null> {
  if (!validSlug(slug)) return null
  const site = await getSiteBySlug(slug,lang,preview,path)
  if (site?.designVersion !== 'v1' || site.slug !== slug || resolveDesign(site).kind !== 'v1' || !routeEnabled(site,path)) return null
  const page = moduleList
    ? { id: null, site: site.id, slug:path, title:'', pageRole:'standard', layout:[] }
    : await getSitePage(site.id,path,lang,preview,slug,true)
  if (!page || num(page.site) !== site.id || page.slug !== path || (page.pageRole === 'home') !== (path === 'home') ||
      (!moduleList && (!!page.isHome !== (path === 'home') || (!preview && page._status !== 'published')))) return null

  const payload = await getPayload({config})
  const root = '/sites/' + slug
  const currentPath = path === 'home' ? '' : '/' + encodeRouteSlug(path)
  const href = (relative: string) => root + relative + (lang === 'en' ? '?lang=en' : '')
  const home = href('')
  const enabledModules = expandModules(site)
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
  const shell = {
    designVersion: 'v1', theme: site.theme, themeVersion: site.themeVersion, shell: site.shell,
    colorMode: site.colorMode, brandPrimary: site.brandPrimary, brandAccent: site.brandAccent,
    name: words(brand.name), shortName: words(brand.shortName), enabledModules, home,
    searchScope: !preview && enabledModules.search === true ? slug : undefined,
    identity:site.identity, registration:site.registration, filingPending:site.filingPending,
    channels:await publicChannels(payload,site,lang,moduleList || !words(page.title) ? undefined : page,!!preview),
    contact: { phone:words(brand.contact?.phone), email:words(brand.contact?.email),
      address:words(brand.contact?.address), hours:words(brand.contact?.workHours) },
    footerText:publicCopyright(brand.footer?.copyright),
  }
  const missing = !moduleList && lang === 'en' && !words(page.title)
  const base = {
    overrideAccess:false, context:{publicSiteScope:site.id}, locale:lang,
    fallbackLocale:false, draft:false, depth:0,
  } as const
  const permitted: Where = { and: [{site:{equals:site.id}},{_status:{equals:'published'}}] }
  const plan = planLayout({ layout: missing ? [] : page.layout ?? [], pageRole:page.pageRole, locale:lang,
    leadMode:page.leadMode ?? 'auto', enabledModules })
  const references = new Set<number>()
  const images = new Set<number>()
  const selections = new Map<string, Selection[]>()
  function collect(set: Set<number>, value: unknown) {
    const id = num(value)
    if (Number.isSafeInteger(id) && id > 0) set.add(id)
  }
  const navigation = records(brand.navigation)
  const contactPages = new Set<number>()
  for (const item of navigation) {
    collect(references,item.pageId)
    for (const child of records(item.children)) collect(references,child.pageId)
  }
  let listPages = false
  for (const b of plan.blocks) {
    const f = b.fields
    const selected = selectedImages(f, lang)
    if (selected.length) selections.set(b.key, selected)
    for (const choice of selected) {
      for (const view of [choice.desk, choice.tablet, choice.phone]) {
        if (!view.unavailable) collect(images, view.media)
      }
      collect(references, choice.location?.target)
    }
    if (b.type === 'intro' && b.variant !== 'locations') collect(references,f.targetPageId)
    if (b.type === 'contentList') {
      if (f.source === 'pages') listPages = true
      if (f.source === 'manual') for (const row of records(f.items)) collect(references,row.pageId)
    }
  }
  // Preview rights extend to the signed page only. Linked pages and media are
  // resolved as an anonymous visitor, including when previewing a staging site.
  const targets = new Map<number,PortalItem>()
  const media = new Map<number,ImageView>()
  const lists: Record<string,PortalItem[]> = Object.create(null)
  if (references.size || listPages) {
    const {docs} = await payload.find({...base,collection:'pages',
      where:{and:[permitted,...(listPages ? [] : [{id:{in:[...references]}}])]},
      limit:0,pagination:false,sort:'id',select:{site:true,slug:true,isHome:true,pageRole:true,title:true,_status:true}})
    for (const doc of docs) {
      if (num(doc.site) !== site.id || doc._status !== 'published' || !words(doc.title) ||
          (doc.pageRole === 'home') !== !!doc.isHome || !pageRouteEnabled(site,doc.slug,!!doc.isHome)) continue
      targets.set(doc.id,{title:doc.title,href:href(doc.isHome?'':'/'+encodeRouteSlug(doc.slug))})
      if (doc.pageRole === 'contact') contactPages.add(doc.id)
    }
    lists.pages = [...targets].filter(([id]) => id !== page.id).map(([,item])=>item)
  }
  if (images.size) {
    const {docs} = await payload.find({...base, context:{...base.context,...photoProjection},
      collection:'media',where:{id:{in:[...images]}},limit:0,pagination:false,select:siteImageSelect})
    const project = async (file: typeof docs[number]) => {
      if (!images.has(file.id)) return
      const candidate = siteImageCandidate(file, String(site.id), lang)
      if (!candidate) return
      try {
        const image = await availableSiteImage(privateMediaDir(), candidate)
        if (image) media.set(file.id, { src: image.src, alt: image.alt, ...dimensions(image.width, image.height) })
      } catch {
        // Missing or unreadable originals leave this placement in its text state.
      }
    }
    // Each file is checked against its recorded digest once per request.
    for (let i = 0; i < docs.length; i += 8) await Promise.all(docs.slice(i, i + 8).map(project))
  }
  if (plan.blocks.some(b => (b.type === 'contentList' && b.fields.source === 'products') || b.type === 'featuredProducts') && enabledModules.products) {
    const {docs} = await payload.find({...base,collection:'products',where:permitted,sort:['name','id'],limit:12,
      select:{site:true,slug:true,name:true,summary:true,_status:true}})
    lists.products = docs.flatMap(p => num(p.site) === site.id && p._status==='published' && validSlug(p.slug) && words(p.name)
      ? [{title:p.name,summary:words(p.summary),href:href('/products/'+p.slug)}] : [])
  }
  for (const topic of ['news','procurement'] as const) {
    if (!enabledModules[topic] || !plan.dependencies.includes(topic)) continue
    const categories = topic === 'news' ? ['company_news','industry_news'] : ['procurement','disclosure']
    const {docs} = await payload.find({...base,collection:'posts',where:{and:[permitted,{category:{in:categories}}]},
      sort:['-publishedAt','-id'],limit:12,select:{site:true,slug:true,title:true,summary:true,publishedAt:true,category:true,_status:true}})
    lists[topic] = docs.flatMap(post => num(post.site)===site.id && post._status==='published' &&
      categories.includes(post.category) && validSlug(post.slug) && words(post.title)
      ? [{title:post.title,summary:words(post.summary),date:post.publishedAt,href:href('/news/'+post.slug)}] : [])
  }
  function link(item: Row): PortalMenu[] {
    const label = words(item.label)
    if (!label) return []
    if (item.targetKind === 'page') {
      const target = targets.get(num(item.pageId))
      return target?.href ? [{label,href:target.href,current:num(item.pageId)===page.id,
        ...(contactPages.has(num(item.pageId)) && { contact:true })}] : []
    }
    if (item.targetKind === 'module') {
      const name = words(item.href).replace(/^\//,'')
      if (Object.hasOwn(dedicated,name) && routeEnabled(site,name)) return [{label,href:href('/'+name),current:moduleList && name===path}]
    }
    return []
  }
  const menu = navigation.flatMap(n => link(n).map(row=>({...row,children:records(n.children).flatMap(link)})))
  // The directory uses the same published target projection as the header,
  // including localized labels, renamed paths and disabled-module filtering.
  const chrome = { ...shell,navigation:menu,footerLinks:menu }
  if (missing) return {
    lang,site:chrome,page:{ pageRole:page.pageRole,title:'',layout:[],
      state:'missing-translation',back:{ label:'查看中文版',href:root+currentPath } },
  }
  const bindings: Record<string,BlockBinding> = Object.create(null)
  const layout = plan.blocks.map(b => {
    const f = b.fields
    const out: BlockBinding = {}
    for (const selected of selections.get(b.key) ?? []) {
      const image = placedImage(selected, media)
      if (selected.location) {
        const { key, title, target } = selected.location
        const dest = target && targets.get(target)
        out.locations = { ...out.locations, [key]: { title, image,
          action: dest && dest.href ? { label: title, href: dest.href } : undefined } }
      } else if (image) out.image = image
    }
    const target = b.type==='intro' && b.variant !== 'locations' ? targets.get(num(f.targetPageId)) : undefined
    if (target?.href) out.action = {label:target.title,href:target.href}
    if (b.type === 'contentList') {
      const items = f.source === 'manual' ? records(f.items).flatMap(item => {
        const dest = targets.get(num(item.pageId))
        return dest?.href ? [{title:words(item.label) || dest.title,href:dest.href}] : []
      }) : lists[words(f.source)] ?? []
      out.items = items.slice(0,Number(f.limit))
    }
    bindings[b.key] = out
    return fields(f)
  })
  const alternateLanguage = lang === 'zh' ? 'en' : 'zh'
  let alternate: PortalMenu | undefined
  if (!preview && enabledModules.bilingual) {
    const translated = moduleList ? null : await getSitePage(site.id,path,alternateLanguage,undefined,slug,true)
    const ready = (!strictModule && alternateLanguage === 'zh') || await publishedBrand(alternateLanguage)
    if (ready && (moduleList || (translated?.id === page.id && hasVisiblePublicationText(translated.title)))) {
      alternate = {label:lang==='zh' ? 'English' : '中文',
        href:root+currentPath+(lang==='zh'?'?lang=en':'')}
    }
  }
  return {lang,site:{...chrome,alternate},
    page:{title:words(page.title),pageRole:page.pageRole,leadMode:page.leadMode??'auto',layout,
      description:words(page.pageHero?.summary),eyebrow:words(page.pageHero?.eyebrow)},bindings}
}
