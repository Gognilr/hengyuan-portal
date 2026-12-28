import { moduleEnabled } from '@/access/publicSite'
import { hasVisiblePublicationText } from '@/lib/builder/publication-language'
import type { Locale, PortalLink, PortalSite } from '@/lib/design/public-model'
import { words } from '@/lib/design/text'
import { getSitePage, getSitePosts, getSiteProducts } from '@/lib/portal-data'
import { carbonListing, carbonNewsTab } from '@/lib/site/carbon-news'
import { carbonDirectory } from '@/lib/site/carbon-read'
import { groupListing, groupTab } from '@/lib/site/group-news-read'
import { readIndustryCatalogue, readIndustryPage } from '@/lib/site/industry-read'
import { newsPage } from '@/lib/site/operation-lists'
import { publishedRows, ruilaiNewsFilters, ruilaiNewsList } from '@/lib/site/ruilai-news-read'
import { readRuilaiCovers } from '@/lib/site/ruilai-products'
import { encodeRouteSlug, pageNumber, pageRouteEnabled, readablePageSlug } from '@/lib/site/routes'
import { relId } from '@/lib/trust/records'
import type { Site } from '@/payload-types'
import { catalogue } from './Catalogue'
import { catalogueView } from './carbon-d/catalogue-model'
import { newsFilters } from './carbon-d/NewsParts'
import { ruilaiDirectory } from './ruilai-d/Catalogue'
import { detailPath, field, listingHref, type SearchParams } from './operation-paths'

/** The failed resource supplies no label, category, anchor or permission.
 * Rebuild a return link from the same public rows used by the destination. */
export async function errorDirectory(site:Site & Pick<PortalSite,'identity'>, lang:Locale, directory:string,
  query:URLSearchParams, shell?:PortalSite):Promise<PortalLink | undefined> {
  const en = lang === 'en'
  const root = '/sites/' + site.slug
  const path = root + '/' + encodeRouteSlug(directory)
  const page = pageNumber(query.get('page'))
  const brand = site.designVersion === 'v1' ? site.identity?.key : undefined
  if (directory === 'news') {
    const news = moduleEnabled(site,'news'), notices = moduleEnabled(site,'procurement')
    if (!news && !notices) return
    const key = field(query.get('tab'))
    const tab = brand === 'group' && news ? groupTab(key,notices) :
      (news && key === 'news') || (notices && (key === 'procurement' || key === 'disclosure')) ? key : ''
    const year = field(query.get('year'))
    const sp = {tab,year,q:field(query.get('q')),kind:field(query.get('kind'))}
    const carbon = brand === 'carbon' && newsFilters(carbonNewsTab(tab,news),sp,moduleEnabled(site,'search'))
    const filters = carbon || (brand === 'ruilai' ? ruilaiNewsFilters(site,sp) :
      {tab,year:/^\d{4}$/.test(year) ? year : '',q:brand !== 'group' && moduleEnabled(site,'search') ? sp.q : ''})
    const requested = key && key !== 'all' && !tab ? 1 : page
    let current = 1
    if (requested > 1) {
      const posts = await getSitePosts(site.id,lang)
      const visible = posts.filter(row => words(row.title) && detailPath(path,row.slug))
      const list = brand === 'group' && news
        ? (await groupListing(site,lang,visible,filters,String(requested))).result
        : carbon ? (await carbonListing(site,lang,visible,carbon,String(requested))).result
        : brand === 'ruilai'
        ? await ruilaiNewsList(site,lang,publishedRows(site,lang,visible),filters,String(requested))
        : newsPage(site,visible,tab,String(requested),filters)
      if (list.page <= list.totalPages) current = list.page
    }
    const label = tab === 'procurement' ? (en ? 'Back to procurement' : '返回招采公告')
      : tab === 'disclosure' ? (en ? 'Back to disclosures' : '返回公示披露')
        : !news ? (en ? 'Back to notices' : '返回招采与公示')
          : (en ? 'Back to news' : '返回新闻列表')
    return { label,href:listingHref(path,lang,filters,current) }
  }
  if (directory === 'products') {
    if (!moduleEnabled(site,'products')) return
    const label = en ? 'Back to products' : '返回产品目录'
    const tab = field(query.get('tab'))
    if (brand === 'ruilai' && (tab === 'applications' || tab === 'selection' || tab === 'supply') &&
        shell?.ruilaiLinks?.[tab]) return {label,href:listingHref(path,lang,{tab})}
    if (!query.size || (query.size === 1 && query.has('q'))) {
      return {label,href:listingHref(path,lang,{q:field(query.get('q'))})}
    }
    const sp:SearchParams = { q:field(query.get('q')),category:field(query.get('category')),
      kind:field(query.get('kind')), order:field(query.get('order')),
      app:field(query.get('app')),use:field(query.get('use')),grade:query.getAll('grade'),page:String(page) }
    const {categories,products} = await getSiteProducts(site.id,lang)
    const targets = page > 1 || field(sp.use).startsWith('page:') || brand === 'ruilai' || brand === 'carbon'
      ? await readIndustryCatalogue(site,lang,products) : []
    const list = () => catalogue(site.id,categories,products,path,sp,targets,lang)
    let data = list()
    if (sp.app && !data.preferred) {
      delete sp.app
      data = list()
    }
    if (data.filters.category && !data.options.some(item => item.value === data.filters.category)) delete sp.category
    if (sp.use && !data.label && !data.selectedOptions.some(item => item.value === sp.use)) delete sp.use
    if (sp.category === undefined || sp.use === undefined) data = list()
    if (brand === 'ruilai' && shell?.ruilaiLinks) {
      const links = shell.ruilaiLinks
      const images = await readRuilaiCovers(site,lang,products)
      const selected = tab === 'grid' || tab === 'list' || /^(?:item|list)-.+$/.test(tab) ? tab : ''
      const view = ruilaiDirectory({data,path,lang,sp:{...sp,tab:selected},links,images})
      const valid = !view.item || !!view.chosen
      const filters = {...data.filters,tab:valid ? selected : view.list ? 'list' : ''}
      return {label,href:listingHref(path,lang,filters,valid && tab === selected && page <= view.pages ? page : 1)}
    }
    if (brand === 'carbon' && shell?.carbonLinks) {
      const links = shell.carbonLinks
      const directory = await carbonDirectory(site,lang)
      const records = directory.records.filter(r => data.rows.some(row => Number(row.id) === r.id && row.updatedAt === r.revision))
      const selected = ['name','filter','filters','uses','applications'].includes(tab) ? tab : ''
      const state = {...sp,tab:selected,process:field(query.get('process')),size:field(query.get('size'))}
      const resolve = () => catalogueView({data,path,lang,sp:state,links,records,siteSlug:site.slug,
        compare:false,downloads:false})
      let view = resolve()
      if (state.process && !view.processes.some(item => item.value === view.filters.process)) state.process = ''
      if (state.size && !view.sizes.some(item => item.value === view.filters.size)) state.size = ''
      if ((!state.process && view.filters.process) || (!state.size && view.filters.size)) view = resolve()
      const paged = tab === selected && selected !== 'uses' && selected !== 'applications'
      return {label,href:listingHref(path,lang,{...view.filters,tab:selected},paged && page <= view.result.totalPages ? page : 1)}
    }
    return {label,href:listingHref(path,lang,data.filters,data.result.page <= data.result.totalPages ? data.result.page : 1)}
  }
  if (!readablePageSlug(directory,false)) return
  // Only exact, published ancestors can become a return destination. A parent
  // does not need to appear in the menu, and may have been withdrawn itself.
  const parts = directory.split('/')
  while (parts.length) {
    const parent = parts.join('/')
    parts.pop()
    if (!pageRouteEnabled(site,parent,false)) continue
    const row = await getSitePage(site.id,parent,lang,undefined,site.slug,true)
    if (row?.slug !== parent || row._status !== 'published' || relId(row.site) !== site.id ||
        row.isHome || row.pageRole === 'home' || (site.designVersion === 'v1' && !row.pageRole) ||
        !hasVisiblePublicationText(row.title)) continue
    const params = new URLSearchParams()
    if (en) params.set('lang','en')
    if (parent === 'journal' && query.size) {
      const archive = await readIndustryPage(site,parent,lang)
      if (archive?.kind === 'journal') {
        const year = archive.data.years.find(value => String(value) === query.get('year'))
        if (year) params.set('year',String(year))
        const issue = archive.data.entries.find(item => item.total && String(item.total) === query.get('total') &&
          (!year || item.year === year))
        if (issue?.total) params.set('total',String(issue.total))
      }
    }
    return {label:(en ? 'Back to ' : '返回') + words(row.title),
      href:root + '/' + encodeRouteSlug(parent) + (params.size ? '?' + params : '')}
  }
}
