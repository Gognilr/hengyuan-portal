import { NextResponse, type NextRequest } from 'next/server'
import { decodeRoutePath, encodeRouteSlug, readablePageSlug, validSlug } from './lib/site/routes'
import { redirectPath } from './lib/discovery/seo-path'
import { errorRoute, errorRouteHeader, missingPageHeader } from './lib/site/error-route'
import { domainEntrance, domainPageHeader } from './lib/site/domain-mode'
import { isRuilaiPreviewScene } from './lib/site/preview-scene'

const publicRead = /^\/api\/(?:search|news-share|(?:media\/file|tds|notice-pdf|ir-pdf)\/[^/]+|(?:shared-)?documents\/\d+\/download|footage\/\d+\/(?:en|zh)\/\d+\/\d+\/\d+\/(?:video|captions))$/
const publicPost = /^\/api\/(?:search|inquiries|receipt-status|suppliers(?:\/withdraw)?|custom-forms\/[^/]+\/submit|protected\/(?:complaint|report))$/
const hidden = () => new NextResponse(null,{status:404,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}})

// Legacy uploads must never be accessible as static files, including on upgraded hosts.
export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname
  const entry = domainEntrance(req.headers.get('host'))
  if (!entry || path === '/media' || path.startsWith('/media/')) return hidden()
  // Only this request's live rule lookup may supply the internal redirect.
  if (req.headers.has('x-hy-page-redirect') || path === '/api/page-redirect') return hidden()
  const page = path === '/' || path.startsWith('/sites/')
  const trial = path === '/theme-trial' || path.startsWith('/theme-trial/')
  if (entry.kind === 'platform' && !page && !trial) return NextResponse.next()
  // Derived only from an allowlisted query value, never from a caller-provided marker.
  const requestHeaders = new Headers(req.headers)
  requestHeaders.delete(domainPageHeader)
  if (entry.kind === 'domain') {
    // The loopback studio can use its configured development origin. A
    // simulated visitor host never inherits that plaintext exception.
    if (req.nextUrl.protocol !== 'https:') return hidden()
    const read = req.method === 'GET' || req.method === 'HEAD'
    if (req.nextUrl.searchParams.has('preview') || !decodeRoutePath(path)) return hidden()
    if (read && /^\/(?:_next\/static|images|qianyu)\//.test(path)) return NextResponse.next()
    if (read ? !(page || path === '/sitemap.xml' || publicRead.test(path)) :
        req.method !== 'POST' || !publicPost.test(path)) return hidden()
    requestHeaders.delete('authorization')
    requestHeaders.delete('cookie')
    if (path.startsWith('/api/media/file/')) {
      // Only the simulator needs the additional owner check. Keep the
      // platform's existing Payload file route completely unchanged.
      const local = req.nextUrl.clone()
      local.pathname = path.replace('/api/media/file/','/api/domain-media/')
      return NextResponse.rewrite(local,{request:{headers:requestHeaders}})
    }
    if (page) {
      // Never forward arbitrary query strings, preview tokens or intake
      // fields when following an old domain to the approved primary.
      const query = new URLSearchParams()
      for (const key of ['lang','tab','view','form','page','year']) {
        const values = req.nextUrl.searchParams.getAll(key)
        if (values.length === 1 && /^[a-z0-9_-]{1,64}$/i.test(values[0])) query.set(key,values[0])
      }
      requestHeaders.set(domainPageHeader,path + (query.size ? '?' + query : ''))
    }
  }
  requestHeaders.delete(missingPageHeader)
  let missing = false
  if (path.startsWith('/sites/') && (req.method === 'GET' || req.method === 'HEAD') &&
      !req.nextUrl.searchParams.has('preview')) {
    const decoded = decodeRoutePath(path)
    const [, , slug, ...parts] = decoded?.split('/') ?? []
    const from = redirectPath('/' + parts.join('/'),true)
    const langs = req.nextUrl.searchParams.getAll('lang')
    const lang = langs[0] ?? 'zh'
    if (decoded && slug) {
      const { visitorPageRoute } = await import('./lib/portal-data')
      const alias = validSlug(slug) && langs.length <= 1 && (lang === 'zh' || lang === 'en') ? from : null
      const route = await visitorPageRoute(req,slug,parts,alias,lang === 'en' ? 'en' : 'zh',req.nextUrl.searchParams)
      if (route === 'missing') missing = true
      else if (route) requestHeaders.set('x-hy-page-redirect',route.status + ' ' + route.location)
    } else {
      missing = true
    }
  }
  requestHeaders.set('x-hy-page-language',req.nextUrl.searchParams.get('lang')==='en'?'en':'zh-CN')
  requestHeaders.delete(errorRouteHeader)
  const directory = errorRoute(req.nextUrl.pathname,req.nextUrl.searchParams)
  if (directory) requestHeaders.set(errorRouteHeader,directory)
  // Set the HTTP status before React starts streaming. The page renders its
  // normal server-side error body, even when the client runtime never loads.
  if (missing) requestHeaders.set(missingPageHeader,'1')
  const response = NextResponse.next({status:missing ? 404 : 200,request:{headers:requestHeaders}})
  if (missing) {
    response.headers.set('Cache-Control','private, no-store')
    response.headers.set('X-Robots-Tag','noindex, nofollow')
    response.headers.set('Referrer-Policy','no-referrer')
  }
  if (entry.kind === 'domain') {
    response.headers.set('Cache-Control','private, no-store')
    response.headers.set('Referrer-Policy','no-referrer')
  }
  if (trial || req.nextUrl.searchParams.has('preview')) {
    const query = req.nextUrl.searchParams
    const lang = query.get('lang')
    const views = query.getAll('view')
    const segments = decodeRoutePath(req.nextUrl.pathname)?.slice(1).split('/')
    const start = trial ? 4 : 2
    if (!segments || segments.length < start || segments[0] !== (trial ? 'theme-trial' : 'sites') ||
        segments.length > start && !readablePageSlug(segments.slice(start).join('/'),false) ||
        '/' + encodeRouteSlug(segments.join('/')) !== req.nextUrl.pathname ||
        !query.get('preview') || query.getAll('preview').length !== 1 || query.getAll('lang').length !== 1 ||
        (lang !== 'zh' && lang !== 'en') || query.getAll('style').length > 1 ||
        (views.length > 0 && (trial || views.length !== 1 || (req.method !== 'GET' && req.method !== 'HEAD') ||
          !isRuilaiPreviewScene(segments.slice(start).join('/') || 'home',lang,views[0]))) ||
        [...query.keys()].some(key => !['preview','lang','_rsc','view'].includes(key) && !(trial && key === 'style'))) {
      return new NextResponse(null,{status:404,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}})
    }
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
    response.headers.set('Content-Security-Policy', "frame-ancestors 'self'; form-action 'none'; base-uri 'none'; img-src 'self' data:")
  }
  return response
}
export const config = { matcher: ['/:path*'], runtime: 'nodejs' }
