import React, { type ReactNode } from 'react'
import type { BlockBinding, PortalLink } from '../../../lib/design/public-model'
import { words } from '../../../lib/design/text'
import { PublicFigure } from '../builder-primitives'
import { anchorId } from '../Directory'
import { isPublicPath, linkAttributes, visibleLink } from '../links'
import { carbonAsset } from './assets'
import type { CarbonHomeProps } from './model'

export function homeView({lang,blocks,bindings,links,preview,feature,page,scene}:CarbonHomeProps) {
  const en = lang === 'en'
  const t = (zh:string, english:string) => en ? english : zh
  function part(key:string) {
    const block = blocks.find(row => row.key === key)
    if (!block) return
    const binding:BlockBinding = Object.hasOwn(bindings,key) ? bindings[key] : {}
    return {
      block, binding, title:words(block.fields.title), body:words(block.fields.body),
      props:{id:anchorId(binding.anchor), 'data-block-key':key, 'data-kind':block.type, 'data-layout':block.variant},
    }
  }
  // Only the current server projection may provide a destination. Keep text
  // but drop all navigable URLs, including module links, in a signed preview.
  function to(label:string, href?:string, target?:PortalLink):PortalLink|undefined {
    const disabledReason = target?.disabledReason || (preview ? t('只读预览','Read-only preview') : undefined)
    if (disabledReason) return {label,href:'',disabledReason}
    const path = target ? target.href : href
    if (isPublicPath(path)) return {label,href:path}
  }
  return {lang,en,t,part,to,links,preview,feature,page,scene}
}
export type HomeView = ReturnType<typeof homeView>
export type HomePart = NonNullable<ReturnType<HomeView['part']>>

const shapes = {
  go:'M4 20L20 4M6 4H20V18',
  arrow:'M2 12 H21 M14 5l7 7-7 7',
  down:'M12 1v21m-7-7 7 7 7-7',
  plus:'M3 12h18M12 3v18',
  pin:'M20 10q0 5-8 12Q4 15 4 10a8 8 0 0 1 16 0',
  doc:'M4 2h10l6 6v14H4ZM14 2v6h6M8 12h8m-8 4h5',
  search:'M15.2 15.2L21.5 21.5',
}
type Shape = keyof typeof shapes
export function Icon({type = 'go'}:{type?:Shape}) {
  return <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    {type === 'search' && <circle cx="10" cy="10" r="7.2"/>}
    <path d={shapes[type]}/>
    {type === 'pin' && <circle cx="12" cy="10" r="2.8"/>}
  </svg>
}

export function Action({link,icon,button}:{link?:PortalLink;icon?:Shape;button?:boolean}) {
  if (!visibleLink(link)) return null
  return <a className={button ? 'btn' : 'link'} {...linkAttributes(link)}>{link.label}<Icon type={icon}/></a>
}

export function Go({link,children}:{link?:PortalLink;children:ReactNode}) {
  return visibleLink(link) ? <a {...linkAttributes(link)}>{children}</a> : <>{children}</>
}

// PublicFigure preserves deliberately empty device slots, original dimensions
// and focal points. Original illustration captions follow the actual crop.
export function Photo({image,lead,art,slot = true,renditions}:{
  image:BlockBinding['image'];lead?:boolean;art?:string;slot?:boolean
  renditions?:{desk:string;phone:string}
}) {
  const focus = (value?:{focalX?:number;focalY?:number}|null) =>
    value?.focalX != null || value?.focalY != null || undefined
  const placed = !!image && 'tablet' in image
  const desk = image?.src ? image : undefined
  const tablet = placed ? image.tablet : desk
  const phone = placed ? image.phone : image?.phone?.src ? image.phone : desk
  const src = art && carbonAsset(art)
  // Match each resolved default independently. Keep caption and focal-point
  // checks on the binding, including explicit replacements and empty views.
  const picture = placed && src && renditions ? {
    ...(image.src === src ? {...image,src:renditions.desk} : image),
    tablet:image.tablet?.src === src ? {...image.tablet,src:renditions.desk} : image.tablet,
    phone:image.phone?.src === src ? {...image.phone,src:renditions.phone} : image.phone,
  } : image
  return <div className="photo" data-image-slot={slot ? 'media' : undefined}
    data-desk={focus(desk)} data-tablet={focus(tablet)} data-phone={focus(phone)}
    data-desk-art={src && src === desk?.src || undefined}
    data-tablet-art={src && src === tablet?.src || undefined}
    data-phone-art={src && src === phone?.src || undefined}>
    <PublicFigure image={picture} lead={lead}/>
  </div>
}
