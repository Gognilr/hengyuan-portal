import type { Payload, PayloadRequest } from 'payload'
import type { Locale, PortalMenu } from '../design/public-model'
import { records, words } from '../design/text'
import { linkedDestinations, localizedHref, moduleHref, publicAnchors } from '../builder/navigation-destinations'
import { destinationKeys } from '../builder/navigation-contract'
import type { Obj } from '../builder/command-utils'
import { dedicated, routeEnabled } from './routes'
import { serviceMenuCopy } from './legacy-intake-copy'

type Scope = {
  payload:Payload; site:Obj; slug:string; lang:Locale; path:string; pageId:number|null; req?:PayloadRequest
  visitor:Obj|null; navigation:readonly Obj[]; contacts:Set<number>; disabledReason:string
  preview?:boolean; action:(pageId:number,label:string)=>PortalMenu|undefined
}

// All public surfaces, including the mobile drawer and directory footer,
// consume this one projection. Never substitute a stale href for a typed id.
export async function visitorMenu(scope:Scope) {
  const {payload,site,slug,lang,path,pageId,req,visitor,navigation,contacts,disabledReason,action} = scope
  const rows = navigation.flatMap(row => [row,...records(row.children)])
  const linked = visitor && rows.some(row => row.targetKind === 'site' || row.targetKind === 'external')
    ? await linkedDestinations(payload,visitor,lang,req) : undefined
  const anchors = visitor && rows.some(row => row.targetKind === 'anchor')
    ? await publicAnchors(payload,visitor,lang,req) : undefined
  function item(row:Obj):PortalMenu[] {
    const label = words(row.label)
    if (row.hidden === true || !label) return []
    const unavailable:PortalMenu[] = req || scope.preview ? [{label,href:'',disabledReason}] : []
    const kind = row.targetKind as keyof typeof destinationKeys
    if (!Object.hasOwn(destinationKeys,kind) ||
        Object.values(destinationKeys).some(key => key !== destinationKeys[kind] && row[key] != null)) return unavailable
    const detail = {label,...(words(row.badge) && {badge:words(row.badge)}),
      ...(words(row.description) && {description:words(row.description)})}
    if (kind === 'page') {
      const id = row.pageId
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) return unavailable
      const resolved = action(id,label)
      return resolved ? [{...detail,...resolved,current:id===pageId,...(contacts.has(id) && {contact:true})}] : unavailable
    }
    if (!visitor) return unavailable
    if (kind === 'module') {
      let relative:string | undefined
      if (row.moduleKey != null) {
        const registered = moduleHref(site,row.moduleKey)
        if (registered && moduleHref(visitor,row.moduleKey)) relative = registered
      } else {
        // Compatibility only for the exact old, registered index syntax.
        const name = words(row.href).replace(/^\//,'')
        if (Object.hasOwn(dedicated,name) && routeEnabled(site,name) && routeEnabled(visitor,name)) relative = '/'+name
      }
      return relative ? [{...detail,...serviceMenuCopy(relative,detail,lang),href:localizedHref(slug,relative,lang),
        current:relative.slice(1).split(/[?#]/)[0] === path}] : unavailable
    }
    if (kind === 'anchor') {
      const key = words(row.anchorKey)
      return anchors?.has(key) ? [{...detail,href:localizedHref(slug,'/#section-'+key,lang)}] : unavailable
    }
    const choice = linked?.choices.find(choice => kind === choice.targetKind &&
      (kind === 'site' ? row.targetSiteId === choice.targetSiteId : row.linkId === choice.linkId))
    if (!choice) return unavailable
    if (kind === 'site') return [{...detail,href:choice.href+(lang === 'en' ? '?lang=en' : '')}]
    return req ? unavailable : [{...detail,href:choice.href,approvedExternal:true}]
  }
  return navigation.flatMap(row => item(row).map(parent => ({...parent,children:records(row.children).flatMap(item)})))
}
