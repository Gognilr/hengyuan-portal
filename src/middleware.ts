import { NextResponse, type NextRequest } from 'next/server'
// Legacy uploads must never be accessible as static files, including on upgraded hosts.
export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname === '/media' || req.nextUrl.pathname.startsWith('/media/'))
    return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  // Derived only from an allowlisted query value, never from a caller-provided marker.
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-hy-page-language',req.nextUrl.searchParams.get('lang')==='en'?'en':'zh-CN')
  const response = NextResponse.next({request:{headers:requestHeaders}})
  if (req.nextUrl.searchParams.has('preview')) {
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }
  return response
}
export const config = { matcher: ['/', '/media/:path*', '/sites/:path*'] }
