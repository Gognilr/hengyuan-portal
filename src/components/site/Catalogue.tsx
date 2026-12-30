import React from 'react'
import { OriginalDownload } from '../OriginalDownload'
import { applications, facetLabel, gradeChoices, productApplicationId, type Material } from '../pilot/materials'
import { gradeOptions, validGradeCode } from '../../lib/site/materials/grade-matrix'
import { addressableProducts, productFormHref } from '../../lib/site/product-routes'
import type { readIndustryCatalogue } from '../../lib/site/industry-read'
import { supplyLabel } from '../../lib/site/applications'
import type { Locale } from '../../lib/design/public-model'
import { words } from '../../lib/design/text'
import { productPage } from '../../lib/site/operation-lists'
import { catalogueFacets, catalogueKind, catalogueOrder, catalogueTerms, catalogueTree, selectCatalogue,
  type CatalogueCategory, type CatalogueCopy, type CatalogueKind } from '../../lib/site/catalogue-contract'
import { relId } from '../../lib/trust/records'
import { CatalogueFilters } from './CatalogueFilters'
import { Pagination } from './Directory'
import { detailPath, field, listingHref, pagination, type SearchParams } from './operation-paths'

type Category = CatalogueCategory & {site?: unknown; slug?: string}
type Product = Material & { _status?: string; site?: unknown; category?: Category | number | string | null; originalApproval?: unknown
  entryKind?: CatalogueKind | null; featured?: boolean | null; updatedAt?: string | null
  catalogueOrder?: number | null; featuredOrder?: number | null }
type Target = Awaited<ReturnType<typeof readIndustryCatalogue>>[number]
type Entry = Omit<Product,'category'> & {category:Category | null; target?:Target; searchTerms:string[]}

// Preserve the old product row and its exact original. A form gets its own
// entry before filtering or paging, with only the shared identity and category.
function catalogueEntries(products:Product[],siteId:string | number,path:string,
  tree:ReturnType<typeof catalogueTree<Category>>,targets:readonly Target[]) {
  const byProduct = new Map<number,Target[]>()
  for (const target of targets) {
    const group = byProduct.get(target.id) ?? []
    group.push(target)
    byProduct.set(target.id,group)
  }
  const entries:Entry[] = []
  for (const row of addressableProducts(products,siteId)) {
    const address = detailPath(path,row.slug)
    if (!words(row.name) || !address) continue
    const branch = tree.get(Number(relId(row.category)))
    const category = branch?.category ?? null
    const categoryTerms = branch?.path.flatMap(item => [words(item.name),words(item.aliases)]) ?? []
    const group = byProduct.get(Number(row.id))?.filter(item => item.href.split('?')[0] === address) ?? []
    for (const target of [group.find(item => !item.formKey),...group.filter(item => item.formKey)]) {
      const substance = target?.substance
      const searchTerms = [...categoryTerms,substance?.name,substance?.cas,substance?.formula,
        ...(target?.applications.flatMap(app => [app.title,app.summary]) ?? [])].filter((s):s is string => !!s)
      // A change of kind preserves the stored product data. Obsolete grades
      // and series must also disappear from the service's search index.
      const item = target?.formKey ? {id:row.id,slug:row.slug,name:target.title,entryKind:row.entryKind,
        featured:row.featured,catalogueOrder:row.catalogueOrder,featuredOrder:row.featuredOrder,
        updatedAt:row.updatedAt} : row.entryKind === 'service'
        ? {...row,seriesCode:undefined,grades:undefined,specMatrix:undefined} : row
      entries.push({...item,category,target,searchTerms})
    }
  }
  return entries
}

/** E2 supplies the complete, ordered, public set. Discard a broken or foreign reference before faceting. */
export function catalogue(siteId: string | number, categories: Category[], products: Product[], path: string,
  sp: SearchParams, targets:readonly Target[] = [], lang:Locale = 'zh') {
  const ours = (row: { site?: unknown }) => String(relId(row.site)) === String(siteId)
  const visible = categories.filter(row => ours(row) && words(row.slug) && words(row.name))
  const tree = catalogueTree(visible)
  const options = [...tree.values()].map(branch => ({
    label:branch.path.map(row => words(row.name)).join(' / '), value:words(branch.category.slug),
  }))
  const rows = catalogueEntries(products,siteId,path,tree,targets)
  const facets = catalogueFacets(rows)
  const use = field(sp.use)
  const app = field(sp.app)
  const topics = new Map<string,string>()
  for (const row of rows) for (const topic of row.target?.applications ?? []) {
    topics.set('page:' + topic.id,[topic.title,topic.summary,'#' + topic.id].filter(Boolean).join(' · '))
  }
  const topic = !app && use.startsWith('page:') ? use : ''
  // "use" can be an old label, a catalogue facet key, or a product's own application ID.
  // Keep a stable representative in the menu but carry the chosen product ID into detail.
  const byKey = topic ? '' : facetLabel(rows, app || use)
  const alias = !topic && !app && !byKey && use && !rows.some(row => row.applications?.some(a => a.id === use)) &&
    facets.find(facet => facet.label === use)
  const label = byKey || (alias ? alias.label : '')
  const selected = byKey && !app ? use : facets.find(facet => facet.label === label)?.key || app || use
  const selectedOptions = [...Array.from(topics,([value,label]) => ({value,label})),
    ...facets.map(facet => ({ value: facet.label === label ? selected : facet.key, label: facet.label }))]
  const knownGrades = new Set(rows.flatMap(row => gradeOptions(row.grades).map(grade => grade.gradeCode)))
  const requested = (Array.isArray(sp.grade) ? sp.grade : [sp.grade]).filter(validGradeCode)
  const grade = [...new Set(requested.filter(value => knownGrades.has(value)))].slice(0, 2)
  const category = field(sp.category) === 'all' ? '' : field(sp.category)
  const matches = category ? visible.filter(row => words(row.slug) === category) : []
  const kind = catalogueKind(sp.kind) ? sp.kind : undefined
  const order = catalogueOrder(sp.order) ? sp.order : undefined
  const filters = {category, q:field(sp.q), use:selected, app:app || undefined, grade, kind, order}
  // Resolve the chosen application against the complete set. Its representative
  // may be on another product outside the requested category or current page.
  const unavailable = (category && matches.length !== 1) || (selected && !topic && !label)
  const eligible = unavailable ? [] : selectCatalogue(rows,visible,{
    kind, order, categoryId:matches.length ? Number(matches[0].id) : undefined,
  },lang)
  const result = productPage(topic ? eligible.filter(row => row.target?.applications.some(item => 'page:' + item.id === topic))
    : eligible,{q:filters.q,use:label,page:sp.page})
  return { rows, eligible, options, selectedOptions, label, filters, result, requested, preferred: byKey ? app || use : undefined,
    hasServices:rows.some(row => row.entryKind === 'service'),
    hasSubstances:rows.some(row => !!row.target?.substance?.cas) }
}

export function Catalogue({ data, lang, compare, path, siteSlug, downloads, copy = catalogueTerms({},lang,data.hasServices) }: {
  data: ReturnType<typeof catalogue>; lang: Locale; compare: boolean; path: string; siteSlug: string; downloads: boolean; copy?:CatalogueCopy
}) {
  const en = lang === 'en'
  const { result, filters, options, selectedOptions, label } = data
  const pager = pagination(result, lang, page => listingHref(path, lang, filters, page))
  return <div className="hyb-wrap hyp-directory">
    <div className="hyp-results-grid">
      <div className="hyp-filters"><CatalogueFilters lang={lang} path={path} compare={compare}
        initial={filters} hasSubstances={data.hasSubstances} hasServices={data.hasServices} copy={copy}
        categories={options} applications={selectedOptions} /></div>
      <div className="hyp-results">
        <p className="hyp-count" role="status">
          {copy.results}{en ? ': ' : '：'}
          {result.totalDocs}
        </p>
        {result.docs.length ? <ol className="hyp-index hyp-catalogue">
          {result.docs.map(product => {
            const app = productApplicationId(product,label,data.preferred)
            const target = product.target
            const form = target?.formKey
            const service = product.entryKind === 'service'
            const href = productFormHref(listingHref(detailPath(path, product.slug)!, lang, {
              ...filters, app, grade: service ? [] : gradeChoices(product, data.requested),
            }, result.page),form)
            const uses = applications([product]).join(' / ')
            const grades = !service && product.grades?.map(row => words(row.gradeCode)).filter(Boolean).join(' / ')
            const anchor = 'product-' + product.id + (form ? '-' + form : '')
            return <li key={anchor} id={anchor} tabIndex={-1}><article>
              <div className="hyp-entry">
                <div className="hyp-index-marker"><span>{service ? (en ? 'Service' : '服务') : target?.productName || product.seriesCode}</span><span>{product.category?.name}</span></div>
                <div className="hyp-entry-copy">
                  <h2><a href={href}><span>{product.name}</span></a></h2>
                  {(product.subtitle || product.summary) && <p>{product.subtitle || product.summary}</p>}
                  {(uses || grades || (service ? !!target?.applications.length : target)) && <dl className="hyp-product-specs">
                    {target?.substance?.cas && <div><dt>{en ? 'CAS No.' : 'CAS 号'}</dt><dd>{target.substance.cas}</dd></div>}
                    {uses && <div><dt>{copy.use}</dt><dd>{uses}</dd></div>}
                    {!!target?.applications.length && <div><dt>{en ? 'Application guides' : '应用专题'}</dt><dd>
                      {target.applications.map(item => <div key={item.id}><a href={item.href}>
                        {[item.title,item.summary,'#' + item.id].filter(Boolean).join(' · ')}
                      </a></div>)}
                    </dd></div>}
                    {grades && <div><dt>{copy.code}</dt><dd>{grades}</dd></div>}
                    {!service && target && <div><dt>{en ? 'Supply status' : '供应状态'}</dt><dd>{supplyLabel(target.supplyState,lang)}</dd></div>}
                  </dl>}
                  {!service && !form && !compare && downloads && <div className="hyp-document"><OriginalDownload row={product}
                    endpoint={'/api/tds/' + encodeURIComponent(product.slug)} siteSlug={siteSlug} lang={lang} /></div>}
                </div>
              </div>
            </article></li>
          })}
        </ol> : <div className="hyp-state">
          <p>{pager.empty || (en ? 'No results. Try another term or remove a filter.' : '暂无匹配结果，请更换关键词或清除筛选。')}</p>
          <a href={listingHref(path, lang)}>{en ? 'Clear all' : '清除全部条件'}</a>
        </div>}
        <Pagination data={{ ...pager, groups: [] }} lang={lang} />
      </div>
    </div>
  </div>
}
