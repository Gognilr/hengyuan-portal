import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { can, positiveId, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import type { Product } from '../../payload-types'
import { planLayout } from '../design/registry'
import { selectedSpecifications, type Specification } from '../design/portable-sections'
import { specificationProducts } from '../site/section-specifications'
import { displayOf, displayFor } from '../design/showcase'
import { records, words } from '../design/text'
import { catalogueTree, catalogueView, selectCatalogue, type CatalogueView, type CatalogueItem, type CatalogueCategory } from '../site/catalogue-contract'
import { technicalProjection } from '../site/materials/technical-access'
import { technicalTables } from '../site/materials/technical-projection'
import { projectApplicationSelection } from '../site/materials/application-selection'
import { publishedGradeTable } from '../site/materials/grade-matrix'
import { productCovers } from '../site/product-covers'
import { addressableProducts } from '../site/product-routes'
import { pageRouteEnabled } from '../site/routes'
import { documentProjection, validTargets } from '../trust/document-policy'
import { publicDocuments } from '../trust/document-read'
import { documentById, fail, positive, scoped, type Language, type Obj } from './command-utils'
import { canArrange } from './editable-layout'
import { hasVisiblePublicationText } from './publication-language'

const needsCategories = (view: CatalogueView) => !!view.categoryId || view.order === 'category'

// A dynamic index can draw from the whole collection. A grant for a single
// archive cannot authorize an enumeration or prove that a use ID is unique.
function canReadSource(req: PayloadRequest, site: Obj, locale: Language) {
  return moduleEnabled(site,'products') && site.siteStatus !== 'paused' &&
    can(req.user,'read',positive(site.id),'products',undefined,locale)
}

export function canReadCatalogue(req: PayloadRequest, site: Obj, page: Obj, locale: Language) {
  return page.site === site.id && canArrange(req.user,String(site.id),String(page.id)) &&
    canReadSource(req,site,locale) && (can(req.user,'read',positive(site.id),'product-categories') ||
      !records(page.layout).some(row => needsCategories(catalogueView(row.catalogView) ?? {})))
}

async function readCategories(req: PayloadRequest, siteId: number, locale: Language) {
  if (!can(req.user,'read',siteId,'product-categories')) return []
  const result = await req.payload.find({ ...scoped(req,locale), collection:'product-categories',
    where:{site:{equals:siteId}}, sort:['sortOrder','id'], limit:0, pagination:false,
    select:{site:true,name:true,slug:true,parentId:true,sortOrder:true} })
  const rows = result.docs.filter(row => row.site === siteId && positiveId(row.id) && words(row.slug) &&
    hasVisiblePublicationText(row.name) && can(req.user,'read',siteId,'product-categories',row.id))
  const allowed = new Set(rows.map(row => row.id))
  return rows.map(({id,name,parentId,sortOrder}) => ({
    id, name, sortOrder, parentId: positiveId(parentId) && allowed.has(parentId) ? parentId : null,
  }))
}

// Check owner collisions before language, category and display limits, as in
// the public directory. Never expose a slug or a populated relation to A11.
function productQuery(req: PayloadRequest, siteId: number, locale: Language) {
  return { ...scoped(req,locale), collection:'products' as const, draft:false,
    where:{site:{equals:siteId},_status:{equals:'published'}}, sort:['name','id'], limit:0, pagination:false }
}

const productIdentity = {site:true,slug:true,name:true,_status:true,applications:true} as const
function eligible<T extends Pick<Product,'id'|'site'|'slug'|'name'|'_status'>>(docs: T[],
  req: PayloadRequest, siteId: number, locale: Language) {
  return addressableProducts(docs,siteId).filter(row => row.site === siteId &&
    hasVisiblePublicationText(row.name) && can(req.user,'read',siteId,'products',row.id,locale))
}

// A text operation may carry forward an unchanged rule on the same block.
// Validate every new binding (even hidden ones) inside the write transaction,
// and verify references again for the published language at release.
export async function validateCatalogueViews(req: PayloadRequest, site: Obj, layout: Obj[],
  locale: Language, previous?: Obj[]) {
  const before = new Map(previous?.map(row => [row.blockKey,row]))
  const specifications: {ref:Specification;path:string}[] = []
  const checks: {view:CatalogueView;path:string}[] = []
  for (const [index,row] of layout.entries()) {
    const display = displayOf(row.showcase)
    if (display?.kind === 'specComparison') {
      if (previous && isDeepStrictEqual(display,before.get(row.blockKey)?.showcase)) continue
      const path = '/layout/' + index + '/showcase'
      if (!display.specification || !canReadSource(req,site,locale)) fail('INVALID_PLAN',path,'请从本站选择已核准的技术指标。')
      specifications.push({ref:display.specification,path})
      continue
    }
    if (row.blockType !== 'contentList' || row.source !== 'products') continue
    const prior = before.get(row.blockKey)
    const stored = prior?.source === 'products' ? prior.catalogView : null
    if (isDeepStrictEqual(row.catalogView ?? null,stored ?? null)) continue
    const view = catalogueView(row.catalogView)
    const path = '/layout/' + index + '/catalogView'
    if (!view || !canReadSource(req,site,locale) ||
        (needsCategories(view) || needsCategories(catalogueView(stored) ?? {})) &&
          !can(req.user,'read',positive(site.id),'product-categories')) {
      fail('INVALID_PLAN',path,'当前无法核对本站档案与展示规则，请确认模块和读取权限。')
    }
    checks.push({view,path})
  }
  if (specifications.length) {
    const ids = new Set(specifications.map(({ref})=>Number(ref.productId)))
    const products = await specificationProducts(req.payload,positive(site.id),locale,ids,req)
    for (const {ref,path} of specifications) {
      const product = products.find(p=>String(p.id)===ref.productId)
      if (selectedSpecifications(ref,product?.sheets)?.columns.length !== ref.columnIds.length) {
        fail('INVALID_PLAN',path,'产品、核准指标表或对照列已不可用，请重新选择。')
      }
    }
  }
  if (!checks.length) return
  const siteId = positive(site.id)
  const categories = catalogueTree(checks.some(({view}) => view.categoryId) ? await readCategories(req,siteId,locale) : [])
  const products = checks.some(({view}) => view.use) ? eligible((await req.payload.find({
    ...productQuery(req,siteId,locale), select:productIdentity })).docs,req,siteId,locale) : []
  for (const {view,path} of checks) {
    if (view.categoryId && !categories.has(view.categoryId)) {
      fail('INVALID_PLAN',path + '/categoryId','分类不在本站当前语言的可用目录中，请重新选择或清除分类。')
    }
    if (view.use && projectApplicationSelection(products,view.use).state !== 'selected') {
      fail('INVALID_PLAN',path + '/use','用途已不可用或缺少当前语言的名称，请重新选择或清除用途。')
    }
  }
}

function firstFact(row: Pick<Product,'id'|'entryKind'|'updatedAt'|'grades'|'specMatrix'>,sheets:ReturnType<typeof technicalTables>) {
  if (row.entryKind === 'service') return
  for (const sheet of sheets) {
    const summary = sheet.rows.find(item=>item.summary)
    if (!summary) continue
    return {label:summary.name,columns:sheet.columns.slice(0,2).map(column=>{
      const cell = summary.cells.find(c=>c.columnId===column.id)
      const value = cell && cell.operator!=='missing' ?
        [cell.raw,cell.unit && !cell.raw.trimEnd().endsWith(cell.unit) ? cell.unit : ''].filter(Boolean).join(' ') : null
      return {code:column.label,value}
    })}
  }
  if (sheets.length) return
  const table = publishedGradeTable({ productId:row.id, revision:row.updatedAt,
    grades:row.grades, specMatrix:row.specMatrix },[])
  if (table.state === 'needs-review') return
  const line = table.rows.find(item => item.cells.some(cell => cell.state === 'provided'))
  if (!line) return
  return { label:line.indicator, columns:line.cells.map(cell => ({
    code:cell.gradeCode, value:cell.state === 'provided' ? [cell.value,line.unit].filter(Boolean).join(' ') : null,
  })) }
}

// A11 only needs the status of the selected archive's own documents. An
// approval for a delivery form must never become a product-level approval.
async function documentCounts(req:PayloadRequest,siteId:number,locale:Language,products:Set<number>) {
  if (!scopes(req.user,'read','documents').some(scope => scope.site === siteId)) return
  const counts = new Map<number,number>()
  const {docs} = await req.payload.find({ collection:'documents',locale,fallbackLocale:false,depth:0,
    req:{transactionID:req.transactionID},draft:false,overrideAccess:false,context:{publicSiteScope:siteId,...documentProjection},
    limit:0,pagination:false,select:{site:true,applicability:true},where:{site:{equals:siteId}} })
  const applicable = (target:{formKey:string|null;productId:number}) => target.formKey === null && products.has(target.productId)
  const relevant = (value:unknown) => validTargets(value) && value.some(applicable)
  const ids = docs.filter(row => row.site === siteId && can(req.user,'read',siteId,'documents',row.id) &&
    relevant(row.applicability)).map(row => row.id)
  if (!ids.length) return counts
  const files = await publicDocuments(req.payload,siteId,locale,{ids,transactionID:req.transactionID})
  for (const {row,available} of files) {
    if (!available || row.site !== siteId || !can(req.user,'read',siteId,'documents',row.id)) continue
    for (const target of row.applicability) {
      if (applicable(target)) counts.set(target.productId,(counts.get(target.productId) ?? 0)+1)
    }
  }
  return counts
}

/** Read on selection, outside the editable layout. The archive, images and
 * impact list never enter a page patch or a draft receipt. */
export async function readCatalogueDisplay(req: PayloadRequest, site: Obj, page: Obj, locale: Language) {
  if (!canReadCatalogue(req,site,page,locale)) fail('DENIED')
  const siteId = positive(site.id)
  const live = await documentById(req,'site',String(siteId),locale,false)
  const publicDirectory = live._status === 'published' && live.siteStatus === 'active' && moduleEnabled(live,'products') &&
    (locale === 'zh' || moduleEnabled(live,'bilingual'))
  const categories = await readCategories(req,siteId,locale)
  const {docs} = await req.payload.find({ ...productQuery(req,siteId,locale),context:{...technicalProjection},
    select:{...productIdentity,updatedAt:true,summary:true,entryKind:true,featured:true,category:true,
      catalogueOrder:true,featuredOrder:true,
      seriesCode:true,grades:true,specMatrix:true,technicalData:true,image:true,imageRevision:true,
      focalX:true,focalY:true,mobileFocalX:true,mobileFocalY:true} })
  const products = eligible(docs,req,siteId,locale)
  const covers = await productCovers(req.payload,siteId,locale,products,{req,media:new Map()})
  const documents = products.length && publicDirectory && moduleEnabled(site,'downloads') && moduleEnabled(live,'downloads')
    ? await documentCounts(req,siteId,locale,new Set(products.map(row => row.id))) : undefined
  const allowed = new Set(categories.map(row => row.id))
  const rows = products.map(row => {
    // Only project approved, localized tables from the published product
    // query. No source documents, pending drafts or review notes reach the canvas.
    const tables = row.entryKind === 'service' ? [] : technicalTables(row,locale)
    const technical = tables.length && can(req.user,'read',siteId,'technical',row.id,locale) ? tables : undefined
    return {
    id:row.id, name:row.name, summary:words(row.summary), entryKind:row.entryKind ?? 'product',
    category:positiveId(row.category) && allowed.has(row.category) ? row.category : null,
    featured:row.featured === true, updatedAt:row.updatedAt, image:covers.get(row.id),
    catalogueOrder:row.catalogueOrder, featuredOrder:row.featuredOrder,
    applications:(row.applications ?? []).map(item => ({id:item.id,label:words(item.label)})),
    fact:firstFact(row,tables), technical, code:row.entryKind === 'service' ? '' : words(row.seriesCode), references:[] as string[],
    documentCount:documents ? documents.get(row.id) ?? 0 : undefined,
    }
  })
  const byId = new Map(rows.map(row => [row.id,row]))
  // The current page is evaluated from the live edit in the inspector. Other
  // pages contribute only authorized, visible references from published rows.
  if (rows.length && publicDirectory) {
    for (const target of await recommendationPages(req,live,locale,rows,categories,page.id)) {
      for (const id of target.used) byId.get(id)?.references.push(target.name)
    }
  }
  return {siteId:String(siteId),pageId:String(positive(page.id)),locale,rows,categories,publicDirectory,
    editProducts:can(req.user,'edit',siteId,'products'),
    categoryAccess:can(req.user,'read',siteId,'product-categories')}
}

async function recommendationPages(req:PayloadRequest,live:Obj,locale:Language,
    rows:(CatalogueItem & {id:number})[],categories:CatalogueCategory[],omitPage?:unknown) {
    const siteId = positive(live.id)
    const results:{id:number;name:string;revision:string;used:Set<number>}[] = []
    const pages = await req.payload.find({ ...scoped(req,locale), collection:'pages', draft:false,
      where:{site:{equals:siteId},_status:{equals:'published'}}, limit:0, pagination:false, sort:'id',
      select:{site:true,_status:true,title:true,isHome:true,pageRole:true,slug:true,layout:true,relatedProducts:true,updatedAt:true} })
    for (const target of pages.docs) {
      if (target.site !== siteId || target.id === omitPage || target._status !== 'published' ||
          !can(req.user,'read',siteId,'pages',target.id,locale) || !hasVisiblePublicationText(target.title) ||
          !target.pageRole || !pageRouteEnabled(live,target.slug,!!target.isHome)) continue
      const used = new Set<number>()
      for (const ref of target.relatedProducts ?? []) if (positiveId(ref)) used.add(ref)
      const plan = planLayout({layout:target.layout ?? [],pageRole:target.pageRole,locale,enabledModules:{products:true}})
      for (const block of plan.blocks) {
        const display=displayFor(block)
        if (display?.specification) used.add(Number(display.specification.productId))
        if (display?.kind==='samples') {
          for (const row of selectCatalogue(rows,[],{kind:'product',featuredOnly:true},locale).slice(0,display.sampleLimit??5)) used.add(row.id)
          continue
        }
        const featured = block.type === 'featuredProducts'
        if (!featured && (block.type !== 'contentList' || block.fields.source !== 'products')) continue
        const view = featured ? {featuredOnly:true} : catalogueView(block.fields.catalogView)
        if (!view || needsCategories(view) && !can(req.user,'read',siteId,'product-categories')) continue
        const limit = featured ? Number(block.fields.maxItems) || 6 : Number(block.fields.limit)
        for (const row of selectCatalogue(rows,categories,view,locale).slice(0,limit)) used.add(row.id)
      }
      results.push({id:target.id,name:target.isHome ? '首页' : target.title,revision:target.updatedAt,used})
    }
    return results
}

export async function technicalRecommendations(req:PayloadRequest,live:Obj,locale:Language) {
  const site = positive(live.id)
  if (!scopes(req.user,'read','pages').some(s=>s.site===site && (!s.locale || s.locale===locale))) return []
  // A restricted product view cannot recompute a dynamic top-N list.
  // Explicit page relationships are still resolved against authorized products.
  if (!can(req.user,'read',site,'products',undefined,locale)) return recommendationPages(req,live,locale,[],[])
  const {docs} = await req.payload.find({...productQuery(req,site,locale),
    select:{...productIdentity,updatedAt:true,entryKind:true,featured:true,category:true,
      catalogueOrder:true,featuredOrder:true}})
  return recommendationPages(req,live,locale,eligible(docs,req,site,locale),await readCategories(req,site,locale))
}

export type CatalogueDisplay = Awaited<ReturnType<typeof readCatalogueDisplay>>
