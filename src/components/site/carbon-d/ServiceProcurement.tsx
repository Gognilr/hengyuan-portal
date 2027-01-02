import React from 'react'
import { carbonServiceTemplates } from '../../../lib/design/carbon-services'
import { validLink, visibleLink } from '../links'
import { Action, Go, Icon, Photo, type HomePart } from './HomeParts'
import { ServiceOffer } from './ServiceOffer'
import { branchHref, Channel, Hero, number, Reveal, Rows, Split, type Branch, type View } from './ServiceParts'

const routes = [
  {key:'raw',id:'cd59',name:'Raw Materials'},
  {key:'supplies',id:'cd60',name:'Equipment & Supplies'},
  {key:'cooperation',id:'cd61',name:'Supplier Partnerships'},
] as const
type Route = typeof routes[number] & {card:HomePart;lead:HomePart}
type Props = {view:View;routes:Route[]}
const originalLead = carbonServiceTemplates.find(template=>template.scene==='CD32' && template.lang==='zh')
  ?.sections.find(row=>row.key==='cd59-lead')?.body

function Hub({view,routes}:Props) {
  const {page,part,to,links,services} = view
  const notice = part('cd32-notice')
  const products = part('cd32-products')
  return <div className="cd-service-root" data-carbon-design="CD32">
    <Hero name={page.eyebrow || 'Procurement & Cooperation'} part={part('cd32-lead')} kind="xt-hub" caption={false} lead/>
    {!!routes.length && <section className="pad xt-sec xt-supgrid">
      {routes.map(({key,card},index) => {
        const link = to(card.title,branchHref(view,key))
        return <article key={key} {...card.props} className={'cd-offer-'+key}>
          {card.binding.image && <Photo image={card.binding.image}/>}
          <div className="flex"><em>{number(index)}</em>{visibleLink(link) && <Icon/>}</div>
          <h3>{validLink(link) ? <ServiceOffer branch={key} href={link.href} title={card.title}/>
            : <Go link={link}>{card.title}</Go>}</h3>
          {card.body && <p data-field="body">{card.body}</p>}
        </article>
      })}
    </section>}
    {notice && <Split name="Tender Notices" part={{...notice,body:''}} tint>
      <p data-field="body">{!services?.hasNotice && '目前暂无可供查阅的采购公告。'}{notice.body}</p>
      <div className="xt-act"><Action link={to('查看公告栏目',links.tenders)} button/>
        <Action link={to('企业联系',links.contact)}/></div>
    </Split>}
    <Reveal name="Product Enquiries" part={products} products link={to('进入产品目录',links.products)}/>
  </div>
}

function Tabs({view,routes,selected}:{selected:Branch} & Props) {
  const {to,links} = view
  const notice = to('采购公告',links.tenders)
  return <nav className="xt-tabs pad" aria-label="采购与合作">
    {routes.map(({key,card}) => {
      const current = key === selected
      return <Go key={key} link={current ? undefined : to(card.title,branchHref(view,key))}>
        <span aria-current={current ? 'page' : undefined} className={current ? 'xt-on' : undefined}>{card.title}</span>
      </Go>
    })}
    {visibleLink(notice) && <Go link={notice}><span>{notice.label}</span></Go>}
  </nav>
}

function Related({view,routes,selected}:Props & {selected:Branch}) {
  const {to,links,part,services} = view
  const products = part('cd32-products')
  const items = routes.filter(route => route.key !== selected).map(({key,card}) => ({
    title:card.title,body:services?.cards?.find(row=>row.key===key)?.purpose || card.body,link:to(card.title,branchHref(view,key)),
  }))
  const more = selected === 'cooperation'
    ? {title:'技术与研发',body:'',link:to('技术与研发',links.institute)}
    : {title:'产品咨询',body:products?.body ?? '',link:to('产品咨询',links.sales)}
  if (visibleLink(more.link)) items.push(more)
  if (!items.length) return null
  return <Split name="More services" title="相关业务" tint><Rows items={items}/></Split>
}

// Only the exact verified department is eligible. The dedicated supplier
// intake is a separate grant and may be offered only on the cooperation tab.
function BranchPage({view,routes,route,selected}:Props & {route:Route;selected:boolean}) {
  const {key,id,lead,name} = route
  const {part,to,links,services,site,preview} = view
  const card = preview ? undefined : services?.cards?.find(item => item.key === key)
  const direct = part(id+'-contact')
  const prepare = part(id+'-prepare')
  // Only the unedited R14 paragraph named a fixed contact. Keep custom
  // paragraphs verbatim, and take the current department from its public key.
  const intro = key === 'raw' && !preview && lead.body === originalLead
    ? '向'+(site.shortName || site.name)+'供应原料'+(card ? '，\n先联系'+card.department+'。' : '') : lead.body
  const items = [1,2,3].flatMap(index => {
    const line = part(id+'-'+index)
    return line ? [{title:line.title,body:line.body,part:line}] : []
  })
  const supplier = key === 'cooperation' && site.enabledModules?.suppliers === true && services?.supplierOpen
    ? to('供应商准入',links.suppliers) : undefined
  return <div className="cd-service-tab" id={key} data-selected={selected || undefined}
    data-carbon-design={id.toUpperCase()} tabIndex={-1}>
    <Hero name={name} part={lead} kind={'xt-p'+routesIndex(key)} body={intro} lead={selected}/>
    <Tabs routes={routes} view={view} selected={key}/>
    {key === 'raw' ? (card || preview) && <section className="pad xt-sec xt-direct white">
      <article><div className="route">{name}</div>
        <h2>{card?.department ?? route.card.title}</h2><p>{card?.purpose ?? route.card.body}</p>
      </article>
      <article>{card && <Channel card={card}/>}<Action link={to('其他业务部门',links.contact)}/></article>
    </section> : direct && <section className="pad xt-sec xt-direct white" {...direct.props}>
      <article><div className="route">{key === 'supplies' ? 'Tender Notices' : 'Business Enquiries'}</div>
        <h2>{direct.title}</h2><p data-field="body">{direct.body}</p></article>
      <article>
        {card && <><h3>{card.department}</h3><Channel card={card}/></>}
        {key === 'supplies' ? <Action link={to('查看公告',links.tenders)} icon="arrow" button/> :
          <><Action link={to('企业联系',links.contact)}/><Action link={supplier}/></>}
      </article>
    </section>}
    {prepare && !!items.length && <Split name="Before you call" part={prepare}><Rows items={items}/></Split>}
    <Related view={view} routes={routes} selected={key}/>
  </div>
}

function routesIndex(key:Branch) {
  return routes.findIndex(route => route.key === key)
}

export function Procurement({view}:{view:View}) {
  if (view.site.enabledModules?.procurement !== true && !view.preview) return null
  const available = routes.flatMap(route => {
    const branches = view.links.procurementBranches
    if (!view.preview && branches && !branches.includes(route.key)) return []
    const card = view.part('cd32-'+route.key), lead = view.part(route.id+'-lead')
    return card && lead ? [{...route,card,lead}] : []
  })
  const selected = available.find(route => view.preview ? view.scene === route.id.toUpperCase() :
    view.services?.tab === route.key)
  // Old bookmarks use only a fragment, which the server cannot see. For a
  // canonical tab URL emit just that branch and its own public contact.
  return <div className="cd-resources cd-services">
    <div className="tech cd-service-pages">
      {selected ? <BranchPage view={view} routes={available} route={selected} selected/> : <>
        {!view.preview && !view.services?.tab && available.map(route => <BranchPage key={route.key} view={view} routes={available}
          route={route} selected={false}/>)}
        <Hub view={view} routes={available}/>
      </>}
    </div>
  </div>
}
