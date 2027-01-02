import React, { type ReactNode } from 'react'
import type { Locale } from '../../../lib/design/public-model'
import type { CarbonNewsFilters, CarbonNewsRow, CarbonNewsTab } from '../../../lib/site/carbon-news'
import { carbonStoryOrigin } from '../../../lib/site/carbon-stories'
import { headlineParts } from '../../../lib/site/editorial-lines'
import { field, type SearchParams } from '../operation-paths'
import { Icon } from './Icon'

export function newsFilters(tab:CarbonNewsTab,sp:SearchParams,search:boolean):CarbonNewsFilters {
  const year = field(sp.year)
  const kind = field(sp.kind)
  return {tab,year:/^\d{4}$/.test(year) ? year : '',
    q:tab !== 'disclosure' && search ? field(sp.q) : '',
    kind:tab === 'procurement' && (kind === 'notice' || kind === 'result') ? kind : ''}
}

export function NewsSurface({scene,lang,children,technical}:{
  scene:string;lang:Locale;children:ReactNode;technical?:boolean
}) {
  return <div className="cd-news cd-resources" data-scene={scene} lang={lang === 'zh' ? 'zh-CN' : 'en'}>
    <div className={technical ? 'tech' : 'corp'}>{children}</div>
  </div>
}

export function NewsTitle({row}:{row:CarbonNewsRow}) {
  const story = row.category === 'company_news' ? carbonStoryOrigin(row) : undefined
  const [first,last] = headlineParts(row.title,story?.scene === 'CD30' || story?.scene === 'CD72' ? 6 : 0)
  return last ? <>{first}<br/>{last}</> : <>{row.title}</>
}

export function NewsMeta({items}:{items:readonly (string | undefined)[]}) {
  return <div className="c-meta">{items.filter(Boolean).map((item,i) =>
    <React.Fragment key={i}>{i > 0 && <em aria-hidden="true"/>}<span>{item}</span></React.Fragment>)}</div>
}

export function BackIcon() {
  return <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12H3M10 5l-7 7 7 7"/></svg>
}

export function NewsTools({lang,href,label}:{lang:Locale;href:string;label:string}) {
  const en = lang === 'en'
  return <div className="pad c-tools flex">
    <a className="row" href={href}><BackIcon/>{label}</a>
    <div className="row" role="radiogroup" aria-label={en ? 'Text size' : '正文字号'}>
      {(en ? ['Small','Standard','Large'] : ['小','标准','大']).map((name,i) => <label key={name}>
        <input type="radio" name="carbon-text" value={['small','normal','large'][i]} defaultChecked={i === 1}/>
        <span>{name}</span>
      </label>)}
    </div>
  </div>
}

export function NewsNote({children,clock}:{children:ReactNode;clock?:boolean}) {
  return <div className="c-note">{clock ?
    <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>
    </svg> : <Icon name="file"/>}<span>{children}</span></div>
}

export function NewsFilter({label,choices,current,href,className}:{
  label:string;choices:readonly {key:string;label:string}[];current:string;href:(key:string)=>string;className?:string
}) {
  return <details className="cd-filter">
    <summary className={className ?? 'row'} aria-label={label}>
      {choices.find(choice => choice.key === current)?.label ?? current}
      <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
    </summary>
    <div>{choices.map(choice => <a key={choice.key} href={href(choice.key)}
      aria-current={choice.key === current ? 'page' : undefined}>{choice.label}</a>)}</div>
  </details>
}
