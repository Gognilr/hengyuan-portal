import config from '@payload-config'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { readJson } from '@/access/intake'
import { moduleEnabled, resolvePublicSite } from '@/access/publicSite'
import { searchInput, searchPageSize, searchTypes, type SearchHit, type SearchPage } from '@/components/site/search-model'
import { matchIndex, publicIndex, type IndexEntry } from '@/lib/discovery/projection'
import { discoverySettings, includedEntries } from '@/lib/discovery/settings'
import { pageNumber } from '@/lib/site/routes'

const empty:SearchPage = {results:[],total:0,page:1,types:[]}
const response = (value:SearchPage,status=200) => NextResponse.json(value,{status,headers:{
  'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',
}})
const typeOf = ({kind}:IndexEntry):SearchHit['type'] => kind === 'post' || kind === 'product' ? kind : 'page'

async function search(params:Record<string,unknown> | null) {
  if (!params) return response(empty,400)
  const input = searchInput(params.site,params.lang,params.q)
  const filter = params.type === undefined ? 'all' : params.type
  const requested = params.page === undefined ? '1' : typeof params.page === 'number' ? String(params.page) : params.page
  const number = pageNumber(requested)
  if (!input || (filter !== 'all' && !searchTypes.some(type => type === filter)) ||
      requested !== String(number)) return response(empty,400)
  try {
    const payload = await getPayload({config})
    const site = await resolvePublicSite(payload,{siteSlug:input.site},'search')
    if (!site || (input.lang === 'en' && !moduleEnabled(site,'bilingual'))) return response(empty,404)
    const entries = await publicIndex(payload,site,input.lang)
    const settings = await discoverySettings(payload,site.id,input.lang)
    const allowed = includedEntries(entries,settings.excluded).filter(entry => entry.kind !== 'home')
    const types = searchTypes.filter(type => allowed.some(entry => typeOf(entry) === type))
    const hits = matchIndex(allowed,input.q,settings.aliases).filter(row => filter === 'all' || typeOf(row) === filter)
    const total = hits.length
    const page = Math.min(number,Math.max(1,Math.ceil(total/searchPageSize)))
    const offset = (page-1)*searchPageSize
    const results = hits.slice(offset,offset+searchPageSize).map(row => ({
      type:typeOf(row),badge:row.badge,title:row.title,subtitle:row.subtitle,href:row.href,
    }))
    return response({results,total,page,types})
  } catch {
    // An unavailable projection is not a confirmed zero-result search.
    return response(empty,503)
  }
}

export async function POST(request:Request) {
  return search(await readJson(request,2048))
}

export async function GET(request:Request) {
  const {searchParams} = new URL(request.url)
  const values:Record<string,string> = {lang:'zh'}
  for (const key of ['site','lang','q','type','page']) {
    const all = searchParams.getAll(key)
    if (all.length > 1) return response(empty,400)
    if (all.length) values[key] = all[0]
  }
  return search(values)
}
