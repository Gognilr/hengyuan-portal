import type { Site } from '../../payload-types'
import type { ContactQuery, contactScope } from '../../components/site/ContactDetails'
import type { PublicEnterprise, PublicUnit } from '../builder/enterprise-public'
import { localizedHref } from '../builder/navigation-destinations'
import { navigationModules } from '../builder/navigation-contract'
import type { Locale } from '../design/public-model'
import { serviceBranches, type ServiceBranch } from '../design/group-services'
import { records } from '../design/text'
import type { ContactCard } from '../intake/contract'
import { publicIntake, publicSupportIntakes } from '../intake/public'
import { publicProtected } from '../intake/protected-public'
import { getSitePosts, getSiteRedirect } from '../portal-data'
import { getPublicSitePage } from './queries'
import { decodeRoutePath, routeEnabled, validSlug } from './routes'

type Scope = Awaited<ReturnType<typeof contactScope>>
type Entry = ServiceBranch | 'careers' | 'complaint' | 'report' | 'tender' | 'faq' | 'privacy'
type Notice = { purpose:string; notice:string; noticeVersion:string; protected:boolean }
export type GroupServiceData = {
  path:string
  links:Partial<Record<Entry,string>>
  cards:ContactCard[]
  selected?:string
  notices:Notice[]
  unit?:PublicUnit
}

// Only follow the directory assigned by the published C04 business line.
// A similarly named company, the first row in a directory, or a pasted URL
// cannot confer a site grant on a product.
async function linkedUnit(site:Site,lang:Locale,enterprise?:PublicEnterprise) {
  if (enterprise?.contacts.length !== 1) return
  const [contact] = enterprise.contacts
  const prefix = '/sites/'+site.slug+'/'
  const suffix = (lang === 'en' ? '?lang=en' : '')+'#unit-'+contact.id
  if (!contact.directory.startsWith(prefix) || !contact.directory.endsWith(suffix)) return
  const path = decodeRoutePath(contact.directory.slice(prefix.length-1,-suffix.length))
  if (!path || path === '/product-info' || await getSiteRedirect(site.id,path,site,lang)) return
  const directory = await getPublicSitePage(site.slug,path.slice(1),lang)
  if (directory?.site.identity?.key !== 'group' || directory.page.state || directory.page.group?.preview) return
  return directory.page.group?.enterprise?.units.find(unit => unit.id === contact.id && unit.title === contact.title)
}

// GD70 shows only the notices that the same anonymous visitor can actually
// receive. Never project a route, a recipient, a submission token or a form.
async function disclosures(site:Site,lang:Locale) {
  const views:Notice[] = []
  const contact = await getSiteRedirect(site.id,'/contact',site,lang) ? null :
    await getPublicSitePage(site.slug,'contact',lang)
  const valid = contact?.site.identity?.key === 'group' && !contact.page.state && contact.page.pageRole === 'contact'
  const [regular,protectedViews,support] = await Promise.all([
    Promise.all([
      valid && contact ? publicIntake(site.id,lang,'page:'+contact.publicPageId) : null,
      site.enabledModules?.careers ? publicIntake(site.id,lang,'career') : null,
      site.enabledModules?.suppliers ? publicIntake(site.id,lang,'supplier') : null,
    ]),
    valid ? Promise.all([publicProtected(site.id,lang,'complaint'),publicProtected(site.id,lang,'report')]) : [],
    site.enabledModules?.selfService && site.enabledModules.customForms ? publicSupportIntakes(site.id,lang) : [],
  ])
  for (const view of [...regular,...support,...protectedViews]) {
    if (!view?.open || view.locale !== lang || !view.notice.trim() || !view.noticeVersion.trim()) continue
    const { purpose,notice,noticeVersion } = view
    views.push({purpose,notice,noticeVersion,protected:'queue' in view})
  }
  return views
}

async function serviceTargets(site:Site,lang:Locale,links:GroupServiceData['links']) {
  if (await getSiteRedirect(site.id,'/services',site,lang)) return
  const services = await getPublicSitePage(site.slug,'services',lang)
  if (services?.site.identity?.key !== 'group' || services.page.state || services.page.group?.scene !== 'GD60') return
  const keys = new Set(records(services.page.layout).map(row => row.blockKey))
  serviceBranches.forEach((key,index) => {
    if (key !== 'product' && !site.enabledModules?.procurement) return
    const prefix = 'gd'+(61+index)+'-'
    if (keys.has(prefix+'card') && keys.has(prefix+'lead')) {
      links[key] = '/sites/'+site.slug+'/services'+(lang === 'en' ? '?lang=en' : '')+'#'+key
    }
  })
}

/** Called only after the host has selected a live, localized D page. */
export async function readGroupServices(site:Site,lang:Locale,path:string,scope:Scope|null,
  query:ContactQuery,enterprise?:PublicEnterprise):Promise<GroupServiceData|undefined> {
  if (site.designVersion !== 'v1' || site._status !== 'published' || site.siteStatus !== 'active' ||
      !validSlug(site.slug) || (lang === 'en' && !site.enabledModules?.bilingual)) return
  const data:GroupServiceData = {path,links:{},cards:[],notices:[]}
  const {links} = data
  if (path === 'privacy') {
    data.notices = await disclosures(site,lang)
    return data
  }
  if (path === 'product-info') {
    const [unit] = await Promise.all([linkedUnit(site,lang,enterprise),serviceTargets(site,lang,links)])
    data.unit = unit
    return data
  }
  if (!scope || (path !== 'contact' && path !== 'services') || scope.services !== (path === 'services')) return
  const base = '/sites/'+site.slug
  const language = lang === 'en' ? '?lang=en' : ''
  data.cards = scope.cards
  if (scope.department && scope.department.key === query.dept) data.selected = scope.department.key
  if (routeEnabled(site,'careers')) links.careers = base+'/careers'+language
  for (const channel of scope.channels) {
    if (channel.locale === lang && (channel.open || channel.guidance.trim())) {
      links[channel.queue] = (scope.services ? base+'/contact'+language : '')+'#'+channel.queue
    }
  }
  if (!scope.services) {
    await serviceTargets(site,lang,links)
    if (scope.channels.length && !await getSiteRedirect(site.id,'/privacy',site,lang)) {
      const privacy = await getPublicSitePage(site.slug,'privacy',lang)
      if (privacy?.site.identity?.key === 'group' && !privacy.page.state && privacy.page.group?.scene === 'GD70') {
        links.privacy = base+'/privacy'+language
      }
    }
    if (site.enabledModules?.selfService) links.faq = base+'/support'+language+'#faq'
    for (const key of serviceBranches) {
      if (!links[key] && data.cards.some(card => card.key === key)) links[key] = '#'+key
    }
  } else if (site.enabledModules?.procurement) {
    // Only a live procurement notice can open this entrance. A disclosure
    // in the same list is not a call for supplies. The news route rechecks
    // publication windows, corrections and file permissions on each visit.
    const posts = await getSitePosts(site.id,lang,0,'procurement')
    if (posts.some(row => row.category === 'procurement')) {
      links.tender = localizedHref(site.slug,navigationModules.procurement,lang)
    }
  }
  return data
}
