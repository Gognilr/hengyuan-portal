import React from 'react'
import { OriginalDownload } from '../OriginalDownload'
import { applicationFacets, applications, facetLabel, gradeChoices, productApplicationId, type Material } from '../pilot/materials'
import { gradeOptions, validGradeCode } from '../../lib/site/materials/grade-matrix'
import { addressableProducts } from '../../lib/site/product-routes'
import type { Locale } from '../../lib/design/public-model'
import { words } from '../../lib/design/text'
import { productPage } from '../../lib/site/operation-lists'
import { relId } from '../../lib/trust/records'
import { CatalogueFilters } from './CatalogueFilters'
import { Pagination } from './Directory'
import { detailPath, field, listingHref, pagination, type SearchParams } from './operation-paths'

type Category = { site?: unknown; slug?: string; name?: string; id: number | string }
type Product = Material & { _status?: string; site?: unknown; category?: Category | number | string | null; originalApproval?: unknown }

/** E2 supplies the complete, ordered, public set. Discard a broken or foreign reference before faceting. */
export function catalogue(siteId: string | number, categories: Category[], products: Product[], path: string, sp: SearchParams) {
  const ours = (row: { site?: unknown }) => String(relId(row.site)) === String(siteId)
  const visible = categories.filter(row => ours(row) && words(row.slug) && words(row.name))
  const options = visible.map(row => ({ label: words(row.name), value: words(row.slug) }))
  const byId = new Map(visible.map(row => [String(row.id), row]))
  const rows = addressableProducts(products,siteId).filter(row => words(row.name) && detailPath(path, row.slug))
    .map(row => ({ ...row, category: byId.get(String(relId(row.category))) ?? null }))
  const facets = applicationFacets(rows)
  const use = field(sp.use)
  const app = field(sp.app)
  // "use" can be an old label, a catalogue facet key, or a product's own application ID.
  // Keep a stable representative in the menu but carry the chosen product ID into detail.
  const byKey = facetLabel(rows, app || use)
  const alias = !app && !byKey && facets.find(facet => facet.label === use)
  const label = byKey || (alias ? alias.label : '')
  const selected = facets.find(facet => facet.label === label)?.key || app || use
  const selectedOptions = facets.map(facet => ({ value: facet.key, label: facet.label }))
  const knownGrades = new Set(rows.flatMap(row => gradeOptions(row.grades).map(grade => grade.gradeCode)))
  const requested = (Array.isArray(sp.grade) ? sp.grade : [sp.grade]).filter(validGradeCode)
  const grade = [...new Set(requested.filter(value => knownGrades.has(value)))].slice(0, 2)
  const filters = {
    category: field(sp.category) === 'all' ? '' : field(sp.category), q: field(sp.q), use: selected,
    app: app || undefined, grade,
  }
  const result = productPage(rows, { ...filters, app: app || selected, page: sp.page })
  return { options, selectedOptions, label, filters, result, requested, preferred: byKey ? app || use : undefined }
}

export function Catalogue({ data, lang, compare, path, siteSlug, downloads }: {
  data: ReturnType<typeof catalogue>; lang: Locale; compare: boolean; path: string; siteSlug: string; downloads: boolean
}) {
  const en = lang === 'en'
  const { result, filters, options, selectedOptions, label } = data
  const pager = pagination(result, lang, page => listingHref(path, lang, filters, page))
  return <div className="hyb-wrap hyp-directory">
    <div className="hyp-results-grid">
      <div className="hyp-filters"><CatalogueFilters lang={lang} path={path} compare={compare}
        initial={filters}
        categories={options} applications={selectedOptions} /></div>
      <div className="hyp-results">
        <p className="hyp-count" role="status">
          {compare ? (en ? 'Matching materials: ' : '符合条件的材料：') : (en ? 'Products: ' : '符合条件的产品：')}
          {result.totalDocs}
        </p>
        {result.docs.length ? <ol className="hyp-index hyp-catalogue">
          {result.docs.map(product => {
            const app = productApplicationId(product,label,data.preferred)
            const href = listingHref(detailPath(path, product.slug)!, lang, {
              ...filters, app, grade: gradeChoices(product, data.requested),
            }, result.page)
            const uses = applications([product]).join(' / ')
            const grades = product.grades?.map(row => words(row.gradeCode)).filter(Boolean).join(' / ')
            return <li key={product.id} id={'product-' + product.id}><article>
              <div className="hyp-entry">
                <div className="hyp-index-marker"><span>{product.seriesCode}</span><span>{product.category?.name}</span></div>
                <div className="hyp-entry-copy">
                  <h2><a href={href}><span>{product.name}</span><span aria-hidden="true">↗</span></a></h2>
                  {(product.subtitle || product.summary) && <p>{product.subtitle || product.summary}</p>}
                  {(uses || grades) && <dl className="hyp-product-specs">
                    {uses && <div><dt>{en ? 'Applications' : '应用'}</dt><dd>{uses}</dd></div>}
                    {grades && <div><dt>{en ? 'Grades' : '牌号'}</dt><dd>{grades}</dd></div>}
                  </dl>}
                  {!compare && downloads && <div className="hyp-document"><OriginalDownload row={product}
                    endpoint={'/api/tds/' + encodeURIComponent(product.slug)} siteSlug={siteSlug} lang={lang} /></div>}
                </div>
              </div>
            </article></li>
          })}
        </ol> : <div className="hyp-state">
          <p>{pager.empty || (en ? 'No results. Try another term or remove a filter.' : '暂无匹配结果，请更换关键词或清除筛选。')}</p>
          {!pager.empty && <a href={listingHref(path, lang)}>{en ? 'Clear all' : '清除全部条件'}</a>}
        </div>}
        <Pagination data={{ ...pager, groups: [] }} lang={lang} />
      </div>
    </div>
  </div>
}
