import type { Site } from '../../payload-types'
import { createElement, type ReactElement } from 'react'
import type { contactScope, ContactQuery } from '../../components/site/ContactDetails'
import type { Locale, PortalSite } from '../design/public-model'
import type { ContactCard } from '../intake/contract'
import { publicContacts, publicIntake, publicSupportIntakes } from '../intake/public'
import { publicProtected } from '../intake/protected-public'
import { getSitePosts, getSiteProducts, getSiteRedirect } from '../portal-data'
import { bulletinWindow } from './bulletins'
import { readIndustryCatalogue, readIndustryProduct } from './industry-read'
import { productLinkRoot } from './product-routes'
import { getPublicSitePage } from './queries'
import { validSlug } from './routes'

type Query = ContactQuery & {tab?:string|string[]; grade?:string|string[]}
type Notice = {purpose:string; notice:string; noticeVersion:string}
type Scope = Awaited<ReturnType<typeof contactScope>>
export type CarbonChecklist = {
  choices:{title:string;href:string}[]
  initial:number
  stale:boolean
  compare:boolean
}
export type CarbonServiceData = {
  path?:string
  tab?:string
  cards?:ContactCard[]
  selected?:string
  checklist?:CarbonChecklist
  enquiryList?:ReactElement
  hasNotice?:boolean
  supplierOpen?:boolean
  notices?:Notice[]
}

// Use only the current public catalogue. An invalid or stale selector never
// chooses the first product, another form or an unbound technical column.
async function planner(site:Site,lang:Locale,query:Query):Promise<CarbonChecklist> {
  const choices:CarbonChecklist['choices'] = []
  const requested = query.product !== undefined || query.form !== undefined || query.grade !== undefined
  let initial = -1
  if (site.enabledModules?.products) {
    const {products} = await getSiteProducts(site.id,lang)
    const options = await readIndustryCatalogue(site,lang,products)
    const product = products.find(row => row.slug === query.product)
    const grades = Array.isArray(query.grade) ? query.grade : query.grade === undefined ? [] : [query.grade]
    for (const option of options) {
      if (productLinkRoot(option.href,lang,option.formKey) !== '/sites/'+site.slug) continue
      const title = option.formKey && option.productName ? option.productName+' · '+option.title : option.title
      if (product && option.id === product.id && option.formKey === query.form) {
        if (!grades.length) initial = choices.length
        else if (!option.formKey && !option.service && grades.length <= 2 && new Set(grades).size === grades.length) {
          const current = await readIndustryProduct(site,product,lang,grades)
          const allowed = new Set(current?.table.state === 'ready' ? current.table.columns.map(row => row.gradeCode) : [])
          for (const sheet of current?.technical?.sheets ?? []) {
            for (const column of sheet.columns) {
              if (column.kind === 'grade' && current?.grades.some(row => row.gradeCode === column.target)) {
                allowed.add(column.target)
              }
            }
          }
          if (grades.every(code => allowed.has(code))) {
            initial = choices.length
            const parameters = new URLSearchParams()
            for (const grade of grades) parameters.append('grade',grade)
            choices.push({title:[title,...grades].join(' · '),
              href:option.href+(option.href.includes('?') ? '&' : '?')+parameters})
          }
        }
      }
      choices.push({title,href:option.href})
    }
  }
  return {choices,initial,stale:requested && initial < 0,compare:typeof query.compare === 'string' && !!query.compare}
}

// Match the live form gates. Only the approved, localized notice is public
// here, never the route, recipient, personal fields or a submission version.
async function policies(site:Site,lang:Locale) {
  const enabled = site.enabledModules
  const contact = await getSiteRedirect(site.id,'/contact',site,lang) ? null : await getPublicSitePage(site.slug,'contact',lang)
  const published = contact?.site.identity?.key === 'carbon' && !contact.page.state && contact.page.pageRole === 'contact'
  const [regular,protectedViews,support] = await Promise.all([
    Promise.all([
      published && contact && (enabled?.inquiries || enabled?.customForms)
        ? publicIntake(site.id,lang,'page:'+contact.publicPageId) : null,
      enabled?.careers ? publicIntake(site.id,lang,'career') : null,
      enabled?.suppliers ? publicIntake(site.id,lang,'supplier') : null,
    ]),
    published ? Promise.all([publicProtected(site.id,lang,'complaint'),publicProtected(site.id,lang,'report')]) : [],
    enabled?.selfService && enabled.customForms ? publicSupportIntakes(site.id,lang) : [],
  ])
  const notices:Notice[] = []
  for (const view of [...regular,...protectedViews,...support]) {
    if (!view?.open || view.locale !== lang || !view.notice.trim() || !view.noticeVersion.trim()) continue
    const {purpose,notice,noticeVersion} = view
    notices.push({purpose,notice,noticeVersion})
  }
  return notices
}

// The host has already resolved the published localized template. This is
// never called by the studio, a signed preview, or a static asset route.
export async function readCarbonServices(site:Site & Pick<PortalSite,'identity'>,lang:Locale,path:string,
  scope:Scope|null,query:Query):Promise<CarbonServiceData|undefined> {
  if (site.designVersion !== 'v1' || site.identity?.key !== 'carbon' || site.siteStatus !== 'active' ||
      site._status !== 'published' || !validSlug(site.slug) || (lang === 'en' && !site.enabledModules?.bilingual)) return
  if (path === 'privacy') return {path,notices:await policies(site,lang)}
  if (path === 'contact') {
    if (!scope || scope.services) return
    const tab = query.tab === 'sales' || query.product !== undefined || query.form !== undefined ||
      query.grade !== undefined || query.compare !== undefined ? 'sales' : undefined
    const contact = {path,tab,cards:scope.cards,selected:scope.department?.key}
    const checklist = await planner(site,lang,query)
    if (lang !== 'en') return {...contact,checklist}
    if (!site.enabledModules?.products) return contact
    // The English contact page already offered this local-only list.
    // Keep the client and its CSS in the public host, outside PortalPage
    // and the signed / studio renderers.
    const [{EnquiryChecklist},{default:styles}] = await Promise.all([
      import('../../components/site/EnquiryChecklist'),import('../../components/site/ContactDetails.module.css'),
    ])
    const {choices,initial,stale,compare} = checklist
    const enquiryList = createElement('div',{className:styles.contacts,'data-design':'carbon'},
      createElement(EnquiryChecklist,{key:JSON.stringify([site.id,lang,checklist]),variant:'carbon',
        lang,choices,initial,stale,topic:compare ? 3 : 0}))
    return {...contact,enquiryList}
  }
  if ((path !== 'cooperation' && path !== 'procurement') || site.enabledModules?.procurement !== true) return
  const [cards,posts,supplier] = await Promise.all([
    publicContacts(site.id,lang),getSitePosts(site.id,lang,0,'procurement'),
    site.enabledModules.suppliers ? publicIntake(site.id,lang,'supplier') : null,
  ])
  const tab = query.tab === 'raw' || query.tab === 'supplies' || query.tab === 'cooperation' ? query.tab : undefined
  return {path,tab,cards:cards.filter(card => ['raw','supplies','cooperation'].includes(card.key)),
    hasNotice:posts.some(row => row.category === 'procurement' && row.procurementStage !== 'awarded' &&
      bulletinWindow(row,lang)?.archived === false),
    supplierOpen:!!(supplier?.open && supplier.kind === 'supplier' && supplier.locale === lang &&
      supplier.notice.trim() && supplier.noticeVersion.trim())}
}
