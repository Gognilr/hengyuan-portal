import React from 'react'
import type { Locale, PortalLink } from '../../../lib/design/public-model'
import type { ResearchProduct, RuilaiResearchData } from '../../../lib/site/ruilai-corporate'
import { linkAttributes, visibleLink } from '../links'
import { field, type SearchParams } from '../operation-paths'
import { designIndex, ordinal, Tag, targetHref, technicalContact } from './CatalogueParts'
import { appendParams, Break, cells, lines, type CorporateView } from './CorporateParts'
import type { RuilaiLinks } from './model'
import { Icon } from './Icon'

export type LibraryProps = {lang:Locale;links:RuilaiLinks;sp:SearchParams;research?:RuilaiResearchData;data?:CorporateView}
export type LibraryView = ReturnType<typeof libraryView>

export function libraryView({lang,links,sp,research,data}:LibraryProps) {
  const en = lang==='en',preview = !!data?.preview
  const t = (zh:string,english:string)=>en?english:zh
  const base = data ? data.pageHref('RD28') ?? links.downloads : links.downloads
  const specifications = data ? data.pageHref('RD27') : links.specifications
  const quality = data ? data.pageHref('RD26') : links.quality
  const contact = technicalContact(links) ?? links.contact
  const products = [...(research?.products ?? [])]
  const order = (product:ResearchProduct)=>{
    const index = [links.maleic,links.solid,links.isobutane,links.propane,links.c5].indexOf(product.href)
    return index===-1?5:index
  }
  products.sort((a,b)=>order(a)-order(b))
  const requested = sp.product!==undefined || sp.form!==undefined
  const chosen = products.find(product=>product.slug===sp.product && product.form===sp.form)
  const selected = requested ? chosen : products[0]
  const to = (label:string,href?:string):PortalLink|undefined=>{
    if (data) return data.to(label,href)
    return href ? {label,href} : undefined
  }
  const types = [
    ['tds',t('规格书','TDS'),t('产品规格','Product specifications'),t('核对品级、指标与约定范围','Check grades, properties and agreed limits')],
    ['msds','SDS',t('安全资料','Safety data'),t('查阅对应的安全技术说明书','Read the applicable safety data sheet')],
    ['batch',t('检验报告','Inspection report'),t('批次报告','Batch reports'),t('复核具体批次的检验结果','Verify inspection results for a specific batch')],
  ].flatMap(([key,label,title,body])=>{
    const part = data?.part('rd16-'+key)
    if (data && !part) return []
    return [{key,label,title:part?.title ?? title,body:part?.body ?? body,part}]
  })
  return {data,lang,t,en,sp,links,products,chosen,requested,selected,preview,to,types,base,specifications,
    quality,contact,files:research?.files ?? [],withdrawn:research?.withdrawn}
}

export function forProduct(href:string|undefined,p?:ResearchProduct,kind?:string) {
  return targetHref(href,p && {slug:p.slug,formKey:p.form},kind)
}

export function SectionHead({a,b}:{a:string;b:string}) {
  return <div className="tx-ttl"><Tag a={a}/><h2 className="hd"><Break text={b}/>{!b.endsWith('？') && <i/>}</h2></div>
}

export function Rows({v,a,b,items,wash=false}:{v:LibraryView;a:string;b:string;items:(string|undefined)[][];wash?:boolean}) {
  const entries = items.flatMap(([title,body,href])=>{
    const link = title && v.to(title,href)
    return link && visibleLink(link) ? [{link,body}] : []
  })
  if (!entries.length) return null
  return <section className={'pad section tx-split'+(wash?' tx-wash':'')}>
    <SectionHead a={a} b={b}/><div><div className="ui-rows">{entries.map(({link,body},i)=><div key={i}>
      <small>{ordinal(i)}</small><b><a className="tx-cover-link" id={'rd-origin-reading-'+i} {...linkAttributes(link)}>{link.label}</a></b>
      <span>{body}</span><Icon name="ne"/>
    </div>)}</div></div>
  </section>
}

export function Notes({body}:{body:string}) {
  return <div className="tx-notes">{lines(body).map((line,i)=>{
    const [title,text] = cells(line)
    return <article key={i}><em>{ordinal(i)}</em><div><h3>{title}</h3>{text && <p>{text}</p>}</div></article>
  })}</div>
}

export function Search({v,hero=false}:{v:LibraryView;hero?:boolean}) {
  const {t,base,sp,preview} = v
  const label = hero?t('输入产品名称或 CAS 号','Product name or CAS number'):t('输入品名、CAS 号或资料名称','Product, CAS number or document')
  const [path,query] = (base || '').split('?')
  const disabled = preview || !path
  if (!base && !preview) return null
  return <form id="rd-file-search" className="tx-find flex" method="get" role="search" action={!disabled?path:undefined}>
    {!disabled && Array.from(new URLSearchParams(query),([name,value])=><input key={name} type="hidden" name={name} value={value}/>)}
    {!hero && ['product','form'].map(name=>field(sp[name]) && <input key={name} type="hidden" name={name} value={field(sp[name])}/>)}
    <input type="search" name="q" aria-label={label} placeholder={label} maxLength={128}
      defaultValue={hero?'':field(sp.q)} disabled={disabled}/>
    <button type="submit" aria-label={t('搜索','Search')} disabled={disabled}><Icon name="search"/></button>
  </form>
}

export function productsForTabs(v:LibraryView) {
  // Only the isolated design preview can show the five design subjects when
  // it has no live catalogue. No example owns a product URL or a document.
  if (!v.preview) return v.products
  return ['顺酐','固酐','异丁烷','丙烷','碳五'].map((name,i):ResearchProduct=>({
    id:0,title:v.t(name,['Maleic anhydride','Solid maleic anhydride','Isobutane','Propane','C5'][i]),
    slug:'',href:'',parent:'',produced:false,sheets:[],
  }))
}

export function Tabs({v,spec=false}:{v:LibraryView;spec?:boolean}) {
  const {base,sp,selected,chosen,t,preview} = v
  const items = productsForTabs(v)
  const root = spec ? v.specifications : appendParams(base,{q:field(sp.q),type:field(sp.type),
    language:field(sp.language),edition:field(sp.edition),order:sp.order==='desc'?'desc':undefined})
  const list:(ResearchProduct|undefined)[] = spec?items:[undefined,...items]
  if (!list.length) return null
  return <div className="ui-tabs pad">{list.map((item,i)=>{
    const selectedItem = preview ? (spec?i===1:v.data?.view==='RD52'?i===3:i===0) :
      spec ? item===selected : item===chosen && (!!chosen || !v.requested)
    const link = v.to(item?.title ?? t('全部产品','All products'),forProduct(root,item))
    return visibleLink(link) && <span key={i} className={selectedItem?'selected':undefined}>
      <a {...linkAttributes(link)} aria-current={selectedItem?'page':undefined}>{link.label}</a>
    </span>
  })}</div>
}

export function structure(v:LibraryView,product?:ResearchProduct) {
  const index = designIndex(v.links,product?.href)
  return index===4?0:index
}

export function Diagram({quality=false}:{quality?:boolean}) {
  const steel = React.useId()
  const fill = 'url(#'+steel+')'
  return <svg viewBox="0 0 600 415" fill="none" className="tx-diag" aria-hidden="true">
    <defs><linearGradient id={steel} x1="0" y1="0" x2=".45" y2="1">
      <stop stopColor="#fff"/><stop offset="1" stopColor="#8ca3b5" stopOpacity=".4"/>
    </linearGradient></defs>
    <g stroke="#a7b7c3" strokeWidth="1" fill="none">
      <path d="M0 205H600M300 0V415" strokeDasharray="5 8"/>
      <path d="M0 48H600M0 360H600M64 0V415M536 0V415" strokeOpacity=".46"/>
      <path d="M50 48H78M522 48H550M50 360H78M522 360H550M64 34V62M536 34V62M64 346V374M536 346V374" stroke="#566873"/>
    </g>
    {quality ? <g transform="translate(271 196) rotate(14)">
      {Array.from({length:6},(_,j)=><g key={j} transform={'translate('+j*12+' '+j*-7+')'}>
        <path d="M-128 -126H81L128 -79V166H-128Z" fill={j===5?'white':fill} stroke="#4e6171"/>
        <path d="M81 -126v47h47" fill={fill} stroke="#4e6171"/>
      </g>)}
      <g transform="translate(60 -35)">
        <path d="M-100 -89H16" stroke="#324a5a" strokeWidth="10"/>
        {Array.from({length:7},(_,j)=><path d={'M-100 '+(-47+j*24)+'H87'} key={j} stroke="#7e909e"/>)}
        <circle cx="95" cy="93" r="64" fill="#e72b1b"/><path d="M62 94l22 22 48 -50" stroke="#fff" strokeWidth="7"/>
      </g>
    </g> : <>
      {[279,139].map((y,i)=><g key={y} transform={'translate(306 '+y+') scale(1.19)'}>
        <path d="M-178 0L-25 -89L175 -3L27 91Z" stroke="#213b4b" fill={fill}/>
        <g transform="matrix(1 .43 -1 .575 -18 -65)"><path d="M0 0H75M0 14H35" stroke={i?'#ed3223':'#2d465b'} strokeWidth="7"/>
          <g stroke="#516678">
            {Array.from({length:7},(_,k)=><path d={'M0 '+(38+k*11)+'H160'} key={k}/>)}
            {[44,88,132].map(x=><path key={x} d={'M'+x+' 38v66'}/>)}
          </g>
        </g>
      </g>)}
      <path d="M94 140V280M339 248V387M514 136V277" stroke="#ed3223" strokeWidth="1.4" strokeDasharray="5 4"/>
    </>}
  </svg>
}

export function Related({v,spec=false}:{v:LibraryView;spec?:boolean}) {
  const {t} = v
  const target = spec ? v.selected : undefined
  return <Rows v={v} a={spec?t('后续查阅','Further reading'):t('继续查阅','Further reading')}
    b={spec?t('核对资料','Check documents'):t('相关资料','Related documents')} items={[
      [t('规格与单位','Specifications and units'),t('了解指标和计量基础','Understand properties and units'),v.specifications],
      [t('资料中心','Document library'),t('寻找对应版本和原文','Find the applicable edition and original'),forProduct(v.base,target)],
      [t('技术咨询','Technical enquiry'),t('整理需要确认的问题','Prepare your questions'),forProduct(v.contact,target)],
    ].slice(spec?1:0)}/>
}

export function ComparisonTable({caption,headers,rows}:{caption:string;headers:string[];rows:string[][]}) {
  return <div className="tx-tbl" role="table" aria-label={caption}>
    <div className="tx-bar">{caption}</div>
    <div className="tx-cols" role="row">{headers.map(label=><b role="columnheader" key={label}>{label}</b>)}</div>
    {rows.map((row,i)=><article key={i} role="row">{row.map((value,j)=>
      <span role="cell" key={j} data-tag={headers[j]}>{value}</span>)}</article>)}
  </div>
}
