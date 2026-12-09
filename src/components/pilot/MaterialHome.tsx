import React from 'react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import type { LocaleCode } from '../../lib/format'
import { applicationFacets, catalogueHref, type Material } from './materials'
import styles from './pilot.module.css'

// The drawing is a brand illustration, not a micrograph, plant, scale or product measurement.
function SectionDrawing() {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 560 345" preserveAspectRatio="xMidYMid meet">
    <defs><pattern id="hy-material-grid" patternUnits="userSpaceOnUse" width="26" height="26"><path d="M26 0H0V26" fill="none" stroke="currentColor" strokeOpacity=".1"/></pattern></defs>
    <rect width="560" height="345" fill="url(#hy-material-grid)"/>
    <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      {Array.from({length:13},(_,i)=><path key={i} opacity={0.3+i*.049} transform={'translate(0 '+i*8+')'} d="M62 145 199 64 305 100 400 48 493 83 354 164 252 131 156 183Z"/>)}
      <path d="M32 28h21m-21 0v21m495 267h-21m21 0v-21" opacity=".65"/>
    </g></svg>
}
export function MaterialHome({site,lang,products}: {site:{slug:string;shortName?:string|null;name:string};lang:LocaleCode;products:Material[]}) {
  const en=lang==='en', uses=applicationFacets(products)
  return <header className={styles.hero} lang={en?'en':'zh-CN'}>
    <div className={styles.shell}><div className={styles.eyebrow}>{site.shortName||site.name}<span aria-hidden="true"> / </span>{en?'Material selection':'材料选型'}</div>
      <div className={styles.heroGrid}><div><h1>{en?'Carbon materials for your application':'从用途开始，选择碳材料'}</h1>
        <p className={styles.lede}>{en?'Find a material by application, compare grade specifications and check the approved data sheet before you enquire.':'按应用筛选材料，对照牌号参数，核对核准资料后再询价。'}</p>
        <a href={catalogueHref(site.slug,lang)+'#material-finder'} className={styles.action}>{en?'Find by application':'按用途选材'} <ArrowDownRight aria-hidden="true" size={18}/></a></div>
        <figure className={styles.drawing}><SectionDrawing/><figcaption>{en?'LAYER STUDY / Concept illustration':'层构图 / 设计示意，非实物图'}</figcaption></figure>
      </div>
      {uses.length>0&&<nav className={styles.useRail} aria-label={en?'Applications':'应用入口'}><small>{en?'Applications':'应用入口'}</small>{uses.slice(0,5).map(u=><a key={u.key} href={catalogueHref(site.slug,lang,u.key)+'#material-finder'}>{u.label}<ArrowUpRight aria-hidden="true" size={14}/></a>)}</nav>}
    </div>
  </header>
}
