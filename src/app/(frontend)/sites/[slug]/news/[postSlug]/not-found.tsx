import React from 'react'
import { headers } from 'next/headers'
import { moduleEnabled } from '@/access/publicSite'
import { errorDirectory } from '@/components/site/error-directory'
import { Action, Eyebrow, Icon } from '@/components/site/group-d/HomeParts'
import { NewsLines, NewsSurface } from '@/components/site/group-d/NewsParts'
import { validLink } from '@/components/site/links'
import { listingHref } from '@/components/site/operation-paths'
import { PortalFrame } from '@/components/site/PortalPage'
import { getSiteBySlug } from '@/lib/portal-data'
import { errorRouteHeader } from '@/lib/site/error-route'
import { getPublicErrorShell } from '@/lib/site/queries'
import { decodeRoutePath, validSlug } from '@/lib/site/routes'
import SiteMissing, { generateMetadata as missingMetadata } from '../../not-found'

export async function generateMetadata() {
  return missingMetadata()
}

// A missing translation, a withdrawn report and an unknown slug must be
// indistinguishable. Only the anonymous directory is available to this view.
export default async function MissingArticle() {
  const request = await headers()
  const lang = request.get('x-hy-page-language') === 'en' ? 'en' : 'zh'
  const en = lang === 'en'
  const [path,query] = (request.get(errorRouteHeader) ?? '').split('?')
  const parts = decodeRoutePath(path)?.split('/')
  const slug = parts?.[2]
  if (parts?.length !== 4 || parts[1] !== 'sites' || parts[3] !== 'news' || !validSlug(slug)) return <SiteMissing/>
  const site = await getSiteBySlug(slug,lang)
  if (site?.designVersion !== 'v1' || site.identity?.key !== 'group' || !moduleEnabled(site,'news')) return <SiteMissing/>
  const shell = await getPublicErrorShell(slug,lang)
  if (shell?.identity?.key !== 'group' || shell.enabledModules?.news !== true) return <SiteMissing/>
  const menu = shell.navigation?.flatMap(item => [item,...(item.children ?? [])]) ?? []
  const root = '/sites/' + slug
  const journal = menu.find(item => validLink(item) && item.href === listingHref(root + '/journal',lang))
  const contact = menu.find(item => item.contact && validLink(item) && item.href.startsWith(root + '/'))
  const back = await errorDirectory(site,lang,'news',new URLSearchParams(query))
  const news = root + '/news'
  const items = [
    {title:en ? 'Company news' : '企业新闻',summary:en ? 'News from the company and its businesses.' : '了解企业与业务单位动态',
      href:listingHref(news,lang,{tab:'company'})},
    ...(shell.enabledModules.procurement === true ? [{title:en ? 'Notices' : '公示公告',
      summary:en ? 'Read public notices.' : '查阅企业公开信息',href:listingHref(news,lang,{tab:'notices'})}] : []),
    ...(contact ? [{title:en ? 'Contact us' : '联系我们',
      summary:en ? 'Find business contacts.' : '查找业务联系入口',href:contact.href}] : []),
  ]
  return <PortalFrame site={shell} lang={lang}>
    <NewsSurface lang={lang} scene="GD73">
      <section className="pad md-sec md-lead md-removed night">
        <article>
          <Eyebrow>NEWSROOM</Eyebrow>
          <h1>{en ? 'Article unavailable' : '报道已撤回或暂不可用'}</h1>
          <p>{en ? journal ? 'Return to the newsroom or browse the journal and film archive.' : 'Return to the newsroom.'
            : journal ? '原链接已停止展示。您可以返回新闻中心或浏览期刊与影像档案。' : '原链接已停止展示。您可以返回新闻中心。'}</p>
        </article>
        <aside><div className="md-action">
          <a className="btn" href={back?.href ?? listingHref(news,lang)}>{en ? 'Back to newsroom' : '返回新闻中心'}<Icon/></a>
          {journal && <Action to={journal} text={en ? 'Journal and film archive' : '期刊与影像'}/>}
        </div></aside>
      </section>
      <NewsLines items={items} name="OTHER SECTIONS" title={en ? 'Explore more' : '继续浏览'}/>
    </NewsSurface>
  </PortalFrame>
}
