import type { IrReport, Site } from '../../payload-types'
import type { Locale } from '../design/public-model'
import { words } from '../design/text'
import { bulletinWindow } from './bulletins'

type Owner = Pick<Site,'designVersion'|'name'|'shortName'|'navigation'|'overview'|'contact'|'tagline'>
type Report = Pick<IrReport,'category'|'publishedAt'|'bulletin'|'exchangeTag'|'title'|'summary'>

export function investorHeading(site:Owner,lang:Locale) {
  const fallback = lang === 'en' ? 'Investor relations' : '投资者关系'
  // Legacy navigation is already localized and filtered for the published site.
  // The v1 shell resolves its own module links and labels.
  if (site.designVersion === 'v1') return {label:fallback}
  const entries = site.navigation?.filter(item => !item.hidden)
  const child = entries?.flatMap(item => item.children ?? []).find(item => !item.hidden && item.href === '/ir')
  const entry = child ?? entries?.find(item => item.href === '/ir')
  return {label:words(entry?.label) || fallback,summary:words(child?.description) || words(site.overview)}
}

// Reports are in publication order. A title-only archive, expired notice or
// withdrawal must never supply the overview or leak its former summary.
export function investorOverview(site:Owner,reports:readonly Report[],lang:Locale) {
  if (site.designVersion === 'v1') return []
  const en = lang === 'en'
  const current = reports.filter(row => bulletinWindow(row,lang)?.archived === false)
  const exchange = current.find(row => row.category === 'hrc_filing')
  const governance = current.find(row => row.category === 'governance')
  const contact = site.contact
  return [
    {kind:'exchange',label:exchange ? words(exchange.exchangeTag) || (en ? 'Exchange filings' : '交易所公告')
      : (en ? 'Company information' : '企业信息'),
      title:words(exchange?.title) || words(contact?.stockOrCode),summary:words(exchange?.summary)},
    {kind:'governance',label:en ? 'Corporate governance' : '公司治理',
      title:words(governance?.title) || words(site.name),
      summary:governance ? words(governance.summary) : words(site.tagline)},
    {kind:'contact',label:en ? 'Investor enquiries' : '投资者联系',
      title:words(contact?.phone) || words(contact?.email) || words(contact?.address),
      summary:[(contact?.phone || contact?.email) && words(contact?.address),words(contact?.workHours)].filter(Boolean).join(' · ')},
  ].filter(row => row.title)
}
