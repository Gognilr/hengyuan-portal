import React, { type ReactNode } from 'react'
import { notFound } from 'next/navigation'
import type { Site, Post } from '../../../payload-types'
import type { Locale, PortalImage, PortalSite } from '../../../lib/design/public-model'
import { readingLines, words } from '../../../lib/design/text'
import { getPostBySlug, getSiteBySlug, getSiteRedirect } from '../../../lib/portal-data'
import { bulletinWindow } from '../../../lib/site/bulletins'
import type { readIndustryNotice } from '../../../lib/site/industry-read'
import { publicModuleDetailHref, publicModulePath } from '../../../lib/site/module-path'
import { newsCategory, newsDate, visiblePost } from '../../../lib/site/news'
import { getPublicSiteShell } from '../../../lib/site/queries'
import { drillAlbum, ruilaiStoryCover, ruilaiStoryOrigin, type NewsAlbum } from '../../../lib/site/ruilai-news'
import { nextRuilaiStory, ruilaiNewsFilters } from '../../../lib/site/ruilai-news-read'
import { ruilaiDisclosureOrigin } from '../../../lib/site/ruilai-procurement-disclosure'
import { listHref, pageNumber } from '../../../lib/site/routes'
import { IndustrySlot } from '../IndustrySlot'
import { validLink } from '../links'
import { NewsShare } from '../NewsTools'
import { detailPath, field, listingHref, type SearchParams } from '../operation-paths'
import { PortalFrame } from '../PortalPage'
import { PublicModuleFrame } from '../PublicModuleFrame'
import { IndustryNotice } from '../roles'
import { Quiet } from './CatalogueParts'
import { appendParams, Back, Label } from './CorporateParts'
import { RuilaiDisclosureBody, disclosureStage } from './Disclosure'
import { Photo } from './HomeParts'
import { Icon } from './Icon'
import { NewsTitle, postLabel } from './NewsParts'
import { RuilaiUnavailable } from './Unavailable'

type Props = {
  site:Site;lang:Locale;post:Post;sp:SearchParams;cover?:PortalImage
  notice:Awaited<ReturnType<typeof readIndustryNotice>>;children:ReactNode
}

function ReportPhotos({album,lang}:{album:NewsAlbum;lang:Locale}) {
  const en = lang==='en'
  return <div className="cp-photos">
    {[album.photos[1],album.photos[4]].map((shot,i)=><figure className="cp-frame" key={shot.src}>
      <img className="shot" loading="lazy" src={shot.src} alt={shot.alt}/>
      <figcaption className="cp-note">{i ? en?'On-site discussion':'演练现场交流' : en?'Teams assemble':'参演小组集合'}</figcaption>
    </figure>)}
  </div>
}

function Body({post,lang,album}:{post:Post;lang:Locale;album?:NewsAlbum}) {
  const rows = readingLines(post.content)
  const origin = ruilaiStoryOrigin(post)
  // Preserve the editor's text. Only exact section titles from the selected
  // original receive the heading treatment when the editor stored plain text.
  const headings = origin?.content?.split('\n').filter((_,i)=>i%2===0) ?? []
  const lines = rows.map(line=>({...line,heading:line.kind==='h3' || headings.includes(line.text)}))
  const second = lines.findIndex((line,i)=>i>0 && line.heading)
  return <>{lines.map(({text,heading},i)=><React.Fragment key={i}>
    {album && i===(second<0 ? 1 : second) && <ReportPhotos album={album} lang={lang}/>}
    {heading ? <h2>{text}</h2> : <p>{text}</p>}
  </React.Fragment>)}
  {album && lines.length===1 && <ReportPhotos album={album} lang={lang}/>}</>
}

function Article({post,site,lang,notice,cover,back,next,children,shell,sp}:Props & {
  shell:PortalSite;back:string;next?:{title:string;label:string;href:string}
}) {
  const en = lang==='en', news = newsCategory(post.category)
  const window = bulletinWindow(post,lang)
  if (!window || !visiblePost(post,site.id,lang)) notFound()
  const archived = window.archived
  const origin = !archived && news ? ruilaiStoryOrigin(post) : undefined
  const green = origin?.scene==='RD91'
  const drill = origin?.scene==='RD14'
  const disclosure = post.category==='disclosure', project = disclosure && !archived && ruilaiDisclosureOrigin(post)
  const image = news ? ruilaiStoryCover(post,lang,cover) : undefined
  const current = listingHref('/sites/'+site.slug+'/news/'+encodeURIComponent(post.slug),lang)
  const album = drill && image ? drillAlbum(post,lang,current) : undefined
  const scene = disclosure ? 'RD93' : green ? 'RD91' : !image ? 'RD56' : 'RD14'
  const event = archived ? undefined : newsDate(post.eventDate)
  const published = newsDate(post.publishedAt)
  const source = archived ? undefined : drill ? en?'Safety, Environment and Administration':'安环部、综合管理部' :
    origin || project ? site.shortName || site.name : words(post.newsSource)
  const stage = disclosure && !archived ? disclosureStage(post,lang) : undefined
  const caption = album ? [event,en?'Simulated rescue':'模拟救护场景'].filter(Boolean).join('　 /　 ') : image?.alt
  const links = shell.ruilaiLinks
  const environment = project && sp.from==='RD75' ? appendParams(links?.responsibility,{view:'RD75'}) : undefined
  return <div className={'rd-corp rd-news r'+scene.slice(2)} data-scene={scene} lang={en?'en':'zh-CN'}>
    <section className="pad cp-nav-back flex">
      <a className="row" href={back}><Back/>{en?'News centre':'新闻中心'}</a>
      {(news || disclosure && notice?.kind==='disclosure' && !notice.archived) && !archived && <>
        <NewsShare lang={lang} company={site.shortName || site.name} site={site.slug} article={post.slug}
          version={post.updatedAt} id={post.id} title={post.title}/>
        <noscript><a href={current}>{en?'Public link':'公开链接'}</a></noscript>
      </>}
    </section>
    <section className="pad cp-read">
      <aside>
        <Label a={postLabel(post,lang)} b={published}/>
        {source && <div>{source}</div>}
      </aside>
      <article>
        <h1><NewsTitle row={post}/><i className="cp-stop"/></h1>
        {!archived && post.summary && <p>{post.summary}</p>}
      </article>
    </section>
    {image && !archived && <div className="pad cp-read-img">
      <figure className="cp-frame"><Photo image={image} lead/>{caption && <figcaption className="cp-note">{caption}</figcaption>}</figure>
    </div>}
    <section className="pad section cp-prose">
      <aside>
        {stage && <div><small>{en?'Stage':'公示阶段'}</small><b>{stage}</b></div>}
        {green && <div><small>{en?'List year':'名单年度'}</small><b>{en?'2026':'2026 年'}</b></div>}
        {event && !disclosure && <div><small>{origin?.scene==='RD92' ? en?'Statement date':'消息落款' :
          en?'Event date':'活动日期'}</small><b>{event}</b></div>}
        {published && <div><small>{en?'Published':'发布日期'}</small><b>{published}</b></div>}
      </aside>
      <article>
        {disclosure ? <RuilaiDisclosureBody post={post} lang={lang} notice={notice} backHref={back}
          chapterHref={environment && environment+'#chapter-rd75-lead'}>
          {window.files && children}
        </RuilaiDisclosureBody> : <>
          {notice && <IndustrySlot site={site} lang={lang}><IndustryNotice lang={lang} notice={notice}/></IndustrySlot>}
          {!archived && <>
            {!news && !notice && post.deadline && <p>{en?'Deadline':'截止日期'}　{post.deadline}</p>}
            <Body post={post} lang={lang} album={album}/>
            {window.files && children}
            {album && <Quiet href={appendParams(links?.media,{album:album.slug})}>{en?'View photos':'查看现场图集'}</Quiet>}
            {green && <Quiet href={appendParams(links?.responsibility,{view:'RD75'})}>
              {en?'Environmental protection':'了解环境保护'}
            </Quiet>}
            {origin?.scene==='RD92' && <Quiet href={links?.research}>{en?'Technology and quality':'前往技术与质量'}</Quiet>}
          </>}
        </>}
        {!archived && <div className="cp-credit">{site.name}</div>}
      </article>
    </section>
    {next && <section className="pad cp-next cp-gray">
      <small>{en?'Continue reading':'继续阅读'}　 /　 {next.label}</small>
      <div className="flex"><h3><a className="rd-full" href={next.href}>{next.title}</a></h3><Icon name="ar"/></div>
    </section>}
  </div>
}

function archiveContext(site:Site,post:Post,sp:SearchParams) {
  const filters = ruilaiNewsFilters(site,sp,post)
  const tab = field(sp.tab)
  const page = !tab || tab==='all' || tab===filters.tab ? pageNumber(sp.page) : 1
  return {filters,page}
}

// Match the Chinese switch and the English 404 to the same public report.
// A missing locale alone cannot authorize a title or a link to an original.
async function untranslatedReport(site:Site,post:Post,sp:SearchParams) {
  if (site.designVersion!=='v1' || !site.enabledModules?.news || !site.enabledModules.bilingual ||
      post.englishReady!==false || post.bulletin!=null || !newsCategory(post.category) ||
      !visiblePost(post,site.id,'zh') || !(Date.parse(post.publishedAt)<=Date.now())) return
  const path = '/news/'+post.slug
  const route = publicModulePath(path)
  if (route?.kind!=='detail' || route.module!=='news') return
  const [other,translated,zh,en,redirect] = await Promise.all([
    getSiteBySlug(site.slug,'en'),getPostBySlug(site.id,post.slug,'en'),
    getPublicSiteShell(site.slug,'zh',path),getPublicSiteShell(site.slug,'en',path),
    getSiteRedirect(site.id,path,site,'zh'),
  ])
  if (translated || redirect || other?.id!==site.id || other.updatedAt!==site.updatedAt ||
      zh?.identity?.key!=='ruilai' || !zh.enabledModules?.news || !zh.enabledModules.bilingual ||
      en?.identity?.key!=='ruilai' || !en.enabledModules?.news || !en.enabledModules.bilingual ||
      !validLink(zh.alternate) || zh.alternate.href!==publicModuleDetailHref(site.slug,route,'en') ||
      !validLink(en.alternate) || en.alternate.href!==publicModuleDetailHref(site.slug,route,'zh') ||
      !visiblePost(post,site.id,'zh')) return
  const {filters,page} = archiveContext(site,post,sp)
  const context = {...filters,page:String(page)}
  return {
    zh:{...zh,alternate:{...zh.alternate,href:publicModuleDetailHref(site.slug,route,'en',context)}},
    en:{...en,alternate:{...en.alternate,href:publicModuleDetailHref(site.slug,route,'zh',context)}},
  }
}

export async function ruilaiNewsUnavailable(slug:string,key:string,sp:SearchParams) {
  if (sp.lang!=='en') return
  const site = await getSiteBySlug(slug,'zh')
  if (site?.designVersion!=='v1' || site.identity?.key!=='ruilai' ||
      !site.enabledModules?.news || !site.enabledModules.bilingual) return
  const post:Post|null = await getPostBySlug(site.id,key,'zh')
  if (!post || post.slug!==key) return
  const pair = await untranslatedReport(site,post,sp)
  if (!pair) return
  return <PortalFrame lang="en" site={pair.en}>
    <div data-scene="RD57" lang="en">
      <RuilaiUnavailable site={pair.en} back={{label:post.title,href:pair.en.alternate.href}}/>
    </div>
  </PortalFrame>
}

export async function RuilaiNewsArticle(props:Props) {
  const {site,lang,post,sp} = props
  const path = '/sites/'+site.slug+'/news'
  const {filters,page} = archiveContext(site,post,sp)
  const back = listHref(site.slug,'news',lang,{...filters,page:String(page)})+'#post-'+post.id
  const [candidate,pair] = await Promise.all([
    nextRuilaiStory(site,lang,post,filters),
    lang==='zh' ? untranslatedReport(site,post,sp) : undefined,
  ])
  const detail = candidate && detailPath(path,candidate.row.slug)
  const next = candidate && detail && visiblePost(candidate.row,site.id,lang) ? {
    title:candidate.row.title,label:postLabel(candidate.row,lang),
    href:listingHref(detail,lang,{...filters,tab:filters.tab || 'all'},candidate.page),
  } : undefined
  if (pair) return <PortalFrame lang={lang} site={pair.zh}>
    <Article {...props} shell={pair.zh} back={back} next={next}/>
  </PortalFrame>
  return <PublicModuleFrame site={site} lang={lang} path={'/news/'+post.slug}
    detail={{id:post.id,revision:post.updatedAt,filters:{...filters,tab:filters.tab || 'all',page:String(page)}}}
    ruilaiContent={shell=><Article {...props} shell={shell} back={back} next={next}/>}>
    {null}
  </PublicModuleFrame>
}
