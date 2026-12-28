import React from 'react'
import type { CarbonServiceData } from '../../../lib/site/carbon-services'
import { serviceKeys } from '../../../lib/site/service-channels'
import { CopyAddress } from '../group-d/ServicesCopy'
import { visibleLink } from '../links'
import { Action, homeView, type HomePart } from './HomeParts'
import type { CarbonHomeProps } from './model'
import { ServiceChecklist } from './ServiceChecklist'
import { branchHref, Channel, Hero, number, Phone, Reveal, Rows, Split, type View } from './ServiceParts'
import { Procurement } from './ServiceProcurement'

export type { CarbonServiceData }

function Directory({view,sales=false}:{view:View;sales?:boolean}) {
  const {services,site,en} = view
  const cards = (services?.cards ?? []).filter(card =>
    (site.enabledModules?.procurement === true || !['raw','supplies','cooperation','tender'].includes(card.key)) &&
    (!sales || ['product','sales','tech','raw'].includes(card.key)))
  if (!cards.length) return null
  return <div className="xt-contactlist">{cards.map(card => {
    const department = en && services?.selected==='sales' && !services.tab
    const anchor = serviceKeys.some(key => key === card.key) && (card.key !== 'sales' || department) ? card.key : 'department-'+card.key
    return <article key={card.key} id={sales ? undefined : anchor} tabIndex={-1}
      aria-current={services?.selected === card.key ? 'location' : undefined}>
      <div><h3>{card.department}</h3><p>{card.purpose}</p></div>
      <div className="cd-contact-data">
        {en && !card.phone && !card.email && !card.external && <span className="xt-call">Unavailable</span>}
        {en && card.external ? <>
          <Channel card={{...card,external:''}}/>
          <a href={card.external} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
            Open external site · {new URL(card.external).hostname}
          </a>
        </> : <Channel card={card}/>}
      </div>
    </article>
  })}</div>
}

function Office({view}:{view:View}) {
  const {site,page,part,to,links,preview,en,t,services} = view
  const lead = part('cd71-lead'), office = part('cd71-office'), directory = part('cd71-directory')
  const plant = part('cd71-plant')
  const info = site.contact
  const email = info?.email && /^[^\s@<>?#%]+@[^\s@<>?#%]+\.[^\s@<>?#%]+$/u.test(info.email) ? info.email : undefined
  const sales = part('cd17-lead') && part('cd17-list') && (!en || preview || services?.enquiryList)
    ? to(t('整理咨询清单','Enquiry list'),links.sales) : undefined
  const procurement = site.enabledModules?.procurement || preview ? to(t('采购与合作','Procurement'),links.procurement) : undefined
  return <div className="cd-service-root" data-carbon-design="CD71">
    <Hero part={lead} name={page.eyebrow || 'Contact Hengyuan'} body={en ? site.name : lead?.body || site.name} kind="xt-gate" lead/>
    {office && (info?.phone || info?.address || info?.hours || email) && <section className="pad xt-sec xt-address" {...office.props}>
      <article className="xt-title"><div className="route">Head Office</div><h2>{office.title}</h2></article>
      {(info?.phone || email || info?.hours) && <div>
        {info?.phone && <><h3>{t('公司电话','Switchboard')}</h3><Phone value={info.phone} preview={preview}/></>}
        {email && <p><a href={preview ? undefined : 'mailto:'+email}>{email}</a></p>}
        {info?.hours && <p>{info.hours}</p>}
      </div>}
      {info?.address && <div><h3>{t('联系地址','Address')}</h3><p>{info.address}</p>
        {!preview && <CopyAddress key={info.address} address={info.address} en={en}/>}
      </div>}
    </section>}
    {directory && <Split name="Business Directory" part={directory} tint>
      <Directory view={view}/>
      {(visibleLink(sales) || visibleLink(procurement)) && <div className="xt-act">
        <Action link={sales} button/><Action link={procurement}/>
      </div>}
    </Split>}
    <Reveal part={plant} name="Production Site" link={to(t('浏览生产基地','Explore the site'),links.plant,plant?.binding.action)}/>
  </div>
}

// Pass only local copy and editor selection attributes across the client
// boundary. Image, target and layout bindings belong to the SSR host.
function copy(part?:HomePart) {
  return part && {props:part.props,title:part.title,body:part.body}
}

function Sales({view}:{view:View}) {
  const {part,links,to,preview,scene,services} = view
  const lead = part('cd17-lead'), list = part('cd17-list'), summary = part('cd18-summary')
  if (!lead || !list) return <div id="sales"><span id="checklist"/></div>
  const lines = (['raw','supplies','downloads'] as const).flatMap(key => {
    const line = part('cd17-'+key)
    if (!line || !preview && key !== 'downloads' && !view.site.enabledModules?.procurement) return []
    const link = to(line.title,key === 'downloads' ? links.downloads : branchHref(view,key))
    return visibleLink(link) ? [{part:line,title:line.title,body:line.body,link}] : []
  })
  const exampleOnly = preview && scene === 'CD18'
  const sales = services?.tab === 'sales' || preview && (scene === 'CD17' || exampleOnly)
  const checklist = services?.checklist
  return <div className="cd-service-tab" id="sales" data-selected={sales || undefined} tabIndex={-1}
    data-carbon-design={exampleOnly ? 'CD18' : 'CD17'}>
    <div id="checklist">
      <ServiceChecklist key={JSON.stringify([view.site.home,preview,exampleOnly,checklist])}
        list={copy(list)} summary={copy(summary)} data={checklist} exampleOnly={exampleOnly} preview={preview}
        privacy={<Action link={to('隐私说明',links.privacy)}/>}
        intro={<article className="xt-contactmain" {...lead.props}>
          <div className="route">Business Enquiries</div><h1>{lead.title}</h1>
          {lead.body && <p data-field="body">{lead.body}</p>}
          <Directory view={view} sales/><Action link={to('企业联系方式',links.contact)}/>
        </article>}
        related={!!lines.length && <Split name="Related services" part={part('cd17-related')} tint>
          <Rows items={lines}/>
        </Split>}/>
    </div>
  </div>
}

function Privacy({view}:{view:View}) {
  const {part,to,links,preview,page,services} = view
  const lead = part('cd68-lead')
  const sections = [1,2,3,4].flatMap(i => {
    const item = part('cd68-'+i)
    return item ? [item] : []
  })
  const notices = services?.notices ?? []
  const sales = to('返回业务咨询',links.sales), contact = to('企业联系',links.contact)
  return <div className="cd-resources cd-services" data-carbon-design="CD68">
    <div className="tech">
      <section className="pad xt-sec xt-top xt-tint" {...lead?.props}>
        <article><div className="route">{page.eyebrow || 'Privacy Notice'}</div><h1>{lead?.title || page.title}</h1>
          {lead?.body && <p data-field="body">{lead.body}</p>}
        </article>
      </section>
      <section className="pad xt-sec xt-privacy">
        <aside><div className="route">Contents</div>
          {sections.map((item,index) => <div key={item.block.key}>
            <em>{number(index)}</em><a href={preview ? undefined : '#'+item.block.key}>{item.title}</a>
          </div>)}
          {notices.map((notice,index) => <div key={index}>
            <em>{number(sections.length+index)}</em><a href={'#notice-'+index}>{notice.purpose}</a>
          </div>)}
        </aside>
        <article>
          {preview && <div className="xt-note">内部评审稿。仅说明当前演示范围，正式网站的数据处理方式与隐私条款仍待确认。</div>}
          {sections.map(item => <section key={item.block.key} {...item.props} id={item.block.key}>
            <h2>{item.title}</h2><p data-field="body">{item.body}</p>
          </section>)}
          {notices.map((notice,index) => <section key={index} id={'notice-'+index}>
            <h2>{notice.purpose}</h2><p>{notice.notice}</p><small>{notice.noticeVersion}</small>
          </section>)}
          {(visibleLink(sales) || visibleLink(contact)) && <div className="xt-act">
            <Action link={sales} button/><Action link={contact}/>
          </div>}
        </article>
      </section>
    </div>
  </div>
}

export function CarbonServices(props:CarbonHomeProps & {services?:CarbonServiceData}) {
  const {scene,site,preview,page,lang,services} = props
  const contact = scene === 'CD71' || scene === 'CD17' || scene === 'CD18'
  const procurement = ['CD32','CD59','CD60','CD61'].includes(scene)
  if (site.identity?.key !== 'carbon' || (!contact && !procurement && scene !== 'CD68')) return null
  if (lang === 'en' && (page.pageRole !== 'contact' || !contact ||
    !preview && (site.enabledModules?.bilingual !== true || scene !== 'CD71'))) return null
  const valid = contact ? services?.path === 'contact' && page.pageRole === 'contact' :
    procurement ? services?.path === 'cooperation' || services?.path === 'procurement' : services?.path === 'privacy'
  if (!preview && !valid) return <div className="pad"><h1>{page.title}</h1></div>
  const view:View = {...homeView(props),site,services:preview ? undefined : services}
  if (lang === 'en') {
    // Keep the existing English checklist separate from CD17/18 and from
    // the real intake. An explicit department link owns its own fragment.
    const list = view.part('cd17-lead') && view.part('cd17-list') && view.services?.enquiryList
    return <div className="cd-resources cd-services" lang="en">
      <div className="tech cd-service-pages">
        <Office view={view}/>
        {list && <div className="cd-service-tab pad" id={services?.selected==='sales' && !services.tab ? undefined : 'sales'}
          data-selected={services?.tab==='sales' || undefined} tabIndex={-1}>{list}</div>}
      </div>
    </div>
  }
  if (procurement) return <Procurement view={view}/>
  if (!contact) return <Privacy view={view}/>
  const sales = (preview ? scene === 'CD17' || scene === 'CD18' : services?.tab === 'sales') &&
    !!view.part('cd17-lead') && !!view.part('cd17-list')
  return <div className="cd-resources cd-services">
    <div className="tech cd-service-pages">
      {(sales || !preview) && <Sales view={view}/>}
      {!sales && <Office view={view}/>}
    </div>
  </div>
}
