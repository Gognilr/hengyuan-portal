import React from 'react'
import {getPayload} from 'payload'
import config from '@payload-config'
import {getNewsCovers,getSitePosts} from '../../../lib/portal-data'
import {newsCategory,newsDate} from '../../../lib/site/news'
import {publicNewsMatches,type PublicNewsBody} from '../../../lib/site/news-body'
import type {PortalImage,PortalSite} from '../../../lib/design/public-model'
import {detailPath,field,listingHref,type SearchParams} from '../operation-paths'
import {Expand} from './Editorial'
import './editorial.css'

type Rows=Awaited<ReturnType<typeof getSitePosts>>
type NewsProps={site:PortalSite;siteId:number;path:string;sp:SearchParams}

async function archive({site,siteId,sp,path}:NewsProps,all:Rows){
  const posts=all.filter(r=>newsCategory(r.category)&&r.title?.trim()&&detailPath(path,r.slug))
  const years=Array.from(new Set(posts.map(r=>newsDate(r.publishedAt)?.slice(0,4)).filter(Boolean))) as string[]
  const year=years.includes(field(sp.year))?field(sp.year):''
  const search=site.enabledModules?.search===true
  const q=search?field(sp.q):''
  const matches=q?await publicNewsMatches(await getPayload({config}),siteId,'zh',q,posts):null
  const rows=posts.filter(r=>(!year||newsDate(r.publishedAt)?.startsWith(year))&&(!matches||matches.has(r.id)))
  const href=(slug:string)=>listingHref(detailPath(path,slug)!,'zh',{q,year})
  return {posts,rows,years,year,q,href,search}
}
export async function EditionNews(props:NewsProps&{all:Rows}){
  const {site,siteId,path,all}=props
  const {posts,rows,years,year,q,href,search}=await archive(props,all)
  const main=!year&&!q&&posts[0]
  const photo=main?(await getNewsCovers(siteId,'zh',[main])).get(main.id):null
  return <div className="hy-ed"><div className="ed-page">
    <div className="ed-sub"><div className="ed-trail">{site.home&&<><a href={site.home}>首页</a><i>/</i></>}新闻中心</div></div>
    <section className="ed-journal"><h1>新闻中心</h1>
      {main&&photo&&<a className="ed-leadnews" href={href(main.slug)}>
        <div className="ed-photo"><img src={photo.src} alt={photo.alt}/></div>
        <div><time>{newsDate(main.publishedAt)}</time><h2>{main.title}</h2><span className="hy-link">阅读报道 →</span></div>
      </a>}
      <div className="ed-archive" id="archive"><div className="ed-tools">
        <h2>公司新闻</h2>
        <nav className="ed-years" aria-label="按年份筛选">{['',...years].map(y=><a key={y} aria-current={year===y?'page':undefined}
          href={listingHref(path,'zh',{q,year:y})+'#archive'}>{y||'全部'}</a>)}</nav>
        {search&&<form className="ed-find" method="get" action={path+'#archive'} role="search">
          {year&&<input type="hidden" name="year" value={year}/>}
          <input type="search" maxLength={128} name="q" defaultValue={q} aria-label="搜索新闻" placeholder="搜索新闻"/>
          <button type="submit">搜索</button>
        </form>}
      </div>
      {rows.map(p=><a key={p.slug} className="ed-item" href={href(p.slug)} id={'story-'+p.slug}>
        <time>{newsDate(p.publishedAt)}</time><span>{p.title}</span><span aria-hidden="true">↗</span></a>)}
      {!rows.length&&<p className="ed-empty">暂无符合条件的新闻。 <a href={path}>查看全部</a></p>}
      </div>
    </section></div></div>
}
export async function EditionArticle(props:NewsProps&{
  post:{slug:string;publishedAt?:string|null;title:string;content?:string|null;summary?:string|null}
  body?:PublicNewsBody;cover?:PortalImage;downloads?:React.ReactNode
}){
  const {site,siteId,path,post,body,cover,downloads}=props
  const {rows,year,q,href}=await archive(props,await getSitePosts(siteId,'zh',0,'news'))
  const at=rows.findIndex(r=>r.slug===post.slug)
  const back=listingHref(path,'zh',{year,q})+(at<0?'#archive':'#story-'+post.slug)
  const images=[...(cover?[{...cover,caption:''}]:[]),...(body?.images??[])]
  return <div className="hy-ed"><div className="ed-page">
    <div className="ed-sub"><div className="ed-trail">{site.home&&<><a href={site.home}>首页</a><i>/</i></>}
      <a href={back}>新闻中心</a><i>/</i>正文</div><a href={back}>返回列表</a></div>
    <article className={'ed-article'+(body?.kind==='poster'?' ed-poster':'')}>
      <div className="ed-storyhead"><time>{newsDate(post.publishedAt)}</time><h1>{post.title}</h1>
        {body?.originalUrl&&<a className="hy-link" href={body.originalUrl} target="_blank" rel="noopener noreferrer">官网原文 ↗</a>}</div>
      <div className="ed-copy">{(post.content||post.summary||'').split(/\n+/).filter(p=>p.trim()).map((p,i)=><p key={i}>{p}</p>)}
        {images.map((img,i)=><figure className="ed-fig" key={i}><div className="ed-photo">
          <img src={img.src} alt={img.alt} loading={i?'lazy':'eager'}/><Expand image={img} en={false}/>
        </div>{img.caption&&<figcaption>{img.caption}</figcaption>}</figure>)}{downloads}
      </div>
    </article>
    {at>=0&&<nav className="ed-neighbours">{[rows[at-1],rows[at+1]].map((r,i)=>r?
      <a key={i} href={href(r.slug)}><small>{i?'下一篇':'上一篇'}</small>{r.title}</a>:<span key={i}/>)}</nav>}
  </div></div>
}
