import type { Locale } from '../../../lib/design/public-model'
import { record, words } from '../../../lib/design/text'
import type { Product } from '../../../payload-types'
import { carbonProductUse } from '../../../lib/site/carbon-content'
import { productPage } from '../../../lib/site/operation-lists'
import { productFormHref } from '../../../lib/site/product-routes'
import { gradeChoices, productApplicationId } from '../../pilot/materials'
import type { catalogue } from '../Catalogue'
import { detailPath, field, listingHref, type ListingFilters, type SearchParams } from '../operation-paths'
import { categoryDesigns, selectionDesigns } from './catalogue-copy'
import { applicationPair, facetUse, detailLink, sheetLink, type Sample } from './detail-model'
import type { CarbonLinks, CarbonRecord } from './model'

export type CatalogueProps = {
  data: ReturnType<typeof catalogue>
  lang: Locale
  path: string
  sp: SearchParams
  links: CarbonLinks
  records: readonly CarbonRecord[]
  compare: boolean
  downloads: boolean
  siteSlug: string
}
type Row = CatalogueProps['data']['rows'][number]
type Card = Row & { record?: CarbonRecord; sample?: Sample }
export type CatalogueView = ReturnType<typeof catalogueView>

// Published product highlights have a title and a localized explanation.
// Keep them on their own category and name the owner in mixed catalogues.
type CategoryProduct = Pick<Row,'name'|'category'|'entryKind'|'target'> & Pick<Product,'highlights'>
export function categoryRequirements(rows:readonly CategoryProduct[],slug:string) {
  const products = rows.filter(row=>row.category?.slug===slug && !row.target?.formKey && row.entryKind!=='service')
  return products.flatMap(row=>(row.highlights ?? []).flatMap(item=>{
    const title = words(item.title)
    const detail = words(item.detail)
    return title && detail ? [[products.length>1 ? row.name+' · '+title : title,detail]] : []
  }))
}

// Page relationships, commercial forms and public technical samples are
// different objects. A sample may only narrow its own product's application.
function cardsFor(row: Row, record?: CarbonRecord): Card[] {
  if (row.target?.formKey || row.entryKind === 'service') return [row]
  const technical = record?.technical
  if (!technical?.samples.length) return [{ ...row, record }]
  return technical.samples.map(sample => {
    const sheet = technical.sheets.find(item => item.id === sample.sheetId)
    const column = sheet?.columns.find(item => item.id === sample.columnId)
    const applications = column?.kind === 'application'
      ? row.applications?.filter(item => item.id === column.target) : []
    const searchTerms = [...row.searchTerms, sample.processing, sample.particleSize]
    return { ...row, record, name: sample.name, sample, applications, searchTerms }
  })
}

// Processing labels are localized. Link to one stable sample identity from
// each group and resolve it again in the target language before comparing.
function sampleFacet(cards: Card[], key: 'processing' | 'particleSize', raw: unknown) {
  const groups = new Map<string, string>()
  const requested = field(raw)
  let selected: string | undefined
  for (const { id, sample } of cards) {
    if (!sample || !sample[key].trim()) continue
    const label = sample[key]
    const ref = field(id + ':' + sample.id)
    const value = key === 'processing' ? ref || field(label) : field(label) || ref
    if (!value) continue
    if (value === requested || label === requested) selected = label
    const first = groups.get(label)
    if (!first || value < first) groups.set(label, value)
  }
  const options = Array.from(groups, ([label, value]) => ({ label, value }))
  const value = selected ? groups.get(selected) : requested
  return { options, value, matches: (row: Card) => !requested || (!!selected && row.sample?.[key] === selected) }
}

// Resolve on the complete scoped set. The server owns counts and pagination,
// including a sample whose parent product is on another catalogue page.
export function catalogueView(props: CatalogueProps) {
  const { data, lang, sp, records, links, path } = props
  const en = lang === 'en'
  const designs = categoryDesigns(lang)
  const published = new Map<string, string | null>()
  for (const { value, label } of data.options) published.set(value, published.has(value) ? null : label)
  const categories = [
    ...designs.map(design => {
      const label = published.get(design.slug)
      const category = label && data.rows.find(row=>row.category?.slug===design.slug)?.category
      const requirements = category ? categoryRequirements(data.rows,design.slug) : []
      return {value:design.slug,label:label || design.label,
        design:{...design,intro:words(record(category)?.description) || design.intro,
          requirements:requirements.length ? requirements : design.requirements}}
    }),
    ...data.options.filter(item => published.get(item.value) && !designs.some(design => design.slug === item.value))
      .map(item => ({ ...item, design: undefined })),
  ].map(option => ({ ...option, href: listingHref(path, lang, { category: option.value }) }))
  const byId = new Map(records.map(row => [row.id, row]))
  const expanded = new Map(data.rows.map(row => [row, cardsFor(row, byId.get(Number(row.id)))]))
  const all = [...expanded.values()].flat()
  const process = sampleFacet(all, 'processing', sp.process)
  const size = sampleFacet(all, 'particleSize', sp.size)
  const filters = { ...data.filters, process: process.value, size: size.value }
  const topic = !filters.app && filters.use.startsWith('page:') ? filters.use : undefined
  const eligible = data.eligible.filter(row => !topic || row.target?.applications.some(item => 'page:' + item.id === topic))
  const cards = eligible.flatMap((row): Card[] => {
    const rows = expanded.get(row) ?? []
    if (!rows[0]?.sample) return rows
    // A published parent can have further uses without any sample tied to
    // them. Keep its own link, never attribute a different use's sample.
    const parent = data.label && !rows.some(item => item.applications?.some(a => a.label?.trim() === data.label))
    const query = filters.q.toLocaleLowerCase()
    const parentName = query && row.name.toLocaleLowerCase().includes(query) &&
      !rows.some(item => item.name.toLocaleLowerCase().includes(query))
    if (parent || (parentName && !filters.process && !filters.size)) return [{ ...row, record: byId.get(Number(row.id)) }]
    return parentName ? rows.map(item => ({ ...item, searchTerms: [...item.searchTerms, row.name] })) : rows
  }).filter(row => process.matches(row) && size.matches(row))
  const result = productPage(cards, { q: filters.q, use: data.label, page: sp.page })
  const list = (values: ListingFilters = {}, page = 1) => listingHref(path, lang, values, page)
  const tab = field(sp.tab)
  const returnTab = tab === 'uses' || tab === 'applications' ? tab : undefined
  const anchors = new Set<number>()
  const usages = selectionDesigns(lang).map(item => {
    const choices = data.selectedOptions.filter(option => !option.value.startsWith('page:') && facetUse(option.value,records) === item.key)
    const facet = choices.length === 1 ? choices[0] : undefined
    const product = links[item.key]
    const owner = product && records.find(row => row.href.split('?')[0] === product.split('?')[0])
    const id = returnTab && owner && !anchors.has(owner.id) ? 'product-' + owner.id : undefined
    if (owner) anchors.add(owner.id)
    const href = product && owner ? detailLink(product, { tab: returnTab, category: filters.category })
      : facet && list({ tab: 'filter', use: facet.value })
    const dedicated = owner && carbonProductUse(owner)===item.key
    return { ...item,href,id,...(dedicated && {title:owner.name,intro:owner.summary || item.intro}) }
  })
  const topics = [...new Map(data.rows.flatMap(row => (row.target?.applications ?? []).map(app => [app.id, app] as const))).values()]
  const comparisons = props.compare ? records.flatMap(record => (record.technical?.sheets ?? []).flatMap(sheet => {
    const [body,nipple] = applicationPair(sheet,record.technical?.samples)
    if (!body || !nipple) return []
    const address = listingHref(record.href.split('?')[0], lang, { ...filters, tab }, result.page)
    return [{ record, sheet, body, nipple, href: sheetLink(address, sheet, [body,nipple]) }]
  })) : []
  const original = comparisons.filter(pair => pair.sheet.id === 'r14-needle-coke')
  const pair = original.length === 1 ? original[0] : comparisons.length === 1 ? comparisons[0] : undefined
  return { ...props, categories, en, all, filters, result, usages, topics, processes: process.options,
    sizes: size.options, list, comparisons, pair }
}

export function productAnchor(row: Card) {
  const suffix = row.sample ? '-sample-' + row.sample.id : row.target?.formKey ? '-' + row.target.formKey : ''
  return 'product-' + row.id + suffix
}

export function cardHref(view: CatalogueView, row: Card, filters: ListingFilters = {}, page = 1) {
  const path = detailPath(view.path, row.slug)
  if (!path) return
  const app = filters.use || filters.app ? productApplicationId(row, view.data.label, view.data.preferred) : undefined
  const grade = row.entryKind === 'service' ? [] : gradeChoices(row, view.data.requested)
  const href = productFormHref(listingHref(path, view.lang, { ...filters, app, grade }, page), row.target?.formKey)
  return row.sample ? detailLink(href, { sample: row.sample.id }) : href
}
