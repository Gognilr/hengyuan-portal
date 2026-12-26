import React, { type ReactNode } from 'react'
import type { Post } from '../../payload-types'
import type { BrandKey } from '../../lib/design/brand-assets'
import type { Locale, PortalImage } from '../../lib/design/public-model'
import { words } from '../../lib/design/text'
import { newsCategory, newsDate, newsLabel } from '../../lib/site/news'
import { PublicFigure } from './builder-primitives'
import { NewsShare, ReadingSize } from './NewsTools'
import { RouteLink } from './links'

export function NewsStory({brand,company,slug,post,lang,backHref,cover,children}:{
  brand:BrandKey;company:string;slug:string;post:Post;lang:Locale;backHref:string;cover?:PortalImage;children:ReactNode
}) {
  if (!newsCategory(post.category)) return null
  const en = lang === 'en', ruilai = brand === 'ruilai', carbon = brand === 'carbon'
  const event = newsDate(post.eventDate), published = newsDate(post.publishedAt)
  const source = words(post.newsSource)
  const category = newsLabel(post.category,lang)
  const back = {href:backHref,label:en ? 'Newsroom' : '新闻中心'}
  const meta = <div>
    <p className="hyn-meta">
      {ruilai && <span>{category}</span>}
      {published && <time>{published}</time>}
      {!ruilai && <span>{category}</span>}
      {!ruilai && source && <span>{source}</span>}
    </p>
    {ruilai && source && <p className="hyn-byline">{source}</p>}
  </div>
  return <article className="hyn-story">
    <div className="hyn-inner">
      <div className="hyn-bar">
        <RouteLink link={back} back />
        {carbon && <ReadingSize lang={lang} />}
        {ruilai && <NewsShare lang={lang} company={company} site={slug} article={post.slug}
          version={post.updatedAt} id={post.id} title={post.title} />}
      </div>
      <header>
        {!carbon && meta}
        <div>
          {carbon && <p className="hyn-kicker">{newsLabel(post.category,'en')}</p>}
          <h1>{post.title}</h1>
          {carbon && meta}
          {post.summary && <p className="hyn-deck">{post.summary}</p>}
        </div>
      </header>
      <PublicFigure image={cover} lead />
      <div className="hyn-body">
        {(event || ruilai && published) && <dl>
          {event && <div><dt>{en ? 'Event date' : '活动日期'}</dt><dd>{event}</dd></div>}
          {ruilai && published && <div><dt>{en ? 'Published' : '发布日期'}</dt><dd>{published}</dd></div>}
        </dl>}
        <div>
          <div className="hyp-news-copy">
            {words(post.content).split(/\r?\n+/).filter(p => p.trim()).map((p,i) => <p key={i}>{p}</p>)}
          </div>
          {children}
          <RouteLink link={back} back />
        </div>
      </div>
    </div>
  </article>
}
