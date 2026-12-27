import React, {type ReactNode} from 'react'
import { InquirySection } from '../InquirySection'
import type { LocaleCode } from '../../lib/format'
import { productPath } from '../../lib/site/product-routes'
import type { Material } from './materials'
import type { VisitorIntake } from '../../lib/site/intake'
import s from './pilot.module.css'

interface Props {
  industry:ReactNode; controlledGrades:string[]; backHref:string
  site:React.ComponentProps<typeof InquirySection>['site']; lang:LocaleCode
  intake:VisitorIntake | null
  product:Material; document:ReactNode; approvedPrices?:ReactNode; applicationId?:string
  useLabel?:string; cover?:ReactNode; embedded?:boolean
}
export function MaterialWorkbench({industry,controlledGrades:picked,backHref:back,site,intake,lang,product:p,document:doc,approvedPrices,applicationId,useLabel,cover,embedded}:Props) {
  const en=lang==='en'
  const path=productPath(p.slug)
  if (!path) return null
  const matches=applicationId ? (p.applications??[]).filter(a=>a.id===applicationId) : []
  const use=matches.length===1 ? matches[0] : undefined
  const interest=[p.name,...picked].join(' · ')
  const selection=picked.length?{productId:String(p.id),gradeCodes:picked,...(use?.id?{applicationId:use.id}:{}),locale:lang}:undefined
  return <div lang={en?'en':'zh-CN'}>
    <article className={s.light+' '+s.detail} data-material={embedded ? 'embedded' : 'legacy'}><div className={s.shell}>
      <header className={s.model}>
        <a className={s.back} href={back}>{en?'Back to results':'返回当前筛选结果'}</a>
        {p.seriesCode && <div className={s.eyebrow}><bdi>{p.seriesCode}</bdi></div>}
        <h1>{p.name}</h1>
        {use&&<p>{useLabel || (en ? 'Application' : '用途')} · {use.label}</p>}
      </header>
      {industry}
      {p.summary && <p className={s.lede}>{p.summary}</p>}
      {cover}
      {p.standardCode && <p>{en?'Standard: ':'执行标准：'}{p.standardCode}</p>}
      {doc && <div className={s.document}><div><span className={s.kicker}>02 / {en?'Controlled document':'受控资料'}</span><h2>{en?'Technical data sheet':'技术数据表（TDS）'}</h2></div><div>{doc}</div></div>}
      {approvedPrices}
      {p.packaging&&<details className={s.fold}><summary>{en?'Packaging and handling':'包装与储运'}</summary><p>{p.packaging}</p></details>}
      {intake?.open&&<a className={s.action} href="#inquiry">{selection
        ? (en?'Enquire about this selection':'带当前选择询价') : (en?'Product enquiry':'产品咨询')}</a>}
    </div></article>
    {intake&&<InquirySection site={site} intake={intake} lang={lang} defaultProductInterest={interest} selection={selection} sourcePage={'/sites/'+site.slug+path}/>}
  </div>
}
