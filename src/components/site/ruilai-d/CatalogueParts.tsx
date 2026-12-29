import React from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { ruilaiAsset } from '../../../lib/design/ruilai-assets'
import { Icon } from './Icon'
import type { RuilaiLinks } from './model'

// R14 catalog.cjs and base.cjs. These describe the illustrations. Only the
// approved, shared substance record supplies a product's CAS and formula.
export const identities = [
  {zh:'顺酐',en:'Maleic Anhydride',term:'顺丁烯二酸酐',cas:'108-31-6',formula:'C₄H₂O₃',mass:'98.06',asset:'R-M01'},
  {zh:'异丁烷',en:'Isobutane',term:'2-甲基丙烷',cas:'75-28-5',formula:'C₄H₁₀',mass:'58.12',asset:'R-M19'},
  {zh:'丙烷',en:'Propane',term:'碳三烷烃',cas:'74-98-6',formula:'C₃H₈',mass:'44.10',asset:'R-M21'},
  {zh:'碳五',en:'C5',term:'C5 组分',cas:'',formula:'C5',mass:'',asset:'R-M18'},
] as const

export const designs = [...identities,{...identities[0],term:'固态顺酐',zh:'固酐',en:'Solid Maleic Anhydride',asset:'R-M24'}] as const

export const ordinal = (i:number) => String(i+1).padStart(2,'0')

export function designIndex(links:RuilaiLinks,href?:string) {
  return href ? [links.maleic,links.isobutane,links.propane,links.c5,links.solid].indexOf(href) : -1
}

export function illustration(index:number) {
  const item = designs[index]
  return item && ruilaiAsset(item.asset)
}

export function formulaLabel(formula?:string) {
  return formula?.replace(/[0-9]/g,digit=>'₀₁₂₃₄₅₆₇₈₉'[Number(digit)])
}

export function targetHref(href?:string,selection?:{slug:string;formKey?:string},kind?:string) {
  if (!href) return
  const [url,hash] = href.split('#')
  const [path,query] = url.split('?')
  const params = new URLSearchParams(query)
  if (selection) {
    params.set('product',selection.slug)
    if (selection.formKey) params.set('form',selection.formKey)
    else params.delete('form')
  }
  if (kind) params.set('type',kind)
  return path+(params.size ? '?'+params : '')+(hash ? '#'+hash : '')
}

export function technicalContact(links:RuilaiLinks) {
  const href = links.technicalContact ?? links.inquiry
  if (!href) return
  const [url,hash] = href.split('#')
  const [path,query] = url.split('?')
  const params = new URLSearchParams(query)
  if (params.get('view')!=='RD39') return href
  params.set('dept','tech')
  return path+'?'+params+(hash?'#'+hash:'')
}

export function Molecule({index}:{index:number}) {
  return <svg className="mol" aria-hidden="true" viewBox="0 0 180 135" fill="none">
    {index===0 && <>
      <path d="M74 31L42 54l18 56h59l18-56-32-23M66 98h47M40 46L16 31M34 56L10 41M140 46L164 31M146 56L170 41" stroke="currentColor" strokeWidth="4.5"/>
      <g fontFamily="Arial" fontWeight="500" fontSize="33" fill="currentColor">
        <text x="77" y="33">O</text><text x="0" y="27">O</text><text x="154" y="27">O</text>
      </g>
    </>}
    {index===1 && <path d="M30 101L90 66L150 101M90 66V0" stroke="currentColor" strokeWidth="5"/>}
    {index===2 && <path d="M25 88L90 50L155 88" stroke="currentColor" strokeWidth="5"/>}
    {index===3 && <text x="28" y="95" fontFamily="Arial" fontWeight="600" letterSpacing="-5" fontSize="96" fill="currentColor">C5</text>}
  </svg>
}

export function Tag({a,b}:{a:string;b?:string}) {
  return <div className="tag row"><i/><b>{a}</b>{b && <><em>/</em>{b}</>}</div>
}

export function Quiet({href,children,straight=false,id}:{href?:string;children:React.ReactNode;straight?:boolean;id?:string}) {
  return href ? <a id={id} href={href} className="quiet">{children}<Icon name={straight?'ar':'ne'}/></a> : null
}

export function Library({links,lang,selection,solid}:{links:RuilaiLinks;lang:Locale;selection?:{slug:string;formKey?:string};solid?:boolean}) {
  const en = lang==='en'
  const questions = en
    ? [['Product specification','Grade, properties and test methods'],['Safety data sheet','Product identity and document revision'],['Batch documents','Inspection results by lot']]
    : [[solid?'固酐规格书':'产品规格书','产品形态、质量要求与检验方法'],['安全技术说明书','物质身份、适用范围与文件版本'],['批次质量证明','按实际交付批号核对结果']]
  const checklist = targetHref(technicalContact(links),selection)
  return <section id="documents" className="p-lib pad section" tabIndex={-1}>
    <div>
      <Tag a={en?'Technical support':'技术支持'} b={en?'Documents':'产品资料'}/>
      <h2 className="hd">{en?'Request documents':'索取资料'}<i/></h2>
      <p>{en?'Choose the document and confirm its revision with the supplier.':'选择需要的资料，加入咨询清单。文件版本与适用批次请向业务人员核实。'}</p>
      <Quiet id="rd-origin-checklist" href={checklist} straight>{en?'Prepare an enquiry':'准备咨询清单'}</Quiet>
    </div>
    <aside>{questions.map(([title,text],i)=>{
      const kind = ['tds','msds','batch'][i]
      const href = targetHref(links.resources ?? checklist,selection,kind)
      const content = <><Icon name="doc"/><div><b>{title}</b><small>{text}</small></div>{href && <Icon name="ne"/>}</>
      return href ? <a id={'rd-origin-'+kind} className="row" key={title} href={href}>{content}</a> : <div className="row" key={title}>{content}</div>
    })}</aside>
  </section>
}
