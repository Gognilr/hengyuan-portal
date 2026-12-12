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
    <g stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round">
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i} transform={'translate(0 ' + (11 - i) * 11 + ')'}>
          <path fill="#10233b" d="M32 123 182 36 307 78 401 21 520 63 364 156 243 112 148 168Z" />
          <path fill="none" opacity={0.34 + i * .055} d="M32 123 148 168 243 112 364 156 520 63" />
        </g>
      ))}
      <path fill="#265283" d="M32 123 182 36 307 78 401 21 520 63 364 156 243 112 148 168Z" />
      <path fill="none" d="M148 168 307 78M243 112 401 21M32 304h21m-21 0v-21m490 21h-21m21 0v-21" />
    </g>
  </svg>
}
export function MaterialHome({site,lang,products}: {site:{slug:string;shortName?:string|null;name:string};lang:LocaleCode;products:Material[]}) {
  const en=lang==='en', uses=applicationFacets(products)
  return <header className={styles.hero} lang={en?'en':'zh-CN'}>
    <div className={styles.shell}><div className={styles.eyebrow}>{site.shortName||site.name}<span aria-hidden="true"> / </span>{en?'Material selection':'材料选型'}</div>
      <div className={styles.heroGrid}><div><h1>{en?'Carbon materials for your application':'从用途开始，选择碳材料'}</h1>
        <p className={styles.lede}>{en?'Find a material by application, compare grade specifications and view approved technical data sheets.':'按应用筛选材料，对照牌号参数，查阅核准的技术资料。'}</p>
        <a href={catalogueHref(site.slug,lang)+'#material-finder'} className={styles.action}>{en?'Find by application':'按用途选材'} <ArrowDownRight aria-hidden="true" size={18}/></a></div>
        <figure className={styles.drawing}><SectionDrawing/><figcaption>{en?'LAYER STUDY / Concept illustration':'层构图 / 设计示意，非实物图'}</figcaption></figure>
      </div>
      {uses.length>0&&<nav className={styles.useRail} aria-label={en?'Applications':'应用入口'}><small>{en?'Applications':'应用入口'}</small>{uses.slice(0,5).map(u=><a key={u.key} href={catalogueHref(site.slug,lang,u.key)+'#material-finder'}>{u.label}<ArrowUpRight aria-hidden="true" size={14}/></a>)}</nav>}
    </div>
  </header>
}
