import React from 'react'
import type { Site } from '@/payload-types'
import type { BrandKey } from '@/lib/design/brand-assets'
import type { Locale } from '@/lib/design/public-model'
import type { ContactCard } from '@/lib/intake/contract'
import { publicContacts } from '@/lib/intake/public'
import { getSiteProducts } from '@/lib/portal-data'
import { publicFormNames } from '@/lib/site/applications'
import { productFormHref, productPath } from '@/lib/site/product-routes'
import { serviceKeys } from '@/lib/site/service-channels'
import { protectedChannels, protectedLinks } from './ProtectedChannels'
import { EnquiryChecklist, type ChecklistChoice } from './EnquiryChecklist'
import s from './ContactDetails.module.css'

export type ContactQuery = {
  product?: string | string[]; form?: string | string[]
  compare?: string | string[]; dept?: string | string[]
}

const service = (key: string) => serviceKeys.some(value => value === key)
const anchor = (key: string) => service(key) ? key : 'department-' + key

export async function contactScope(site: Site, lang: Locale, query: ContactQuery, services = false) {
  const eligible = (card: ContactCard) => (!services || service(card.key)) &&
    (site.enabledModules?.procurement === true || !['raw','supplies','tender','cooperation'].includes(card.key))
  const [contacts, channels] = await Promise.all([publicContacts(site.id, lang), protectedChannels(site,lang,services)])
  const cards = contacts.filter(eligible)
  const chosen = cards.find(card => card.key === query.dept)
  // A translation is identified by its stable department key, never its
  // label, display order, phone number or another site's available contact.
  const translated = chosen && site.enabledModules?.bilingual &&
    (await publicContacts(site.id, lang === 'en' ? 'zh' : 'en')).some(card => eligible(card) && card.key === chosen.key)
  const department = chosen ? { key:chosen.key, anchor:anchor(chosen.key) } : undefined
  return { cards, services, channels, department, alternate:translated ? department : chosen ? null : undefined }
}

function Department({ card, lang }: { card: ContactCard; lang: Locale }) {
  const { department, purpose, phone, hours, email, address, external } = card
  const en = lang === 'en'
  return <div className={s.department} id={anchor(card.key)} tabIndex={-1}>
    <b>{department}</b>
    <small>{purpose}</small>
    {phone && <a className={s.phone} href={'tel:' + phone.replace(/[ ()-]/g, '')}
      aria-label={(en ? 'Call ' : '致电') + department + ' ' + phone}>{phone}</a>}
    {card.fax && <p>{en?'Fax ':'传真 '}{card.fax}</p>}
    {hours && <p>{hours}</p>}
    {address && <p>{address}</p>}
    {email && <a href={'mailto:' + encodeURIComponent(email).replace('%40', '@')}>{email}</a>}
    {external && <a href={external} target="_blank" rel="noopener noreferrer">
      {en ? 'Open external site' : '前往站外渠道'} · {new URL(external).hostname}
    </a>}
  </div>
}

// The planner receives only choices already published on this site. A changed
// product or delivery form cannot select another item by its display label.
async function plannerChoices(site: Site, lang: Locale, query: ContactQuery) {
  const { products } = await getSiteProducts(site.id, lang)
  const choices: ChecklistChoice[] = []
  let initial = -1
  for (const product of products) {
    const path = productPath(product.slug)
    if (!path) continue
    const href = '/sites/' + site.slug + path + (lang === 'en' ? '?lang=en' : '')
    if (query.product === product.slug && query.form === undefined) initial = choices.length
    choices.push({ title: product.name, href })
    if (product.entryKind === 'service') continue
    for (const [key, name] of publicFormNames(product.forms)) {
      if (query.product === product.slug && query.form === key) initial = choices.length
      choices.push({ title: product.name + ' · ' + name, href: productFormHref(href, key) })
    }
  }
  return { choices, initial, stale: initial < 0 && (query.product !== undefined || query.form !== undefined) }
}

export async function ContactDetails({ site, lang, brand, query, scope, hidePlanner }: {
  site: Site; lang: Locale; brand?: BrandKey; query: ContactQuery; scope: Awaited<ReturnType<typeof contactScope>>
  hidePlanner?:boolean
}) {
  const en = lang === 'en'
  const { cards, services, department } = scope
  const variant = !services && (brand === 'carbon' || brand === 'ruilai') ? brand : null
  const choices = variant && !hidePlanner && site.enabledModules?.products ? await plannerChoices(site, lang, query) : null
  const faq = !services && site.enabledModules?.selfService === true
    ? '/sites/' + site.slug + '/support' + (en ? '?lang=en' : '') + '#faq' : null
  const topic = variant === 'carbon' ? (query.compare ? 3 : 0) : query.dept === 'tech' ? 1 : 0
  const planner = variant && choices && (variant === 'carbon' || choices.choices.length > 0)
    ? <EnquiryChecklist key={JSON.stringify([site.id, lang, variant, choices.initial, choices.stale, topic])}
      lang={lang} variant={variant} {...choices}
      topic={topic} /> : null
  const channelLinks = protectedLinks(scope.channels, services ? '/sites/' + site.slug + '/contact' + (en ? '?lang=en' : '') : '')
  if (!cards.length && !faq && !planner && !channelLinks) return null
  const container = site.designVersion === 'v1' ? 'hyb-wrap' : 'mx-auto max-w-[1440px] px-6 lg:px-10'
  return <section className={s.contacts + ' ' + container} data-design={variant || undefined}>
    <div className={variant === 'carbon' && planner ? s.columns : undefined}>
      <div>
        {(!!cards.length || planner) && <>
          <h2>{services ? (en ? 'Service directory' : '服务目录') : (en ? 'Business contacts' : '业务部门')}</h2>
          {cards.length ? <>
            <nav className={s.departments} aria-label={en ? 'Find a department' : '按部门查找'}>
              {cards.map(card => <a key={card.key} aria-current={department?.key === card.key ? 'location' : undefined}
                href={'?' + (en ? 'lang=en&' : '') + 'dept=' + card.key + '#' + anchor(card.key)}>
                {card.department}
              </a>)}
            </nav>
            {cards.map(card => <Department key={card.key} card={card} lang={lang} />)}
            <p className={s.notice}>{en
              ? 'Calling, opening your email app or visiting an external site does not submit a request here.'
              : '拨打电话、打开邮件应用或前往站外渠道均不会在本站提交来件。'}</p>
          </> : <p>{en ? 'No verified contacts have been published.' : '暂无已核准的业务联系方式。'}</p>}
        </>}
        {channelLinks}
        {faq && <a href={faq}>{en ? 'Frequently asked questions' : '常见问题'}</a>}
      </div>
      {variant === 'carbon' && planner}
    </div>
    {variant === 'ruilai' && planner}
  </section>
}
