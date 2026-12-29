import React, { type CSSProperties } from 'react'
import type { Locale, PlacedImage, PortalLink } from '../../../lib/design/public-model'
import { scenePoster } from '../../../lib/design/scene-posters'
import { words } from '../../../lib/design/text'
import { linkAttributes, visibleLink } from '../links'
import { Eyebrow, Go, Heading, Icon, Photo, type Part, type Parts } from './HomeParts'
import type { GroupView } from './model'

// Keep the fixed R14 star field and equatorial projection deterministic on SSR.
function sky() {
  let seed = 1709
  const random = () => ((seed = seed * 16807 % 2147483647) - 1) / 2147483646
  return <svg className="sky" aria-hidden="true" viewBox="0 0 1440 810" fill="none">
    {Array.from({length:700}, (_,i) => <circle key={i} fill="#faecd1" cx={random() * 1440}
      cy={random() * 810} r={.25 + random() * .82} opacity={random() * .51}/>)}
  </svg>
}
const stars = sky()

function Globe({ lang }: { lang:Locale }) {
  const globe = scenePoster('globe','GD01',lang)
  const phone = scenePoster('globe','GD01',lang,'phone')
  const en = lang === 'en'
  return <div className="orbit">
    {globe && <picture>
      {phone && <source media="(max-width: 700px)" srcSet={phone.src} width={phone.width} height={phone.height}/>}
      <img className="shot" src={globe.src} width={globe.width} height={globe.height} alt={globe.alt} fetchPriority="high"/>
    </picture>}
    <div className="geo lin"><b>{en ? 'Linyi, China' : '山东 · 临邑'}</b></div>
    <div className="geo por"><b>{en ? 'Port Dickson, Malaysia' : '马来西亚 · 波德申'}</b></div>
  </div>
}

// GD01 only. Match the resolved R14 default separately on each device so a
// replacement or a withdrawn view never inherits a different photograph.
function cityImage(key:'left'|'right', image?:PlacedImage):PlacedImage|undefined {
  if (!image) return
  const base = key === 'left' ? '/qianyu/group-d/G-M10-r14' : '/qianyu/group-d/G-M28-r14'
  const original = base + '.jpg'
  const desk = base + '-desk.webp'
  const {tablet,phone} = image
  return {
    ...(image.src === original ? {...image,src:desk} : image),
    tablet:tablet?.src === original ? {...tablet,src:desk} : tablet,
    phone:phone?.src === original ? {...phone,src:base + '-phone.webp'} : phone,
  }
}

function Cities({ lead, view }: Cover) {
  const en = view.lang === 'en'
  const gd01 = view.scene === 'GD01' && lead.block.key === 'gd01-lead'
  return <div className="horizon">
    <div className="crescent fit">
      {(['left','right'] as const).map((key,i) => {
        const place = lead.binding.locations?.[key]
        const to = place?.action
        const city = en ? (i ? 'Malaysia' : 'China') : (i ? '波德申' : '临邑')
        const content = <>
          <Photo image={gd01 ? cityImage(key,place?.image) : place?.image} lead slot={`locations.${key}.media`}/>
          <div className="cap">
            <small>{city} <i aria-hidden="true"/>{i ? 'PORT DICKSON' : 'LINYI'}</small>
            <div className="row">{place?.title && <h3>{place.title}</h3>}{visibleLink(to) && <Icon/>}</div>
          </div>
        </>
        return visibleLink(to)
          ? <a key={key} className={'base region' + i} {...linkAttributes(to)}>{content}</a>
          : <div key={key} className={'base region' + i}>{content}</div>
      })}
      <div className="seam" aria-hidden="true"/>
    </div>
    <div className="dawn" aria-hidden="true"/>
  </div>
}

type Cover = { view:GroupView; lead:Part }

function Title({ view, lead, discover }: Cover & {discover?:PortalLink}) {
  const en = view.lang === 'en'
  const policy = (view.policy ?? view.enterprise?.policy)?.map(words).filter(Boolean)
  const copy = lead.title || view.page.title
  const items = policy?.length ? policy : copy.split(en ? /(?<=\.)\s+/ : /[、\s]+/).filter(Boolean)
  const lines = items.length > 2 ? [items.slice(0,2), items.slice(2)] : items.map(item => [item])
  return <div className="hero-title">
    {view.page.eyebrow && <Eyebrow>{view.page.eyebrow}</Eyebrow>}
    <h1>{lines.map((line,i) => <span key={i}>{line.map((item,j) => <React.Fragment key={j}>
      {!!j && (en ? ' ' : <i aria-hidden="true"/>)}{item}
    </React.Fragment>)}</span>)}</h1>
    {lead.body && <p>{lead.body}</p>}
    {visibleLink(discover) && <a className="discover row" {...linkAttributes(discover)}>
      <i className="circle"><Icon type="down"/></i>{discover.label}
    </a>}
  </div>
}

const labels = ['PORT DICKSON', 'LINYI', 'RESEARCH', 'MARINE']
const frameId = (i:number) => 'gd-view-' + i

// Same-document links keep the four approved stills available by keyboard
// without autoplay, a new public route, or a client-side CMS request.
function Stills({ view, lead, active, part }: Cover & {active:number; part:Parts}) {
  const frames = labels.flatMap((label,i) => {
    const slide = part(i === active ? 'gd' + (17 + i) + '-still' : 'gd-alt-' + i)
    return slide ? [{ label, slide, i, id:slide.props.id || frameId(i) }] : []
  })
  const back = '#' + (frames.find(frame => frame.i === active)?.id ?? frameId(active))
  return <div className="stills" {...lead.props} data-lead>
    {frames.map(({slide,i,id},position) => {
      const to = slide.binding.action
      const relative = (offset:number) => '#' + frames[(position + frames.length + offset) % frames.length].id
      return <section {...slide.props} id={id} key={slide.block.key} tabIndex={-1}
        className={'still fit s' + i} data-active={i === active || undefined}>
        <div className="plate bleed"><Photo image={slide.binding.image} lead={i === active}/></div>
        <Title lead={lead} view={view} discover={to}/>
        <div className="reel pad flex">
          <div>
            {slide.body && <small className="row"><Icon type="pin"/>{slide.body}</small>}
            <h3><Go to={to}>{slide.title}{visibleLink(to) && <> <Icon/></>}</Go></h3>
          </div>
          {frames.length > 1 && <div className="row">
            <a className="circle" href={relative(-1)} aria-label="上一幅"><Icon type="arrow" left/></a>
            <a href="#gd-reel" aria-label="实景选片"><b>0{i+1}</b></a>
            <i className="seq" style={{ '--pos':i * 25 + '%' } as CSSProperties} aria-hidden="true"/>04
            <a className="circle" href={relative(1)} aria-label="下一幅"><Icon type="arrow"/></a>
          </div>}
        </div>
      </section>
    })}
    {frames.length > 1 && <section className="film pad" id="gd-reel" tabIndex={-1}>
      <Heading name="FIELD NOTES   /   01 — 04" title="实景选片"/>
      <a className="circle dismiss" href={back} aria-label="关闭实景选片"><Icon type="close"/></a>
      <div className="gallery">
        {frames.map(({slide,i,label,id}) => <a href={'#' + id} key={slide.block.key} className={'plate fit s' + i}>
          <Photo image={slide.binding.image} slot={null}/>
          <div className="gallery-title">
            <small>0{i+1}　 /　{label}</small>
            <h3>{slide.title} <Icon/></h3>{slide.body && <p>{slide.body}</p>}
          </div>
        </a>)}
      </div>
      <a className="link" href={back}>返回首页<Icon type="arrow"/></a>
    </section>}
  </div>
}

export function HomeHero({ view, part }: { view:GroupView; part:Parts }) {
  const block = view.blocks.find(row => row.type === 'intro' && row.variant === 'locations')
  const lead = block && part(block.key)
  if (!lead) return null
  const selected = ['GD18','GD19','GD20'].indexOf(view.scene)
  if (selected >= 0 && view.lang === 'zh' && part(view.scene.toLowerCase() + '-still')?.binding.image) {
    return <Stills view={view} lead={lead} active={selected+1} part={part}/>
  }
  const en = view.lang === 'en'
  const discover = part('gd-world') && { href:'#gd-world', label:en ? 'Explore our industries' : '探索产业布局' }
  return <section className="hero fit" {...lead.props} data-lead>
    {stars}<Globe lang={view.lang}/>
    <Title view={view} lead={lead} discover={discover}/>
    <Cities lead={lead} view={view}/>
  </section>
}
