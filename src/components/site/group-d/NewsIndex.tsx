import React from 'react'
import { ChevronDown } from 'lucide-react'
import type { Site } from '../../../payload-types'
import { groupAsset } from '../../../lib/design/group-layout'
import type { Locale, PortalSite } from '../../../lib/design/public-model'
import { words } from '../../../lib/design/text'
import { bulletinWindow } from '../../../lib/site/bulletins'
import { groupNewsDate, groupNewsLabel, groupStory, groupStoryCover } from '../../../lib/site/group-news'
import { groupListing, groupTab } from '../../../lib/site/group-news-read'
import { newsCategory, visiblePost } from '../../../lib/site/news'
import { PublicFigure } from '../builder-primitives'
import { Pagination } from '../Directory'
import { detailPath, listingHref, pagination } from '../operation-paths'
import { PortalFrame } from '../PortalPage'
import { Action, Eyebrow, Heading, Icon, itemLink } from './HomeParts'
import { NewsMeta, NewsPicture, NewsSurface } from './NewsParts'

export async function GroupNewsIndex({site,lang,shell,path,rows,requested,notices,year,page}:{
  site:Site;lang:Locale;shell:PortalSite;path:string;rows:Parameters<typeof groupListing>[2]
  requested:string;notices:boolean;year:string;page:unknown
}) {
  const en = lang === 'en'
  const tab = groupTab(requested,notices)
  const filters = {year,tab}
  const {result,years,covers,leadId} = await groupListing(site,lang,rows,filters,page)
  const journal = shell.groupLinks?.journal
  const archiveImage = journal && groupAsset('G-M13')
  const entries = result.docs.filter(row => visiblePost(row,site.id,lang)).map(row => {
    const news = newsCategory(row.category)
    const archive = !news && bulletinWindow(row,lang)?.archived
    const label = groupNewsLabel(row,lang)
    return {
      id:row.id,anchor:'post-' + row.id,title:words(row.title),
      href:listingHref(detailPath(path,row.slug)!,lang,filters,result.page),
      summary:news ? words(row.summary) : undefined,notice:!news,
      letter:news && groupStory(row.slug)?.style === 'letter',
      image:news ? groupStoryCover(row,lang,covers.get(row.id)) : undefined,
      date:groupNewsDate(row.publishedAt,lang),category:archive ? label + (en ? ' · Archived' : ' · 已归档') : label,
    }
  })
  const lead = entries.find(item => item.id === leadId)
  const rest = entries.filter(item => item !== lead)
  const tabs = [
    {key:'',label:en ? 'All stories' : '全部新闻'},
    {key:'company',label:en ? 'Company' : '公司要闻'},
    {key:'responsibility',label:en ? 'Responsibility' : '社会责任'},
    ...(notices ? [{key:'notices',label:en ? 'Notices' : '通知公告'}] : []),
    {key:'party',label:en ? 'Party affairs' : '党建动态'},
  ]
  const active = tab === 'news' ? '' : tab === 'disclosure' || tab === 'procurement' ? 'notices' : tab
  const alternate = shell.alternate && {...shell.alternate,href:listingHref(path,en ? 'zh' : 'en',filters,result.page)}
  const pager = pagination(result,lang,index => listingHref(path,lang,filters,index))
  const allYears = en ? 'All years' : '全部年份'
  const Title = lead ? 'h3' : 'h2'
  function card(item:typeof rest[number],list=false) {
    const heading = <>
      <NewsMeta date={item.date} category={item.category}/>
      <Title><a href={item.href}>{item.title}</a></Title>
    </>
    return <article key={item.id} id={item.anchor} data-letter={item.letter || undefined}>
      <NewsPicture item={item} notice={item.notice}/>
      {list ? <><div>{heading}</div><span className="circle" aria-hidden="true"><Icon/></span></> : <>{heading}<Icon/></>}
    </article>
  }
  return <PortalFrame site={{...shell,alternate}} lang={lang}>
    <NewsSurface lang={lang} scene={en ? 'GD87' : 'GD11'}>
      <section className="pad md-sec md-lead md-presslead">
        <article><Eyebrow>NEWSROOM</Eyebrow><h1>{en ? 'News & notices' : '新闻中心'}</h1></article>
        {journal && <aside><Action to={journal} text={en ? 'Journal and film archive' : '期刊与影像'} diagonal/></aside>}
      </section>
      {lead && <section className="pad md-mainstory" id={lead.anchor} data-letter={lead.letter || undefined}>
        <PublicFigure image={lead.image} lead/>
        <article>
          <NewsMeta date={lead.date} category={lead.category}/>
          <h2>{lead.title}</h2>
          {lead.summary && <p>{lead.summary}</p>}
          <Action to={itemLink(lead)} text={en ? 'Read story' : '阅读报道'}/>
        </article>
      </section>}
      <nav className="pad md-tabs" aria-label={en ? 'Sections' : '新闻栏目'}>
        {tabs.map(({key,label}) => <a key={key} href={listingHref(path,lang,{year,tab:key})}
          aria-current={key === active ? 'page' : undefined}>{label}</a>)}
      </nav>
      <section className="pad md-sec md-archive">
        <div className="md-facets flex">
          <span role="status">{en ? result.totalDocs + (result.totalDocs === 1 ? ' article' : ' articles') : '共 ' + result.totalDocs + ' 篇'}</span>
          {(years.length > 0 || year) && <details>
            <summary className="row">{year || allYears}<ChevronDown className="ic" aria-hidden="true"/></summary>
            <div>{['',...years].map(key => <a key={key} aria-current={year === key ? 'page' : undefined}
              href={listingHref(path,lang,{tab,year:key})}>{key || allYears}</a>)}</div>
          </details>}
        </div>
        {!!rest.length && <div className="md-gridnews">{rest.slice(0,3).map(item => card(item))}</div>}
        {rest.length > 3 && <div className="md-listnews">{rest.slice(3).map(item => card(item,true))}</div>}
        {!entries.length && <p>{pager.empty || (en ? 'No items in this section yet.' : '当前栏目暂无发布内容。')}</p>}
        <Pagination data={{...pager,groups:[]}} lang={lang}/>
      </section>
      {journal && <section className="md-strip fit night pad">
        {archiveImage && <div className="bleed"><PublicFigure image={{src:archiveImage,
          alt:en ? 'Pipe racks in the production area, from the film 24 Hours at Hengyuan.' : '《恒源24小时·驰而不息》中的生产区管廊，2020 年官网影像档案'}}/></div>}
        <article><Heading name="IN THE ARCHIVES" title={en ? 'In print and on film' : '翻阅期刊与影像'}/>
          <Action to={journal} text={en ? 'Open the archive' : '进入档案'}/>
        </article>
      </section>}
    </NewsSurface>
  </PortalFrame>
}
