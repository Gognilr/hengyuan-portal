import React from 'react'
import { carbonProcessScenes } from '../../../lib/design/carbon-corporate'
import { linkAttributes, visibleLink } from '../links'
import { Action, Icon, Photo, type HomePart } from './HomeParts'
import {
  Back, Caption, Columns, fields, Hero, lines, More, numberOf, Picture, reading, Route, Title,
  type CorporateView, type ViewProps,
} from './CorporateParts'

// The lead block owns a stage's order, photograph and link. The same filtered
// sequence drives the overview, detail ribbon and previous/next navigation.
function stages(view:CorporateView) {
  return view.rows.flatMap(row => {
    const stage = carbonProcessScenes.find(item => row.block.key === item.scene.toLowerCase()+'-lead')
    if (!stage) return []
    return [{...stage,row,link:view.to(row.title,view.pageHref('plant',stage.scene))}]
  })
}

type Stages = ReturnType<typeof stages>

function Process({entries,active}:{entries:Stages;active?:string}) {
  if (!entries.length) return null
  return <div className="c-nav"><div>{entries.map(({row,link,scene},i) => {
    const current = scene === active
    return <article key={scene} className={current ? 'active' : undefined}
      aria-current={current ? 'step' : undefined} {...(!active ? row.props : undefined)}>
      <figure><Photo image={row.binding.image} slot={!active}/></figure>
      <small>{numberOf(i+1)}</small>
      <b>{!current && visibleLink(link)
        ? <a className="c-cover-link" {...linkAttributes(link)}>{row.title}</a> : row.title}</b>
      {!current && visibleLink(link) && <Icon/>}
    </article>
  })}</div></div>
}

function StagePhoto({row,view}:{row:HomePart;view:CorporateView}) {
  if (!row.binding.image) return null
  const id = 'cd-enlarge-'+row.block.key
  const label = view.t('放大查看','Enlarge')+' '+row.title
  return <>
    <figure className="c-print">
      <Photo image={row.binding.image} lead/>
      <figcaption>
        <span><Caption row={row}/></span>
        <button type="button" popoverTarget={id} aria-label={label} disabled={view.preview}>
          <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 9V2H9M16 2H22V8M22 16V22H16M8 22H2V16"/>
          </svg>
        </button>
      </figcaption>
    </figure>
    {!view.preview && <div className="c-enlarged" id={id} popover="auto" aria-label={label}>
      <Photo image={row.binding.image} slot={false}/>
      <button type="button" popoverTarget={id} popoverTargetAction="hide" aria-label={view.t('关闭','Close')}>
        <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M4 4l16 16M4 20L20 4"/>
        </svg>
      </button>
    </div>}
  </>
}

function Stage({view,entries,index}:{view:CorporateView;entries:Stages;index:number}) {
  const {part,links,t,to,pageHref} = view
  const {row,scene,route} = entries[index]
  const question = part(scene.toLowerCase()+'-question')
  const [description,scale] = lines(row.body)
  const [unit,capacity] = fields(scale ?? '')
  const overview = to(t('生产基地','Production site'),pageHref('plant'))
  const prev = index ? entries[index-1].link : overview
  const end = index === entries.length-1
  const next = end ? to(t('熟焦目录','Calcined coke'),links.categories?.find(c => c.slug === 'zzj2')?.href)
    : entries[index+1].link
  const follow = scene === 'CD80' ? to(t('核对用途指标','Check specifications'),links.compare)
    : scene === 'CD79' ? to(t('显微结构专题','Microstructure'),links.microstructure)
      : to(t('走进研究院','Visit the institute'),pageHref('research'),question?.binding.action)
  return <>
    <section className="white c-folio pad" {...row.props}>
      <div className="flex c-trail">
        {visibleLink(overview) && <a className="row" {...linkAttributes(overview)}><Back/>{overview.label}</a>}
        <div className="c-seq"><span>{numberOf(index+1)}</span> / {numberOf(entries.length)}</div>
      </div>
      <div className="c-split">
        <article className="c-text">
          <Route>{route}</Route><h1>{row.title}</h1>{description && <p>{description}</p>}
          {unit && capacity && <div className="c-rate"><small>{unit}</small><b>{capacity}</b></div>}
        </article>
        <StagePhoto row={row} view={view}/>
      </div>
    </section>
    <section className="pad c-ribbon"><Process entries={entries} active={scene}/></section>
    {question && <Columns route="A Closer Look" row={question}>
      {question.body && <p>{question.body}</p>}<Action link={follow} icon="arrow"/>
    </Columns>}
    <section className="pad c-turn flex">
      {visibleLink(prev) && <div>
        <small>{index ? t('上一道工序','Previous stage') : t('返回总览','Overview')}</small>
        <b><a className="row" {...linkAttributes(prev)}><Back/>{prev.label}</a></b>
      </div>}
      {visibleLink(next) && <div>
        <small>{end ? t('继续浏览','Continue') : t('下一道工序','Next stage')}</small>
        <b><a className="row" {...linkAttributes(next)}>{next.label}<Icon type="arrow"/></a></b>
      </div>}
    </section>
  </>
}

export function CorporatePlant({view}:ViewProps) {
  const {part,to,t,links} = view
  const entries = stages(view)
  const index = entries.findIndex(stage => stage.scene === view.scene)
  if (index >= 0) return <Stage view={view} entries={entries} index={index}/>
  const process = part('cd20-process')
  const equipment = part('cd20-equipment')
  const extraction = entries.find(entry => entry.scene === 'CD21')
  const more = part('cd20-more')
  const items = reading(view,{
    'cd20-company':links.about,'cd20-research':links.research ?? links.institute,'cd20-duty':links.responsibility,
  })
  return <>
    <Hero view={view} stageCount={entries.length}/>
    {process && <section className="pad c-sec" {...process.props} id={process.props.id ?? 'cd20-process'}>
      <div className="c-intro">
        <article className="c-text"><Route>Inside the Plant</Route><h2>{process.title}</h2></article>
        {process.body && <p>{process.body}</p>}
      </div>
      <Process entries={entries}/>
    </section>}
    {equipment && <section className="c-focus white pad c-sec" {...equipment.props}>
      <Picture row={equipment}/>
      <article className="c-text">
        <Route>Plant &amp; Equipment</Route>
        <h2><Title text={equipment.title} split="从油浆中"/></h2>
        {equipment.body && <p>{equipment.body}</p>}
        {extraction && <Action icon="arrow" link={to(t('走进油浆萃取装置','Explore the extraction unit'),
          extraction.link?.href,extraction.link)}/>}
      </article>
    </section>}
    {more && <More row={more} route="Site Information" items={items}
      location={lines(part('cd20-lead')?.body ?? '')[2]}/>}
  </>
}
