import React from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { productFormHref } from '../../../lib/site/product-routes'
import { productPage } from '../../../lib/site/operation-lists'
import { pageNumber } from '../../../lib/site/routes'
import type { readRuilaiCovers } from '../../../lib/site/ruilai-products'
import { supplyLabel } from '../../../lib/site/applications'
import { gradeChoices, productApplicationId } from '../../pilot/materials'
import type { catalogue } from '../Catalogue'
import { detailPath, field, listingHref, type SearchParams } from '../operation-paths'
import { CatalogueCard } from './CatalogueCard'
import { designIndex, designs, formulaLabel, illustration, Library, ordinal, Tag, Quiet } from './CatalogueParts'
import { Icon } from './Icon'
import type { RuilaiLinks } from './model'
import { ReturnFocus } from './ReturnFocus'

type Data = ReturnType<typeof catalogue>
type Row = Data['rows'][number]
type Props = {data:Data;path:string;lang:Locale;sp:SearchParams;links:RuilaiLinks;images:Awaited<ReturnType<typeof readRuilaiCovers>>}
const key = (row:Row) => row.id+(row.target?.formKey ? '-'+row.target.formKey : '')
const tabName = (list:boolean,selected:string) => selected ? (list?'list-':'item-')+selected : list?'list':''
const priority = [0,4,1,2,3,-1]

export function ruilaiDirectory({data,path,lang,sp,links,images}:Props) {
  const tab = field(sp.tab)
  const item = /^(?:item|list)-(.+)$/.exec(tab)?.[1] ?? ''
  const availability = (row:Row) => images.get(row.id+'/'+(row.target?.formKey ?? ''))
  const index = (row:Row) => designIndex(links,row.target?.href)
  const rank = (row:Row) => priority.indexOf(index(row))
  const entries = data.rows.filter(row=>row.target).sort((a,b)=>rank(a)-rank(b))
  const chosen = entries.find(row=>key(row)===item)
  const topic = data.filters.use.startsWith('page:') ? data.filters.use : ''
  const candidates = data.eligible.filter(row=>row.target && (!item || key(row)===item) &&
    (!topic || row.target.applications.some(app=>'page:'+app.id===topic && links.uses?.some(use=>use.id===app.id && use.href===app.href))))
  if (!data.filters.order) candidates.sort((a,b)=>rank(a)-rank(b))
  // RD05 searches product identities. Descriptions, applications and chemical
  // synonyms such as 2-甲基丙烷 must not turn a propane lookup into two rows.
  const query = data.filters.q.normalize('NFKC').toLowerCase()
  const terms = !query ? candidates : candidates.filter(row=>{
    const i = index(row)
    const design = designs[i]
    return [row.name,design?.[lang],design?.en,row.target?.substance?.cas,
      lang==='zh' && i===4 ? design.term : undefined].some(text=>text?.normalize('NFKC').toLowerCase().includes(query))
  })
  const list = tab==='list' || tab.startsWith('list-') ||
    (!tab && candidates.length>0 && candidates.every(row=>availability(row)===null || (!availability(row) && !illustration(index(row)))))
  const page = pageNumber(sp.page)
  // The existing matcher pages by twelve. RD46–47 show three records on a
  // text page, so each group of four text pages shares one matching slice.
  const source = productPage(terms,{use:data.label,page:String(list ? Math.ceil(page/4) : page)})
  const offset = list ? (page-1)%4*3 : 0
  const rows = list ? source.docs.slice(offset,offset+3) : source.docs
  const pages = Math.ceil(source.totalDocs/(list?3:12))
  const filters = {...data.filters,tab:tabName(list,item) || (tab==='grid' ? 'grid' : '')}
  const href = (row:Row) => productFormHref(listingHref(detailPath(path,row.slug)!,lang,{
    ...filters,app:productApplicationId(row,data.label,data.preferred),
    grade:row.entryKind==='service' || row.target?.formKey ? [] : gradeChoices(row,data.requested),
  },page),row.target?.formKey)
  const listing = (selected:string,asText=list,n=1) => listingHref(path,lang,{
    ...filters,tab:tabName(asText,selected) || (list || tab==='grid' ? 'grid' : ''),
  },n)
  // A twelve-card page can represent four different three-row pages. Keep
  // the originating slice only while it still belongs to this grid page.
  const previous = pageNumber(sp.listPage)
  const textPage = Math.ceil(previous/4)===page && previous<=Math.ceil(source.totalDocs/3) ? previous : (page-1)*4+1
  const switchView = list ? listing(item,false,Math.ceil(page/4))+(page>1?'&listPage='+page:'') :
    listing(item,true,textPage)
  return {entries,chosen,index,availability,page,pages,rows,item,filters,list,total:source.totalDocs,href,listing,switchView}
}

export function RuilaiCatalogue(props:Props) {
  const {path,lang,links} = props
  const en = lang==='en'
  const {entries,chosen,index,availability,page,pages,rows,item,filters,list,total,href,listing,switchView} = ruilaiDirectory(props)
  const title = (row:Row) => {
    const i = index(row)
    const slot = (['maleic','isobutane','propane','c5','solid'] as const)[i]
    if (slot && links.productNames && !links.productNames[slot]) return designs[i][lang]
    return row.target?.title || row.name
  }
  const text = (row:Row) => {
    const i = index(row)
    const cas = row.target?.substance?.cas
    const note = i===3 ? (en?'Composition on request':'按组成核实') : cas
    return [en ? undefined : designs[i]?.en, note].filter(Boolean).join('　 /　')
  }
  const search = en?'Product name or CAS number':'输入产品名称或 CAS 号'
  const clear = listingHref(path,lang,{tab:list?'list':filters.tab==='grid'?'grid':''})
  const fields = new URLSearchParams(listing(item).split('?')[1])
  fields.delete('q')
  const count = en ? total+(total===1?' entry':' entries') : total ? '产品目录　/　共 '+total+' 项' : '匹配 0 项'
  return <ReturnFocus className={'rd-catalog catalog'+(en?' r81':'')}>
    <section className="p-h pad">
      <div><Tag a={en?'Products':'产品服务'} b={en?'Chemical directory':'产品目录'}/>
        <h1 className="hd">{en?'Products':'化工产品'}<i/></h1></div>
      <div className="p-search">
        <form className="flex" action={path} method="get" role="search">
          {Array.from(fields,([name,value])=><input key={name+':'+value} type="hidden" name={name} value={value}/>)}
          <input type="search" maxLength={128} name="q" aria-label={search} placeholder={search} defaultValue={filters.q}/>
          <button type="submit" aria-label={en?'Search':'搜索'}><Icon name="search"/></button>
        </form>
        <div><Quiet href={links.applications}>{en?'By application':'按应用查找'}</Quiet>
          <Quiet href={links.prices}>{en?'Pricing':'产品价格'}</Quiet></div>
      </div>
    </section>
    <div className="ui-tabs pad">
      <span className={!item?'selected':''}><a aria-current={!item?'page':undefined} href={listing('')}>{en?'All':'全部'}</a></span>
      {entries.map(row=>{
        const active = key(row)===item
        const label = title(row)
        return <span key={key(row)} className={active?'selected':''}>
          <a href={listing(key(row))} aria-current={active?'page':undefined}>{label}
            {entries.some(other=>other!==row && title(other)===title(row)) && ' #'+key(row)}</a>
        </span>
      })}
    </div>
    <section className="pad p-list">
      <div className="flex p-count">
        <span role="status">{chosen && total ? <a href={listing('')}>{en?'Selected':'已筛选'}　{title(chosen)}　×</a> : count}</span>
        <a href={switchView} aria-label={en ? list?'Grid':'List' : list?'产品目录':'切换列表'}>
          <svg aria-hidden="true" className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M7 12h10M7 8h5M7 16h8"/>
          </svg>{en?list?'Grid':'List':list?'文字目录':'切换列表'}
        </a>
      </div>
      {!rows.length ? <section className="p-empty">
        <div><Icon name="search"/></div>
          <h2>{page>pages && total ? en?'This page is outside the current results.':'当前页已超出结果范围。'
            : filters.q ? en ? 'No matches for “'+filters.q+'”' : '没有找到“'+filters.q+'”' : count}</h2>
        <p>{en?'Check the name or CAS number, or search by application.':'请检查品名或 CAS 号，也可以按应用方向查找。'}</p>
        <a className="cta red" href={page>pages && total ? listing(item) : clear}>
          {page>pages && total ? en?'Back to the first page':'回到第一页' : en?'All products':'查看全部产品'}<Icon name="ar"/></a>
      </section> : list ? <section className="p-tbl">
        <div className="ui-rows">{rows.map((row,position)=>
          <div key={key(row)}>
            <small>{index(row)===4 ? en?'Solid form':'固态' : ordinal(index(row)<0 ? (page-1)*3+position : index(row))}</small>
            <b><a id={'product-'+key(row)} className="rd-row-link" href={href(row)}>{title(row)}</a></b><span>{text(row)}</span><Icon name="ne"/>
          </div>)}</div>
      </section> : <section className={'p-grid'+(rows.length===1?' one':'')}>
        {rows.map((row,position)=>{
          const i = index(row)
          const image = availability(row)
          const src = image===undefined ? illustration(i) : image?.src
          const substance = row.target?.substance
          const label = i===4 ? en?'SOLID FORM':'顺酐　/　固态' : ordinal(i<0?(page-1)*12+position:i)
          const second = en ? i===3?'Composition on request':substance?.cas && 'CAS '+substance.cas
            : designs[i]?.en ?? substance?.name
          const caption = i===4 ? en?'Concept illustration':'形态意象' : i===3 ? 'C5' : formulaLabel(substance?.formula)
          return <CatalogueCard key={key(row)} id={'product-'+key(row)} href={href(row)} className={'p-sample fit s'+i}>
            <div><small>{label}</small><h2>{title(row)}</h2>{second && <p>{second}</p>}</div>
            {src && <img className="render" src={src} alt={image?.alt ?? ''} loading={position<2?'eager':'lazy'}/>}
            <b>{image ? image.alt : caption}</b><span><Icon name="ne"/></span>
            {row.target && !row.target.service && <span className="rd-hidden">{supplyLabel(row.target.supplyState,lang)}</span>}
          </CatalogueCard>
        })}
      </section>}
      {pages>1 && <div className="p-pager">{Array.from({length:pages},(_,i)=>
        <a key={i} href={listing(item,list,i+1)} aria-current={page===i+1?'page':undefined}>
          <span className={page===i+1?'on':''}>{i+1}</span>
        </a>)}</div>}
      <p>{en?'Check current availability and product specifications before ordering.':
        (links.solid?'固酐归入顺酐品类。':'')+'具体规格、可供范围与交付时间请单独确认。'}</p>
    </section>
    <Library links={links} lang={lang} solid={!!chosen && index(chosen)===4}
      selection={chosen && {slug:chosen.slug,formKey:chosen.target?.formKey}}/>
  </ReturnFocus>
}
