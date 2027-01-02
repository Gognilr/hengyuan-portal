import React, { type ReactNode } from 'react'
import type { BlockBinding, PortalLink } from '../../../lib/design/public-model'
import { ruilaiAsset } from '../../../lib/design/ruilai-assets'
import { words } from '../../../lib/design/text'
import { headlineParts } from '../../../lib/site/editorial-lines'
import { PublicFigure } from '../builder-primitives'
import { anchorId } from '../Directory'
import { isPublicPath, linkAttributes, visibleLink } from '../links'
import { Icon } from './Icon'
import type { RuilaiHomeProps } from './model'

export function homeView({site,lang,blocks,bindings,links,preview,page,scene,view}:RuilaiHomeProps) {
  const en = lang === 'en'
  const t = (zh:string,english:string) => en ? english : zh
  function part(key:string) {
    const block = blocks.find(row => row.key === key)
    if (!block) return
    const binding:BlockBinding = Object.hasOwn(bindings,key) ? bindings[key] : {}
    return {
      block,binding,title:words(block.fields.title),body:words(block.fields.body),
      props:{id:anchorId(binding.anchor),'data-block-key':key,'data-kind':block.type,'data-layout':block.variant},
    }
  }
  function to(label:string,href?:string,target?:PortalLink):PortalLink|undefined {
    const disabledReason = target?.disabledReason || (preview ? t('只读预览','Read-only preview') : undefined)
    if (disabledReason) return {label,href:'',disabledReason}
    const path = target ? target.href : href
    if (isPublicPath(path)) return {label,href:path}
  }
  const textOnly = !part('rd-maleic')?.binding.image || (preview && view === 'RD48') || scene === 'RD48'
  return {site,lang,en,t,part,to,links,preview,page,scene,view,textOnly}
}
export type HomeView = ReturnType<typeof homeView>
export type HomePart = NonNullable<ReturnType<HomeView['part']>>

export function Go({link,children,className,id}:{link?:PortalLink;children?:ReactNode;className?:string;id?:string}) {
  if (!visibleLink(link)) return null
  return <a id={id} className={className} {...linkAttributes(link)}>{children ?? link.label}</a>
}
export function Action({link,button,arrow,id}:{link?:PortalLink;button?:boolean;arrow?:boolean;id?:string}) {
  return <Go id={id} link={link} className={button ? 'cta red' : 'quiet'}>
    {link?.label}<Icon name={arrow ? 'ar' : 'ne'}/>
  </Go>
}
// Keep focal points and an explicitly empty view attached to the actual slot.
// Overlay labels and secondary views belong only to the matching R14 original.
export function Photo({image,lead,art,slot=true}:{image:BlockBinding['image'];lead?:boolean;art?:string;slot?:boolean}) {
  const focus = (value?:{focalX?:number;focalY?:number}|null) =>
    value?.focalX != null || value?.focalY != null || undefined
  const desk = image?.src ? image : undefined
  const tablet = image && 'tablet' in image ? image.tablet : desk
  const phone = image && 'tablet' in image ? image.phone : image?.phone?.src ? image.phone : desk
  const src = art && ruilaiAsset(art)
  return <div className="rd-photo" data-image-slot={slot ? 'media' : undefined}
    data-desk={focus(desk)} data-tablet={focus(tablet)} data-phone={focus(phone)}
    data-desk-art={src && src === desk?.src || undefined}
    data-tablet-art={src && src === tablet?.src || undefined}
    data-phone-art={src && src === phone?.src || undefined}>
    <PublicFigure image={image} lead={lead}/>
  </div>
}

export function Culture({title}:{title:string}) {
  const [first,second] = headlineParts(title,/^\p{Script=Han}{4}$/u.test(title) ? 2 : 0,
    /^[a-z]+\s+[a-z]+$/i.test(title) ? 1 : 0)
  return second ? <>{first.trimEnd()}<i/>{second}</> : <>{title}</>
}
