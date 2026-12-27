import React from 'react'
import type { LocaleCode } from '../../lib/format'
import { catalogueFacets, catalogueTerms } from '../../lib/site/catalogue-contract'
import { catalogueHref, type Material } from './materials'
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
export function MaterialHome({site,lang,products}: {site:{slug:string;shortName?:string|null;name:string;catalogTerms?:unknown};lang:LocaleCode;products:Material[]}) {
  const en=lang==='en', uses=catalogueFacets(products)
  const copy = catalogueTerms(site,lang,products.some(row => row.entryKind === 'service'))
  return <header className={styles.hero} lang={en?'en':'zh-CN'}>
    <div className={styles.shell}><div className={styles.eyebrow}>{site.shortName||site.name}<span aria-hidden="true"> / </span>{copy.item}</div>
      <div className={styles.heroGrid}><div><h1>{copy.title}</h1>
        {!!uses.length && <p className={styles.lede}>{copy.lead}</p>}
        <form action={catalogueHref(site.slug,'zh')} method="get" role="search" className={styles.filters} aria-label={copy.filter}>
          {en && <input type="hidden" name="lang" value="en" />}
          <label>{copy.search}<input name="q" type="search" maxLength={128} enterKeyHint="search" /></label>
          {!!uses.length && <label>{copy.use}<select name="use">
            <option value="">{en ? 'All' : '全部'}</option>
            {uses.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select></label>}
          <button className={styles.action} type="submit">{en ? 'Search' : '查询'}</button>
        </form></div>
        <figure className={styles.drawing}><SectionDrawing/><figcaption>{en?'LAYER STUDY / Concept illustration':'层构图 / 设计示意，非实物图'}</figcaption></figure>
      </div>
      {uses.length>0&&<nav className={styles.useRail} aria-label={copy.use}><small>{copy.use}</small>{uses.slice(0,5).map(u=><a key={u.key} href={catalogueHref(site.slug,lang,u.key)+'#material-finder'}>{u.label}</a>)}</nav>}
    </div>
  </header>
}
