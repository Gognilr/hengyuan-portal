import React from 'react'
import Link from 'next/link'
import { ArrowUpRight, Globe, Settings2 } from 'lucide-react'
import { moduleEnabled } from '@/access/publicSite'
import { getAllSites, parseLocale } from '@/lib/portal-data'
import { getThemeTokens, resolveSiteHref } from '@/lib/themes'
import s from './overview.module.css'

export const dynamic = 'force-dynamic'

// Decorative editorial covers only. A company's configured artwork takes precedence.
const covers = {
  'enterprise-navy': '/images/hero-group-hq.jpg',
  'modern-chemical': '/images/hero-chemical-plant.jpg',
  'industrial-blue-dark': '/images/hero-graphite-electrode.jpg',
}

export default async function PlatformOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>
}) {
  const lang = parseLocale((await searchParams).lang)
  const en = lang === 'en'
  const sites = await getAllSites(lang)

  return (
    <div className={s.directory}>
      <header className={s.header}>
        <div className={s.bar}>
          <Link href={en ? '/?lang=en' : '/'} className={s.brand}>
            <span aria-hidden="true">HY</span>
            {en ? 'Hengyuan Group' : '恒源集团'}
          </Link>
          <div className={s.nav}>
            <Link href={en ? '/' : '/?lang=en'} hrefLang={en ? 'zh-CN' : 'en'}>
              <Globe size={16} />{en ? '中文' : 'EN'}
            </Link>
            <Link href="/admin">
              <Settings2 size={16} />{en ? 'Unified CMS Admin' : '进入统一总控后台'}
            </Link>
          </div>
        </div>
      </header>
      <main className={s.shell}>
        <div className={s.intro}>
          <div>
            <div className={s.kicker} lang="en">Hengyuan <span>/</span> Directory</div>
            <h1>{en ? 'Our companies' : '成员企业'}</h1>
          </div>
          <p>{en
            ? 'Visit a company website or go straight to products, notices and careers.'
            : '进入成员企业官网，或直接查阅产品资料、招采公告与招聘信息。'}</p>
        </div>
        <section id="sites-matrix" className={s.list} aria-label={en ? 'Company websites' : '企业官网'}>
          {sites.map((site, i) => {
            const theme = getThemeTokens(site.theme)
            const href = (path: string) => resolveSiteHref(site.slug, path, lang)
            const links = [
              [moduleEnabled(site, 'products') || moduleEnabled(site, 'prices'), '/products', en ? 'Products' : '产品资料'],
              [moduleEnabled(site, 'news') || moduleEnabled(site, 'procurement'), '/news', en ? 'News & notices' : '资讯公告'],
              [moduleEnabled(site, 'careers'), '/careers', en ? 'Careers' : '人才招聘'],
            ] as const
            return (
              <article key={site.id} style={{ '--brand': theme.primary } as React.CSSProperties}>
                <Link href={href('/')} className={s.cover} aria-label={site.name}>
                  <img src={site.coverImageUrl || covers[theme.key]} alt=""
                    loading={i < 3 ? 'eager' : 'lazy'} />
                  <span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                </Link>
                <div className={s.identity}>
                  <h2><Link href={href('/')}>{site.shortName || site.name}</Link></h2>
                  {site.shortName !== site.name && <p>{site.name}</p>}
                  {site.industrySector && <p>{site.industrySector}</p>}
                </div>
                {(site.overview || site.tagline) && <p>{site.overview || site.tagline}</p>}
                <div className={s.entry}>
                  <Link href={href('/')}>
                    {en ? 'Visit Official Site' : '进入独立官网'}<ArrowUpRight size={20} />
                  </Link>
                  <Link href={'/admin/collections/sites/' + site.id}>
                    {en ? 'Configure' : '后台配置'}
                  </Link>
                </div>
                <div className={s.routes}>
                  {links.map(([show, path, text]) => show && <Link key={path} href={href(path)}>{text}</Link>)}
                </div>
              </article>
            )
          })}
          {sites.length === 0 && <p role="status">{en ? 'No published sites yet.' : '暂无已发布站点。'}</p>}
        </section>
      </main>
      <footer className={s.bar}>
        <span>© {new Date().getFullYear()} {en ? 'Hengyuan Group' : '恒源集团'}</span>
        <Link href="/sitemap.xml">{en ? 'Sitemap' : '网站地图'} XML</Link>
      </footer>
    </div>
  )
}
