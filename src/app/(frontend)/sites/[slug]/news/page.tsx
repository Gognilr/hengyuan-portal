import {EditionNews} from '@/components/site/showcase/EditionNews'
import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { moduleEnabled } from '@/access/publicSite'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import { Directory } from '@/components/site/Directory'
import { NewsCentre } from '@/components/site/NewsCentre'
import { GroupNewsIndex } from '@/components/site/group-d/NewsIndex'
import { CarbonNewsIndex } from '@/components/site/carbon-d/NewsIndex'
import { RuilaiNewsIndex } from '@/components/site/ruilai-d/NewsIndex'
import { heading as ruilaiHeading } from '@/components/site/ruilai-d/NewsParts'
import { PortalFrame } from '@/components/site/PortalPage'
import { operationSite, OperationFrame } from '@/components/site/OperationFrame'
import { detailPath, field, listingHref, pagination, type SiteRequest } from '@/components/site/operation-paths'
import type { Locale, PortalItem } from '@/lib/design/public-model'
import { words, records } from '@/lib/design/text'
import { getNewsCovers, getSitePosts, parseLocale, formatDateStr } from '@/lib/portal-data'
import { newsCategory, newsDate } from '@/lib/site/news'
import { carbonHeading, carbonNewsTab } from '@/lib/site/carbon-news'
import { bulletinWindow } from '@/lib/site/bulletins'
import { getPublicSiteShell } from '@/lib/site/queries'
import { newsPage } from '@/lib/site/operation-lists'
import { hasOriginal } from '@/lib/trust/records'
import '@/components/site/portal.css'

export const dynamic = 'force-dynamic'

function heading(site: unknown, en: boolean) {
  if (!moduleEnabled(site, 'procurement')) return en ? 'News' : '新闻动态'
  return moduleEnabled(site, 'news')
    ? (en ? 'News and public notices' : '新闻与公告')
    : (en ? 'Procurement and disclosures' : '招采与公示')
}

export async function generateMetadata({ params, searchParams }: SiteRequest): Promise<Metadata> {
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await operationSite((await params).slug, lang, '/news')
  if (!site || (sp.tab === 'news' && !moduleEnabled(site,'news')) ||
      ((sp.tab === 'procurement' || sp.tab === 'disclosure') && !moduleEnabled(site,'procurement'))) return hiddenMetadata(lang)
  const group = site.designVersion === 'v1' && site.identity?.key === 'group' && moduleEnabled(site,'news')
  if (group && sp.tab === 'notices' && !moduleEnabled(site,'procurement')) return hiddenMetadata(lang)
  const carbon = site.designVersion === 'v1' && site.identity?.key === 'carbon'
  const ruilai = site.designVersion === 'v1' && site.identity?.key === 'ruilai'
  if (ruilai && ['media','publications','videos'].includes(field(sp.tab)) && !moduleEnabled(site,'news')) return hiddenMetadata(lang)
  const title = carbon ? carbonHeading(carbonNewsTab(field(sp.tab),moduleEnabled(site,'news')),lang)
    : ruilai ? ruilaiHeading(lang,field(sp.tab),moduleEnabled(site,'news'))
    : group ? lang === 'en' ? 'News & notices' : '新闻中心' : heading(site,lang === 'en')
  return siteMetadata(site,sp,'/news',{title:[title,site.shortName || site.name].filter(Boolean).join(' | ')})
}

function publishedDate(value: unknown, lang: Locale) {
  const date = words(value)
  return Number.isFinite(Date.parse(date)) ? formatDateStr(date, lang) : undefined
}

export default async function SiteNewsPage({ params, searchParams }: SiteRequest) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const en = lang === 'en'
  const site = await operationSite(slug, lang, '/news')
  if (!site) notFound()
  const news = moduleEnabled(site, 'news')
  const notices = moduleEnabled(site, 'procurement')
  const requested = field(sp.tab)
  if ((requested === 'news' && !news) ||
    ((requested === 'procurement' || requested === 'disclosure') && !notices)) notFound()
  const path = '/sites/' + slug + '/news'
  const tabs = [
    { key: 'all', label: en ? 'All' : '全部' },
    ...(news ? [{ key: 'news', label: en ? 'News' : '新闻动态' }] : []),
    ...(notices ? [{ key: 'procurement', label: en ? 'Procurement' : '招采公告' },
      { key: 'disclosure', label: en ? 'Disclosures' : '公示披露' }] : []),
  ]
  const tab = tabs.find(item => item.key === requested)?.key ?? 'all'
  const brand = news && site.designVersion === 'v1' ? site.identity?.key : undefined
  const year = field(sp.year)
  const filters = { tab: tab === 'all' ? '' : tab,year:brand && /^\d{4}$/.test(year) ? year : '',
    q:brand === 'ruilai' && moduleEnabled(site,'search') ? field(sp.q) : '' }
  const posts = await getSitePosts(site.id, lang)
  const available = posts.filter(row => words(row.title) && detailPath(path,row.slug))
  if (site.designVersion==='v1'&&!en&&news&&(!requested||requested==='news')) {
    const shell=await getPublicSiteShell(slug,lang,'/news')
    if(shell?.fullCover&&shell.enabledModules?.news) return <PortalFrame lang={lang} site={shell}>
      <EditionNews site={shell} siteId={site.id} path={path} sp={sp} all={available}/>
    </PortalFrame>
  }
  if (site.designVersion === 'v1' && site.identity?.key === 'ruilai') {
    if (!news && ['media','publications','videos'].includes(requested)) notFound()
    const shell = await getPublicSiteShell(site.slug,lang,'/news')
    if (shell?.identity?.key !== 'ruilai' || news !== (shell.enabledModules?.news === true) ||
        notices !== (shell.enabledModules?.procurement === true)) notFound()
    return <RuilaiNewsIndex site={site} lang={lang} shell={shell} path={path} rows={available} sp={sp}/>
  }
  if (site.designVersion === 'v1' && site.identity?.key === 'carbon') {
    const shell = await getPublicSiteShell(site.slug,lang,'/news')
    const selected = carbonNewsTab(requested,news)
    if (shell?.identity?.key !== 'carbon' || shell.enabledModules?.[selected === 'news' ? 'news' : 'procurement'] !== true) notFound()
    return <CarbonNewsIndex site={site} lang={lang} shell={shell} path={path} rows={available} tab={selected} sp={sp}/>
  }
  if (brand === 'group') {
    if (requested === 'notices' && !notices) notFound()
    const shell = await getPublicSiteShell(site.slug,lang,'/news')
    if (shell?.identity?.key !== 'group') notFound()
    return <GroupNewsIndex site={site} lang={lang} shell={shell} path={path} rows={available}
      requested={requested} notices={notices} year={filters.year} page={sp.page}/>
  }
  const result = newsPage(site,available,tab,sp.page,filters)
  const covers = await getNewsCovers(site.id,lang,result.docs.filter(post => newsCategory(post.category)))
  const labels = new Map([
    ['company_news', en ? 'Company' : '企业新闻'], ['industry_news', en ? 'Industry' : '行业动态'],
    ['procurement', en ? 'Procurement' : '招采公告'], ['disclosure', en ? 'Disclosure' : '公示披露'],
  ])
  const items: PortalItem[] = result.docs.map(post => {
    const deadline = publishedDate(post.deadline, lang)
    const attachments = moduleEnabled(site, 'downloads') && records(post.attachments).filter(row =>
      typeof row.originalApproval === 'object' && hasOriginal(row.originalApproval)).length
    const info = [labels.get(post.category), words(post.noticeCode),
      bulletinWindow(post,lang)?.archived && (en ? 'Archived' : '已归档'),
      deadline && (en ? 'Deadline: ' : '截止日期：') + deadline,
      attachments && (en ? 'Approved attachments: ' + attachments : attachments + ' 份核准附件'),
    ].filter(Boolean)
    return {
      anchor: 'post-' + post.id, title: words(post.title), href: listingHref(detailPath(path, post.slug)!, lang, filters, result.page),
      image:covers.get(post.id), summary: words(post.summary),
      date: brand && newsCategory(post.category) ? newsDate(post.publishedAt) : publishedDate(post.publishedAt, lang),
      eyebrow: info.join(' · '),
    }
  })
  const pager = pagination(result, lang, page => listingHref(path, lang, filters, page))
  const data = {
    ...pager,empty:pager.empty ?? (en ? 'No items in this section yet.' : '当前栏目暂无发布内容。'),
    tabs:tabs.length > 2 ? tabs.map(({key,label}) => ({
      label,href:listingHref(path,lang,{ ...filters,tab:key === 'all' ? '' : key }),current:tab === key,
    })) : undefined,groups:[{items}],
  }
  if (brand) {
    const shell = await getPublicSiteShell(site.slug,lang,'/news')
    if (!shell || shell.identity?.key !== brand) notFound()
    const alternate = shell.alternate && {...shell.alternate,href:listingHref(path,en ? 'zh' : 'en',filters,result.page)}
    const years = [...new Set(available.map(post => words(post.publishedAt).slice(0,4))
      .filter(year => /^\d{4}$/.test(year)))].sort().reverse()
    const index = result.page === 1 ? result.docs.findIndex(post => newsCategory(post.category)) : -1
    return <PortalFrame lang={lang} site={{...shell,alternate}}>
      <NewsCentre lang={lang} brand={brand} path={path} shell={shell} filters={filters} years={years} data={data}
        items={items.filter((_,i) => i !== index)} lead={items[index]} />
    </PortalFrame>
  }
  return <OperationFrame site={site} lang={lang} route="/news" title={heading(site, en)}
    filters={filters} page={result.page}>
    <Directory lang={lang} data={data} />
  </OperationFrame>
}
