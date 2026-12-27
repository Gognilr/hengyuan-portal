import config from '@payload-config'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { readJson } from '@/access/intake'
import { moduleEnabled } from '@/access/publicSite'
import { resolveVisitorSite } from '@/lib/site/domain-request'
import { materialGroups, type MaterialGroup, searchInput, searchPageSize, searchTypes, type SearchHit, type SearchPage } from '@/components/site/search-model'
import { matchIndex, publicIndex, type IndexEntry } from '@/lib/discovery/projection'
import { discoverySettings, includedEntries } from '@/lib/discovery/settings'
import { carbonSearch } from '@/lib/site/carbon-search'
import { groupSearchImages } from '@/lib/site/group-search-images'
import { pageNumber } from '@/lib/site/routes'

const empty:SearchPage = {results:[],total:0,page:1,types:[]}
const response = (value:SearchPage,status=200) => NextResponse.json(value,{status,headers:{
  'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',
}})
const typeOf = ({kind}:IndexEntry):SearchHit['type'] => kind === 'post' || kind === 'product' ? kind : 'page'
function updated(row:IndexEntry) {
  const date = Date.parse(row.updatedAt)
  return Number.isFinite(date) ? date : Number.MIN_SAFE_INTEGER
}

async function search(request:Request, params:Record<string,unknown> | null) {
  if (!params) return response(empty,400)
  const input = searchInput(params.site,params.lang,params.q)
  const filter = params.type === undefined ? 'all' : params.type
  const materialGroup = params.materialGroup
  if (materialGroup!==undefined && (filter!=='all' || !materialGroups.some(value=>value===materialGroup))) {
    return response(empty,400)
  }
  const requested = params.page === undefined ? '1' : typeof params.page === 'number' ? String(params.page) : params.page
  const number = pageNumber(requested)
  if (!input || (filter !== 'all' && !searchTypes.some(type => type === filter)) ||
      (params.order !== undefined && params.order !== 'date') || requested !== String(number)) return response(empty,400)
  try {
    const payload = await getPayload({config})
    const site = await resolveVisitorSite(request,payload,{siteSlug:input.site},'search')
    if (!site || (input.lang === 'en' && !moduleEnabled(site,'bilingual'))) return response(empty,404)
    const entries = await publicIndex(payload,site,input.lang)
    const settings = await discoverySettings(payload,site.id,input.lang)
    const allowed = includedEntries(entries,settings.excluded).filter(entry => entry.kind !== 'home')
    const types = searchTypes.filter(type => allowed.some(entry => typeOf(entry) === type))
    const methods = await carbonSearch(payload,site,input.lang,allowed,input.q,settings.aliases)
    const matched = matchIndex(allowed,input.q,settings.aliases)
    // The materials view groups the exact same anonymous hits, before paging.
    // Never load a protected document to supply a title or an extra match.
    const counts = materialGroup===undefined ? undefined : {all:matched.length,product:0,technical:0,other:0}
    const hits = matched.filter(row=>{
      if (!counts) return filter==='all' || typeOf(row)===filter
      const path = row.href.split('?')[0].slice(('/sites/'+site.slug+'/').length)
      const group:Exclude<MaterialGroup,'all'> = row.kind==='product' || path==='products' ? 'product'
        : /^(?:technology|downloads|research(?:\/[^/]+)?)$/.test(path) ? 'technical' : 'other'
      counts[group]++
      return materialGroup==='all' || materialGroup===group
    })
    // Stable sort preserves relevance for records with the same timestamp.
    if (params.order === 'date') hits.sort((a,b) => updated(b)-updated(a))
    const total = hits.length
    const page = Math.min(number,Math.max(1,Math.ceil(total/searchPageSize)))
    const offset = (page-1)*searchPageSize
    const slice = hits.slice(offset,offset+searchPageSize)
    const images = site.designVersion === 'v1' && slice.length
      ? await groupSearchImages(payload,site,input.lang,slice).catch(() => undefined) : undefined
    const results = slice.map(row => {
      const image = images?.get(row.href)
      const method = methods.get(row.href)
      return {type:typeOf(row),badge:row.badge,title:row.title,subtitle:row.subtitle,href:row.href,...(image && {image}),...(method && {method})}
    })
    return response({results,total,page,types,...(counts && {counts})})
  } catch {
    // An unavailable projection is not a confirmed zero-result search.
    return response(empty,503)
  }
}

export async function POST(request:Request) {
  return search(request,await readJson(request,2048))
}

export async function GET(request:Request) {
  const {searchParams} = new URL(request.url)
  const values:Record<string,string> = {lang:'zh'}
  for (const key of ['site','lang','q','type','page','order']) {
    const all = searchParams.getAll(key)
    if (all.length > 1) return response(empty,400)
    if (all.length) values[key] = all[0]
  }
  return search(request,values)
}
