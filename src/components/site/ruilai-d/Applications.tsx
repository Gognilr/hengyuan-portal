import React from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { ruilaiAsset } from '../../../lib/design/ruilai-assets'
import { productLinkRoot } from '../../../lib/site/product-routes'
import { supplyLabel } from '../../../lib/site/applications'
import type { ApplicationSections } from '../../../lib/site/ruilai-application'
import type { ApplicationLinks } from '../roles/models'
import { articles, labels, introQuestions, keys, narratives, questionNames } from './ApplicationCopy'
import { LineArt, Wave } from './ApplicationArt'
import { designIndex, Molecule, ordinal, Quiet, Tag, technicalContact } from './CatalogueParts'
import { Icon, Threads } from './Icon'
import type { RuilaiLinks } from './model'
import { ReturnFocus } from './ReturnFocus'

type Props = {links:RuilaiLinks;lang:Locale}
type Application = ApplicationLinks & {sections?:ApplicationSections}
type DetailProps = Props & {application:Application}
type Use = NonNullable<RuilaiLinks['uses']>[number]
type Link = {href?:string;title:string;text?:string}
const steps = ['sample','batch','conditions','acceptance']
const stage = (item:Pick<Use,'slug'>) => steps.findIndex(key=>item.slug==='applications/'+key)
const lineBreak = (text:string) => {
  return text.split(/<br>|\r?\n/).map((line,i)=><React.Fragment key={i}>{!!i && <br/>}{line}</React.Fragment>)
}
const tone = (i:number) => ({'--tone':narratives[i][5]} as React.CSSProperties)

function stories(links:RuilaiLinks) {
  return [links.wind,links.yacht,links.coating].flatMap((href,i)=>{
    const use = links.uses?.find(row=>row.href===href)
    return use ? [{use,i}] : []
  })
}

export function selectionPage(links:RuilaiLinks,step:string) {
  const i = steps.indexOf(step)
  if (i < 0) return
  const pages = links.uses?.filter(row=>stage(row)===i)
  return pages?.length===1 ? pages[0] : undefined
}

function questions(links:RuilaiLinks) {
  return steps.map((step,i)=>{
    const page = selectionPage(links,step)
    return {title:page?.title || questionNames[i],text:page?.summary || introQuestions[i],
      href:page?.href ?? (links.selection && links.selection+'&step='+step)}
  })
}

function Rows({items}:{items:Link[]}) {
  return <div className="ui-rows">{items.filter(row=>row.href).map(({title,text,href},i)=>
    <div key={href}><small>{ordinal(i)}</small>
      <b><a className="rd-row-link" href={href}>{title}</a></b><span>{text}</span><Icon name="ne"/>
    </div>)}</div>
}

function ProductLinks({application,links,lang}:{application:ApplicationLinks}&Props) {
  const en = lang==='en'
  const origin = links.products?.split('?')[0].replace(/\/products$/,'')
  const products = application.products.filter(row=>origin && productLinkRoot(row.href,lang,row.formKey)===origin)
  return <div>{products.map(row=>{
    const i = designIndex(links,row.href)
    return <a className="tx-match" id={'rd-origin-match-'+row.id+(row.formKey?'-'+row.formKey:'')} key={row.href} href={row.href}>
      {i>=0 && i<4 && <Molecule index={i}/>}
      <article>
        <small>{row.formKey ? row.productName+'　/　'+row.formKey : en?'Products':'化工产品'}</small>
        <h3>{row.title}{products.some(other=>other.id!==row.id && other.title===row.title) && ' #'+row.id}</h3>
        {!row.service && <p>{supplyLabel(row.supplyState,lang)}</p>}
      </article>
      <Icon name="ne"/>
    </a>
  })}
  {!products.length && links.products && <div className="tx-absent">
    <Icon name="doc"/><div>
      <p>{en?'View other products in the catalogue.':'这篇选型指南仍可阅读。其他产品请在产品目录中查找。'}</p>
      <Quiet href={links.products}>{en?'Products':'查看产品目录'}</Quiet>
    </div></div>}
  </div>
}

function OtherUses({items,lang}:{items:readonly Use[];lang:Locale}) {
  const en = lang==='en'
  if (!items.length) return null
  return <section className="sv-rel pad section">
    {items.map((row,i)=><article key={row.id}>
      <div className="flex"><Tag a={ordinal(i)} b={en?'Applications':'使用阶段'}/><Icon name="ne"/></div>
      <h2><a id={'rd-origin-app-'+row.id} className="rd-row-link" href={row.href}>{row.title}</a></h2>
      <p>{row.summary}</p>
      <div className="sv-flow">{en?'View details':'查看详情'}　#{row.id}<Icon name="ar"/></div>
    </article>)}
  </section>
}

export function ApplicationDirectory({links,lang}:Props) {
  const en = lang==='en'
  const cards = en ? [] : stories(links)
  const others = links.uses?.filter(row=>!cards.some(card=>card.use.id===row.id) &&
    (en || stage(row)<0 || links.uses?.some(other=>other.id!==row.id && stage(other)===stage(row)))) ?? []
  return <ReturnFocus className="rd-apps rd-use-section tech">
    <section className="tx-aplead pad">
      <Tag a={en?'Applications':'材料应用'} b={en?'By application':'行业故事'}/>
      <div className="flex"><h1 className="hd">{en?'By application':'按应用查找'}<i/></h1>
        <Quiet href={links.products} straight>{en?'Products':'按产品查找'}</Quiet></div>
    </section>
    {!!cards.length && <>
      <section className="pad tx-tales">
        {cards.map(({use,i})=><article key={use.id} style={tone(i)}>
          <img className="shot bleed" src={ruilaiAsset(narratives[i][3])} alt=""/>
          <div className="flex"><span><em>{ordinal(i)}</em>　{use.title}</span><Icon name="ne"/></div>
          <h3><a id={'rd-origin-app-'+use.id} href={use.href} className="rd-row-link">{lineBreak(use.summary || use.title)}</a></h3>
        </article>)}
      </section>
      <section className="pad tx-disclaimer">行业影像与应用路径仅作说明，不代表瑞来实际供货。</section>
    </>}
    <OtherUses items={others} lang={lang}/>
    {!en && <section className="pad section tx-split tx-wash">
      <div className="tx-ttl"><Tag a="选型指南"/><h2 className="hd">带着问题查<i/></h2></div>
      <div><Rows items={questions(links)}/></div>
    </section>}
    {links.products && <section className="pad section tx-lookup">
      <h2>{en?'Product name or CAS number':'已有品名或 CAS 号？'}</h2>
      <article>
        <form action={links.products.split('?')[0]} method="get" className="tx-find flex">
          {en && <input type="hidden" name="lang" value="en"/>}
          <input type="search" maxLength={128} name="q" placeholder={en?'Product name or CAS number':'输入品名或 CAS 号'}
            aria-label={en?'Product name or CAS number':'输入品名或 CAS 号'}/>
          <button type="submit" aria-label={en?'Search':'搜索'}><Icon name="search"/></button>
        </form>
        <div><Quiet href={links.specifications}>{en?'Product specification':'产品规格'}</Quiet>
          <Quiet href={links.inquiry ?? links.contact}>{en?'Product enquiry':'产品咨询'}</Quiet></div>
      </article>
    </section>}
  </ReturnFocus>
}

function Film({application,links,lang,index}:{application:Application;index:number}&Props) {
  const cards = stories(links)
  const position = cards.findIndex(row=>row.use.id===application.id)
  const next = cards.length>1 ? cards[(position+1)%cards.length] : undefined
  const [,,sub,cover,art,,ribbon,question,body,l1,d1,l2,d2,q2,explain,tip] = narratives[index]
  const {lead,feature,chapter,path:route} = application.sections ?? {}
  const coating = index===2
  const maleic = application.products.find(row=>row.href===links.maleic && !row.formKey && !row.service)
  const material = maleic?.title || '顺酐'
  const path = route?.items.length ? route.items : [
    {title:'化工原料',body:material},{title:'树脂体系',body:coating?'醇酸树脂':'不饱和聚酯树脂'},
    {title:coating?'涂层应用':'复合材料应用',body:application.title}]
  const notes = feature?.items.length ? feature.items : [{title:l1,body:d1},{title:l2,body:d2}]
  return <div className={'tx-film tx-f'+index} style={tone(index)}>
    <section className="pad tx-cinema fit">
      <img className="shot bleed" src={ruilaiAsset(cover)} alt=""/><div className="tx-fade bleed"/>
      <div className="tx-chapter flex">
        <Tag a="材料应用" b={application.title}/><span><i>{ordinal(position)}</i>　/　{ordinal(cards.length-1)}</span>
      </div>
      <article><h1>{lineBreak(lead?.title || application.title)}</h1><p>{lead?.body || application.summary || sub}</p></article>
      <div className="tx-filmfoot flex">
        <a className="row" href="#reading"><i className="circle"><Icon name="down"/></i>阅读故事</a>
        <span>行业影像　/　{application.title}</span>
      </div>
    </section>
    <section className="pad section tx-reading" id="reading" tabIndex={-1}>
      <article><Tag a="材料剖面" b={feature?.eyebrow || ribbon}/><h2>{lineBreak(feature?.title || question)}</h2>
        <p className="rd-application-copy">{application.body || feature?.body || body}</p>
        {application.body && feature?.body && <p className="rd-application-copy">{feature.body}</p>}</article>
      <figure><Wave index={index}/><figcaption>结构示意　/　非等比</figcaption></figure>
      <div className="tx-twos">{notes.map((item,j)=>
        <div key={j}><em>{ordinal(j)}</em><b>{item.title}</b><span>{item.body}</span></div>)}</div>
    </section>
    <section className="pad section tx-art">
      <figure><img className="shot" src={ruilaiAsset(art)} alt="" loading="lazy"/><figcaption>行业示意影像</figcaption></figure>
      <article><Tag a={chapter?.eyebrow || '原料的去向'} b={route ? maleic?.title : material}/><h2>{chapter?.title || q2}</h2>
        {chapter ? <>{chapter.body && <p>{chapter.body}</p>}{chapter.caption && <p>{chapter.caption}</p>}</> : <><p>{explain}</p><p>{tip}</p></>}
        <Quiet id="rd-origin-maleic" href={maleic?.href} straight>了解{material}</Quiet></article>
    </section>
    <section className="pad section tx-trail">
      <div className="flex"><h2 className="hd">{route?.title || '材料路径'}<i/></h2><span className="desk"><Quiet href={links.applications}>按应用查找</Quiet></span></div>
      {route?.body && <p>{route.body}</p>}
      <div className="tx-route">{path.map((item,j)=>
        <article key={j}><small>{ordinal(j)}　/　{item.title}</small><h3>{item.body}</h3>
          {j===0 && (!route || maleic) && <Molecule index={0}/>}{j<path.length-1 && <Icon name="ar"/>}</article>)}</div>
      <p>仅介绍一种行业应用路径。图片展示行业场景，不代表瑞来供货、客户关系或成品性能。</p>
      {application.products.some(row=>row.href!==maleic?.href) &&
        <ProductLinks application={application} links={links} lang={lang}/>}
    </section>
    {next && <a className="tx-next pad fit" href={next.use.href}>
      <img className="shot bleed" src={ruilaiAsset(narratives[next.i][3])} alt="" loading="lazy"/>
      <article><Tag a="下一篇" b={next.use.title}/><h2>{next.use.summary || next.use.title}</h2></article>
      <i className="circle"><Icon name="ar"/></i>
    </a>}
  </div>
}

export function SelectionGuide({links,step,application}:{links:RuilaiLinks;step?:string;application?:Application}) {
  const i = Math.max(0,steps.indexOf(step ?? ''))
  const [title,body,r1,r2,r3,ask,answer] = articles[i]
  const {lead,feature,questions:faq} = application?.sections ?? {}
  const notes = feature?.items.length ? feature.items : [r1,r2,r3].map(([title,body])=>({title,body}))
  const replies = faq?.items.length ? faq.items : faq?.body ? [faq] : [{title:ask,body:answer}]
  const next = (i+1)%4
  const pages = questions(links)
  const more = [{title:'质量管理',text:'查看资料核对顺序',href:links.quality},
    {title:'选型指南',text:pages[next].title,href:pages[next].href}]
  return <ReturnFocus className="rd-apps rd-use-section tech">
    <section className="tx-diaghead pad tx-wash">
      <article>
        <Tag a="材料应用" b={lead?.eyebrow || labels[i]}/><h1 className="hd">{lead?.title || application?.title || pages[i].title}<i/></h1>
        <p>{lead?.body || application?.summary || pages[i].text}</p>
        <div className="tx-progress row">
          <strong>{ordinal(i)}</strong><i style={{'--pc':25*(i+1)+'%'} as React.CSSProperties}/>04
        </div>
      </article>
      <figure><LineArt index={i}/></figure>
    </section>
    <div className="ui-tabs pad">
      {pages.map((page,j)=><span key={steps[j]} className={i===j?'selected':''}>
        <a href={page.href} aria-current={i===j?'page':undefined}>{page.title}</a></span>)}
    </div>
    <section className="pad section tx-guide">
      <div className="tx-ttl"><Tag a="选型指南" b={feature?.eyebrow || keys[i]}/><h2>{lineBreak(feature?.title || title)}</h2>
        <p className="rd-application-copy">{application?.body || feature?.body || body}</p>
        {application?.body && feature?.body && <p className="rd-application-copy">{feature.body}</p>}</div>
      <div className="tx-notes">{notes.map((item,j)=>
        <article key={j}><em>{ordinal(j)}</em><div><h3>{item.title}</h3><p>{item.body}</p></div></article>)}</div>
    </section>
    {!!faq?.items.length && <div className="pad tx-ttl">
      <h2>{faq.title}</h2>{faq.body && <p className="rd-application-copy">{faq.body}</p>}
    </div>}
    {replies.map((item,j)=><section className="pad section tx-ask" key={j}>
      <div className="tx-q"><span>Q</span><h2>{item.title}</h2></div>
      <div className="tx-a"><span>A</span><article><p>{item.body}</p>
        {j===replies.length-1 && <Quiet id="rd-origin-technical" straight href={technicalContact(links) ?? links.contact}>咨询技术问题</Quiet>}</article></div>
    </section>)}
    <section className="pad section tx-more">
      {application ? <ProductLinks application={application} links={links} lang="zh"/> :
        <div><Quiet href={links.applications}>按应用查找</Quiet></div>}
      <div><Rows items={more}/></div>
    </section>
  </ReturnFocus>
}

function applicationView({application,lang,links}:DetailProps) {
  const current = links.uses?.find(item=>item.id===application.id && item.href===application.href)
  const film = current && lang==='zh' && stories(links).find(row=>row.use.id===current.id)
  const i = current && lang==='zh' ? stage(current) : -1
  return {film,step:i>=0 ? steps[i] : undefined}
}

// Only the application component owns these projected sections. A sitemap or
// another branded page can use the same display kinds without consuming them.
export function applicationBlockKeys(body:React.ReactNode) {
  if (!React.isValidElement<DetailProps>(body) || body.type!==ApplicationDetail) return
  const {film,step} = applicationView(body.props)
  const {lead,feature,chapter,path,questions} = body.props.application.sections ?? {}
  const faq = questions?.items.length || questions?.body ? questions : undefined
  const sections = film ? [lead,feature,chapter,path] : step ? [lead,feature,faq] : []
  return new Set(sections.flatMap(section=>section ? [section.key,...section.items.map(item=>item.key)] : []))
}

export function ApplicationDetail(props:DetailProps) {
  const {application,lang,links} = props
  const {film,step} = applicationView(props)
  if (film) return <ReturnFocus className="rd-apps rd-use-section tech">
    <Film application={application} lang={lang} links={links} index={film.i}/>
  </ReturnFocus>
  if (step) return <SelectionGuide application={application} step={step} links={links}/>
  const en = lang==='en'
  return <ReturnFocus className="rd-apps rd-use-section tech">
    <section className="pad ui-lead fit">
      <Threads/><article><Tag a={en?'Applications':'材料应用'} b={'#'+application.id}/>
        <h1 className="hd">{application.title}<i/></h1>{application.summary && <p>{application.summary}</p>}</article>
    </section>
    <section className="pad section tx-split">
      <div className="tx-ttl"><Tag a={en?'Selection guide':'选型指南'}/>
        <h2><Quiet href={links.applications}>{en?'By application':'按应用查找'}</Quiet></h2></div>
      <div>
        {application.body && <p className="rd-application-copy">{application.body}</p>}
        <ProductLinks application={application} links={links} lang={lang}/>
      </div>
    </section>
  </ReturnFocus>
}
