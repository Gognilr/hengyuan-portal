import React, { type ReactNode } from 'react'
import { notFound } from 'next/navigation'
import type { Post, Site } from '../../../payload-types'
import { moduleEnabled, postEnabled } from '../../../access/publicSite'
import type { Locale, PortalImage } from '../../../lib/design/public-model'
import { readingLines, words } from '../../../lib/design/text'
import { bulletinPolicy, bulletinWindow } from '../../../lib/site/bulletins'
import { carbonNewsLabel, carbonNextStory, carbonProject, completionRecord } from '../../../lib/site/carbon-news'
import { headlineParts } from '../../../lib/site/editorial-lines'
import { carbonStoryCover, carbonStoryOrigin } from '../../../lib/site/carbon-stories'
import type { readIndustryNotice } from '../../../lib/site/industry-read'
import { newsCategory, newsDate, visiblePost } from '../../../lib/site/news'
import { pageNumber } from '../../../lib/site/routes'
import { hasOriginal } from '../../../lib/trust/records'
import { OriginalDownload } from '../../OriginalDownload'
import { PublicFigure } from '../builder-primitives'
import { isPublicPath } from '../links'
import { detailPath, listingHref, type SearchParams } from '../operation-paths'
import { PublicModuleFrame } from '../PublicModuleFrame'
import { Icon } from './Icon'
import type { CarbonLinks } from './model'
import { BackIcon, newsFilters, NewsMeta, NewsNote, NewsSurface, NewsTitle, NewsTools } from './NewsParts'

type Notice = Awaited<ReturnType<typeof readIndustryNotice>>
type Props = {
  site:Site;lang:Locale;post:Post;sp:SearchParams;cover?:PortalImage;notice:Notice
  figures?:ReactNode;hasFigures?:boolean
}
type Article = Props & {
  back:string;files:ReactNode;body:ReactNode;archived:boolean;links?:CarbonLinks
}

function Deadline({notice,lang,post}:Pick<Props,'notice'|'lang'|'post'>) {
  const deadline = notice?.deadline
  const en = lang === 'en'
  // Historical publications can have a Unicode address outside the legacy
  // relationship projection. Keep their stored deadline without guessing links.
  if (!deadline && post.bulletin == null && post.deadline) {
    if (!newsDate(post.deadline)) return en ? 'Awaiting confirmation' : '待核实'
    return <time dateTime={post.deadline}>{post.deadline.replace('T',' ')}</time>
  }
  if (deadline?.state === 'unknown') return en ? 'Awaiting confirmation' : '待核实'
  if (deadline?.state !== 'provided') return en ? 'Not provided' : '未提供'
  const value = deadline.value
  return <time dateTime={value}>{value.endsWith('Z') ?
    new Date(Date.parse(value)+8*3600000).toISOString().slice(0,19).replace('T',' ') + (en ? ' UTC+8' : ' 北京时间') :
    value.replace('T',' ')}</time>
}

// Use only the public relationship projection. A missing result can mean an
// unpublished, expired or withdrawn record and never discloses its existence.
function Relations({notice,site,lang}:Props) {
  if (!notice) return null
  const en = lang === 'en'
  const related = notice.related ? [notice.related,...(notice.moreResults ?? [])] : []
  const targets = [
    ...related.map(row => ({...row,label:row.kind === 'origin' ? en ? 'Original notice' : '原公告' : en ? 'Award notice' : '结果公示'})),
    ...(notice.changes ?? []).map(row => ({...row,label:row.original ? en ? 'Original' : '原文' : en ? 'Correction' : '更正公告'})),
  ].filter(row => isPublicPath(row.href) && row.href.startsWith('/sites/' + site.slug + '/news/') &&
    row.href === row.href.split('?')[0] + (en ? '?lang=en' : ''))
  if (!targets.length && !notice.correction) return null
  return <div className="cd-related">
    {notice.correction && <p>{en ? 'Correction' : '更正说明'}　{notice.correction}</p>}
    {targets.map(({href,label,title}) => <div key={label + href}>
      <span>{label}</span><a href={href}>{title}</a>
    </div>)}
  </div>
}

function Story({lang,site,post,links,back,body,files,cover,next,hasFigures}:Article & {next?:{title:string;href:string}}) {
  const en = lang === 'en'
  const original = post.category === 'company_news' ? carbonStoryOrigin(post) : undefined
  const image = !hasFigures && post.category === 'company_news' ? carbonStoryCover(post,lang,cover) : cover
  const green = original?.scene === 'CD72'
  const smart = original?.scene === 'CD30'
  const route = green ? 'Green Manufacturing' : smart ? 'Smart Manufacturing'
    : post.category === 'industry_news' ? 'Industry News' : 'Company News'
  const source = original ? site.name : words(post.newsSource)
  const destination = green ? links?.responsibility : smart ? links?.plant : undefined
  const event = newsDate(post.eventDate)
  return <NewsSurface scene={green ? 'CD72' : 'CD30'} lang={lang}>
    <NewsTools lang={lang} href={back} label={en ? 'News centre' : '新闻中心'}/>
    <section className="pad c-press">
      <div className="c-headline">
        <div className="route" lang="en">{route}</div>
        <h1><NewsTitle row={post}/></h1>
        <NewsMeta items={[newsDate(post.publishedAt),carbonNewsLabel(post,lang),site.shortName || site.name]}/>
      </div>
      {image && <div className="c-image"><PublicFigure image={image} caption={image.alt} lead/></div>}
      <article>
        {event && <p>{en ? 'Event date' : '活动日期'}　{event}</p>}
        {body}{files}
        {(source || destination) && <div className="c-byline">
          {source && <span>{en ? 'Source' : '来源'}　 /　 {source}</span>}
          {destination && <a className="link" href={destination}>
            {green ? en ? 'Safety and responsibility' : '安全环保与责任' : en ? 'Explore the plant' : '走进生产基地'}
            <Icon name="go"/>
          </a>}
        </div>}
      </article>
    </section>
    {next && <section className="pad c-more c-warm">
      <small>{en ? 'Continue reading' : '继续阅读'}</small>
      <div className="flex"><h3><a href={next.href}>{next.title}</a></h3><Icon name="next"/></div>
    </section>}
  </NewsSurface>
}

function Disclosure(props:Article & {historical?:string}) {
  const {lang,post,back,body,files,notice,historical,archived} = props
  const en = lang === 'en'
  const date = newsDate(post.publishedAt)
  const event = newsDate(post.eventDate)
  const [title,last] = headlineParts(post.title,historical ? 10 : 0)
  const facts: [string,ReactNode][] = []
  if (historical) {
    facts.push(['发布单位',props.site.name],['工程竣工日期',historical],['公示发布日期',date])
  } else if (!archived) {
    if (date) facts.push([en ? 'Publication date' : '公示发布日期',date])
    if (!post.bulletin && event) facts.push([en ? 'Event date' : '发生日',event])
    if (notice?.stage === 'compliance') facts.push([en ? 'Type' : '文种',en ? 'Environmental / compliance disclosure' : '环评 / 合规信息披露'])
  }
  if (words(post.noticeCode)) facts.push([en ? 'Notice reference' : '公告编号',post.noticeCode])
  if (!archived && post.deadline) facts.push([en ? 'Deadline' : '公示截止时间',<Deadline key="deadline" lang={lang} post={post} notice={notice}/>])
  return <NewsSurface scene="CD31" lang={lang}>
    <NewsTools lang={lang} href={back} label={en ? 'Environmental notices' : '环境公示'}/>
    <section className="pad c-notice">
      <div className="c-headline"><div className="route" lang="en">Public Notice</div>
        <h1>{title}{last && <><br/>{last}</>}</h1>
        <NewsMeta items={[historical ? '历史公示' : carbonNewsLabel(post,lang),date,
          !archived && !post.bulletin ? words(post.newsSource) : undefined]}/>
      </div>
      {!!facts.length && <div className="c-nfacts">{facts.map(([name,value]) =>
        <div key={name}><small>{name}</small><b>{value}</b></div>)}</div>}
      <article>
        {historical && <h2>竣工信息摘录</h2>}
        {body}
        {historical && <NewsNote>本公示记录工程竣工事项。项目环境保护验收结论请查阅对应的验收文件。</NewsNote>}
        {files}<Relations {...props}/>
        <a className="link" href={back}>{en ? 'Back to environmental notices' : '返回环境公示'}<BackIcon/></a>
      </article>
    </section>
  </NewsSurface>
}

function Tender(props:Article) {
  const {lang,post,notice,archived,files,back,body} = props
  const en = lang === 'en'
  const result = notice?.stage === 'awarded' || post.procurementStage === 'awarded'
  const heading = archived ? en ? 'Notice archive' : '公告归档' : result ? en ? 'Award notice' : '结果公示' : en ? 'Original notice' : '原公告'
  return <NewsSurface scene="CD40" lang={lang} technical>
    <section className="pad xt-sec xt-top"><article>
      <div className="route" lang="en">Notice Archive</div><h1>{post.title}</h1>
      <p>{[words(post.noticeCode),carbonNewsLabel(post,lang),newsDate(post.publishedAt)].filter(Boolean).join('　 /　 ')}</p>
    </article></section>
    <section className="pad xt-sec xt-withdraw">
      <article className="xt-title"><div className="route" lang="en">{archived ? 'Archive' : result ? 'Award notice' : 'Original notice'}</div>
        <h2>{heading}</h2></article>
      <article>
        {!archived && <div className="xt-lines">
          {words(post.summary) && <div>{result ? en ? 'Result' : '采购结果' : en ? 'Subject' : '采购内容'}<b>{post.summary}</b></div>}
          {(!result || post.deadline) && <div>{en ? 'Deadline' : '截止时间'}<b><Deadline notice={notice} lang={lang} post={post}/></b></div>}
          <div>{en ? 'Public attachments' : '公开附件'}{files || <b>{en ? 'None' : '无'}</b>}</div>
        </div>}
        {body}
        <Relations {...props}/>
      </article>
    </section>
    <section className="xt-end pad"><a className="link" href={back}>{en ? 'Back to tender notices' : '返回采购公告'}<Icon name="next"/></a></section>
  </NewsSurface>
}

export async function CarbonNewsArticle(props:Props) {
  const {post,site,lang,sp,notice} = props
  const news = newsCategory(post.category)
  const tab = post.category === 'disclosure' || post.category === 'procurement' ? post.category : 'news'
  const path = '/sites/' + site.slug + '/news'
  const context:SearchParams = !sp.tab || sp.tab === tab ? sp : {}
  const filters = newsFilters(tab,context,moduleEnabled(site,'search'))
  const page = pageNumber(context.page)
  const back = listingHref(path,lang,filters,page) + '#post-' + post.id
  const next = news && await carbonNextStory(site,post,lang)
  const nextPath = next && detailPath(path,next.slug)
  const project = completionRecord(post) && await carbonProject(site,lang)
  const window = bulletinWindow(post,lang)
  if (!window || !visiblePost(post,site.id,lang) || !postEnabled(site,post.category) ||
      notice && !!notice.archived !== window.archived) notFound()
  const {archived} = window
  const summary = !archived && tab !== 'procurement' && !project && !carbonStoryOrigin(post) &&
    words(post.summary) && !words(post.content).startsWith(words(post.summary)) ? post.summary : undefined
  const body = !archived && <>
    {summary && <p>{summary}</p>}
    {readingLines(post.content).map((line,i) => <p key={i}>{line.text}</p>)}
    {props.figures}
  </>
  const attachments = moduleEnabled(site,'downloads') && window.files && Array.isArray(post.attachments)
    ? post.attachments.filter(file => file.id && hasOriginal(file.originalApproval)) : []
  const files = attachments.length ? <div className="cd-downloads">
    {attachments.map(row => <OriginalDownload key={row.id} row={row} endpoint={'/api/notice-pdf/' + encodeURIComponent(post.slug)}
      siteSlug={site.slug} lang={lang} attachment={row.id!} label={row.title} version={bulletinPolicy(post.bulletin)?.revision}/>)}
  </div> : null
  const detail = {id:post.id,revision:post.updatedAt,filters:{...filters,page:context.page}}
  return <PublicModuleFrame site={site} lang={lang} path={'/news/' + post.slug} detail={detail}
    carbonAlternate={href => listingHref(href.split('?')[0],lang === 'zh' ? 'en' : 'zh',filters,page)}
    carbonContent={shell => {
      if (shell.enabledModules?.[news ? 'news' : 'procurement'] !== true) notFound()
      const article = {...props,back,archived,body,files:shell.enabledModules?.downloads === true ? files : null,links:shell.carbonLinks}
      if (news) return <Story {...article} next={next && nextPath ? {title:next.title,href:listingHref(nextPath,lang,{tab:'news'})} : undefined}/>
      if (tab === 'disclosure') return <Disclosure {...article}
        historical={project && project.id === post.id && project.updatedAt === post.updatedAt ? project.milestone : undefined}/>
      return <Tender {...article}/>
    }}>{null}</PublicModuleFrame>
}
