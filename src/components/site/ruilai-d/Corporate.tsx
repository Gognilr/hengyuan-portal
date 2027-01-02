import React from 'react'
import { visibleLink } from '../links'
import { ordinal } from './CatalogueParts'
import { Break, cells, corporateView, Label, lines, Paths, type ViewProps } from './CorporateParts'
import { Action, Culture, Go, Photo, type HomePart } from './HomeParts'
import { Icon, Threads } from './Icon'
import type { RuilaiHomeProps } from './model'
import { Research } from './Research'
import { Tour, TourCards } from './Tour'

export function Caption({row}:{row:HomePart}) {
  const image = row.binding.image
  if (!image) return null
  if (!('tablet' in image)) return <>{image.alt}</>
  return <><span className="cp-desk-caption">{image.alt}</span>
    <span className="cp-tablet-caption">{image.tablet?.alt}</span>
    <span className="cp-phone-caption">{image.phone?.alt}</span></>
}

function Picture({row}:{row:HomePart}) {
  if (!row.binding.image) return null
  return <div className="cp-frame"><Photo image={row.binding.image} art={row.block.key==='rd04-factory'?'R-M17':undefined}/>
    <div className="cp-note"><Caption row={row}/></div>
  </div>
}

function Hero({data,base=false}:{base?:boolean}&ViewProps) {
  const {part,t,to,links,pageHref} = data
  const lead = part(base?'rd31-lead':'rd04-lead')
  if (!lead) return null
  const label = base ? t('进入图文导览','Enter the tour') : t('历程与文化','History and culture')
  const target = base ? links.tour : pageHref('RD30')
  return <section className={'pad fit cp-cover '+(base?'cp-base':'cp-company')} {...lead.props}>
    <Photo image={lead.binding.image} art={base?'R-M08':'R-M12'} lead/>
    <div className="cp-dim bleed"/>
    <div className="flex cp-top">
      <Label a={data.page.eyebrow || data.page.title} b={base?lead.title:t('企业简介','Company profile')}/>
      {(part('rd31-lead')?.body || data.site.contact?.address) && <span className="cp-loc row"><Icon name="pin"/>
        {part('rd31-lead')?.body || data.site.contact?.address}</span>}
    </div>
    <article><h1>{lead.title}<i className="cp-stop"/></h1>
      {lead.body && <p>{lead.body}</p>}<Action link={to(label,target)} button arrow={base}/>
    </article>
    <div className="flex cp-bottom">
      <Go link={to(t('向下浏览','Scroll down'),'#rd-company-details')} className="cp-desc"><Icon name="down"/>　{t('向下浏览','Scroll down')}</Go>
      <span><Caption row={lead}/></span>
    </div>
  </section>
}

function Scale({data}:ViewProps) {
  return <div className="cp-stats">{['rd04-maleic','rd04-butane'].map(key=>{
    const row = data.part(key)
    if (!row) return null
    const [amount,unit] = cells(row.body)
    return amount && unit && <div key={key} {...row.props}><strong>{amount}</strong> {unit}<small>{row.title}</small></div>
  })}</div>
}

function About({data}:ViewProps) {
  const {part,links,t,to,pageHref} = data
  const profile = part('rd04-profile'),factory = part('rd04-factory'),culture = part('rd30-lead')
  const drill = part('rd04-drill'),more = part('rd04-more')
  const entries = [
    [t('生产基地','Production site'),t('在线图文导览','Virtual tour'),pageHref('RD31')],
    [t('社会责任','Social responsibility'),t('安全、环保与质量','Safety, environment and quality'),links.responsibility],
    [t('人才发展','Careers'),t('校园与社会招聘','Campus and experienced hires'),links.careers],
  ].flatMap(([label,body,href])=>{
    const link = label && to(label,href)
    return link && visibleLink(link) ? [{link,body}] : []
  })
  return <>
    <Hero data={data}/>
    <div id="rd-company-details" tabIndex={-1}/>
    {(profile || factory) && <section className="pad section cp-about">
      {profile && <div className="cp-split" {...profile.props}>
        <div><Label a={t('公司概况','Overview')} b={part('rd31-lead')?.body}/>
          <h2><Break text={profile.title.replace(/。$/u,'')}/>{profile.title.endsWith('。') && <span>。</span>}</h2></div>
        <div>{lines(profile.body).map((line,i)=><p key={i}>{line}</p>)}
          <Action link={to(t('查看化工产品','View chemical products'),links.products)} arrow/></div>
      </div>}
      {factory && <div className="cp-factory" {...factory.props}>
        <Picture row={factory}/>
        <article><Label a={factory.title} b={t('装置设计规模','Design capacity')}/><Scale data={data}/>
          {factory.body && <p>{factory.body}</p>}<Action link={to(t('走进生产基地','Explore the site'),pageHref('RD31'))}/>
        </article>
      </div>}
    </section>}
    {culture && <section className="cp-seal fit pad" {...culture.props}>
      <Paths/><div><Label a={t('企业文化','Culture')} b={data.site.shortName || data.site.name}/>
        <h2><Culture title={culture.title}/></h2></div>
      <div><Action link={to(t('查看历程与文化','Our history and culture'),pageHref('RD30'))}/></div>
    </section>}
    {drill && <section className="cp-pair pad section cp-reverse cp-story" {...drill.props}>
      <article><div className="cp-body"><Label a={t('瑞来纪实','Ruilai stories')} b={t('安全生产','Workplace safety')}/>
        <h2><Break text={drill.title} width={4}/></h2>
        {drill.body && <p>{drill.body}</p>}<Action link={to(t('阅读现场报道','Read the report'),links.drill)} arrow/>
      </div></article>
      <article><Picture row={drill}/></article>
    </section>}
    {more && !!entries.length && <section className="pad section cp-gray cp-ways" {...more.props}>
      <div className="flex"><h2>{more.title}<i className="cp-stop"/></h2><Action link={to(t('全部资讯','All news'),links.news)}/></div>
      <section className="cp-index">{entries.map(({link,body},i)=><div key={i}>
        <small>{ordinal(i)}</small><h3><Go className="rd-full" link={link}/></h3><span>{body}</span><Icon name="ne"/>
      </div>)}</section>
    </section>}
  </>
}

function History({data}:ViewProps) {
  const {part,t,links,to} = data
  const lead = part('rd30-lead'),history = part('rd30-history'),end = part('rd30-end')
  const years = data.blocks.flatMap(({key})=>{
    const row = part(key)
    return row && /^rd30-year-\d{4}$/.test(key) ? [{year:key.slice(-4),row}] : []
  })
  if (data.preview && data.view==='RD80' && lead) return <section className="p-secure fit pad" {...lead.props}>
    <Threads/><div><Label a={t('企业文化','Culture')} b={part('rd80-lead')?.title}/>
      <h1><Culture title={lead.title}/></h1><p>{t('内部评审　/　其余企业文案暂不展示','Internal review / Other company text is hidden')}</p>
    </div>
  </section>
  return <>
    {lead && <section className="pad section cp-culture fit" {...lead.props}>
      <Photo image={lead.binding.image} lead/><div className="bleed cp-dim"/>
      <article><Label a={t('走进瑞来','About us')} b={t('历程与文化','History and culture')}/>
        <h1><Culture title={lead.title}/></h1><div className="row">{lead.body}<i/>{t('企业文化','Company culture')}</div>
      </article>
    </section>}
    {history && years.length>0 && <section className="pad section cp-history" {...history.props}>
      <div className="flex"><h2>{history.title}<i className="cp-stop"/></h2>
        {years.length>1 && <span>{years[0].year}　—　{years[years.length-1].year}</span>}</div>
      {years.map(({year,row},i)=><article className="cp-line-year" key={year} {...row.props}>
        <strong>{year}</strong><div><h3>{row.title}</h3>{row.body && <p>{row.body}</p>}<Picture row={row}/>
          {i===years.length-1 && <Action link={to(t('查阅瑞来动态','Ruilai news'),links.news)} arrow/>}
        </div>
      </article>)}
    </section>}
    {end && <section className="pad fit cp-time-end" {...end.props}>
      <Photo image={end.binding.image}/><div className="cp-dim bleed"/>
      <article><Label a={t('走进瑞来','About us')} b={t('生产基地','Production site')}/>
        <h2><Break text={end.title}/></h2>
        <Action link={to(t('进入图文导览','Enter the tour'),links.tour)} button arrow/>
      </article>
    </section>}
  </>
}

function Plant({data}:ViewProps) {
  const {part,links,t,to} = data
  const units = part('rd31-units'),visit = part('rd31-visit')
  return <>
    <Hero data={data} base/>
    <div id="rd-company-details" tabIndex={-1}/>
    {units && <section className="cp-pair pad section cp-story cp-build" {...units.props}>
      <article><Picture row={units}/></article>
      <article><Label a={t('一期工程','Phase one')} b={t('设计规模','Design capacity')}/>
        <h2><Break text={units.title}/></h2>{units.body && <p>{units.body}</p>}<Scale data={data}/>
        <Action link={to(t('查看顺酐档案','Maleic anhydride profile'),links.maleic)}/>
      </article>
    </section>}
    <TourCards data={data}/>
    {visit && <section className="pad section cp-visit" {...visit.props}>
      <Label a={t('到访前','Before visiting')} b={t('访客须知','Visitor information')}/>
      <h2>{visit.title}</h2><div className="flex">{visit.body && <p>{visit.body}</p>}
        <Action link={to(t('联系瑞来','Contact Ruilai'),links.contact,visit.binding.action)} arrow/>
      </div>
    </section>}
  </>
}

export function RuilaiCorporate(props:RuilaiHomeProps) {
  const data = corporateView(props)
  const {scene,view} = data
  return <div className="rd-corp corp" data-rd-view={String(view ?? scene)} lang={data.en?'en':'zh-CN'}>
    {scene==='RD04' && (view==='RD30' || view==='RD80' ? <History data={data}/> :
      view==='RD31' ? <Plant data={data}/> : <About data={data}/>)}
    {scene==='RD19' && <Tour data={data}/>}
    {scene==='RD16' && <Research data={data}/>}
  </div>
}
