import React from 'react'
import { ruilaiStories } from '../../../lib/site/ruilai-news'
import type { RuilaiProcurementData, RuilaiRecord } from '../../../lib/site/ruilai-procurement'
import { disclosureCopy, ruilaiDisclosureDraft } from '../../../lib/site/ruilai-procurement-disclosure'
import { ordinal } from './CatalogueParts'
import { Caption } from './Corporate'
import { appendParams, Label, type CorporateView } from './CorporateParts'
import { DisclosureDates } from './Disclosure'
import { Action, Go, Photo, type HomePart } from './HomeParts'
import { Icon } from './Icon'
import { ResponsibilityNote, ServiceReturn } from './ServiceReturn'

type Props = {data:CorporateView;procurement?:RuilaiProcurementData}

// Only the Chinese R14 studio view shows the reference items without a
// publication. It has no working links, originals or external destinations.
function previewRecords():RuilaiRecord[] {
  const records:RuilaiRecord[] = ruilaiStories.filter(s=>s.scene==='RD91' || s.scene==='RD92').map(s=>({
    title:s.title,label:s.label[0],date:'2026.06.23',href:'',
  }))
  const {title,content} = ruilaiDisclosureDraft
  return [...records,{title,href:'',project:true,date:'2025.10.21',label:'环境公示',
    steps:disclosureCopy(content).steps}]
}

function Hero({data}:{data:CorporateView}) {
  const {part,t,to} = data
  const lead = part('rd17-lead'),topics = part('rd17-topics')
  if (!lead) return null
  const label = t('查看责任专题','Explore responsibility topics')
  return <section className="pad fit cp-cover cp-safe" {...lead.props}>
    <Photo image={lead.binding.image} lead art="R-M09"/><div className="cp-dim bleed"/>
    <div className="flex cp-top">
      <Label a={lead.title} b={t('安全环保','Safety and environment')}/>
      <span className="cp-loc row"><Icon name="pin"/>{t('山东 · 德州 · 临邑','Linyi · Dezhou · Shandong')}</span>
    </div>
    <article><h1>{lead.title}<i className="cp-stop"/></h1>{lead.body && <p>{lead.body}</p>}
      {topics && <Go link={to(label,'#rd-responsibility')} className="cta red">{label}<Icon name="down"/></Go>}
    </article>
    <div className="flex cp-bottom">
      {topics && <Go link={to(t('向下浏览','Scroll down'),'#rd-responsibility')} className="cp-desc">
        <Icon name="down"/>　{t('向下浏览','Scroll down')}</Go>}
      <span><Caption row={lead}/></span>
    </div>
  </section>
}

function Chapter({data,row,project}:{data:CorporateView;row:HomePart;project?:RuilaiRecord}) {
  const {links,t,to} = data
  const key = row.block.key
  if (key==='rd75-lead') {
    if (!project) return <Action link={to(t('公示披露','Disclosures'),links.disclosure)} arrow/>
    const filing = project.steps?.at(-1)?.stage==='报批前公示'
    const href = appendParams(project.href,{from:'RD75'})
    return <>
      {row.body && <p>{row.body}</p>}
      {project.steps && <DisclosureDates steps={project.steps}/>}
      <Action link={to(filing?t('阅读报批前公示','Read the pre-submission notice'):project.title,href)} arrow/>
    </>
  }
  if (key==='rd17-safety') return <>
    {row.body && <p>{row.body}</p>}
    {row.binding.image && <div className="cp-frame"><Photo image={row.binding.image}/>
      <div className="cp-note"><Caption row={row}/></div></div>}
    <Action link={to(t('阅读演练报道','Read the drill report'),links.drill)} arrow/>
  </>
  return null
}

function Topic({data,row,group,index,open,project}:{
  data:CorporateView;row:HomePart;group:string;index:number;open:boolean;project?:RuilaiRecord
}) {
  const {t,links} = data
  const heading = <><small>{ordinal(index)}</small><h3>{row.title}</h3>
    <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"
      strokeWidth="1.6" strokeLinecap="round"><path d="M3 12h18"/><path d="M12 3v18"/></svg>
  </>
  const quality = row.block.key==='rd17-quality'
  if (quality || row.block.key==='rd17-society') {
    const label = quality ? t('管理体系与产品质量资料','Management systems and product quality documents') :
      t('公开报道与活动记录','Public reports and activities')
    const text = row.body && row.body!==label ? row.body : quality && (links.quality || links.research)
      ? t('可从技术与质量查阅检测方法和批次依据。','See Technology and quality for test methods and batch documentation.')
      : t('暂无更多公开资料。','No further public information is available.')
    return <ResponsibilityNote name={group} attributes={row.props} title={row.title} text={text} back={t('返回','Back')}>
      {heading}
    </ResponsibilityNote>
  }
  return <details name={group} open={open} {...row.props}>
    <summary className="row">{heading}</summary>
    <div className="cp-excerpt" id={'chapter-'+row.block.key} data-rd-return>
      <Chapter row={row} data={data} project={project}/>
    </div>
  </details>
}

export function Responsibility({data,procurement}:Props) {
  const {part,view,blocks,preview,t,to,en} = data
  const group = React.useId()
  const topics = part('rd17-topics'),archive = part('rd17-records')
  const rows = blocks.flatMap(block=>{
    if (!['rd17-safety','rd75-lead','rd17-quality','rd17-society'].includes(block.key)) return []
    const row = part(block.key)
    if (!row) return []
    return [row]
  })
  const records = preview && !en ? previewRecords() : procurement?.records ?? []
  const projects = records.filter(item=>item.project)
  const project = projects.length===1?projects[0]:undefined
  const current = rows.find(row=>row.block.key===(view==='RD75'?'rd75-lead':'rd17-safety')) ?? rows[0]
  return <ServiceReturn className="rd-corp corp rd-responsibility" data-rd-view={view==='RD75'?'RD75':'RD17'} lang={en?'en':'zh-CN'}>
    <Hero data={data}/>
    {topics && rows.length>0 && <section className="cp-res pad section" id="rd-responsibility" tabIndex={-1}>
      <aside {...topics.props}><Label a={t('信息公开','Disclosure')} b={topics.title}/>
        <h2>{topics.title}<i className="cp-stop"/></h2></aside>
      <div>{rows.map((row,i)=><Topic key={row.block.key} data={data} row={row} group={group}
        index={i} open={row===current} project={project}/>)}</div>
    </section>}
    {archive && records.length>0 && <section className="pad section cp-chapters cp-gray" {...archive.props}>
      <h2>{archive.title}<i className="cp-stop"/></h2>
      <div className="cp-archive">{records.map((record,i)=><div className="cp-newsrow" key={i}
        id={record.href ? 'record-'+record.href.split('?')[0].split('/').pop() : undefined} data-rd-return>
        <small>{record.date}</small><span>{record.label}</span>
        <h3><Go className="rd-full" link={to(record.title,record.href)}/></h3><Icon name="ne"/>
      </div>)}</div>
    </section>}
  </ServiceReturn>
}
