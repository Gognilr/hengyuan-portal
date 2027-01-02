import React from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { ruilaiAsset } from '../../../lib/design/ruilai-assets'
import type { readIndustryProduct } from '../../../lib/site/industry-read'
import { supplyLabel } from '../../../lib/site/applications'
import { headlineParts } from '../../../lib/site/editorial-lines'
import { designIndex, designs, formulaLabel, illustration, Library, ordinal, Quiet, Tag, targetHref } from './CatalogueParts'
import { checks, englishChecks, intro, story } from './DetailCopy'
import { DetailFigure } from './DetailFigure'
import { Icon, Threads } from './Icon'
import type { RuilaiLinks } from './model'
import { ReturnFocus } from './ReturnFocus'

type Industry = NonNullable<Awaited<ReturnType<typeof readIndustryProduct>>>
type Props = {
  links:RuilaiLinks;lang:Locale;industry:Industry;slug:string;back:string;summary?:string|null
  classicName?:boolean;subtitle?:string|null;highlights?:readonly {title:string;detail:string}[]
  packaging?:string|null;picture?:{src:string;alt:string}|null;children:React.ReactNode
}

function pricing(href:string|undefined,product:Industry['product']) {
  if (!href) return
  const [path,query] = href.split('#')[0].split('?')
  const params = new URLSearchParams(query)
  params.set('quoteProduct',String(product.id))
  if (product.formKey) params.set('quoteForm',product.formKey)
  return path+'?'+params+'#pricing'
}

export function RuilaiDetail({links,lang,industry,slug,back,summary,classicName,subtitle,highlights,packaging,picture,children}:Props) {
  const en = lang==='en'
  const {product,delivery} = industry
  const formKey = product.formKey
  const selection = {slug,formKey}
  const i = designIndex(links,product.href)
  const design = designs[i]
  const solid = i===4
  const c5 = i===3
  const substance = delivery?.substance
  const cas = c5 ? undefined : substance?.cas
  const formula = c5 ? undefined : formulaLabel(substance?.formula)
  const matches = design && cas && design.cas===cas && (!formula || design.formula===formula)
  const name = classicName && design ? design[lang] : product.title
  const [first,last] = headlineParts(name,0,en && i===0 ? 1 : 0)
  const image = picture===undefined ? illustration(i) : picture?.src
  const caption = picture?.alt || (c5 ? en?'C5 lettering':'品名字形示意' : solid
    ? en?'Concept illustration':'固态形态意象　/　非实物照片' : en?'Molecular illustration':'分子结构示意')
  const secondary = en ? cas && 'CAS '+cas : design?.en || substance?.name
  const alternate = delivery?.choices.find(choice=>choice.href===(solid ? links.maleic : links.solid))
  const contact = targetHref(links.inquiry ?? links.contact,selection)
  const documents = targetHref(links.resources,selection)
  const next = solid ? '#delivery' : i===0 && alternate ? alternate.href : contact
  const description = (formKey ? delivery?.inquiry : summary?.trim()) ||
    (en ? i===0 && 'Maleic anhydride is a raw material used to make certain polyester resins.' : intro[i])
  const facts = c5
    ? [[en?'Product':'品名',name],[en?'English name':'英文标识','C5'],[en?'Identification':'识别依据',en?'Product composition':'产品组成']]
    : [[en?'CAS number':'CAS 号',cas],[en?'Formula':'分子式',formula],
      [en?'Molar mass':'摩尔质量',matches ? design.mass : undefined]]
  const formChecks = formKey && [
    [en?'Packaging':'包装与计量',delivery?.packaging],
    [en?'Enquiry':'交付确认',delivery?.inquiry],
  ].flatMap(([label,value])=>value ? [[label,value] as const] : [])
  const questions = formChecks?.length ? formChecks : !formKey && highlights?.length
    ? highlights.map(({title,detail})=>[title,detail] as const) : en ? englishChecks : checks[i]
  const app = product.applications.find(row=>row.href===links.wind &&
    links.uses?.some(use=>use.id===row.id && use.href===row.href))
  const action = [app?.href,targetHref(links.specifications,selection),targetHref(links.resources,selection),contact,alternate?.href][i]
  const template = en ? i===0 && ['R-M04','Applications','How a blade<br>takes shape',
    'Explore the link between polyester resins and glass fibres.','Read the story'] : story[i]
  const source = i===0 ? app : undefined
  const storyTitle = source?.title || (!formKey && subtitle?.trim()) || (formKey && alternate?.title) || (template && template[2])
  const storyText = source?.summary || (formKey ? delivery?.inquiry : summary?.trim()) || (template && template[3])
  const more = [
    {href:links.quality,title:en?'Quality':'质量管理',text:en?'Documents and methods':'文件与检验依据'},
    {href:targetHref(links.resources,selection),title:en?'Documents':'资料中心',text:en?'Find documents':'按品名查找资料'},
  ].filter(row=>row.href)
  return <ReturnFocus className={'rd-detail'+(en?' r82':'')}>
    <section className={'pid pad fit i'+i+(image?'':' p-simple')}>
      <Threads/><div className="p-orbit"/>
      <article>
        <Tag a={en?'Chemical products':'化工产品'} b={en ? i===0?'01 / 04':undefined : design?.term || substance?.name}/>
        <h1 className="hd">{last ? <>{first.trimEnd()}<br/>{last}</> : name}<i/></h1>
        {secondary && <div className="pid-en">{secondary}</div>}
      </article>
      <DetailFigure src={image} lang={lang} title={name} alt={picture?.alt} caption={caption} formula={formula}
        cas={cas} molecule={!picture && i>=0 && i<3} maleic={!picture && i===0}/>
      <div className="pid-info">
        {description && <p>{description}</p>}
        <div className="buttons">
          <a id={documents?'rd-origin-documents':undefined} href={documents ?? '#documents'} className="cta red">{en?'Documents':'产品资料'}<Icon name="doc"/></a>
          <Quiet href={next}>{solid ? en?'Delivery':'核对交付条件' : i===0 && alternate
            ? en?'Solid form':'了解固酐' : en?'Product enquiry':'产品咨询'}</Quiet>
        </div>
      </div>
    </section>
    <div className="p-strip pad">
      {facts.map(([key,value],j)=><div key={key}>{value && <><small>{key}</small>
        <strong>{value}{j===2 && !c5 && <> <small>g/mol</small></>}</strong></>}</div>)}
      <div><Quiet id={links.prices?'rd-origin-pricing':undefined} straight href={pricing(links.prices,product) ?? '#availability'}>{en?'Availability':'供应与价格'}</Quiet></div>
    </div>
    {questions && <section id="delivery" className="pad section p-detail" tabIndex={-1}>
      <div>
        <Tag a={en?'Product file':'产品档案'} b={en?'Before ordering':solid?'固酐':'采购前'}/>
        <h2 className="hd">{en?'What to check':solid?'交付确认':c5?'先核对组成':'规格核对'}<i/></h2>
        <p>{en?'Chemical identifiers describe the substance. Commercial specifications and current availability require separate confirmation.'
          :c5?'“碳五”为品名标识。具体化学式、CAS 号及用途需依据实际组分确认。'
          :solid?'产出信息不代表实时库存。下单前请与业务人员确认供应范围和交付时间。'
          :'物质标识用于识别产品。商品等级、供货范围与技术承诺以双方确认的文件为准。'}</p>
      </div>
      <div className="p-faq">{questions.map(([label,text],j)=>
        <div key={j}><small>{ordinal(j)}</small><div><h3>{label}</h3>
          {text && <p>{text}</p>}</div></div>)}</div>
    </section>}
    {action && image && template && storyTitle ? <section className="pad p-story section">
      <figure><img src={ruilaiAsset(template[0])} className="shot" loading="lazy" alt=""/></figure>
      <article>
        <Tag a={template[1]} b={en?'01':name}/>
        <h2>{storyTitle.split(/<br>|\r?\n/).map((line,j)=><React.Fragment key={j}>{!!j && <br/>}{line}</React.Fragment>)}</h2>
        {storyText && <p>{storyText}</p>}<Quiet id="rd-origin-story" href={action} straight>{template[4]}</Quiet>
      </article>
    </section> : !!more.length && <section className="p-other pad">
      <h2>{en?'Learn more about ':'继续了解'}{name}</h2>
      <div className="ui-rows">{more.map((row,j)=><div key={row.title}>
        <small>{ordinal(j)}</small><b><a className="rd-row-link" href={row.href}>{row.title}</a></b>
        <span>{row.text}</span><Icon name="ne"/></div>)}</div>
    </section>}
    <Library lang={lang} links={links} selection={selection} solid={solid}/>
    <div className="pad rd-record">
      <details id="availability">
        <summary>{supplyLabel(product.supplyState,lang)}</summary>
        {!formKey && packaging && <p>{packaging}</p>}
        {children}
      </details>
      <div className="flex">
        <Quiet href={back}>{en?'Back to results':'返回目录'}</Quiet>
        <Quiet href={links.supply}>{en?'Availability':'供应状态说明'}</Quiet>
      </div>
    </div>
  </ReturnFocus>
}
