import React from 'react'
import { ruilaiContactTemplates } from '../../../lib/design/ruilai-contact'
import { ruilaiHomeTemplates } from '../../../lib/design/ruilai-home'
import { displayOf } from '../../../lib/design/showcase'
import { isPublicPath } from '../links'
import { ordinal, Tag } from './CatalogueParts'
import { corporateView, type CorporateView, type ViewProps } from './CorporateParts'
import { Action, Photo, type HomePart } from './HomeParts'
import { Icon, Threads } from './Icon'
import { Inquiry, type InquiryChoice } from './Inquiry'
import type { RuilaiHomeProps } from './model'
import { ServiceReturn } from './ServiceReturn'

function Lead({row,a,b}:{row:HomePart;a:string;b:string}) {
  return <section className="pad ui-lead fit" {...row.props}>
    <Threads/><article><Tag a={a} b={b}/><h1 className="hd">{row.title}<i/></h1>
      {row.body && <p>{row.body}</p>}</article>
  </section>
}

function Privacy({data}:ViewProps) {
  const {part,t,blocks} = data
  const lead = part('rd95-lead'),intro = part('rd95-intro')
  return <>
    {lead && <Lead row={lead} a={data.site.shortName || data.site.name} b={t('网站帮助','Website help')}/>}
    <section className="pad section sv-law">
      {intro && <div {...intro.props}>
        <Tag a={t('阅读提示','Reading guide')} b={intro.body}/><h2>{intro.title}</h2>
      </div>}
      <aside>{blocks.map(({key})=>{
        if (!key.startsWith('rd95-') || key==='rd95-lead' || key==='rd95-intro') return null
        const row = part(key)
        return row && <article key={key} {...row.props}>
          <h3>{row.title}</h3>{row.body && <p>{row.body}</p>}
        </article>
      })}</aside>
    </section>
  </>
}

function Directions({data}:ViewProps) {
  const {links,t,part,to,blocks} = data
  const heading = part('rd18-channel')
  if (!heading) return null
  const destinations = new Map([
    ['rd18-product',to(t('准备咨询清单','Prepare a checklist'),links.inquiry)],
    ['rd18-raw',to(t('原料供应入口','Supply feedstock'),links.raw)],
    ['rd18-supplies',to(t('物资供应入口','Supply materials'),links.supplies)],
    ['rd18-careers',to(t('查看岗位','View positions'),links.careers)],
  ])
  const rows = blocks.flatMap(({key})=>{
    const row = part(key)
    if (!data.preview && ((key==='rd18-raw' || key==='rd18-supplies') && !data.site.enabledModules?.procurement ||
        key==='rd18-careers' && !data.site.enabledModules?.careers)) return []
    return row && destinations.has(key) ? [{row,link:destinations.get(key)}] : []
  })
  if (!rows.length) return null
  return <section className="pad section sv-channel">
    <div className="flex" {...heading.props}>
      <h2 className="hd">{heading.title}<i/></h2><span>01　 /　 {ordinal(rows.length-1)}</span>
    </div>
    <ServiceReturn className="sv-chgrid">
      {rows.map(({row,link},index)=><article key={row.block.key} {...row.props}
        id={row.props.id ?? (row.block.key==='rd18-product' ? row.block.key : undefined)}
        data-rd-return={row.block.key==='rd18-product' || undefined}>
        <small>{ordinal(index)}</small><h3>{row.title}</h3>
        {row.body && <p>{row.body}</p>}<Action link={link}/>
      </article>)}
    </ServiceReturn>
  </section>
}

function ContactPage({data,contactPublished}:ViewProps & {contactPublished?:boolean}) {
  const {part,links,site,t,to} = data
  const lead = part('rd18-lead'),where = part('rd18-where'),pending = part('rd18-pending')
  const contacts = contactPublished || site.contact?.phone || site.contact?.email
  const template = ruilaiContactTemplates.find(row=>row.lang===data.lang && row.scene==='RD18')
  const address = site.contact?.address?.trim()
  const region = data.lang==='zh' && address?.match(/^(.+?)省(.+?)市(.+?)[县区市]/u)
  const location = region ? region.slice(1).join(' · ') : address ||
    ruilaiHomeTemplates.find(row=>row.lang===data.lang)?.sections.find(row=>row.key==='rd-works')?.body
  const heading = displayOf(lead?.block.fields.showcase)?.eyebrow || template?.title || data.page.title
  return <>
    {lead && <section className="sv-contact fit pad" {...lead.props}>
      <Photo image={lead.binding.image} art="R-M12" lead/>
      <article><Tag a={heading} b={location || data.page.eyebrow}/>
        <h1>{lead.title}<i/></h1>{lead.body && <p>{lead.body}</p>}
      </article>
      <aside className="flex">
        {lead.binding.image?.alt && <span><Icon name="pin"/>{lead.binding.image.alt}</span>}
        <span>{region ? region.slice(1,3).join('　/　') : site.shortName || site.name}</span>
      </aside>
    </section>}
    <Directions data={data}/>
    {where && <section className="sv-where pad section" {...where.props}>
      {where.binding.image && <figure><Photo image={where.binding.image} art="R-M11"/></figure>}
      <article><Tag a={t('拜访与联络','Visits and contact')} b={region ? region[3] : site.shortName || site.name}/>
        <h2 className="hd">{where.title}<i/></h2>
        {where.body && <p>{where.body}</p>}
        {!contacts && pending && <div className="ui-notice" {...pending.props}>{pending.title}</div>}
        <Action link={to(t('线上基地导览','Virtual tour'),links.tour,where.binding.action)} arrow/>
      </article>
    </section>}
  </>
}

// Reduce the public catalogue to the choices needed in this browser.
// The solid artwork belongs to the published form, never to its parent.
function Checklist({data,lead}:{data:CorporateView;lead:HomePart}) {
  const {lang,links,t,preview,research,sp} = data
  const before = data.part('rd39-before')
  const products = (research?.products ?? []).filter(item=>isPublicPath(item.href))
  const requested = sp.product!==undefined || sp.form!==undefined
  const solid = products.findIndex(item=>item.href===links.solid)
  const initial = requested ? products.findIndex(item=>item.slug===sp.product && item.form===sp.form) :
    solid>=0 ? solid : products.length ? 0 : -1
  const choices:InquiryChoice[] = products.map(({href,title,parent,form},i)=>({
    href,title,solid:i===solid,label:form ? parent+'　/　'+title : title,
  }))
  const type = sp.type==='tds' || sp.type==='msds' || sp.type==='batch' ? sp.type : ''
  const direction = sp.dept==='price' || sp.dept==='product' ? sp.dept :
    sp.dept==='tech' || type ? 'tech' : 'product'
  const stale = requested && initial<0
  return <>
    <Lead row={lead} a={data.page.title} b={data.part('rd18-product')?.title || t('产品咨询','Product enquiries')}/>
    <Inquiry key={JSON.stringify([lang,links.home,choices,initial,stale,type,direction,preview])}
      lang={lang} choices={choices} initial={initial} type={type} direction={direction} stale={stale} preview={preview}
      before={before && {title:before.title,body:before.body,props:before.props}}
      artwork={before?.binding.image && <figure>
        <Photo image={before.binding.image} art="R-M24"/>
        <small>{t('形态意象','Illustrative form')}</small>
      </figure>}/>
  </>
}

export function RuilaiContact(props:RuilaiHomeProps) {
  const data = corporateView(props)
  const inquiry = data.view==='RD39' && (data.preview || data.links.inquiry) && data.part('rd39-lead')
  const privacy = data.scene==='RD95'
  return <div className="rd-corp rd-contact" data-rd-view={privacy?'RD95':inquiry?'RD39':'RD18'}
    lang={data.en?'en':'zh-CN'}>
    {privacy ? <Privacy data={data}/> : inquiry ? <Checklist data={data} lead={inquiry}/> :
      <ContactPage data={data} contactPublished={props.contactPublished}/>}
  </div>
}
