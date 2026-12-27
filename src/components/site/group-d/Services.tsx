import React from 'react'
import { serviceBranches, type ServiceBranch } from '../../../lib/design/group-services'
import type { PortalLink } from '../../../lib/design/public-model'
import type { ContactCard } from '../../../lib/intake/contract'
import type { GroupServiceData } from '../../../lib/site/group-services'
import { serviceKeys } from '../../../lib/site/service-channels'
import { visibleLink } from '../links'
import { Action, Eyebrow, Go, Heading, homeParts, Icon, Photo, type Part } from './HomeParts'
import type { GroupView } from './model'
import { CopyAddress } from './ServicesCopy'
import { ProductInformation } from './ServicesProduct'
import './services.css'

export type { GroupServiceData }
type View = GroupView & {services?:GroupServiceData}

const directory = [
  ['product','产品咨询','向恒源购买产品或咨询服务','Products','Enquire about products and services.','M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M8 4l9 5'],
  ['raw','原料采购','向恒源供应生产原料','Feedstocks','Supply raw materials to Hengyuan.','M5 3h14v18H5ZM3 3h18M3 21h18M3 9h18M3 15h18'],
  ['supplies','物资采购','提供设备、备件或通用物资','Supplies','Offer equipment, spares or supplies.','M2 5h8v8H2zM14 5h8v8h-8zM8 13h8v8H8zM6 5v3M18 5v3M12 13v3'],
  ['careers','人才招聘','了解招聘信息与岗位要求','Careers','View opportunities and job requirements.','M3 7h18v14H3ZM8 7V3h8v4M3 12q9 6 18 0M12 13v4'],
  ['complaint','投诉建议','反馈产品与服务体验','Feedback','Share feedback on products or service.','M2 4h20v14H10l-5 4v-4H2ZM6 9h12M6 13h7'],
  ['report','违规举报','查阅违规行为举报受理公告','Report misconduct','Read the company’s reporting notice.','M12 2l9 4v5q0 7-9 11-9-4-9-11V6ZM12 8v5m0 2v1'],
] as const

function icon(path:string) {
  return <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg>
}
function tel(value?:string) {
  if (value && /^\+?[0-9 ()-]+$/.test(value) && value.replace(/\D/g,'').length >= 3) return value
}
function Phone({value,preview}:{value:string;preview:boolean}) {
  return <a className="row sv-number" href={preview ? undefined : 'tel:'+value.replace(/[ ()-]/g,'')}>
    {icon('M3 4Q4 3 8 2l2.5 6-3 3q2 4 6 6l3-3 6 2q0 5-2 6Q6 22 3 4Z')}{value}
  </a>
}

function Department({card,en}:{card:ContactCard;en:boolean}) {
  const {phone,email,purpose,hours,address,external} = card
  return <>
    <small>{card.department}</small>
    {tel(phone) && <Phone value={phone} preview={false}/>}
    <p>{purpose}</p>
    {hours && <p>{hours}</p>}
    {address && <p>{address}</p>}
    {email && <a href={'mailto:'+encodeURIComponent(email).replace('%40','@')}>{email}</a>}
    {external && <a href={external} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
      {en ? 'Open external site' : '前往站外渠道'} · {new URL(external).hostname}
    </a>}
  </>
}

function Departments({cards,view}:{cards:ContactCard[];view:View}) {
  const en = view.lang === 'en'
  const services = view.services
  const faq = services?.links.faq
  if (!cards.length && !faq) return null
  return <section className="sv-departments pad ivory">
    {cards.map(card => <article key={card.key} tabIndex={-1}
      id={serviceKeys.some(k => card.key === k) ? card.key : 'department-'+card.key}
      aria-current={services?.selected === card.key ? 'location' : undefined}>
      <Department card={card} en={en}/>
    </article>)}
    {faq && <a href={faq}>{en ? 'Frequently asked questions' : '常见问题'}</a>}
  </section>
}

function Contact(view:View) {
  const {site,page,lang,preview,services} = view
  const en = lang === 'en'
  const part = homeParts(view)
  const lead = part('gd14-lead'), board = part('gd14-board'), list = part('gd14-directory')
  const contact = site.contact
  const phone = tel(contact?.phone)
  const address = contact?.address
  const email = contact?.email && /^[^\s@<>?#%]+@[^\s@<>?#%]+\.[^\s@<>?#%]+$/u.test(contact.email) ? contact.email : undefined
  const entries = directory.flatMap(([key,title,body,name,description,path]) => {
    const href = services?.links[key]
    if (!preview && !href && (!en || !serviceBranches.some(branch => branch === key) ||
        key !== 'product' && !site.enabledModules?.procurement)) return []
    return [{key,title:en ? name : title,body:en ? href || preview ? description : 'No English destination is available.' : body,path,href}]
  })
  return <>
    <section className="sv-contacthero fit pad night" {...lead?.props}>
      {lead?.binding.image && <Photo image={lead.binding.image} lead/>}
      <article>{page.eyebrow && <Eyebrow field>{page.eyebrow}</Eyebrow>}
        <h1>{lead?.title || page.title}</h1><p data-field="body">{lead?.body || site.name}</p>
      </article>
      {lead?.binding.image?.alt && <small>{lead.binding.image.alt}</small>}
    </section>
    {board && (phone || address || email || contact?.hours) && <section className="pad sv-section sv-contactinfo ivory" {...board.props}>
      <article>{phone && <><Eyebrow>{board.title}</Eyebrow><Phone value={phone} preview={preview}/>
        <p data-field="body">{board.body}</p></>}</article>
      <div>
        <dl className="sv-facts">
          {email && <div><dt>{en ? 'Email' : '电子邮箱'}</dt><dd><a href={preview ? undefined : 'mailto:'+email}>{email}</a></dd></div>}
          {address && <div><dt>{en ? 'Address' : '通信地址'}</dt><dd>{address}</dd></div>}
          {contact?.hours && <div><dt>{en ? 'Office hours' : '服务时间'}</dt><dd>{contact.hours}</dd></div>}
        </dl>
        {address && !preview && <CopyAddress key={address} address={address} en={en}/>}
      </div>
    </section>}
    {list && !!entries.length && <section className="pad sv-section" {...list.props}>
      <Heading name="SERVICE DIRECTORY" title={list.title}/>
      <div className="sv-grid">{entries.map(({key,title,body,path,href}) => <article key={key}>
        {icon(path)}<div><h3>{href ? <a href={href}>{title}</a> : title}</h3><p>{body}</p></div>
        {(href || preview) && <Icon/>}
      </article>)}</div>
    </section>}
    {services && <Departments cards={services.cards} view={view}/>}
  </>
}

type Line = {title:string; body:string; to?:PortalLink; part?:Part}
function Split({name,title,body,owner,items,white=false}:{name:string;title:string;body?:string;owner?:Part;items:Line[];white?:boolean}) {
  if (!items.length) return null
  return <section className={'pad sv-section sv-split'+(white ? ' ivory' : '')}>
    <article {...owner?.props}><Heading name={name} title={title}/>{body && <p data-field="body">{body}</p>}</article>
    <div className="sv-lines">{items.map(({title,body,to,part},index) => <article key={index} {...part?.props}>
      <em>{String(index+1).padStart(2,'0')}</em>
      <div><h3><Go to={to}>{title}</Go></h3>{body && <p data-field="body">{body}</p>}</div>
      {visibleLink(to) && <Icon/>}
    </article>)}</div>
  </section>
}

function Switchboard({view,part,card}:{view:View;part?:Part;card?:ContactCard}) {
  const phone = tel(view.site.contact?.phone)
  if (!part || (!phone && !card)) return null
  return <section className="sv-call pad night" {...part.props}>
    <article><Heading name={card ? 'GET IN TOUCH' : 'SWITCHBOARD'} title={part.title}/>
      {part.body && phone && <p data-field="body">{part.body}</p>}
      {phone && card && <Phone value={phone} preview={view.preview}/>}
    </article>
    <div>{card ? <Department card={card} en={false}/> : phone && <>
      <small>{view.site.shortName || view.site.name}　 / 　公司总机</small><Phone value={phone} preview={view.preview}/>
    </>}</div>
  </section>
}

function Lead({view,lead}:{view:View;lead?:Part}) {
  return <section className="pad sv-section sv-lead" {...lead?.props}>
    {view.page.eyebrow && <Eyebrow field>{view.page.eyebrow}</Eyebrow>}
    <h1>{lead?.title || view.page.title}</h1>
    {(lead?.body || view.page.description) && <p data-field="body">{lead?.body || view.page.description}</p>}
  </section>
}

function Services(view:View) {
  const {preview,services,site} = view
  const part = homeParts(view)
  const available = serviceBranches.flatMap((key,i) => {
    if (key !== 'product' && site.enabledModules?.procurement !== true && !preview) return []
    const prefix = 'gd'+(61+i)+'-'
    const card = part(prefix+'card'), lead = part(prefix+'lead')
    if (!card || !lead) return []
    return [{key,card,lead,prefix,scene:'GD'+(61+i)}]
  })
  const other = part('gd60-other')
  const otherEntries:Line[] = directory.slice(3).flatMap(([key,title,body]) => {
    const href = services?.links[key]
    return href || preview ? [{title,body,to:href ? {label:title,href} : {label:title,href:'',disabledReason:'预览'}}] : []
  })
  const tender = services?.links.tender
  if (tender) otherEntries.push({title:'采购招投标',body:'',to:{label:'采购招投标',href:tender}})
  const link = (key:ServiceBranch) => '#'+key
  return <>
    {available.map(({key,card,lead,prefix,scene}) => {
      const intro = part(prefix+'intro')
      const choices = [1,2,3].flatMap(i => {
        const row = part(prefix+i)
        return row ? [{part:row,title:row.title,body:row.body,to:row.binding.action}] : []
      })
      const related:Line[] = available.filter(item => item.key !== key).map(({key,card}) => ({
        title:card.title,body:card.body,to:{label:card.title,href:link(key)},
      }))
      if (key !== 'product' && tender) related.push({title:'采购招投标',body:'',to:{label:'采购招投标',href:tender}})
      return <div key={key} className="sv-panel" data-group-design={scene} id={key} tabIndex={-1}>
        <section className="sv-hero ivory">
          <article {...lead.props}>
            <Eyebrow>{lead.title}</Eyebrow><h1>{card.title}</h1>
            <p data-field="body">{lead.body}</p>
            <a className="link" href="#services">全部业务入口<Icon type="arrow"/></a>
          </article>
          {card.binding.image && <figure {...card.props}><Photo image={card.binding.image} lead/>
            {card.binding.image.alt && <figcaption>{card.binding.image.alt}</figcaption>}
          </figure>}
        </section>
        <nav className="sv-tabs pad" aria-label="业务方向">{available.map(item =>
          <a key={item.key} href={link(item.key)} aria-current={item.key === key ? 'page' : undefined}>{item.card.title}</a>)}</nav>
        {intro && <Split name={key === 'product' ? 'OUR BUSINESSES' : 'BEFORE YOU CALL'} title={intro.title}
          body={intro.body} owner={intro} items={choices}/>}
        <Switchboard view={view} part={part(prefix+'call')} card={services?.cards.find(row => row.key === key)}/>
        <Split name="RELATED SERVICES" title="其他业务" items={related} white/>
      </div>
    })}
    <div className="sv-main" id="services" tabIndex={-1}>
      <Lead view={view} lead={part('gd60-lead')}/>
      {!!available.length && <section className="sv-cards pad">{available.map(({card,key}) => <article key={key} {...card.props}>
        {card.binding.image && <Photo image={card.binding.image}/>}
        <div className="flex"><h2><a href={link(key)}>{card.title}</a></h2><Icon/></div>
        <p data-field="body">{card.body}</p>
      </article>)}</section>}
      {other && <Split name="OTHER SERVICES" title={other.title} items={otherEntries} white owner={other}/>}
      <Switchboard view={view} part={part('gd60-call')}/>
      {services && <Departments cards={services.cards.filter(card => !serviceBranches.some(key => card.key === key))} view={view}/>}
    </div>
  </>
}

function Privacy(view:View) {
  const part = homeParts(view)
  const entries = ['browse','contact','leave','feedback'].flatMap(key => {
    const row = part('gd70-'+key)
    const notices = view.services?.notices.filter(item => key === (item.protected ? 'feedback' : 'contact')) ?? []
    return row && (row.body || notices.length) ? [{key,row,notices}] : []
  })
  const contact = part('gd70-contact')?.binding.action
  const index = part('gd70-index')
  return <>
    <Lead view={view} lead={part('gd70-lead')}/>
    <section className="sv-section sv-privacy ivory pad">
      <aside><Eyebrow>ON THIS PAGE</Eyebrow>
        {entries.map(({key,row},i) => <a key={key} href={'#privacy-'+key}><em>0{i+1}</em>{row.title}</a>)}
      </aside>
      <article>
        {entries.map(({key,row,notices}) => <section key={key} {...row.props} id={'privacy-'+key} tabIndex={-1}>
          <h2>{row.title}</h2>{row.body && <p data-field="body">{row.body}</p>}
          {notices.map((notice,i) => <div key={i}>
            <strong>{notice.purpose}　/　{notice.noticeVersion}</strong><p>{notice.notice}</p>
          </div>)}
        </section>)}
        {(visibleLink(contact) || visibleLink(index?.binding.action)) && <div className="buttons">
          {visibleLink(contact) && <Go className="btn" to={contact}>联系恒源<Icon/></Go>}
          {index && visibleLink(index.binding.action) && <span {...index.props}>
            <Action to={index.binding.action} text={index.title}/></span>}
        </div>}
      </article>
    </section>
  </>
}

export function GroupServices(view:View) {
  const {scene,preview,page} = view
  const contact = scene === 'GD14' || scene === 'GD90'
  const path = contact ? 'contact' : scene === 'GD60' ? 'services' : scene === 'GD38' ? 'product-info' : 'privacy'
  // A copied template cannot inherit live contact, directory or notice data.
  if (!preview && (view.services?.path !== path || contact !== (page.pageRole === 'contact'))) {
    return <div className="pad"><h1>{page.title}</h1></div>
  }
  const data = preview ? {...view,services:undefined} : view
  return <div className="gd-services">
    {contact ? <Contact {...data}/> : scene === 'GD60' ? <Services {...data}/> :
      scene === 'GD38' ? <ProductInformation {...data}/> : <Privacy {...data}/>}
  </div>
}
