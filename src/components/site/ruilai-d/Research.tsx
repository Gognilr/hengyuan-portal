import React from 'react'
import { newsDate } from '../../../lib/site/news'
import { ruilaiStories } from '../../../lib/site/ruilai-news'
import { linkAttributes, visibleLink } from '../links'
import { ordinal, Tag } from './CatalogueParts'
import { appendParams, Back, Break, cells, Label, lines, type ViewProps } from './CorporateParts'
import { Action, Go, Photo } from './HomeParts'
import { Icon } from './Icon'
import { DocumentLibrary, Guide } from './ResearchLibrary'
import { ComparisonTable, Diagram, Related, forProduct, libraryView, Notes, productsForTabs, Rows, Search, SectionHead, type LibraryView } from './ResearchParts'
import { Specifications } from './ResearchSpecifications'
import { ResearchTools } from './ResearchTools'
import { ReturnFocus } from './ReturnFocus'

function Index({data,v}:ViewProps & {v:LibraryView}) {
  const {part,t,to,pageHref} = data
  const lead = part('rd16-lead'),topic = part('rd16-topic')
  const products = productsForTabs(v)
  return <>
    {lead && <section className="tx-tech pad fit" {...lead.props}>
      <div className="tx-techmodel"><Photo image={lead.binding.image} lead/></div>
      <article><Tag a={lead.title} b={t('产品资料','Product documents')}/>
        <h1 className="hd">{lead.title}<i/></h1>{lead.body && <p>{lead.body}</p>}<Search v={v} hero/>
        {!!products.length && <div className="tx-quick">{products.map((p,i)=>
          <Go key={i} link={to(p.title,forProduct(v.base,p))}/>)}</div>}
      </article>
    </section>}
    {!!v.types.length && <section className="pad section tx-typeswrap"><div className="tx-types">
      {v.types.map(({key,title,body,part:row,label})=>{
        const link = to(title,forProduct(v.base,undefined,key))
        return <article key={key} {...row?.props}>
          {key==='tds' ? <Icon name="doc"/>:<svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d={key==='msds'?'M12 2l9 4v5q0 7-9 11-9-4-9-11V6ZM8 11l3 3 5-5':'M2 4q7-1 10 2 3-3 10-2v16q-7-1-10 2-3-3-10-2ZM12 6v16'}/>
          </svg>}
          <div><small>{label}</small><h3>{visibleLink(link)?<a className="tx-cover-link" {...linkAttributes(link)}>{title}</a>:title}</h3>
            {body && <p>{body}</p>}</div>{visibleLink(link) && <Icon name="ne"/>}
        </article>
      })}
    </div></section>}
    {topic && <section className="pad section tx-topic" {...topic.props}>
      <article><Tag a={t('技术专题','Technology')} b={t('规格阅读','Reading specifications')}/>
        <h2 className="slab"><Break text={topic.title}/></h2>{topic.body && <p>{topic.body}</p>}
        <Action link={to(t('阅读专题','Read the feature'),pageHref('RD25'))} arrow/>
      </article><figure><Diagram/></figure>
    </section>}
    <Rows v={v} a={t('质量管理','Quality management')} b={t('读懂检验依据','Understand inspection criteria')} items={[
      [t('规格与单位','Specifications and units'),t('按产品形态核对适用的规格说明','Check the specification for each product form'),v.specifications],
      [t('质量管理','Quality management'),t('区分规格要求与批次结果','Distinguish requirements and batch results'),v.quality],
      [t('资料中心','Document library'),t('查找资料原文与适用版本','Find originals and applicable editions'),v.base],
      [t('技术咨询','Technical enquiry'),t('整理要向技术人员确认的问题','Prepare questions for the technical team'),v.contact],
    ]}/>
  </>
}

function Study({data,v}:ViewProps & {v:LibraryView}) {
  const {part,t,en} = data
  const lead = part('rd25-lead'),example = part('rd25-example'),check = part('rd25-check')
  const [before,after] = lines(example?.body)
  return <>
    {lead && <section className="tx-storyhead pad" {...lead.props}>
      <div className="tx-std"><Tag a={t('技术与质量','Technology and quality')} b={t('技术专题','Technical feature')}/>
        <h1><Break text={lead.title}/></h1>{lead.body && <p>{lead.body}</p>}</div>
      <figure><Diagram/></figure>
    </section>}
    {example && <section className="pad section tx-readbody" {...example.props}>
      <div className="tx-ttl"><SectionHead a={t('资料对照','Comparing documents')} b={example.title}/>{before && <p>{before}</p>}</div>
      <div><ComparisonTable caption={t('虚构样例　/　仅演示阅读方法','Fictional example / Reading practice only')}
        headers={en?['Record','Value','Basis','Method']:['资料','数值','计量基础','方法']}
        rows={en?[['Record A','10 %','Mass fraction','Method A'],['Record B','10 %','Volume fraction','Method B']]:
          [['记录 A','10 %','质量分数','方法甲'],['记录 B','10 %','体积分数','方法乙']]}/>
        {after && <p>{after}</p>}</div>
    </section>}
    {check && <section className="pad section tx-split tx-wash" {...check.props}>
      <SectionHead a={t('比较前','Before comparing')} b={check.title}/><div><Notes body={check.body}/></div>
    </section>}
    <Related v={v}/>
  </>
}

function Quality({data,v}:ViewProps & {v:LibraryView}) {
  const {part,t,to,links,pageHref} = data
  const lead = part('rd26-lead'),check = part('rd26-check'),ask = part('rd26-ask')
  const checkId = check?.props.id ?? 'rd-checks'
  const news = to(t('看到体系认证信息','Can certification'),pageHref('RD92'))
  return <>
    {lead && <section className="tx-qual pad fit" {...lead.props}>
      <article><Tag a={t('技术与质量','Technology and quality')} b={t('资料核对','Checking documents')}/>
        <h1 className="hd">{lead.title}<i/></h1>{lead.body && <p>{lead.body}</p>}
        {check && <Action link={to(t('查看批次复核指南','Batch review guide'),'#'+checkId)} arrow/>}
      </article><aside><Diagram quality/></aside>
    </section>}
    {check && <section className="pad section tx-checks" {...check.props} id={checkId}>
      <SectionHead a={t('核对顺序','Checks in order')} b={check.title}/>
      <div>{lines(check.body).map((line,i)=>{
        const [label,title,description] = cells(line)
        return <article key={i}><small>{ordinal(i)}　/　{label}</small><h3>{title}</h3><p>{description}</p></article>
      })}</div>
    </section>}
    {ask && <section className="pad section tx-ask" {...ask.props}>
      <div className="tx-q"><span>Q</span><h2>{visibleLink(news)?<a {...linkAttributes({...news,label:ask.title})}>{ask.title}</a>:ask.title}</h2></div>
      <div className="tx-a"><span>A</span><article>{ask.body && <p>{ask.body}</p>}
        <Action link={to(t('查看交付验收指南','Delivery acceptance guide'),appendParams(links.selection,{step:'acceptance'}))} arrow/>
      </article></div>
    </section>}
    <Related v={v}/>
  </>
}

function Announcement({data}:ViewProps) {
  const {part,t,to,links,preview} = data
  const lead = part('rd92-lead'),systems = part('rd92-systems'),files = part('rd92-documents')
  if (!lead) return null
  const href = appendParams(links.research,{view:'RD92'})
  const story = preview ? ruilaiStories.find(item=>item.scene==='RD92') : links.qualityStory
  const published = newsDate(story?.publishedAt), event = newsDate(story?.eventDate)
  const systemsList = data.research?.certificates
  return <>
    <section className="pad cp-nav-back flex">
      <Go link={to(t('新闻中心','News'),links.news)} className="row"><Back/>{t('新闻中心','News')}</Go>
      <ResearchTools lang={data.lang} href={!preview?href:undefined}/>
    </section>
    <section className="pad cp-read" {...lead.props}>
      <aside><Label a={part('rd26-lead')?.title || t('质量管理','Quality management')} b={published}/>
        <div>{data.site.shortName || data.site.name}</div></aside>
      <article><h1><Break width={4} text={lead.title}/><i className="cp-stop"/></h1>
        {lead.body && <p>{lead.body}</p>}</article>
    </section>
    {!!systemsList?.length && <section className="pad"><div className="cp-iso">
      {systemsList.map(({id,certCode,title})=><div key={id}>
        <small>{t('证书编号','Certificate number')}</small><strong>{certCode}</strong><h3>{title}</h3></div>)}
    </div></section>}
    <section className="pad section cp-prose">
      <aside>{event && <div><small>{t('消息落款','Statement date')}</small><b>{event}</b></div>}
        {published && <div><small>{t('发布日期','Published')}</small><b>{published}</b></div>}</aside>
      <article>
        {[systems,files].map(row=>row && <React.Fragment key={row.block.key}>
          <h2 {...row.props}>{row.title}</h2><p>{row.body}</p></React.Fragment>)}
        <Action link={to(t('前往技术与质量','Technology and quality'),links.research)}/>
        <div className="cp-credit">{data.site.name}</div>
      </article>
    </section>
  </>
}

export function Research({data}:ViewProps) {
  const v = libraryView({...data,data})
  if (data.view==='RD92') return <Announcement data={data}/>
  return <ReturnFocus className="rd-tech tech">
    {data.view==='RD25'?<Study data={data} v={v}/>:data.view==='RD26'?<Quality data={data} v={v}/>:
      data.view==='RD27'?<Specifications data={data} v={v}/>:data.view==='RD29' && v.preview && !v.en?<Guide v={v}/>:
        ['RD28','RD52','RD53'].includes(String(data.view))?<DocumentLibrary v={v}/>:<Index data={data} v={v}/>}
  </ReturnFocus>
}
