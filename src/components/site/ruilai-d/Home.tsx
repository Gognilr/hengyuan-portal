import React, { useId, type CSSProperties } from 'react'
import { words } from '../../../lib/design/text'
import { anchorId } from '../Directory'
import { isPublicPath, linkAttributes, visibleLink } from '../links'
import { identities, ordinal, Tag, targetHref } from './CatalogueParts'
import { HomeHero } from './HomeHero'
import { Action, Culture, Go, homeView, Photo, type HomeView } from './HomeParts'
import { Icon } from './Icon'
import type { RuilaiHomeProps } from './model'

function Solid({view}:{view:HomeView}) {
  const {part,t,to,links} = view
  const row = part('rd-solid')
  if (!row) return null
  const link = to(t('查看固酐','View product'),links.solid)
  if (!visibleLink(link)) return null
  return <section className="band pad" {...row.props}>
    <div><Tag a={t('顺酐产品','Product focus')} b={t('固态顺酐','Solid form')}/>
      <h2>{row.title}<i/></h2>{row.body && <p>{row.body}</p>}</div>
    <div className="crystal"><Photo image={row.binding.image} art="R-M24"/>
      <small>{t('形态意象','Concept illustration')}</small></div>
    <Action link={link} arrow/>
  </section>
}

function Applications({view}:{view:HomeView}) {
  const {part,t,to,links} = view
  const wind = part('rd-wind')
  const action = to(t('读应用故事','Read the story'),links.wind)
  const lead = wind && visibleLink(action)
  const more = (['yacht','coating'] as const).flatMap((key,i) => {
    const row = part('rd-' + key)
    const link = row && to(row.title,links[key])
    if (!row || !visibleLink(link)) return []
    return [{row,link,title:i === 0 ? t('船艇制造','Boatbuilding') : t('防护涂料','Protective coatings')}]
  })
  if (!lead && !more.length) return null
  const prefix = t('从顺酐，','What shapes ')
  const title = wind?.title ?? ''
  const text = title.endsWith('。') ? title.slice(0,-1) : title
  const caption = t('风电叶片','Wind blades')
  return <div id="rd-applications" tabIndex={-1} data-scene="RD71">
    {lead && <section className="story fit" {...wind.props}>
      <div className="scene">
        <Photo image={wind.binding.image}/>
        <div className="cap"><span>01</span> {caption}　 /　 {t('复合材料','Composites')}</div>
      </div>
      <svg className="wind" viewBox="0 0 1440 720" fill="none" aria-hidden="true">
        {Array.from({length:13},(_,i) => <path key={i} stroke="#76b9ad" opacity={.5-i*.018} strokeWidth={i===0?1.4:.65}
          d={`M-5 ${676+i*12}C${878-i*9} ${746-i*3} ${290+i*24} 69 ${1440+i*24} ${-86+i*13}`}/>)}
      </svg>
      <article>
        <Tag a={t('应用故事','Applications')} b={caption}/>
        <h2>{text.startsWith(prefix) ? <>{prefix}<br/>{text.slice(prefix.length)}</> : text}
          {title.endsWith('。') && <span>。</span>}</h2>
        {wind.body && <p>{wind.body}</p>}
        <Action link={action} arrow/>
      </article>
      <div className="chapter row"><span>01</span><i/>{ordinal(more.length)}</div>
    </section>}
    {!!more.length && <section className="more pad">{more.map(({row,link,title},i) =>
      <article key={row.block.key} className="row" {...row.props}>
        <Photo image={row.binding.image}/>
        <div><small><i>{ordinal(lead ? i+1 : i)}</i>　/　{title}</small>
          <h3><Go link={link}/></h3>{row.body && <p>{row.body}</p>}</div>
        <Icon name="ne"/>
      </article>)}</section>}
  </div>
}

function Factory({view}:{view:HomeView}) {
  const group = useId()
  const {site,part,t,to,links} = view
  const works = part('rd-works')
  if (!works) return null
  const views = [works,part('rd-unit'),part('rd-site')].flatMap((row,i) => row?.binding.image ? [{
    row,title:i === 0 ? t('生产基地全景','Site panorama') : row.title,
  }] : [])
  return <section className="works fit pad" {...works.props}>
    {views.map(({row},index)=><div key={row.block.key} className="still bleed" data-still={index}>
      <Photo image={row.binding.image} slot={!index}/>
    </div>)}
    <div className="vignette bleed"/>
    <div className="flex location">
      <Tag a={t('走进瑞来','About us')} b={t('生产基地','Our site')}/>
      {works.body && <span className="row"><Icon name="pin"/>{works.body}</span>}
    </div>
    <article>
      <h2><Culture title={works.title}/></h2><p>{site.name}</p>
      <Go className="visit row" link={to(t('厂区影像','Explore the site'),links.tour ?? links.plant,works.binding.action)}>
        <i className="circle"><Icon name="play"/></i>{t('厂区影像','Explore the site')}
      </Go>
    </article>
    {!!views.length && <div className="end flex">
      {views.map(({row,title},index)=><div key={row.block.key} className="row counter" data-still={index}>
        <b>{ordinal(index)}</b><i style={{'--rd-fraction':(index+1)*100/views.length+'%'} as CSSProperties}/>
        {ordinal(views.length-1)}<span>{title}</span>
      </div>)}
      <div className="stills row" role="group" aria-label={t('厂区影像','Explore the site')}>
        {views.map(({row,title},index)=><label key={row.block.key} data-still={index}
          {...(row.block.key === 'rd-site' ? row.props : {})}>
          <input type="radio" name={group} value={index} defaultChecked={index===0} aria-label={title}/>
          <Photo image={row.binding.image} slot={row.block.key === 'rd-site'}/>
        </label>)}
      </div>
    </div>}
  </section>
}

function Milestone({view}:{view:HomeView}) {
  const {part,t,to,links} = view
  const row = part('rd-milestone')
  if (!row) return null
  const unit = part('rd-unit')
  const stats = part('rd-stats')
  const prefix = t('第一批顺酐，','Our first batch of ')
  const date = '2024 年 7 月 8 日'
  const pos = row.body.indexOf(date)
  return <section className="inside pad">
    {unit && <div className="unit" {...unit.props}><Photo image={unit.binding.image}/>
      <span>{unit.title}</span></div>}
    <article {...row.props}>
      <Tag a={t('项目纪实','Milestone')} b={stats?.title}/>
      <h2>{row.title.startsWith(prefix) ? <>{prefix}<br/>{row.title.slice(prefix.length)}</> : row.title}</h2>
      {row.body && <p>{pos < 0 ? row.body : <>{row.body.slice(0,pos)}
        <span className="date">{date}</span>{row.body.slice(pos+date.length)}</>}</p>}
      {stats?.body && <div className="stats row" {...stats.props}>
        {stats.body.split(/\r?\n/).map((line,i)=>{
          const [value,unit,label] = line.split('|').map(words)
          return value && label ? <div key={i}><b>{value}</b> {unit}<small>{label}</small></div> : null
        })}
      </div>}
      <Action link={to(t('了解瑞来','Our company'),links.about,row.binding.action)}/>
    </article>
  </section>
}

function SupportIcon({index}:{index:number}) {
  if (!index) return <Icon name="doc"/>
  return <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
    {index === 1 ? <><path d="M12 2l9 3v6q0 6-9 11Q3 17 3 11V5Z"/><path d="M8 12l3 3 5-6"/></> :
      <path d="M12 6Q8 3 2 4v15q7-1 10 2 4-3 10-2V4q-6-1-10 2v15"/>}
  </svg>
}

function Documents({view}:{view:HomeView}) {
  const {part,t,en,links,preview,to} = view
  const row = part('rd-docs')
  if (!row) return null
  const root = !preview && isPublicPath(links.resources) && links.resources.startsWith('/')
    ? new URL(links.resources,'https://local.invalid') : undefined
  const scene = root?.searchParams.get('view')
  const support = [
    [links.specifications ?? targetHref(links.resources,undefined,'tds'),t('产品规格','Specifications'),t('规格书与技术指标','Product data and test parameters')],
    [targetHref(links.resources,undefined,'msds'),t('安全资料','Safety information'),t('安全技术说明书（SDS）','Safety data sheets (SDS)')],
    [links.quality,t('质量管理','Quality'),t('产品检验与管理体系','Inspection and management systems')],
  ].flatMap(([href,title,description],index) => {
    const link = to(title || '',href)
    return visibleLink(link) ? [{link,index,description}] : []
  })
  if (!root && !preview && !support.length) return null
  return <section className="docs pad" {...row.props}>
    <article>
      <Tag a={t('技术与质量','Technology')} b={t('资料中心','Library')}/>
      <h2>{row.title}</h2>
      {(root || preview) && <form className="find flex" action={root?.pathname} method="get" role="search"
        aria-disabled={preview || undefined} aria-label={row.title}>
        {en && <input type="hidden" name="lang" value="en" disabled={preview}/>}
        {scene && <input type="hidden" name="view" value={scene}/>}
        <input type="search" name="q" placeholder={row.body} maxLength={120} autoComplete="off"
          disabled={preview} aria-label={row.body || row.title} enterKeyHint="search"/>
        <button type="submit" disabled={preview} aria-label={t('搜索','Search')}><Icon name="search"/></button>
      </form>}
      {!en && (root || preview) && <div className="hot">常用查询　 {identities.map(({zh},i) => {
        const url = root && new URL(root)
        url?.searchParams.set('q',zh)
        const href = url && links[(['maleic','isobutane','propane','c5'] as const)[i]] ? url.pathname+url.search+url.hash : undefined
        const link = to(zh,href)
        return visibleLink(link) && <b key={zh}><Go link={link}/></b>
      })}</div>}
    </article>
    <div className="links">{support.map(({link,description,index})=>
      <a key={index} className="row" {...linkAttributes(link)}>
        <SupportIcon index={index}/><div><h3>{link.label}</h3><span>{description}</span></div><Icon name="ar"/>
      </a>)}</div>
  </section>
}

function News({view}:{view:HomeView}) {
  const {part,t,to,links} = view
  const row = part('rd-news')
  if (!row || row.block.type !== 'contentList' || row.block.fields.source !== 'news') return null
  const limit = row.block.fields.limit
  const stories = row.binding.items?.flatMap(item=>{
    const link = to(item.title,item.href,{label:item.title,href:item.href ?? '',disabledReason:item.disabledReason})
    if (!visibleLink(link)) return []
    const date = item.date?.replaceAll('-','.')
    const heading = <>{(date || item.eyebrow) && <small>{date && <time>{date}</time>}
      {date && item.eyebrow && '　 /　 '}{item.eyebrow}</small>}<h3><Go link={link}/></h3><Icon name="ne"/></>
    return [{item,heading}]
  }).slice(0,typeof limit === 'number' ? limit : 4)
  if (!stories?.length) return null
  const [first,...rest] = stories
  return <section className="journal pad" {...row.props}>
    <div className="flex">
      <h2>{row.title}<i/></h2>
      <Action link={to(t('全部资讯','All news'),links.news,row.binding.action)}/>
    </div>
    <div className="reports">
      <article className="feature" id={anchorId(first.item.anchor)}>
        {first.item.image && <Photo image={first.item.image} slot={false}/>}
        <div>{first.heading}</div>
      </article>
      {!!rest.length && <div className="articles">{rest.map(({item,heading},i)=>
        <article key={item.anchor || item.href || i} id={anchorId(item.anchor)}>{heading}</article>)}</div>}
    </div>
  </section>
}

export function RuilaiHome(props:RuilaiHomeProps) {
  const view = homeView(props)
  return <div className={view.en ? 'rd-home s3' : 'rd-home'} data-ruilai-design={view.scene}>
    <HomeHero view={view}/>
    {!view.textOnly && <>
      <Solid view={view}/>
      <Applications view={view}/>
      <Factory view={view}/>
      <Milestone view={view}/>
      <Documents view={view}/>
      <News view={view}/>
    </>}
  </div>
}
