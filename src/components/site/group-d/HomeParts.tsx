import React, { type ReactNode } from 'react'
import type { BlockBinding, PortalItem, PortalLink } from '../../../lib/design/public-model'
import { words } from '../../../lib/design/text'
import { PublicFigure } from '../builder-primitives'
import { anchorId } from '../Directory'
import { linkAttributes, visibleLink } from '../links'
import type { GroupView } from './model'

export function homeParts({ blocks, bindings }: GroupView) {
  return (key: string) => {
    const block = blocks.find(row => row.key === key)
    if (!block) return
    const binding: BlockBinding = bindings && Object.hasOwn(bindings,key) ? bindings[key] : {}
    const body = words(block.fields.body)
    return {
      block, binding, title:words(block.fields.title), body,
      lines:body.split(/\r?\n/).map(words).filter(Boolean),
      props:{ id:anchorId(binding.anchor), 'data-block-key':key, 'data-kind':block.type, 'data-layout':block.variant },
    }
  }
}
export type Part = NonNullable<ReturnType<ReturnType<typeof homeParts>>>
export type Parts = ReturnType<typeof homeParts>

export function itemLink(item?: PortalItem) {
  return item && { label:item.title, href:item.href ?? '', disabledReason:item.disabledReason }
}

export function Go({ to, children, className }: { to?: PortalLink; children: ReactNode; className?: string }) {
  return visibleLink(to) ? <a className={className} {...linkAttributes(to)}>{children}</a>
    : <span className={className}>{children}</span>
}

const icons = {
  go:'M4 20L20 4M6 4H20V18',
  arrow:'M2 12 H21 M14 5l7 7-7 7',
  down:'M12 1v21m-7-7 7 7 7-7',
  pin:'M21 10c0 6-9 12-9 12S3 16 3 10a9 9 0 1118 0Z',
  close:'M4 4l16 16M4 20L20 4',
}

export function Icon({ type = 'go', left }: { type?: keyof typeof icons; left?: boolean }) {
  return <svg className={left ? 'ic left' : 'ic'} aria-hidden="true" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
    <path d={icons[type]}/>{type === 'pin' && <circle cx="12" cy="10" r="3"/>}
  </svg>
}

export function Action({ to, text, diagonal }: { to?: PortalLink; text?: string; diagonal?: boolean }) {
  if (!visibleLink(to) && !text) return null
  return <Go className="link" to={to}>{text || to?.label}{visibleLink(to) && <Icon type={diagonal ? 'go' : 'arrow'}/>}</Go>
}

export function Eyebrow({ children, field }: { children: ReactNode; field?: boolean }) {
  return <div className="eyebrow row" data-page-field={field ? 'pageHero.eyebrow' : undefined}>
    <svg viewBox="0 0 20 20" className="star" fill="currentColor" aria-hidden="true">
      <path d="M10 0C11 8 12 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0Z"/>
    </svg>{children}
  </div>
}

export function Heading({ name, title }: { name:string; title:string }) {
  return <div className="title"><Eyebrow>{name}</Eyebrow><h2>{title}</h2></div>
}

// No raw media IDs or fallback URLs. A deliberately empty device view stays
// empty. Only an explicit focal point overrides the corresponding R14 crop.
function focused(view?: {focalX?:number; focalY?:number} | null) {
  return view?.focalX != null || view?.focalY != null || undefined
}

export function Photo({ image, lead, slot = 'media' }: {
  image:BlockBinding['image']; lead?:boolean; slot?:'media' | 'locations.left.media' | 'locations.right.media' | null
}) {
  const desktop = image?.src ? focused(image) : undefined
  const placed = !!image && 'tablet' in image
  return <div className="photo" data-image-slot={slot || undefined} data-desk={desktop}
    data-tablet={placed ? focused(image.tablet) : desktop}
    data-phone={focused(image?.phone) || (!placed && desktop) || undefined}>
    <PublicFigure image={image} lead={lead} />
  </div>
}
