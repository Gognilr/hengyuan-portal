import React from 'react'
import type { Site } from '../../../payload-types'
import { moduleEnabled } from '../../../access/publicSite'
import type { Locale, PortalSite } from '../../../lib/design/public-model'
import { words } from '../../../lib/design/text'
import { carbonListing, projectName, type CarbonNewsRow, type CarbonNewsTab } from '../../../lib/site/carbon-news'
import { PublicFigure } from '../builder-primitives'
import { Pagination } from '../Directory'
import { detailPath, listingHref, pagination, type SearchParams } from '../operation-paths'
import { PortalFrame } from '../PortalPage'
import { carbonAsset } from './assets'
import { Icon } from './Icon'
import { NewsFilter, newsFilters, NewsMeta, NewsNote, NewsSurface, NewsTitle } from './NewsParts'

type Props = {
  site:Site;lang:Locale;shell:PortalSite;path:string;rows:readonly CarbonNewsRow[];tab:CarbonNewsTab;sp:SearchParams
}

async function listing({site,lang,path,rows,tab,sp,shell}:Props) {
  const search = moduleEnabled(site,'search') && shell.enabledModules?.search === true
  const filters = newsFilters(tab,sp,search)
  const {result,items,years,leadId,project,commissioningId} = await carbonListing(site,lang,rows,filters,sp.page)
  const en = lang === 'en'
  const pager = pagination(result,lang,page => listingHref(path,lang,filters,page))
  const alternate = shell.alternate && {...shell.alternate,href:listingHref(path,en ? 'zh' : 'en',filters,result.page)}
  const cards = items.map(item => ({...item,id:'post-' + item.row.id,
    href:listingHref(detailPath(path,item.row.slug)!,lang,filters,result.page)}))
  const lead = cards.find(item => item.row.id === leadId)
  const entries = cards.filter(item => item !== lead)
  const empty = pager.empty || (en ? 'No items in this section yet.' : '当前栏目暂无发布内容。')
  const pages = <Pagination data={{...pager,groups:[]}} lang={lang}/>
  return {en,lang,filters,path,alternate,entries,lead,empty,pages,years,project,commissioningId,search,
    offset:(result.page-1)*12,overflow:!!pager.empty,links:shell.carbonLinks}
}
type Listing = Awaited<ReturnType<typeof listing>>

function Stories({data}:{data:Listing}) {
  const {en,lang,lead,entries,empty,pages,years,path,filters,search} = data
  const label=en ? 'Search news titles and text' : '搜索新闻标题和正文'
  return <>
    {lead && <section className="c-feature pad" id={lead.id}>
      {lead.image && <div><PublicFigure image={lead.image} lead/></div>}
      <article><NewsMeta items={[lead.date,lead.label]}/>
        <h2><NewsTitle row={lead.row}/></h2>
        <a className="link" href={lead.href}>{en ? 'Read story' : '阅读全文'}<Icon name="next"/></a>
      </article>
    </section>}
    <section className="pad c-sec c-journal">
      <div className="flex">
        <h2>{en ? 'Hengyuan stories' : '恒源纪事'}</h2>
        {search && <form className="c-story-search" role="search" method="get" action={path}>
          {en && <input type="hidden" name="lang" value="en"/>}
          <input type="hidden" name="tab" value="news"/>
          {filters.year && <input type="hidden" name="year" value={filters.year}/>}
          <input type="search" name="q" defaultValue={filters.q} maxLength={128} placeholder={label} aria-label={label}/>
          <button type="submit" aria-label={en ? 'Search' : '搜索'}><Icon name="search"/></button>
          {filters.q && <a href={listingHref(path,lang,{...filters,q:''})}>{en ? 'Clear' : '清除'}</a>}
        </form>}
        <NewsFilter label={en ? 'Publication year' : '刊发年份'} current={filters.year}
          choices={[{key:'',label:en ? 'All years' : '全部年份'},...years.map(year => ({key:year,label:year}))]}
          href={year => listingHref(path,lang,{...filters,year})}/>
      </div>
      {entries.map(({row,date,label,id,href,image}) => <article key={id} id={id}>
        {image && <PublicFigure image={image}/>}
        <div><small>{[date,label].filter(Boolean).join('　 /　 ')}</small>
          <h3><a href={href}>{row.title}</a></h3></div>
        <Icon name="go"/>
      </article>)}
      {!entries.length && !lead && <p role="status">{filters.q && !data.overflow
        ? en ? 'No matching stories.' : '没有找到匹配的新闻。' : empty}</p>}
      {pages}
    </section>
  </>
}

function Disclosures({data}:{data:Listing}) {
  const {en,project,commissioningId,entries,offset,empty,pages} = data
  const completion = entries.find(item => item.row.id === project?.id)
  const commissioning = completion && entries.find(item => item.row.id === commissioningId)
  const archive = [completion,commissioning].filter(item => item != null)
  const rest = entries.filter(item => !archive.includes(item))
  const src = completion && carbonAsset('C-M24')
  return <>
    <section className="pad c-env">
      <article><div className="route" lang="en">Environmental Notices</div>
        <h2>{en ? 'Environmental notices' : '环境公示'}</h2>
        <p>{en ? 'Find construction and commissioning information by project.' : '按项目查阅建设和调试信息。'}</p>
      </article>
      <div className="c-env-index">
        {completion && <>
          <div className="row"><Icon name="file"/>历史公示　 /　 建设项目</div>
          <h3>{projectName}</h3>
          <div className="c-list">{archive.map(({href,id},i) => <article key={id} id={id}>
            <small>{i ? '02' : '01'}</small>
            <div><h3><a href={href}>{i ? '特种油加氢装置调试公示' : '项目竣工公示'}</a></h3>
              <p>{i ? '装置调试　2024 年 6 月 6 日' : '工程竣工　2024 年 3 月 6 日'}</p></div>
            <Icon name="go"/>
          </article>)}</div>
          <NewsNote clock>上列时间为公示中记载的工程节点。公示发布时间请查阅对应文件。</NewsNote>
        </>}
        {!!rest.length && <div className="c-list">{rest.map(({row,id,href,date,label},i) => <article key={id} id={id}>
          <small>{String(offset + archive.length + i + 1).padStart(2,'0')}</small>
          <div><h3><a href={href}>{row.title}</a></h3>
            <p>{[label,words(row.noticeCode),date].filter(Boolean).join('　')}</p></div>
          <Icon name="go"/>
        </article>)}</div>}
        {!entries.length && <p role="status">{empty}</p>}
        {pages}
      </div>
    </section>
    {completion && <section className="c-envpic pad c-sec c-warm">
      {src && <div className="c-image"><PublicFigure image={{src,alt:'特种油加氢装置资料图'}} caption="特种油加氢装置资料图"/></div>}
      <article className="c-text"><div className="route" lang="en">Project Archive</div>
        <h2>同一项目，<br/>不同时间节点</h2>
        <p>工程竣工、单套装置调试与环保验收分别记录。阅读历史公示时，请先核对公示事项和建设单位。</p>
        <a className="link" href={completion.href}>查阅项目竣工公示<Icon name="go"/></a>
      </article>
    </section>}
  </>
}

function Tenders({data}:{data:Listing}) {
  const {en,lang,entries,offset,pages,filters,path,search,links,empty,overflow} = data
  const services = [
    {key:'raw',title:en ? 'Raw materials' : '原料采购',text:en ? 'Prepare material names and sources.' : '按品名与来源准备原料信息'},
    {key:'supplies',title:en ? 'Supplies' : '物资采购',text:en ? 'Find out how to supply equipment and materials.' : '了解设备、备件和物资的对接方式'},
    {key:'cooperation',title:en ? 'Supplier cooperation' : '供应商合作'},
  ].map(item => ({...item,href:links?.procurement && links.procurementBranches?.some(key=>key===item.key)
    ? listingHref(links.procurement.split(/[?#]/)[0],lang,{tab:item.key}) + '#' + item.key : undefined}))
  const partner = services[2]
  const channels = services.slice(0,2).filter(item=>item.href)
  const label = en ? 'Search project or reference' : '搜索项目名称或公告编号'
  const filtered = !!(filters.q || filters.kind || filters.year)
  return <NewsSurface lang={lang} scene="CD82" technical>
    <section className="pad xt-sec xt-top xt-tint">
      <article><div className="route" lang="en">Tender Notices</div>
        <h1>{en ? 'Tender notices' : '采购公告'}</h1>
        <p>{en ? 'Search by tender type and project. Refer to the published notices for registration requirements and results.'
          : '按采购类型和项目名称查找公告。具体报名要求与结果以正式公示为准。'}</p>
      </article>
    </section>
    <nav className="xt-tabs pad" aria-label={en ? 'Procurement and cooperation' : '采购与合作'}>
      {services.map(item => item.href && <a key={item.key} href={item.href}><span>{item.title}</span></a>)}
      <a aria-current="page" href={listingHref(path,lang,{tab:'procurement'})}><span className="xt-on">{en ? 'Tender notices' : '采购公告'}</span></a>
    </nav>
    <section className="pad xt-sec xt-noticefeed">
      <div className="xt-filters flex">
        {search && <form className="xt-search flex" role="search" method="get" action={path}>
          {en && <input type="hidden" name="lang" value="en"/>}
          <input type="hidden" name="tab" value="procurement"/>
          {filters.kind && <input type="hidden" name="kind" value={filters.kind}/>}
          {filters.year && <input type="hidden" name="year" value={filters.year}/>}
          <Icon name="search"/><input type="search" name="q" defaultValue={filters.q} maxLength={128} placeholder={label} aria-label={label}/>
          <button className="circle" type="submit" aria-label={en ? 'Search' : '搜索'}><Icon name="next"/></button>
        </form>}
        <NewsFilter className="xt-language row" label={en ? 'Type' : '采购类型'} current={filters.kind}
          choices={[{key:'',label:en ? 'All types' : '全部类型'},{key:'notice',label:en ? 'Tender notices' : '采购公告'},
            {key:'result',label:en ? 'Award notices' : '结果公示'}]}
          href={kind => listingHref(path,lang,{...filters,kind})}/>
      </div>
      {!!entries.length && <div className="xt-rows">{entries.map(({row,date,label:stage,href,id},i) =>
        <article key={id} id={id}><em>{String(offset+i+1).padStart(2,'0')}</em>
          <div><h3><a href={href}>{row.title}</a></h3>
            <p>{[stage,words(row.noticeCode),date].filter(Boolean).join('　 /　 ')}</p>
          </div><Icon name="go"/>
        </article>)}</div>}
      {!entries.length && <div className="xt-nonotice" role="status"><Icon name="file"/>
        <article>{overflow ? <p>{empty}</p> : filtered ? <>
          <h2>{en ? 'No matching notices' : '暂无符合条件的公告'}</h2>
          <a className="link" href={listingHref(path,lang,{tab:'procurement'})}>{en ? 'Reset filters' : '清空筛选'}</a>
        </> : <>
          <h2>{en ? 'No public tender notices' : '暂无公开采购公告'}</h2>
          <p>{en ? 'No notices or results are currently available.' : '目前没有可供查阅的公告或结果。'}
            {partner.href && (en ? ' Explore supplier cooperation.' : '您可以先了解供应商合作方式。')}</p>
          {partner.href && <a className="link" href={partner.href}>{partner.title}<Icon name="next"/></a>}
        </>}</article>
      </div>}
      {pages}
    </section>
    {!!channels.length && <section className="pad xt-sec xt-split xt-tint">
      <article className="xt-title"><div className="route" lang="en">Supplier services</div>
        <h2>{en ? 'Supply enquiries' : '供货咨询'}</h2>
      </article>
      <article><div className="xt-rows">{channels.map(({key,title,text,href},i) =>
        <article key={key}><em>0{i+1}</em><div><h3><a href={href}>{title}</a></h3><p>{text}</p></div><Icon name="go"/></article>
      )}</div></article>
    </section>}
  </NewsSurface>
}

export async function CarbonNewsIndex(props:Props) {
  const data = await listing(props)
  const {lang,tab,shell,path,site} = props
  const {en,alternate} = data
  const tabs = [
    ...(moduleEnabled(site,'news') && shell.enabledModules?.news === true ? [{key:'news',label:en ? 'Company news' : '公司新闻'}] : []),
    ...(moduleEnabled(site,'procurement') && shell.enabledModules?.procurement === true ? [{key:'disclosure',label:en ? 'Disclosures' : '公示公告'},
      {key:'procurement',label:en ? 'Tenders' : '采购招投标'}] : []),
  ]
  return <PortalFrame site={{...shell,alternate}} lang={lang}>
    {tab === 'procurement' ? <Tenders data={data}/> : <NewsSurface lang={lang} scene={tab === 'news' ? 'CD29' : 'CD64'}>
      <div className="c-newshead pad flex">
        <article className="c-text"><div className="route" lang="en">News &amp; Stories</div>
          <h1>{en ? 'News centre' : '新闻中心'}</h1></article>
        <nav className="c-filter row" aria-label={en ? 'News sections' : '新闻栏目'}>
          {tabs.map(({key,label}) => <a key={key} href={listingHref(path,lang,{tab:key})}
            className={key === tab ? 'sel' : undefined} aria-current={key === tab ? 'page' : undefined}>{label}</a>)}
        </nav>
      </div>
      {tab === 'disclosure' ? <Disclosures data={data}/> : <Stories data={data}/>}
    </NewsSurface>}
  </PortalFrame>
}
