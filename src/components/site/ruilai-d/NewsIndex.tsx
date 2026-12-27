import React from 'react'
import { notFound } from 'next/navigation'
import type { Site } from '../../../payload-types'
import { moduleEnabled } from '../../../access/publicSite'
import type { Locale, PortalSite } from '../../../lib/design/public-model'
import { words } from '../../../lib/design/text'
import { getPostBySlug } from '../../../lib/portal-data'
import { newsDate } from '../../../lib/site/news'
import { ruilaiStoryOrigin } from '../../../lib/site/ruilai-news'
import {
  publishedRows, ruilaiAlbums, ruilaiFootage, ruilaiIssues, ruilaiNewsFilters, ruilaiNewsList, type RuilaiNewsRow,
} from '../../../lib/site/ruilai-news-read'
import { pageNumber } from '../../../lib/site/routes'
import { detailPath, field, listingHref, type SearchParams } from '../operation-paths'
import { PortalFrame } from '../PortalPage'
import { Quiet } from './CatalogueParts'
import { Back, Label } from './CorporateParts'
import { Photo } from './HomeParts'
import { Icon } from './Icon'
import { NewsIssues, issueNumber } from './NewsIssue'
import { albumCard, albumHref, NewsAlbumPage, NewsGallery, NewsVideos } from './NewsMedia'
import { NewsCards, NewsEmpty, NewsHeading, NewsTitle, postLabel, type Card, type NewsView } from './NewsParts'
import { RuilaiUnavailable } from './Unavailable'

type Props = {
  site:Site;shell:PortalSite;path:string;lang:Locale;sp:SearchParams;rows:readonly RuilaiNewsRow[]
}

function Pages({view,page,count}:{view:NewsView;page:number;count:number}) {
  const {path,lang,filters} = view
  const en = lang==='en'
  if (count<2) return null
  const href = (n:number)=>listingHref(path,lang,filters,n)
  const first = Math.max(1,Math.min(count-2,page-1))
  return <nav className="row cp-pages" aria-label={en?'Pages':'分页'}>
    {page===count && <small>{en?'Last page':'已到最后一页'}</small>}
    {page===1 ? <span className="pale" aria-disabled="true"><Back/></span> :
      <a href={href(page-1)} rel="prev" aria-label={en?'Previous page':'上一页'}><Back/></a>}
    {Array.from({length:Math.min(count,3)},(_,i)=>i+first).map(n=>n===page ?
      <b key={n} className="act" aria-current="page">{n}</b> : <a key={n} href={href(n)}>{n}</a>)}
    {page===count ? <span className="pale" aria-disabled="true"><Icon name="ar"/></span> :
      <a href={href(page+1)} rel="next" aria-label={en?'Next page':'下一页'}><Icon name="ar"/></a>}
  </nav>
}

function Articles({view,result}:{view:NewsView;result:Awaited<ReturnType<typeof ruilaiNewsList>>}) {
  const {path,lang,filters} = view
  const {page,totalPages,rows,lead,image} = result
  const en = lang==='en'
  const article = (row:RuilaiNewsRow)=>listingHref(detailPath(path,row.slug)!,lang,
    {...filters,tab:filters.tab || (row.category==='disclosure' || row.category==='procurement'?'all':'')},page)
  if (!lead && !rows.length) return <NewsEmpty {...view} overflow={page>Math.max(1,totalPages)}/>
  return <section className="pad cp-news">
    {lead && <div className="cp-feature" id={'post-'+lead.id}>
      {image && <figure><Photo image={image} lead/><figcaption className="cp-note">{image.alt}</figcaption></figure>}
      <article>
        <Label a={postLabel(lead,lang)} b={newsDate(lead.publishedAt)}/>
        <h2><NewsTitle row={lead}/></h2>
        {lead.summary && <p>{lead.summary}</p>}
        <Quiet href={article(lead)} straight>{en?'Read story':'查看报道'}</Quiet>
      </article>
    </div>}
    {rows.length>0 && <div className="cp-archive">{rows.map(row=>
      <a className="cp-newsrow" key={row.id} id={'post-'+row.id} href={article(row)}>
        <small>{newsDate(row.publishedAt)}</small><span>{postLabel(row,lang)}</span><h3>{row.title}</h3><Icon name="ne"/>
      </a>)}</div>}
    <Pages view={view} page={page} count={totalPages}/>
  </section>
}

export async function RuilaiNewsIndex({site,shell,lang,path,sp,rows}:Props) {
  const news = moduleEnabled(site,'news'), notices = moduleEnabled(site,'procurement')
  const filters = ruilaiNewsFilters(site,sp)
  const view = {lang,path,filters}
  const {tab,year,q} = filters
  const en = lang==='en'
  const other = en?'zh':'en'
  const published = publishedRows(site,lang,rows)
  const stream = tab==='media' || tab==='videos' || tab==='publications'
  const first = !stream && news && !tab && !q && !year && pageNumber(sp.page)===1
  const [entries,issues,result] = await Promise.all([
    first || tab==='media' || tab==='videos' ? ruilaiFootage(site,lang) : [],
    first || tab==='publications' ? ruilaiIssues(site,lang) : [],
    stream ? undefined : ruilaiNewsList(site,lang,published,filters,sp.page),
  ])
  const albums = ruilaiAlbums(path,lang,published,entries)
  const matches = (...texts:(string|undefined)[])=>!q || texts.some(text=>words(text).toLowerCase().includes(q.toLowerCase()))
  const photos = albums.filter(album=>(!year || album.year===year) &&
    matches(album.title,album.category,album.intro,...album.photos.map(shot=>shot.title)))
  const titles = issues.filter(issue=>(!year || String(issue.year)===year) && matches(issue.title,issue.journal,issue.summary))
  const years = tab==='publications' ? issues.map(issue=>issue.year ? String(issue.year) : undefined)
    : tab==='media' ? albums.map(album=>album.year) : tab==='videos' ? [] :
      published.filter(row=>tab==='news' ? row.category.endsWith('_news') : !tab || row.category===tab)
        .map(row=>newsDate(row.publishedAt)?.slice(0,4))
  const available = [...new Set(years.filter((value):value is string=>!!value))].sort().reverse()
  const selected = field(sp.album)
  let alternate = shell.alternate && {...shell.alternate,href:listingHref(path,other,filters,result?.page)}
  if (tab==='media' && sp.album!==undefined) {
    const album = photos.find(item=>item.slug===selected)
    if (!album) notFound()
    // A C08 entry belongs to a single language. Only the same approved post
    // revision can supply a corresponding R14 album in another language.
    const source = album.report && published.find(row=>row.slug===album.slug)
    const translated = alternate && source && await getPostBySlug(site.id,album.slug,other)
    alternate = alternate && source && translated && translated.id===source.id && translated.updatedAt===source.updatedAt &&
      translated.coverImage==null && translated.coverRevision==null && ruilaiStoryOrigin(translated)
      ? {...alternate,href:albumHref({path,lang:other,filters:{tab:'media',year:'',q:''}},album.slug)} : undefined
    return <PortalFrame site={{...shell,alternate}} lang={lang}>
      <div className="rd-corp rd-news" data-scene="RD36" lang={lang}>
        <NewsAlbumPage view={view} album={album} photo={field(sp.photo)}/>
      </div>
    </PortalFrame>
  }
  const scene = tab==='media'?'RD34':tab==='videos'?'RD55':tab==='publications'?'RD35':
    result && result.totalPages>1 && result.page===result.totalPages ? 'RD54':'RD13'
  const cards:Card[] = []
  if (first && result?.totalDocs) {
    if (albums[0]) cards.push(albumCard(view,albums[0],'index'))
    const issue = issues[0]
    if (issue) cards.push({title:issue.title,image:issue.cover ?? undefined,href:issue.href,
      label:[issue.journal || (en?'Publications':'刊物'),issueNumber(issue,lang)].filter(Boolean).join(' · ')})
  }
  const untranslated = en && tab==='publications' && !issues.length && moduleEnabled(site,'bilingual') &&
    (await ruilaiIssues(site,'zh')).length>0
  return <PortalFrame site={{...shell,alternate}} lang={lang}>
    <div className="rd-corp rd-news" data-scene={scene} lang={lang}>
      {untranslated ? <RuilaiUnavailable site={shell} back={{label:'刊物',href:listingHref(path,'zh',{tab})}}/> : <>
        <NewsHeading {...view} search={moduleEnabled(site,'search')} years={available} news={news} notices={notices}/>
        {tab==='media' && <NewsGallery view={view} albums={photos}/>}
        {tab==='publications' && (titles.length ? <NewsIssues issues={titles} lang={lang}/> : <NewsEmpty {...view}/>)}
        {tab==='videos' && <NewsVideos view={view} albums={photos}
          entries={entries.filter(entry=>!year && matches(entry.title,entry.transcript))}/>}
        {result && <Articles view={view} result={result}/>}
        {cards.length>0 && <section className="cp-gray cp-mediaMore pad section">
          <h2>{en?'More':'更多内容'}<i className="cp-stop"/></h2>
          <NewsCards cards={cards}/>
        </section>}
      </>}
    </div>
  </PortalFrame>
}
