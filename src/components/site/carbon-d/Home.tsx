import React from 'react'
import { words } from '../../../lib/design/text'
import { headlineParts } from '../../../lib/site/editorial-lines'
import { anchorId } from '../Directory'
import { isPublicPath, visibleLink } from '../links'
import { HomeComparison } from './HomeComparison'
import { HomeHero } from './HomeHero'
import { Action, Go, homeView, Icon, Photo, type HomeView } from './HomeParts'
import type { CarbonHomeProps } from './model'

function lines(body:string) {
  return body.split(/\r?\n/).filter(line => line.trim()).map(line => line.split('|').map(words))
}

function Steel({view}:{view:HomeView}) {
  const {t,part} = view
  const story = part('cd-steel')
  const model = part('cd-model')
  if (!story && !model) return null
  return <section className="steel fit">
    {story && <article className="open pad" {...story.props}>
      <div>
        <div className="mob smallfire">
          <Photo image={story.binding.image}/><small>{t('冶炼行业影像','Steel industry')}</small>
        </div>
        <div className="story row"><i>01</i>{t('钢铁冶炼','Steelmaking')}</div>
        <h2>{story.title}</h2>
      </div>
      {story.body && <p>{story.body}</p>}
    </article>}
    {model && <figure className="model" {...model.props}>
      <div className="lines">
        {lines(model.body).slice(0,2).map(([label,name],i) =>
          <span key={i}>{label}{name && <b>{name}</b>}</span>)}
      </div>
      <Photo image={model.binding.image}/>
      <figcaption>{model.title}</figcaption>
    </figure>}
  </section>
}

function Cell({view}:{view:HomeView}) {
  const {t,part,to,links,en} = view
  const row = part('cd-cell')
  if (!row) return null
  const [first,last] = headlineParts(row.title,5,3)
  return <section className="cell white fit" {...row.props}>
    <figure className="illustration">
      <Photo image={row.binding.image} art="C-M05"/>
      <figcaption>{t('圆柱电芯　/　AI 应用示意','Battery cells · AI illustration')}</figcaption>
    </figure>
    <article className="pad">
      <div className="story row"><i>02</i>{t('锂离子电池','Li-ion batteries')}</div>
      <h2>{last ? <>{first.trimEnd()}<br/>{en && ' '}{last}</> : row.title}</h2>
      {row.body && <p>{row.body}</p>}
      <Action link={to(t('了解负极焦','Explore anode coke'),links.anode,row.binding.action)} button/>
    </article>
  </section>
}

function Catalogue({view}:{view:HomeView}) {
  const {t,part,to,links,preview,en} = view
  const row = part('cd-catalogue')
  if (!row || !preview && !links.products) return null
  const action = links.products?.split(/[?#]/,1)[0]
  const search = !preview && isPublicPath(action) && action.startsWith('/') ? action : undefined
  const categories = links.categories?.filter(item => item.label.trim() && (preview || isPublicPath(item.href)))
  return <section className="catalogue pad" {...row.props}>
    <div className="flex">
      <h2>{row.title}</h2><Action link={to(t('查看全部','View all'),links.products,row.binding.action)} icon="arrow"/>
    </div>
    {(search || preview) && <form className="search flex" role="search" method="get"
      action={search} aria-label={row.body || row.title} aria-disabled={preview || undefined}>
      <Icon type="search"/>
      {en && <input type="hidden" name="lang" value="en" disabled={preview}/>}
      <input type="search" name="q" enterKeyHint="search" placeholder={row.body} maxLength={120}
        autoComplete="off" aria-label={row.body || row.title} disabled={preview}/>
      <button type="submit" aria-label={t('搜索','Search')} disabled={preview}><Icon type="arrow"/></button>
    </form>}
    {!!categories?.length && <div className="list">
      {categories.map(item => <Action key={item.slug} link={to(item.label,item.href)}/>)}
    </div>}
  </section>
}

function Research({view}:{view:HomeView}) {
  const {part,t,to,links} = view
  const row = part('cd-lab')
  if (!row) return null
  return <section className="lab" {...row.props}>
    {row.binding.image && <div className="portrait"><Photo image={row.binding.image}/></div>}
    <article>
      <div className="route" lang="en">Research &amp; Development</div>
      <h2>{row.title}</h2>{row.body && <p>{row.body}</p>}
      <Action link={to(t('走进研究院','Visit the institute'),links.institute ?? links.research,row.binding.action)}/>
    </article>
  </section>
}

function Factory({view}:{view:HomeView}) {
  const {part,t,to,links} = view
  const row = part('cd-base')
  if (!row) return null
  const stats = part('cd-stats')
  return <section className="base fit white" {...row.props}>
    <figure className="bleed">
      <Photo image={row.binding.image}/>
      {stats?.title && <figcaption><Icon type="pin"/>{stats.title}</figcaption>}
    </figure>
    <article className="pad">
      <div><div className="route" lang="en">Hengyuan Carbon</div><h2>{row.title}</h2></div>
      <div>
        {row.body && <p>{row.body}</p>}
        <Action link={to(t('走进生产基地','Visit the plant'),links.plant,row.binding.action)}/>
      </div>
    </article>
    {stats?.body && <div className="stats" {...stats.props}>
      {lines(stats.body).map(([value,unit,label],i) => value && label &&
        <div key={i}><b>{value}</b><span>{unit}</span><small>{label}</small></div>)}
    </div>}
  </section>
}

function News({view}:{view:HomeView}) {
  const {part,t,to,links} = view
  const row = part('cd-news')
  if (!row || row.block.type !== 'contentList' || row.block.fields.source !== 'news') return null
  const limit = row.block.fields.limit
  const stories = row.binding.items?.flatMap(item => {
    const link = to(item.title,item.href,{label:item.title,href:item.href ?? '',disabledReason:item.disabledReason})
    return visibleLink(link) ? [{link,item}] : []
  }).slice(0,typeof limit === 'number' ? limit : 3)
  if (!stories?.length) return null
  return <section className="news pad" {...row.props}>
    <div>
      <div className="route" lang="en">News &amp; Stories</div>
      <h2>{row.title}</h2>
      <Action link={to(t('全部动态','All stories'),links.news,row.binding.action)} icon="arrow"/>
    </div>
    <div className="entries">
      {stories.map(({link,item},i) => <article key={item.anchor || item.href || i} id={anchorId(item.anchor)}>
        <div>{item.date && <time>{item.date.replaceAll('-','.')}</time>}{item.eyebrow && <small>{item.eyebrow}</small>}</div>
        <h3><Go link={link}>{item.title}</Go></h3>
        <Icon/>
      </article>)}
    </div>
  </section>
}

export function CarbonHome(props:CarbonHomeProps) {
  const view = homeView(props)
  return <div className={view.en ? 'cd-home eng' : 'cd-home'} data-carbon-design={view.scene}>
    <HomeHero view={view}/>
    <Steel view={view}/>
    <HomeComparison view={view}/>
    <Cell view={view}/>
    <Catalogue view={view}/>
    <Research view={view}/>
    <Factory view={view}/>
    <News view={view}/>
  </div>
}
