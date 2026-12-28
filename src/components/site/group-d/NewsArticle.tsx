import React, { type ReactNode } from 'react'
import { notFound } from 'next/navigation'
import type { Post, Site } from '../../../payload-types'
import type { Locale, PortalImage, PortalItem, PortalSite } from '../../../lib/design/public-model'
import { records, words } from '../../../lib/design/text'
import { getPostBySlug, getSiteBySlug, getSiteRedirect } from '../../../lib/portal-data'
import { groupNewsDate, groupNewsLabel, groupStory, groupStoryOrigin } from '../../../lib/site/group-news'
import { groupArchive, groupRelated, publishedArchiveReport } from '../../../lib/site/group-news-read'
import { publicModuleDetailHref, publicModulePath } from '../../../lib/site/module-path'
import { newsCategory, newsDate, visiblePost } from '../../../lib/site/news'
import { getPublicSitePage, getPublicSiteShell } from '../../../lib/site/queries'
import { listHref } from '../../../lib/site/routes'
import { PublicFigure } from '../builder-primitives'
import { validLink } from '../links'
import { PortalFrame } from '../PortalPage'
import { Action, Eyebrow, Heading, Icon } from './HomeParts'
import { archiveHref } from './JournalIssues'
import { GroupUnavailable } from './Navigation'
import { NewsFurther, NewsLines, NewsMeta, NewsSurface } from './NewsParts'
import { NewsTools } from './NewsTools'

type ArticleProps = {
  site:Site;lang:Locale;post:Post;backHref:string;cover?:PortalImage;children:ReactNode
  filters:Record<string,unknown>
}

// The corporate history can be edited or withdrawn independently. Only the
// two projected milestones belonging to GD56 appear beside this report.
async function laterHistory(site:Site,lang:Locale,link?:PortalItem):Promise<PortalItem[]> {
  if (!link?.href) return []
  const published = await getPublicSitePage(site.slug,'about/history',lang)
  if (published?.page.group?.scene !== 'GD04' || published.page.group.preview || published.page.state) return []
  const entries = published.page.group.enterprise?.profiles.filter(p => p.type === 'milestone') ?? []
  if (entries.length) return entries.flatMap(entry => entry.period === '2021' || entry.period === '2023'
    ? [{date:entry.period,title:entry.title,summary:entry.body,href:link.href + '#profile-' + entry.id}] : [])
  return records(published.page.layout).flatMap(row => {
    const year = row.blockKey === 'gd04-era-4' ? '2021' : row.blockKey === 'gd04-era-5' ? '2023' : undefined
    const text = words(row.title)
    if (!year || !text.startsWith(year) || !text.slice(4).trim()) return []
    return [{date:year,title:text.slice(4).trim(),summary:words(row.body),href:link.href}]
  })
}

async function ArchiveReport({site,lang,post,cover,children,backHref,archive,lines,related}:ArticleProps & {
  archive:Awaited<ReturnType<typeof groupArchive>>;lines:string[];related:PortalItem[]
}) {
  const en = lang === 'en'
  const original = groupStoryOrigin(post)?.style === 'heritage'
  const year = newsDate(post.publishedAt)?.slice(0,4)
  const event = groupNewsDate(post.eventDate,lang)
  const history = original ? await laterHistory(site,lang,related[0]) : []
  const source = original ? en ? 'Hengyuan Journal' : '《恒源期刊》' : words(post.newsSource)
  const split = '恒源搬迁入园项目'
  const index = archive ? {href:archiveHref(archive.href.split('?')[0],en,{view:'index'}),label:en ? 'Journal index' : '返回期次索引'} :
    {href:backHref,label:en ? 'Newsroom' : '新闻中心'}
  return <NewsSurface lang={lang} scene="GD56">
    <section className="md-heritage night pad fit">
      {cover && <div className="bleed"><PublicFigure image={cover} lead/></div>}
      <article>
        <Eyebrow>FROM THE JOURNAL</Eyebrow>
        {year && <strong>{year}</strong>}
        <h1>{original && post.title.startsWith(split) && post.title.length > split.length
          ? <>{split}<br/>{post.title.slice(split.length)}</> : post.title}</h1>
      </article>
      {cover && <small>{cover.alt}</small>}
    </section>
    <section className="pad md-sec md-split ivory md-retro">
      <Heading name="IN PRINT" title={en ? 'From the archive' : '往期报道'}/>
      <article>
        {lines.map((line,index) => <p key={index}>{line}</p>)}
        <dl className="md-facts">
          {source && <div><dt>{en ? 'Source' : '来源'}</dt><dd>{source}</dd></div>}
          {year && <div><dt>{en ? 'Year' : '记录年份'}</dt><dd>{year}{!en && ' 年'}</dd></div>}
          {event && <div><dt>{en ? 'Event date' : '活动日期'}</dt><dd>{event}</dd></div>}
          {original && <div><dt>{en ? 'Original page' : '原刊位置'}</dt><dd>{en ? 'Front page' : '第一版'}</dd></div>}
        </dl>
        <div className="md-action">
          {children}
          <Action to={index}/>
        </div>
      </article>
    </section>
    <NewsLines items={history} name="RELATED READING" title={en ? 'Later milestones' : '后续历程'}/>
  </NewsSurface>
}

function Story({site,post,lang,cover,backHref,children,original,related}:ArticleProps & {
  original?:string;related:PortalItem[]
}) {
  const en = lang === 'en'
  const story = groupStory(post.slug)
  const layout = cover ? story?.style : 'longform'
  const date = groupNewsDate(post.publishedAt,lang)
  const event = groupNewsDate(post.eventDate,lang)
  const source = groupStoryOrigin(post) ? en ? 'Hengyuan' : '恒源股份' : words(post.newsSource)
  const intro = <article className="md-article-title">
    <NewsMeta date={date} category={groupNewsLabel(post,lang)} source={source}/>
    <h1>{post.title}</h1>
    {words(post.summary) && <p>{post.summary}</p>}
  </article>
  const visual = cover && <div className="md-visual">
    <PublicFigure image={cover} caption={cover.alt} lead/>
  </div>
  const text = <article className="md-text">
    {paragraphs(post).map((line,index) => <p key={index}>{line}</p>)}
    {event && event !== date && <small className="md-event">{en ? 'Event date' : '活动日期'}　<time>{event}</time></small>}
    {children}
    <div className="md-source flex">
      {original && <a className="link" href={original} rel="noopener noreferrer" referrerPolicy="no-referrer">
        {en ? 'Original in Chinese' : '查看原文'}<Icon/>
      </a>}
      <NewsTools lang={lang} site={site.slug} article={post.slug} id={post.id} version={post.updatedAt}/>
    </div>
  </article>
  const body = <section className="pad md-sec md-storybody">
    <div><Eyebrow>{layout === 'widehero' ? 'FIELD NOTES' : en ? 'IN FOCUS' : 'NEWSROOM'}</Eyebrow>
      <p>{date}</p>
    </div>
    {text}
  </section>
  return <NewsSurface lang={lang} scene={story?.scene[en ? 1 : 0] ?? (en ? 'GD88' : 'GD12')}>
    <div className="ivory md-article">
      <div className="pad md-back">
        <a href={backHref} className="link"><Icon type="arrow" left/>{en ? 'Newsroom' : '新闻中心'}</a>
      </div>
      {layout === 'letter' ? <section className="pad md-sec md-letter">
        <div>{intro}{text}</div><aside>{visual}</aside>
      </section> : layout === 'sidelead' ? <>
        <section className="pad md-sec md-sidelead">{intro}{visual}</section>{body}
      </> : layout === 'widehero' && cover ? <>
        <section className="md-widehero fit night pad" data-drill={post.slug === 'story-safety' || undefined}>
          <div className="bleed"><PublicFigure image={cover} lead/></div>{intro}
        </section>
        <div className="md-widecap pad">{cover.alt}</div>{body}
      </> : <section className="pad md-sec md-longform">{intro}{visual}{text}</section>}
    </div>
    <NewsFurther items={related} lang={lang} all={listHref(site.slug,'news',lang,{})}/>
  </NewsSurface>
}

function paragraphs(post:Post) {
  return words(post.content).split(/\r?\n+/).map(words).filter(Boolean)
}

// Both the switch on GD56 and a direct English request must resolve the same
// public Chinese report. Neither a known slug nor a missing translation grants
// permission to show a title. Keep the full record on the server.
async function archiveLanguage(site:Site,post:Post,zh:PortalSite) {
  const origin = groupStoryOrigin(post)
  const year = newsDate(post.publishedAt)?.slice(0,4)
  if (origin?.style !== 'heritage' || !year || post.englishReady !== false || post.bulletin != null ||
      !newsCategory(post.category) || !visiblePost(post,site.id,'zh') || zh.identity?.key !== 'group' ||
      !zh.enabledModules?.news || !zh.enabledModules.bilingual || !validLink(zh.alternate)) return
  const path = '/news/' + post.slug
  const root = '/sites/' + site.slug
  const journal = root + '/journal'
  const zhJournal = zh.groupLinks?.journal
  if (zh.alternate.href !== root+path+'?lang=en' || !validLink(zhJournal) || zhJournal.href !== journal ||
      !await publishedArchiveReport(site,'zh',post)) return
  const [other,en,redirect] = await Promise.all([
    getSiteBySlug(site.slug,'en',undefined,path.slice(1)),
    getPublicSiteShell(site.slug,'en',path),
    getSiteRedirect(site.id,path,site,'zh'),
  ])
  const enJournal = en?.groupLinks?.journal
  if (redirect || other?.id !== site.id || other.updatedAt !== site.updatedAt ||
      en?.identity?.key !== 'group' || !en.enabledModules?.news || !en.enabledModules.bilingual ||
      !validLink(en.alternate) || en.alternate.href !== root+path ||
      !validLink(enJournal) || enJournal.href !== archiveHref(journal,true) ||
      !visiblePost(post,site.id,'zh')) return
  return {en,back:en.alternate,alternate:zh.alternate,entry:{year,title:post.title,
    href:archiveHref(journal,true,{view:'reports'})}}
}

export async function groupArchiveUnavailable(slug:string,key:string) {
  if (groupStory(key)?.style !== 'heritage') return
  const site = await getSiteBySlug(slug,'zh')
  if (site?.designVersion !== 'v1' || site.identity?.key !== 'group' ||
      !site.enabledModules?.news || !site.enabledModules.bilingual) return
  const post:Post|null = await getPostBySlug(site.id,key,'zh')
  if (!post || post.slug !== key || post.englishReady !== false) return
  const zh = await getPublicSiteShell(slug,'zh','/news/'+key)
  const service = zh && await archiveLanguage(site,post,zh)
  if (!service) return
  return <PortalFrame lang="en" site={service.en}>
    <GroupUnavailable site={service.en} back={service.back} entry={service.entry}/>
  </PortalFrame>
}

export async function GroupNewsArticle(props:ArticleProps) {
  const {site,post,lang,filters} = props
  const en = lang === 'en'
  const path = '/news/' + post.slug
  const route = publicModulePath(path)
  if (route?.kind !== 'detail' || route.module !== 'news' || !newsCategory(post.category)) notFound()
  const story = groupStory(post.slug)
  const shell = await getPublicSiteShell(site.slug,lang,path)
  if (shell?.identity?.key !== 'group' || shell.enabledModules?.news !== true) notFound()
  // Same detail authorization as PublicModuleFrame. Only a matching public
  // version may appear in either the language switch or the original link.
  const otherLang = en ? 'zh' : 'en'
  const [related,archive,other] = await Promise.all([
    groupRelated(site,lang,post,shell.groupLinks?.journal),
    !story || story.style === 'heritage' ? groupArchive(site,lang,post,shell.groupLinks?.journal) : undefined,
    shell.alternate && getPostBySlug(site.id,post.slug,otherLang),
  ])
  const translation = shell.alternate && other && other.id === post.id && other.slug === post.slug &&
    other.category === post.category && post.updatedAt && other.updatedAt === post.updatedAt &&
    visiblePost(other,site.id,otherLang)
    ? {label:shell.alternate.label,href:publicModuleDetailHref(site.slug,route,otherLang,filters)} : undefined
  const alternate = !en && !other && archive && story?.style === 'heritage'
    ? (await archiveLanguage(site,post,shell))?.alternate : translation
  const registered = groupStoryOrigin(post)
  const external = registered && shell.navigation?.flatMap(item => [item,...(item.children ?? [])])
    .find(item => item.approvedExternal && !item.disabledReason && item.href === registered.source)
  const original = en && alternate ? alternate.href : external?.href
  if (!visiblePost(post,site.id,lang)) notFound()
  return <PortalFrame lang={lang} site={{...shell,alternate}}>
    {shell.enabledModules.bilingual === true && !alternate && <p className="hyb-wrap hyp-notice" role="status">
      {en ? 'This page is not available in Chinese yet.' : '该页面的英文版尚未发布。'}
    </p>}
    {archive || story?.style === 'heritage'
      ? <ArchiveReport {...props} archive={archive} lines={paragraphs(post)} related={related}/>
      : <Story {...props} original={original} related={related}/>}
  </PortalFrame>
}
