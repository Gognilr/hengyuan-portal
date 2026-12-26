import React from 'react'
import { notFound } from 'next/navigation'
import { PortalPage } from '@/components/site/PortalPage'
import type { PortalPageProps } from '@/lib/design/public-model'
import { resolveDesign, type DesignInput } from '@/lib/design/resolve'
import { signedPage } from '@/lib/site/signed-preview'
import { readablePageSlug, validSlug } from '@/lib/site/routes'

export const dynamic = 'force-dynamic'
export const metadata = { title:'主题试用', robots:{ index:false, follow:false }, referrer:'no-referrer' } as const

// A published site's normal page preview uses the live shell. The designer
// may compare the already loaded draft's six appearance fields instead.
function designFields(style?: string): DesignInput {
  if (style === undefined) return {}
  if (typeof style !== 'string' || style.length > 96) notFound()
  const [header, footer, density, fontPreset, colorMode, primary, accent, ...extra] = style.split('.')
  if (extra.length || accent === undefined || (colorMode === 'inherit' && (primary || accent))) notFound()
  return { shell:{ header, footer, density, fontPreset }, colorMode, brandPrimary:primary, brandAccent:accent }
}

function catalog({ page, site, bindings, lang }: PortalPageProps): PortalPageProps['page'] {
  if (page.state || page.directory) return page
  const groups = Object.values(bindings ?? {}).flatMap(binding => binding.items?.length ? [{ items:binding.items }] : [])
  if (!groups.length) groups.push({ items:(site.navigation ?? []).map(link => ({
    title:link.label, href:link.href, disabledReason:link.disabledReason,
  })) })
  return { pageRole:'standard', title:lang === 'zh' ? '目录' : 'Directory', layout:[], directory:{ groups } }
}

// Remove only image projections. Rendering then follows the real missing
// image branches, including lead, responsive slots and the text lockup.
function withoutImages(props: PortalPageProps): PortalPageProps {
  const { site, page } = props
  const bindings = Object.fromEntries(Object.entries(props.bindings ?? {}).map(([key, value]) => [
    key, JSON.parse(JSON.stringify(value, (field, item) => field === 'image' ? undefined : item)),
  ]))
  const channels = site.channels && JSON.parse(JSON.stringify(site.channels, (field, item) => field === 'src' ? undefined : item))
  return { ...props, bindings, site:{ ...site, channels, logo:null, identity:{ key:site.identity?.key } },
    page:{ ...page, special:page.special?.map(item => ({ ...item, image:undefined })) } }
}

export default async function TrialPage({ params, searchParams }: {
  params: Promise<{ theme:string; path:string[] }>
  searchParams: Promise<{ preview?:string; lang?:string; style?:string }>
}) {
  const { theme, path:[view, site, ...parts] } = await params
  const { preview, lang, style } = await searchParams
  const page = parts.length ? parts.join('/') : 'home'
  if (!validSlug(site) || !['home','catalog','detail','noimg'].includes(view) ||
      (view === 'detail') !== !!parts.length || !readablePageSlug(page, !parts.length) ||
      typeof preview !== 'string' || !preview || preview.length > 2048 || (lang !== 'zh' && lang !== 'en')) notFound()
  const signed = await signedPage(preview, { site, page, lang }, 'theme')
  if (!signed || signed.legacy) notFound()
  const { props, candidateId } = signed.value
  const original = resolveDesign(props.site)
  if (original.kind !== 'v1') notFound()
  const projected = { ...props.site, ...designFields(style), theme }
  const design = resolveDesign(projected)
  if (design.kind !== 'v1') notFound()
  const problems = [
    ...design.issues.map(issue => issue.code === 'low-contrast' ? '品牌主色与背景对比度不足' : '外观字段不兼容'),
    ...(signed.value.layoutProblems ?? []),
    ...(props.page.state ? ['当前语言没有可用内容'] : []),
  ]
  const content = { ...props, site:projected, page:view === 'catalog' ? catalog(props) : props.page }
  return <div data-preview-candidate={candidateId} data-trial-theme={theme} data-trial-view={view}
    data-base-theme={original.theme} data-theme-version={design.themeVersion}
    data-trial-issues={[...new Set(problems)].join('、')} style={{ display:'contents' }}>
    <PortalPage {...(view === 'noimg' ? withoutImages(content) : content)} />
  </div>
}
