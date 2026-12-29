import React, { useEffect, useRef, type ComponentProps } from 'react'
import Link from 'next/link'
import type { GroupSearch } from '../group-d/GroupSearch'
import { materialGroups, type MaterialGroup } from '../search-model'
import { isPublicPath } from '../links'
import { ruilaiAsset } from './assets'
import { Icon, Threads } from './Icon'
import { Tag, ordinal, targetHref } from './CatalogueParts'
import type { RuilaiLinks } from './model'

type Props = Omit<ComponentProps<typeof GroupSearch>,'menu'|'dateOrder'|'changeOrder'|'type'|'types'|'filter'> & {
  links:RuilaiLinks
  materialGroup:MaterialGroup
  filter:(group:MaterialGroup)=>void
}

function Highlight({text,term}:{text:string;term:string}) {
  const start = text.toLowerCase().indexOf(term.toLowerCase())
  if (start<0 || !term) return <>{text}</>
  return <>{text.slice(0,start)}<mark>{text.slice(start,start+term.length)}</mark>{text.slice(start+term.length)}</>
}

export function RuilaiSearch(p:Props) {
  const en = p.lang==='en'
  const t = (zh:string,english:string)=>en?english:zh
  const title = t('站内搜索','Site search')
  const links = p.links
  const solid = links.solid
  const products = links.products
  const popular = [
    [links.maleic,t('顺酐','Maleic anhydride'),links.maleicIdentity?.cas],
    [links.solid,t('固酐','Solid form'),t('固态顺酐','Solid maleic anhydride')],
    [targetHref(links.resources,undefined,'msds'),t('安全资料','Safety information'),'SDS'],
    [links.specifications,t('规格与单位','Specifications and units'),t('核对指南','Review guide')],
  ].filter(([href])=>isPublicPath(href))
  const suggestions = [
    links.solid && t('固酐','Solid form'),links.maleic && t('顺酐','Maleic anhydride'),
    links.specifications && t('产品规格','Specifications'),links.culture && t('企业文化','Culture'),
  ].filter(Boolean)
  const labels = en ? {all:'All',product:'Products',technical:'Technical documents',other:'Other'}
    : {all:'全部',product:'产品',technical:'技术资料',other:'其他'}
  const data = p.data
  const exactLink = useRef<HTMLAnchorElement>(null)
  const pending = useRef<string | null>(null)
  const name = p.term.normalize('NFKC').toLowerCase()
  const matching = data && data.total===data.results.length ? data.results.filter(hit=>
    hit.type==='product' && hit.title.normalize('NFKC').trim().toLowerCase()===name) : []
  const exact = matching.length===1 ? matching[0] : undefined
  // Enter may precede the debounced reply. Follow only the actual validated
  // search result, using the same Link and return behaviour as a click.
  useEffect(()=>{
    if (!p.submitEnabled || pending.current!==p.term) pending.current=null
    if (!data || !pending.current) return
    pending.current=null
    if (exactLink.current?.closest('dialog[open]')) exactLink.current.click()
  },[data,p.submitEnabled,p.term])
  // Resolve only an included result to a published subview of its own
  // section. Return focus to that exact link after a back navigation.
  function destination(href:string) {
    const term = p.term.normalize('NFKC').trim().toLowerCase()
    const section = (link?:string)=>link?.split(/[?#]/,1)[0]
    if (links.prices && section(links.prices)===section(href) && /^(?:产品价格|价格查询|价格|参考报价|报价|product prices|prices?|pricing|quotes?)$/.test(term)) return links.prices
    if (href===links.procurement) {
      if (links.supplies && /物资采购|supplies procurement/.test(term)) return links.supplies
      if (links.raw && /原料采购|raw material procurement/.test(term)) return links.raw
    }
    if (href===links.contact && links.inquiry && /咨询清单|enquiry checklist/.test(term)) return links.inquiry
    return href
  }
  const clear = () => {p.update('');p.input.current?.focus()}
  return <div className="rd-results">
    <section className="pad sv-search fit"><Threads/>
      <button type="button" className="sv-close" onClick={p.dismiss} aria-label={t('关闭搜索','Close search')}><Icon name="close"/></button>
      <article><Tag a={t('瑞来新材料','Ruilai')} b={t('站内检索','Search')}/>
        <h1 id={p.titleId} className="hd">{title}<i/></h1>
        <form className="sv-query flex" role="search" onSubmit={event=>{
          event.preventDefault()
          if (!p.submitEnabled) return
          if (exactLink.current) exactLink.current.click()
          else {
            pending.current=data ? null : p.term
            p.submit()
          }
        }}>
          <input type="search" ref={p.input} value={p.query} aria-label={title} maxLength={120}
            placeholder={t('输入品名、CAS 号或关键词','Enter a product, CAS number or keyword')} autoComplete="off"
            onChange={event=>p.update(event.currentTarget.value)} onCompositionStart={()=>p.composition(true)}
            onCompositionEnd={event=>{p.composition(false);p.update(event.currentTarget.value)}}/>
          <button aria-label={title} disabled={!p.submitEnabled}><Icon name="search"/></button>
        </form>
        {!!suggestions.length && <div className="sv-pop row"><small>{t('常用查询','Popular')}</small>
          {suggestions.map(word=>word && <button key={word} type="button" onClick={()=>{
            p.filter('all');p.update(word);p.input.current?.focus()
          }}>{word}</button>)}
        </div>}
      </article>
    </section>
    <div className={p.term && !data ? 'pad sv-status' : 'rd-hidden'} role="status">{p.status}</div>
    {!p.term && !!popular.length && <section className="pad section sv-popular">
      <div><h2>{t('热门入口','Popular links')}</h2><div className="ui-rows">
        {popular.map(([href,name,note],i)=>isPublicPath(href) && <div key={href}><small>{ordinal(i)}</small>
          <b><Link href={href} prefetch={false} onNavigate={()=>p.navigate(href)}>{name}</Link></b>
          <span>{note}</span><Icon name="ne"/></div>)}
      </div></div>
      {solid && <figure><img src={ruilaiAsset('R-M24')} alt=""/>
        <figcaption className="flex"><Link href={solid} prefetch={false} onNavigate={()=>p.navigate(solid)}>
          {t('固酐　 /　 形态意象','Solid form　 /　 Concept illustration')}</Link><Icon name="ne"/></figcaption>
      </figure>}
    </section>}
    {data?.counts && data.counts.all>0 && <div className="ui-tabs pad">
      {materialGroups.map(key=><span key={key} className={p.materialGroup===key?'selected':''}>
        <button type="button" aria-pressed={p.materialGroup===key} onClick={()=>{pending.current=null;p.filter(key)}}>
          {labels[key]} {data.counts?.[key]}
        </button>
      </span>)}
    </div>}
    {!!data?.results.length && <section className="pad section sv-results">
      {data.results.map(hit=><article key={hit.href}>
        <Tag a={hit.type==='product'?t('化工产品','Products'):hit.badge}/>
        <h3><Link ref={hit===exact?exactLink:undefined} prefetch={false} href={destination(hit.href)}
          onNavigate={()=>p.navigate(destination(hit.href))}>{hit.title}</Link></h3>
        {hit.subtitle && <p><Highlight text={hit.subtitle} term={p.term}/></p>}<Icon name="ne"/>
      </article>)}
      {p.totalPages>1 && <div className="buttons">
        {data.page>1 && <button onClick={()=>p.changePage(data.page-1)}>{t('上一页','Previous')}</button>}
        <span>{data.page} / {p.totalPages}</span>
        {data.page<p.totalPages && <button onClick={()=>p.changePage(data.page+1)}>{t('下一页','Next')}</button>}
      </div>}
    </section>}
    {data && !data.results.length && <section className="pad section sv-nil">
      <h2 className="hd">{t('未找到','No results for ')}“{p.term}”<i/></h2>
      <p>{t('试试完整的 CAS 号，或换用中文品名。','Try the full CAS number or the product name.')}
        {links.products && t('也可以直接浏览产品目录。',' You can also browse the catalogue.')}</p>
      <div className="buttons">
        {products && <Link className="cta red" href={products} prefetch={false} onNavigate={()=>p.navigate(products)}>
          {t('查看产品','Products')}<Icon name="ar"/></Link>}
        <button className="quiet" type="button" onClick={clear}>{t('清除搜索','Clear search')}<Icon name="close"/></button>
      </div>
    </section>}
  </div>
}
