import React, { type ReactNode } from 'react'
import { resolveSection, type DesignV1 } from '../../../lib/design/resolve'
import type { ImageView, PlacedImage, PortalImage } from '../../../lib/design/public-model'
import { Disclosure, Logo, PlacedStill, Still } from './enhancements'
import { isPublicPath, validLink as usable } from '../links'
import { palette as colors } from '../surface'

export type PublicLink = { href: string; label: string; current?: boolean }
export type MenuItem = PublicLink & { children?: readonly PublicLink[] }
export type PublicStill = PortalImage

// Local references only. Ownership, target eligibility, language and canonical
// URLs MUST already be resolved by the server, never by this display layer.
function local(url: string) {
  return isPublicPath(url) && url.startsWith('/')
}

function LinkText({ item, action }: { item: PublicLink; action?: boolean }) {
  if (!usable(item)) return null
  return (
    <a href={item.href} aria-current={item.current ? 'page' : undefined}
      className={action ? 'hyb-action' : undefined}>{item.label}</a>
  )
}

function Menu({ items, top = false }: { items: readonly MenuItem[]; top?: boolean }) {
  return (
    <ul className="hyb-menu">
      {items.map((item, index) => {
        const children = item.children?.filter(usable)
        const list = children?.length ? (
          <ul>{children.map((child, i) => <li key={i}><LinkText item={child} /></li>)}</ul>
        ) : null
        return (
          <li key={index}>
            {list && top ?
              <Disclosure label={item.label} group="hyb-primary-menu">
                <div><LinkText item={item} />{list}</div>
              </Disclosure> :
              <><LinkText item={item} />{list}</>}
          </li>
        )
      })}
    </ul>
  )
}

export function SiteFrame({ design, lang, name, shortName, home, navigation = [], footerLinks = [],
  footerText, children, logo, tools = [], searchControl, portal = false }: {
  design: DesignV1
  lang: 'zh' | 'en'
  name: string
  shortName?: string
  home: string
  navigation?: readonly MenuItem[]
  footerLinks?: readonly MenuItem[]
  footerText?: string
  logo?: PublicStill | null
  tools?: readonly PublicLink[]
  searchControl?: ReactNode
  portal?: boolean
  children: ReactNode
}) {
  const { shell } = design
  const links = navigation.filter(usable)
  const footer = footerLinks.filter(usable)
  const utilities = tools.filter(usable)
  const brand = shortName?.trim() || name.trim()
  const menuLabel = lang === 'zh' ? '导航' : 'Navigation'
  return (
    <div className={portal ? 'hyb-frame hyp-portal' : 'hyb-frame'} lang={lang === 'zh' ? 'zh-CN' : 'en'}
      data-theme={design.theme} data-header={shell.header} data-font={shell.fontPreset}
      data-density={shell.density} style={colors(design.surfaces[design.tone])}>
      <a className="hyb-skip" href="#hyb-main">{lang === 'zh' ? '跳至正文' : 'Skip to content'}</a>
      <header className="hyb-wrap hyb-head">
        {brand && (local(home)
          ? <a className="hyb-brand" href={home} aria-label={name.trim() && name.trim() !== brand ? `${brand} · ${name.trim()}` : brand}>
            {logo && local(logo.src) && <Logo src={logo.src} key={logo.src} alt="" />}
            <span>{brand}</span>
          </a>
          : <span className="hyb-brand">{brand}</span>)}
        {(utilities.length > 0 || searchControl) && <div className="hyp-utilities">
          {searchControl}
          {utilities.map((item, index) => <LinkText item={item} key={index} />)}
        </div>}
        {links.length > 0 && (
          <nav aria-label={menuLabel}>
            <Menu items={links} top={portal} />
            <Disclosure label={menuLabel} drawer><Menu items={links} /></Disclosure>
          </nav>
        )}
      </header>
      <main id="hyb-main" tabIndex={-1}>{children}</main>
      {(footer.length > 0 || footerText?.trim()) && (
        <footer className="hyb-wrap hyb-foot" data-footer={shell.footer}>
          {footer.length > 0 && <Menu items={footer} />}
          {footerText?.trim() && <p>{footerText}</p>}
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
  if (!view || !local(view.src) || view.src.includes(',') || !view.alt.trim()) return
  return { src: view.src, alt: view.alt, ...dimensions(view),
    position: `${focal(view.focalX) * 100}% ${focal(view.focalY) * 100}%` }
}

export function PublicFigure({ image, caption, lead = false }: {
  image?: PublicStill | PlacedImage | null; caption?: string; lead?: boolean
}) {
  if (image && 'tablet' in image) {
    const desk = approvedView(image.src === null ? null : image)
    const tablet = approvedView(image.tablet), phone = approvedView(image.phone)
    if (!desk && !tablet && !phone) return caption?.trim() ? <p className="hyb-caption">{caption}</p> : null
    return <figure className="hyb-figure">
      <PlacedStill key={[desk?.src, tablet?.src, phone?.src].join('|')} views={{ desk, tablet, phone }} lead={lead} />
      {caption?.trim() && <figcaption className="hyb-caption">{caption}</figcaption>}
    </figure>
  }
  if (!image || !local(image.src) || !image.alt.trim()) {
    return caption?.trim() ? <p className="hyb-caption">{caption}</p> : null
  }
  const x = focal(image.focalX), y = focal(image.focalY)
  const phoneX = focal(image.phone?.focalX, x), phoneY = focal(image.phone?.focalY, y)
  const phoneSrc = image.phone?.src && local(image.phone.src) && !image.phone.src.includes(',') ? image.phone.src : undefined
  return (
    <figure className="hyb-figure">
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
