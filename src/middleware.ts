import { NextResponse, type NextRequest } from 'next/server'
import { decodeRoutePath, encodeRouteSlug, readablePageSlug } from './lib/site/routes'
import { errorRoute, errorRouteHeader } from './lib/site/error-route'
// Legacy uploads must never be accessible as static files, including on upgraded hosts.
export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname === '/media' || req.nextUrl.pathname.startsWith('/media/'))
    return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  // Derived only from an allowlisted query value, never from a caller-provided marker.
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-hy-page-language',req.nextUrl.searchParams.get('lang')==='en'?'en':'zh-CN')
  requestHeaders.delete(errorRouteHeader)
  const directory = errorRoute(req.nextUrl.pathname,req.nextUrl.searchParams)
  if (directory) requestHeaders.set(errorRouteHeader,directory)
  const response = NextResponse.next({request:{headers:requestHeaders}})
  const trial = req.nextUrl.pathname === '/theme-trial' || req.nextUrl.pathname.startsWith('/theme-trial/')
  if (trial || req.nextUrl.searchParams.has('preview')) {
    const query = req.nextUrl.searchParams
    const lang = query.get('lang')
    const segments = decodeRoutePath(req.nextUrl.pathname)?.slice(1).split('/')
    const start = trial ? 4 : 2
    if (!segments || segments.length < start || segments[0] !== (trial ? 'theme-trial' : 'sites') ||
        segments.length > start && !readablePageSlug(segments.slice(start).join('/'),false) ||
        '/' + encodeRouteSlug(segments.join('/')) !== req.nextUrl.pathname ||
        !query.get('preview') || query.getAll('preview').length !== 1 || query.getAll('lang').length !== 1 ||
        (lang !== 'zh' && lang !== 'en') || query.getAll('style').length > 1 ||
        [...query.keys()].some(key => !['preview','lang','_rsc'].includes(key) && !(trial && key === 'style'))) {
      return new NextResponse(null,{status:404,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}})
    }
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
    response.headers.set('Content-Security-Policy', "frame-ancestors 'self'; form-action 'none'; base-uri 'none'; img-src 'self' data:")
  }
  return response
}
export const config = { matcher: ['/', '/media/:path*', '/sites/:path*', '/theme-trial/:path*'] }
