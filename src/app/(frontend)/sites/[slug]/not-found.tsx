import React from 'react'
import { headers } from 'next/headers'
import type { Metadata } from 'next'
import { resolveDesign } from '@/lib/design/resolve'
import { errorRouteHeader, missingPageHeader } from '@/lib/site/error-route'
import { decodeRoutePath, validSlug } from '@/lib/site/routes'
import { SiteNotFound } from '@/components/site/SiteNotFound'
import { listingHref } from '@/components/site/operation-paths'
import { palette } from '@/components/site/surface'

export async function generateMetadata(): Promise<Metadata> {
  const en = (await headers()).get('x-hy-page-language') === 'en'
  return { title:en ? '404 · Page not found' : '404 · 未找到页面',description:null,
    robots:{index:false,follow:false},referrer:'no-referrer' }
}

// Only the middleware can mark an already-404 response. Other requests
// retain the framework boundary if a second, live read fails.
export async function missingResponse() {
  return (await headers()).get(missingPageHeader) === '1'
}

export default async function NotFound() {
  const request = await headers()
  const lang = request.get('x-hy-page-language') === 'en' ? 'en' : 'zh'
  const [path,query] = (request.get(errorRouteHeader) ?? '').split('?')
  const [,section,slug,...parent] = decodeRoutePath(path)?.split('/') ?? []
  const design = resolveDesign({designVersion:'v1',theme:'enterprise-navy',themeVersion:1})
  const neutral = <main lang={lang === 'en' ? 'en' : 'zh-CN'} className="hyb-frame hyp-portal hyp-platform"
    data-density="airy" style={design.kind === 'v1' ? palette(design.surfaces.light) : undefined}>
    <div className="hyb-wrap hyp-status">
      <h1>{lang === 'en' ? '404 · Page not found' : '404 · 未找到页面'}</h1>
      <p>{lang === 'en' ? 'Please check the address and try again.' : '请核对访问地址后重试。'}</p>
      <a href={listingHref('/',lang)}>{lang === 'en' ? 'Site directory' : '网站目录'}</a>
    </div>
  </main>
  if (section !== 'sites' || !validSlug(slug)) return neutral
  return <SiteNotFound slug={slug} lang={lang} directory={parent.join('/')}
    query={new URLSearchParams(query)} neutral={neutral} />
}
