import React, { type ReactNode } from 'react'
import { resolveSection, type DesignV1 } from '../../../lib/design/resolve'
import { record } from '../../../lib/design/text'
import type { ImageView, PlacedImage, PortalImage, PortalLink, PortalMenu, PortalSite } from '../../../lib/design/public-model'
import type { BrandMark } from '../../../lib/design/brand-contract'
import { brandAssets } from '../../../lib/design/brand-assets'
import { contactLines, FilingArea } from '../FooterDetails'
import { OfficialAccounts, PartnerLinks } from '../FooterChannels'
import { Disclosure, Logo, PlacedStill, StarterLinkReturn, Still } from './enhancements'
import { isImagePath, isPublicPath, linkAttributes, validLink, visibleLink as usable } from '../links'
import { palette as colors } from '../surface'
import { GroupDirectory, IndustryMenu, pathOf } from '../group-d/Navigation'

export type PublicLink = PortalLink
export type MenuItem = PortalMenu
export type PublicStill = PortalImage

// Local references only. Ownership, target eligibility, language and canonical
// URLs MUST already be resolved by the server, never by this display layer.
function local(url: string) {
  return isPublicPath(url) && url.startsWith('/')
}

// Only an explicitly approved navigation destination can leave the site.
function external(item:MenuItem) {
  if (!item.approvedExternal || item.disabledReason || !item.label.trim() || !/^https?:\/\//i.test(item.href)) return false
  try {
    const url = new URL(item.href)
    return !url.username && !url.password && !url.port && url.href === item.href
  } catch { return false }
}
const visibleMenu = (item:MenuItem) => usable(item) || external(item)

function LinkText({ item, action }: { item: MenuItem; action?: boolean }) {
  const text = <>{item.label}{item.badge && <small> {item.badge}</small>}
    {item.description && <small> {item.description}</small>}</>
  if (external(item)) return <a href={item.href} rel="noopener noreferrer" referrerPolicy="no-referrer">{text}</a>
  if (!usable(item)) return null
  return (
    <a {...linkAttributes(item)} aria-current={item.current ? 'page' : undefined}
      className={action ? 'hyb-action' : undefined}>{text}</a>
  )
}

function Menu({ items, top = false, groupLang }: { items: readonly MenuItem[]; top?: boolean; groupLang?:'zh'|'en' }) {
  return (
    <ul className="hyb-menu">
      {items.map((item, index) => {
        const children = item.children?.filter(visibleMenu)
        const list = children?.length ? (
          <ul>{children.map((child, i) => <li key={i}><LinkText item={child} /></li>)}</ul>
        ) : null
        return (
          <li key={index} data-contact={item.contact || undefined}>
            {list && top ?
              <Disclosure label={item.label} group="hyb-primary-menu">
                {groupLang && children?.length && !item.approvedExternal && pathOf(item).endsWith('/industries')
                  ? <IndustryMenu parent={item} lang={groupLang} items={children} render={link => <LinkText item={link}/>}/>
                  : <div><LinkText item={item} />{list}</div>}
              </Disclosure> :
              <><LinkText item={item} />{list}</>}
          </li>
        )
      })}
    </ul>
  )
}

function drawerIndustry(item: MenuItem, lang: 'zh'|'en') {
  if (item.approvedExternal || !validLink(item) || !pathOf(item).endsWith('/industries')) return null
  const children = item.children?.filter(child => validLink(child) || external(child))
  if (!children?.length) return null
  return <Disclosure label={item.label}>
    <IndustryMenu parent={item} lang={lang} items={children} render={link => <LinkText item={link}/>}/>
  </Disclosure>
}

export function SiteFrame({ design, lang, name, shortName, home, homeDisabledReason, navigation = [], footerLinks = [],
  footerText, children, identity, contact, registration, filingPending, channels, tools = [], searchControl, portal = false,
  imageLead = false, fullCover, groupLinks, starter, shellSettings, tagline }: Pick<PortalSite,'identity' | 'contact' | 'registration' | 'filingPending' | 'channels' | 'groupLinks' | 'tagline'> & {
  design: DesignV1
  starter?: PortalSite['starterKey']
  shellSettings?: PortalSite['shell']
  lang: 'zh' | 'en'
  name: string
  shortName?: string
  home: string
  homeDisabledReason?: string
  navigation?: readonly MenuItem[]
  footerLinks?: readonly MenuItem[]
  footerText?: string
  logo?: PublicStill | null
  tools?: readonly PublicLink[]
  searchControl?: ReactNode
  portal?: boolean
  imageLead?: boolean
  fullCover?:boolean
  children: ReactNode
}) {
  const { shell } = design
  const themed = !fullCover && portal && !identity?.key && starter
  const plain = themed === 'blank'
  const themedHead = themed && shell.header === (design.theme === 'editorial-gallery' ? 'masthead' : 'top')
  const themedFoot = themed && !plain && (record(shellSettings)?.footer == null || shell.footer === 'directory')
  const links = navigation.filter(visibleMenu)
  const footer = !groupLinks && (themedFoot || shell.footer === 'directory') ? footerLinks.filter(visibleMenu) : []
  const utilities = tools.filter(usable)
  const brand = fullCover ? name.trim() : shortName?.trim() || name.trim()
  const menuLabel = lang === 'zh' ? '导航' : 'Navigation'
  const pack = identity?.key && brandAssets[identity.key]
  const contactItem = !fullCover && identity?.key && identity.key !== 'group' ? links.find(item => item.contact && !item.children?.length) : undefined
  const header = fullCover ? 'top' : shell.header === 'overlay' && !imageLead ||
    pack && (shell.header === 'rail' || shell.header === 'masthead') ? 'top' : shell.header
  const contacts = contactLines(groupLinks ? {phone:contact?.phone} : contact)
  const showMain = !!(groupLinks || footer.length || contacts.address || identity?.footer || channels?.footer.length)
  const copyright = footerText?.trim()
  const showFooter = !!(showMain || channels?.groups.some(group => group.links.length) ||
    copyright || registration?.icp || registration?.police || filingPending)
  const title = name.trim() && name.trim() !== brand ? `${brand} · ${name.trim()}` : brand
  function lockup(mark?: BrandMark) {
    if (!brand) return null
    const file = mark && isImagePath(mark.src) ? mark : undefined
    const content = <>{file && <Logo src={file.src} key={file.src} alt="" width={file.width} height={file.height} />}
      <span>{brand}</span></>
    return local(home) || homeDisabledReason
      ? <a className="hyb-brand" {...linkAttributes({ label:title,href:home,disabledReason:homeDisabledReason },true)}
          data-background={file?.background ?? 'text'}
          data-combined={file?.combined || undefined}>{content}</a>
      : <span className="hyb-brand" data-background={file?.background ?? 'text'}
          data-combined={file?.combined || undefined}>{content}</span>
  }
  const languageLinks = utilities.map((item,index) => <a className="hyb-language" key={index}
    {...linkAttributes(item,true)} hrefLang={lang === 'zh' ? 'en' : 'zh-CN'}>
    {!themedHead && <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" /><ellipse cx="12" cy="12" rx="4.7" ry="10" /><path d="M2 12H22" />
    </svg>}
    <span>{(pack || themedHead) && lang === 'zh' ? 'EN' : item.label}</span>
  </a>)
  const ribbon = themedHead && !plain && design.theme === 'enterprise-navy'
  const mast = themedHead && !plain && design.theme === 'editorial-gallery'
  const utilitiesRow = (utilities.length > 0 || searchControl || contactItem) && <div className="hyp-utilities">
      {searchControl}{languageLinks}
      {contactItem && <a className="hyb-contact-link" {...linkAttributes(contactItem)}
        aria-current={contactItem.current ? 'page' : undefined}>{contactItem.label}</a>}
    </div>
  const mark = lockup(identity?.header)
  const primary = links.length > 0 && (
      <nav aria-label={menuLabel}>
        <Menu items={links} top={portal} groupLang={identity?.key === 'group' ? lang : undefined} />
        <Disclosure label={themedHead ? (lang === 'zh' ? '菜单' : 'Menu') : menuLabel} drawer group={identity?.key === 'group' ? 'hyb-primary-menu' : undefined}>
          {identity?.key === 'group' ?
            <GroupDirectory items={links} lang={lang} render={item => <LinkText item={item}/>}
              name={name} language={languageLinks} industryMenu={portal ? item => drawerIndustry(item,lang) : undefined}/> : <>
            <Menu items={links} />
            {pack && utilities.length > 0 && <div className="hyb-drawer-tools">{languageLinks}</div>}
          </>}
        </Disclosure>
      </nav>
    )
  return (
    <div className={portal ? 'hyb-frame hyp-portal' : 'hyb-frame'} lang={lang === 'zh' ? 'zh-CN' : 'en'}
      data-starter={themed || undefined} id={themed ? 'hyb-top' : undefined}
      data-theme={design.theme} data-theme-version={design.themeVersion} data-full-cover={fullCover||undefined} data-header={header} data-brand={identity?.key} data-font={shell.fontPreset}
      data-density={shell.density} style={colors(design.surfaces[design.tone])}>
      {themed && <StarterLinkReturn />}
      <a className="hyb-skip" href="#hyb-main">{lang === 'zh' ? '跳至正文' : 'Skip to content'}</a>
      {themedHead ? <header className="hyb-head st-head">
        {ribbon && (utilitiesRow || tagline) && <div className="st-ribbon"><div className="st-frame">
          <span>{tagline}</span>{utilitiesRow}
        </div></div>}
        {mast && <div className="st-mast st-frame">
          <span>{tagline}</span>{mark}<span>{utilitiesRow}</span>
        </div>}
        <div className="st-row st-frame">
          {!mast && mark}{primary}{!ribbon && !mast && utilitiesRow}
        </div>
      </header> : <header className="hyb-wrap hyb-head">{mark}{primary}{utilitiesRow}</header>}
      <main id="hyb-main" tabIndex={-1}>{children}</main>
      {showFooter && (
        <footer id="site-footer" tabIndex={-1} className={channels ? 'hyb-foot hyb-channel-footer' : 'hyb-foot'}
          data-footer={shell.footer} data-starter-footer={themedFoot || undefined} data-group-footer={groupLinks ? true : undefined}>
          {!fullCover && pack && !groupLinks && contacts.hasActions && <div className="hyb-contact-band"><div className="hyb-wrap">
            <span>{lang === 'zh' ? '联系我们' : 'Contact us'}</span>
            <div>{contacts.actions}</div>
            {pack.wordmark && <strong aria-hidden="true">{pack.wordmark}<i>.</i></strong>}
          </div></div>}
          <div className="hyb-wrap hyb-foot-inner">
            {showMain && <div className="hyb-foot-main">
              {(themedFoot || groupLinks || identity?.footer || footer.length > 0 && pack) && <div className="hyb-foot-identity">
                {lockup(identity?.footer)}
                {name.trim() !== brand && <p className="hyb-company">{name}</p>}
              </div>}
              {footer.length > 0 && <Menu items={footer} />}
              {groupLinks && contacts.address ? <div className="gd-switchboard">
                {lang === 'en' ? 'Switchboard' : '公司总机'}{contacts.address}
              </div> : contacts.address}
              {!!channels?.footer.length && <OfficialAccounts lang={lang} accounts={channels.footer} placement="footer" />}
            </div>}
            {!!channels?.groups.length && <PartnerLinks lang={lang} groups={channels.groups} brand={identity?.key} />}
            {groupLinks && groupLinks.legal.length > 0 ? <div className="gd-legal">
              {copyright && <p className="hyb-copyright">{copyright}</p>}
              <nav aria-label={lang === 'en' ? 'Footer' : '页脚'}>
                {groupLinks.legal.map(item => <LinkText key={item.href} item={item}/>)}
              </nav>
            </div> : themedFoot ? <div className="st-bottom">
              {copyright && <p className="hyb-copyright">{copyright}</p>}
              <a href="#hyb-top">{lang === 'zh' ? '回到顶部' : 'Back to top'}</a>
            </div> : copyright && <p className="hyb-copyright">{copyright}</p>}
            <FilingArea lang={lang} registration={registration} filingPending={filingPending} />
          </div>
        </footer>
      )}
    </div>
  )
}

function focal(value: number | undefined, fallback = 0.5) {
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback
}

function dimensions(value?: Readonly<{ width?: number; height?: number }>) {
  const { width, height } = value ?? {}
  return typeof width === 'number' && typeof height === 'number' &&
    Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0
    ? { width, height } : undefined
}

function approvedView(view?: ImageView | null) {
  if (!view || !isImagePath(view.src) || view.src.includes(',') || !view.alt.trim()) return
  return { src: view.src, alt: view.alt, ...dimensions(view),
    position: `${focal(view.focalX) * 100}% ${focal(view.focalY) * 100}%` }
}

export function PublicFigure({ image, caption, lead = false, slot }: {
  image?: PublicStill | PlacedImage | null; caption?: string; lead?: boolean; slot?: 'media'
}) {
  if (image && 'tablet' in image) {
    const desk = approvedView(image.src === null ? null : image)
    const tablet = approvedView(image.tablet), phone = approvedView(image.phone)
    if (!desk && !tablet && !phone) return caption?.trim() ? <p className="hyb-caption">{caption}</p> : null
    return <figure className="hyb-figure" data-image-slot={slot}>
      <PlacedStill key={[desk?.src, tablet?.src, phone?.src].join('|')} views={{ desk, tablet, phone }} lead={lead} />
      {caption?.trim() && <figcaption className="hyb-caption">{caption}</figcaption>}
    </figure>
  }
  if (!image || !isImagePath(image.src) || !image.alt.trim()) {
    return caption?.trim() ? <p className="hyb-caption">{caption}</p> : null
  }
  const x = focal(image.focalX), y = focal(image.focalY)
  const phoneX = focal(image.phone?.focalX, x), phoneY = focal(image.phone?.focalY, y)
  const phoneSrc = image.phone?.src && isImagePath(image.phone.src) && !image.phone.src.includes(',') ? image.phone.src : undefined
  return (
    <figure className="hyb-figure" data-image-slot={slot}>
      <Still key={image.src + ':' + (phoneSrc ?? '')} src={image.src} alt={image.alt} lead={lead}
        sourceSize={dimensions(image)} phoneSrc={phoneSrc} phoneSize={phoneSrc ? dimensions(image.phone) : undefined}
        position={`${x * 100}% ${y * 100}%`} mobilePosition={`${phoneX * 100}% ${phoneY * 100}%`} />
      {caption?.trim() && <figcaption className="hyb-caption">{caption}</figcaption>}
    </figure>
  )
}

// The caller picks the single page heading. No default lead, form, media or data source.
export function TextFeature({ design, title, body, heading = 'h2', action, image, caption,
  tone, density }: {
  design: DesignV1
  title: string
  body?: readonly string[]
  heading?: 'h1' | 'h2'
  action?: PublicLink
  image?: PublicStill | null
  caption?: string
  tone?: 'inherit' | 'dark' | 'light'
  density?: 'inherit' | DesignV1['shell']['density']
}) {
  const section = resolveSection(design, { tone, density })
  const Heading = heading === 'h1' ? 'h1' : 'h2'
  return (
    <section className="hyb-section" style={colors(section.surface)} data-density={section.density}>
      <div className="hyb-wrap hyb-feature">
        <div className="hyb-copy">
          <Heading>{title}</Heading>
          {body?.map((line, i) => <p key={i}>{line}</p>)}
          {action && <LinkText item={action} action />}
        </div>
        <PublicFigure image={image} caption={caption} lead={heading === 'h1'} />
      </div>
    </section>
  )
}

export function EmptyDirectory({ message, clear }: { message: string; clear?: PublicLink }) {
  return (
    <div className="hyb-wrap hyb-empty">
      <p>{message}</p>
      {clear && <LinkText item={clear} action />}
    </div>
  )
}
