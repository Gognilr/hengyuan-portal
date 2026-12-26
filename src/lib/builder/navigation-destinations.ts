import type { Payload, PayloadRequest } from 'payload'
import { liveSite, moduleEnabled } from '../../access/publicSite'
import { planLayout } from '../design/registry'
import { records, words, readingLines, record } from '../design/text'
import { moduleCatalog } from '../site/module-catalog'
import { encodeRouteSlug, pageRouteEnabled, validSlug } from '../site/routes'
import { channelOwner, type ChannelDB } from './channel-access'
import { publicGroups, publicWebAddress } from './channel-links'
import { publishedChannels } from './channel-records'
import { type Language, type Obj, documentById, scoped } from './command-utils'
import { destinationKey, navigationModules, type NavigationChoice } from './navigation-contract'
import { hasVisiblePublicationText } from './publication-language'
import { database } from './store'

export type Destination = NavigationChoice & { stamp?:number }
export const moduleKeys = Object.keys(navigationModules) as (keyof typeof navigationModules)[]
export function moduleHref(site:Obj, key:unknown) {
  const registered = moduleKeys.find(k => key === k && moduleEnabled(site,k))
  return registered ? navigationModules[registered] : undefined
}

export function localizedHref(slug:string, relative:string, lang:Language) {
  const [path,fragment] = relative.split('#')
  const base = '/sites/' + slug + (path === '/' ? '' : path)
  return base + (lang === 'en' ? (base.includes('?') ? '&' : '?') + 'lang=en' : '') + (fragment ? '#' + fragment : '')
}

function anonymous(req?:PayloadRequest) {
  return req?.transactionID ? { req:{ transactionID:req.transactionID } } : {}
}

// Only materialized, visible home sections can receive an anchor. The renderer
// applies the same key rule. An empty block that renders null gets no menu link.
export function homeAnchors(site:Obj, page:Obj, lang:Language) {
  const result = new Map<string,string>()
  if (page.isHome !== true || page.slug !== 'home' || page.pageRole !== 'home' ||
      !hasVisiblePublicationText(page.title)) return result
  const plan = planLayout({pageRole:'home',layout:records(page.layout),locale:lang,
    enabledModules:record(site.enabledModules), leadMode:page.leadMode as Parameters<typeof planLayout>[0]['leadMode'] })
  for (const block of plan.blocks) {
    if (!validSlug(block.key) || block.key !== block.fields.blockKey) continue
    const title = words(block.fields.title)
    if ((block.type === 'intro' || block.type === 'contactInfo') && title ||
        block.type === 'richText' && (title || readingLines(block.fields.body).length)) {
      result.set(block.key,title || block.key)
    }
  }
  return result
}

async function approvedLinks(payload:Payload, site:Obj, lang:Language, req?:PayloadRequest) {
  const db:ChannelDB = req ? await database(req,true) : payload.db.drizzle
  const owner = await channelOwner(db,String(site.id))
  if (!owner?.active || owner.slug !== site.slug) return
  const links = (await publishedChannels(db,owner)).get('links')
  if (!links) return
  const now = Date.now()
  const rows = links.value.groups.flatMap(group => group.links.filter(link =>
    !!publicGroups([{...group,links:[link]}],lang,now).length && publicWebAddress(link.href) === link.href))
  return { rows, revision:links.revision }
}

// An entry in the public directory, a common group or management access alone
// does not grant inter-site navigation. Require this site's published approval
// of the exact HTTPS homepage, then resolve the destination anonymously.
export async function linkedDestinations(payload:Payload, site:Obj, lang:Language, req?:PayloadRequest) {
  const sources = await approvedLinks(payload,site,'zh',req)
  const translations = lang === 'en' && sources ? await approvedLinks(payload,site,'en',req) : undefined
  const choices:Destination[] = []
  const hosts = new Set<string>()
  for (const row of sources?.rows ?? []) {
    // A shared link id is anchored to the Chinese approval. English needs
    // its own live approval of precisely the same final address.
    const localized = lang === 'en' ? translations?.rows.find(other => other.href === row.href) : row
    if (!localized) continue
    const url = new URL(row.href)
    if ([...url.searchParams.keys()].some(k => /^(?:grant|preview|previewToken|token|secret|signature|sig|draft|accessToken)$/i.test(k))) continue
    choices.push({targetKind:'external',linkId:row.id,href:row.href,title:localized.label,published:true})
    if (url.protocol === 'https:' && url.href === url.origin + '/') hosts.add(url.hostname)
  }
  if (hosts.size) {
    const { docs } = await payload.find({...anonymous(req),collection:'sites',locale:lang,fallbackLocale:false,
      depth:0,draft:false,overrideAccess:false,pagination:false,limit:0,sort:'id',
      where:{and:[liveSite,{listed:{equals:true}},{domain:{in:[...hosts]}}]},
      select:{slug:true,domain:true,listed:true,name:true,shortName:true,designVersion:true,enabledModules:true,
        updatedAt:true,siteStatus:true,_status:true}})
    for (const target of docs) {
      if (target.id === site.id || target._status !== 'published' || target.siteStatus !== 'active' ||
          !target.listed || !target.domain || !hosts.has(target.domain) || !validSlug(target.slug) ||
          !hasVisiblePublicationText(target.name) || lang === 'en' && (!moduleEnabled(target,'bilingual') ||
            !hasVisiblePublicationText(target.shortName))) continue
      const homes = await payload.find({...anonymous(req),collection:'pages',locale:lang,fallbackLocale:false,
        depth:0,draft:false,overrideAccess:false,context:{publicSiteScope:target.id},limit:2,
        where:{and:[{site:{equals:target.id}},{isHome:{equals:true}},{_status:{equals:'published'}}]},
        select:{site:true,slug:true,title:true,updatedAt:true}})
      const home = homes.docs[0]
      if (homes.docs.length !== 1 || home.site !== target.id || home.slug !== 'home' || !hasVisiblePublicationText(home.title)) continue
      const stamp = Math.max(Date.parse(target.updatedAt),Date.parse(home.updatedAt))
      if (Number.isSafeInteger(stamp) && stamp > 0) choices.push({targetKind:'site',targetSiteId:target.id,
        title:target.name,href:'/sites/'+target.slug,published:true,stamp})
    }
  }
  return {choices,revision:sources?.revision}
}

export async function publicAnchors(payload:Payload, site:Obj, lang:Language, req?:PayloadRequest) {
  const homes = await payload.find({...anonymous(req),collection:'pages',locale:lang,fallbackLocale:false,
    depth:0,draft:false,overrideAccess:false,context:{publicSiteScope:Number(site.id)},limit:2,
    where:{and:[{site:{equals:site.id}},{isHome:{equals:true}},{_status:{equals:'published'}}]},
    select:{site:true,slug:true,title:true,pageRole:true,isHome:true,leadMode:true,layout:true,updatedAt:true}})
  const home = homes.docs[0]
  return homes.docs.length === 1 && home.site === site.id ? homeAnchors(site,{...home},lang) : new Map<string,string>()
}

export async function navigationOptions(req:PayloadRequest, site:Obj, mode:'draft'|'first'|'live',
  includeLinks:boolean, includeAnchors:boolean, publicSite?:Obj) {
  const live = mode === 'live'
  const english = moduleEnabled(site,'bilingual')
  const siteId = Number(site.id)
  const baseline = publicSite ?? (mode === 'draft' && site.siteStatus === 'active'
    ? await documentById(req,'site',String(siteId),'all',false) : site)
  const open = baseline.siteStatus === 'active' && baseline._status === 'published'
  const choices = new Map<string,Destination>()
  const pages = new Set<number>()
  let homeId:number | undefined
  const add = (choice:Destination) => choices.set(destinationKey(choice),choice)
  // Scope to the exact site before even considering ids. No unrelated site's
  // page title, slug, version, or administrative context enters the projection.
  const read = (lang:Language,draft:boolean,home = false) => req.payload.find({
    ...(draft ? scoped(req,lang) : {...anonymous(req),overrideAccess:false,locale:lang,
      fallbackLocale:false as const,context:{publicSiteScope:siteId},depth:0}),
    collection:'pages',draft,pagination:false,limit:0,sort:'id',
    where:{and:[{site:{equals:siteId}},...(draft ? [] : [{_status:{equals:'published'}}]),
      ...(home ? [{isHome:{equals:true}}] : [])]},
    select:{site:true,title:true,slug:true,isHome:true,pageRole:true,_status:true,
      ...(home && {layout:true,leadMode:true})},
  })
  const primary = await read('zh',!live)
  const secondary = english ? await read('en',!live) : undefined
  const en = new Map(secondary?.docs.map(doc => [doc.id,doc]))
  const published = live ? primary : await read('zh',false)
  const publicPages = new Set(published.docs.filter(p => open && p.site === siteId && p._status === 'published' &&
    (p.pageRole === 'home') === !!p.isHome && pageRouteEnabled(baseline,p.slug,!!p.isHome) &&
    hasVisiblePublicationText(p.title)).map(p => p.id))
  const publicEnglish = publicSite && open && moduleEnabled(baseline,'bilingual')
    ? await read('en',false) : undefined
  const englishPages = new Set(publicEnglish?.docs.filter(p => p.site === siteId && p._status === 'published' &&
    publicPages.has(p.id) && hasVisiblePublicationText(p.title) && hasVisiblePublicationText(record(baseline.name)?.en) &&
    hasVisiblePublicationText(record(baseline.shortName)?.en)).map(p => p.id))
  for (const page of primary.docs) {
    if (page.site !== siteId) continue
    pages.add(page.id)
    const other = en.get(page.id)
    if ((page.pageRole === 'home') !== !!page.isHome || !pageRouteEnabled(site,page.slug,!!page.isHome) ||
        live && !publicPages.has(page.id)) continue
    if (page.isHome) homeId = page.id
    add({targetKind:'page',pageId:page.id,title:page.title ?? '',titleEn:other?.title ?? '',
      href:page.isHome ? '/' : '/' + encodeRouteSlug(page.slug),published:publicPages.has(page.id)})
  }
  for (const key of moduleKeys) {
    const href = moduleHref(site,key)
    if (href && (!open || moduleEnabled(baseline,key))) {
      add({targetKind:'module',moduleKey:key,href,title:moduleCatalog[key][0],published:open})
    }
  }
  if (includeAnchors && homeId) {
    const anchors = async (locale:Language) => {
      const {docs} = await read(locale,!live,true)
      return docs.length === 1 && docs[0].id === homeId
        ? homeAnchors(site,{...docs[0]},locale) : new Map<string,string>()
    }
    const zh = await anchors('zh'), translated = english ? await anchors('en') : undefined
    for (const [key,title] of zh) add({targetKind:'anchor',anchorKey:key,href:'/#section-'+key,title,
      titleEn:translated?.get(key),published:publicPages.has(homeId)})
  }
  let linksRevision:number | undefined
  if (includeLinks) {
    const zh = await linkedDestinations(req.payload,site,'zh',req)
    const translated = english ? await linkedDestinations(req.payload,site,'en',req) : undefined
    linksRevision = zh.revision
    for (const choice of zh.choices) {
      const counterpart = translated?.choices.find(other => other.targetKind === choice.targetKind && other.href === choice.href)
      add({...choice,titleEn:counterpart?.title})
    }
  }
  return {choices,homeId,pages,linksRevision,publicPages,englishPages}
}
