import React from 'react'
import { ruilaiAsset } from '../../../lib/design/ruilai-assets'
import { record } from '../../../lib/design/text'
import { headlineParts } from '../../../lib/site/editorial-lines'
import { isPublicPath, linkAttributes, visibleLink } from '../links'
import { designs, formulaLabel, identities, Library, Molecule, ordinal, Tag } from './CatalogueParts'
import { Icon, Threads } from './Icon'
import { HomeMotion } from './HomeMotion'
import { Action, Culture, Go, Photo, type HomePart, type HomeView } from './HomeParts'

const products = ['maleic','isobutane','propane','c5','solid'] as const
const maleic = identities[0]

function Indicator({en}:{en:boolean}) {
  return <svg viewBox="0 0 800 576" className="ind" fill="none" aria-hidden="true">
    <g stroke="#76818f" strokeWidth="1.1">
      <path d="M375 131L293 45H177 M533 363L686 294H776 M319 498L199 518H90"/>
      <g stroke="#fff" strokeWidth="1.6">
        <circle cx="375" cy="131" r="4" fill="#e03323"/>
        <circle cx="533" cy="363" r="4" fill="#101519"/>
        <circle cx="319" cy="498" r="4" fill="#8695a6"/>
      </g>
    </g>
    <g fontSize="15" fill="#3a434e" fontFamily="Arial,ns" fontWeight="500">
      <text x="177" y="34"><tspan fill="#d82d1e" fontWeight="700">O</tspan>　{en?'Oxygen':'氧'}</text>
      <text x="776" y="283" textAnchor="end"><tspan fontWeight="700">C</tspan>　{en?'Carbon':'碳'}</text>
      <text x="90" y="507"><tspan fontWeight="700">H</tspan>　{en?'Hydrogen':'氢'}</text>
    </g>
  </svg>
}

function Catalogue({view}:{view:HomeView}) {
  const {links,en,to} = view
  const items = identities.flatMap((item,index) => {
    const name = index === 0 ? 'Maleic anhydride' : item.en
    const link = to(links.productNames?.[products[index]] || (en ? name : item.zh),links[products[index]])
    return visibleLink(link) ? [{name,link,index}] : []
  })
  return items.length ? <section className="catalog">
    {items.map(({name,link,index}) => <a key={index} className="choice row" {...linkAttributes(link)}
      data-lead-product={index === 0 || undefined}>
      <div><small>{ordinal(index)}</small><h3>{link.label}</h3>{!en && <span lang="en">{name}</span>}</div>
      <Molecule index={index}/>
    </a>)}
  </section> : null
}

function TextOpening({view}:{view:HomeView}) {
  const {t,links,to,lang,site,en,preview,part} = view
  const works = part('rd-works')
  const rows = [0,4,1,2,3].flatMap(i => {
    const product = designs[i]
    const link = to(links.productNames?.[products[i]] || (en ? product.en : product.zh),links[products[i]])
    return visibleLink(link) ? [{i,product,link}] : []
  })
  // RD48 has no visual material. Never replace a revoked hero with a second
  // photo, nor resurrect an unlinked or withdrawn file in the document list.
  return <div className="rd-text-opening rd-detail" data-scene="RD48">
    <section className="p-secure fit pad"><Threads/><div>
      <Tag a={site.shortName || site.name} b={t('企业文化','Culture')}/>
      {view.textOnly ? <h1><Culture title={works?.title || view.page.title}/></h1> :
        <div role="heading" aria-level={1}><Culture title={works?.title || view.page.title}/></div>}
      <p>{site.name}</p>
      <Action link={to(t('化工产品','Products'),links.products)} button arrow/>
      <Action link={to(t('联系瑞来','Contact us'),links.contact)}/>
    </div></section>
    {!!rows.length && <section className="section pad p-alt">
      <h2 className="hd">{t('产品目录','Product index')}<i/></h2>
      <div className="ui-rows">{rows.map(({i,product,link}) => <div key={i}>
        <small>{i === 4 ? t('固态','Solid') : ordinal(i)}</small>
        <b><Go link={link}/></b><span lang="en">{!en && product.en}</span><Icon name="ne"/>
      </div>)}</div>
    </section>}
    {part('rd-docs') && <Library links={{home:links.home,
      inquiry:!preview && isPublicPath(links.inquiry) ? links.inquiry : undefined,
      resources:!preview && isPublicPath(links.resources) ? links.resources : undefined}} lang={lang}/>}
  </div>
}

function Hero({view,row}:{view:HomeView;row:HomePart}) {
  const {en,t,links,lang,to} = view
  const {motion,fields} = row.block
  const disabled = motion ? motion.key !== 'ribbon' : typeof fields.motion === 'string' || record(fields.motion)?.key != null
  const title = row.title || view.page.title
  // A custom action takes its destination from the block. Product facts
  // belong only to the approved product slot, independently of the heading.
  const original = row.block.key === 'rd-maleic' && !row.binding.action && fields.targetPageId == null && fields.target == null
  const [first,last] = headlineParts(title,0,en && original ? 1 : 0)
  const image = row.binding.image
  const model = ruilaiAsset('R-M20')
  // Never load a packaged secondary view over a replacement or suppression,
  // even if only one device has a custom binding.
  const artwork = !!model && image?.src === model && ('tablet' in image
    ? image.tablet?.src === model && image.phone?.src === model
    : !image.phone?.src || image.phone.src === model)
  const story = original && artwork && view.preview && typeof view.view === 'string' && /^RD8[4-7]$/.test(view.view)
    ? view.view : view.scene
  const selected = original && (view.preview || isPublicPath(links.maleic))
  const identity = selected ? view.preview && artwork ? maleic : links.maleicIdentity : undefined
  const solid = original ? to(t('固酐产品','Solid grade'),links.solid) : undefined
  const custom = !original && artwork
  return <div className="rd-mast" data-custom-title={custom || undefined}>
    <section className="hero fit pad" data-scene={story}>
      <div className="air bleed"/>
      <svg className="paths" viewBox="0 0 1440 682" fill="none" aria-hidden="true">
        {Array.from({length:15},(_,i)=><path key={i} stroke="#74808f" opacity={.3-i*.013} strokeWidth={i===0?1.05:.78}
          d={`M${300+i*13} 710 C${765+i*12} 507 ${538+i*18} ${64+i*21} 1490 ${i*7-61}`}/>)}
      </svg>
      <article>
        <Tag a={t('产品图谱','Product index')} b={row.body}/>
        <h1>{last ? <>{first.trimEnd()}<br/>{last}</> : title}<i/></h1>
        {!en && original && <div lang="en" className="eng">{maleic.en}</div>}
      </article>
      {!custom && <div className="molecule">
        <div className="shadow"/><Photo image={image} art="R-M20" lead/>
        {original && <Indicator en={en}/>}
      </div>}
      <div className="sheet">
        {identity?.cas === maleic.cas && <div className="facts">
          <div>{t('CAS 号','CAS number')}<strong>{identity.cas}</strong></div>
          {identity.formula && <div>{t('分子式','Formula')}<strong>{formulaLabel(identity.formula)}</strong></div>}
          {identity.mass && <div>{t('摩尔质量','Molar mass')}<strong>{identity.mass} <small>g/mol</small></strong></div>}
        </div>}
        <div className="buttons">
          {(original || row.binding.action) && <Action button link={to(t('产品详情','View product'),
            links.maleic,original ? undefined : row.binding.action)}/>}
          <Go className="file row" link={to(t('技术资料','Documents'),links.resources ?? links.downloads)}>
            <Icon name="doc"/>{t('技术资料','Documents')}
          </Go>
          <Go className="solidQuick" link={solid}>{solid?.label}<Icon name="ne"/></Go>
        </div>
      </div>
      {original && artwork && <HomeMotion lang={lang} screen={story} disabled={disabled} mobile={motion?.mobile ?? 'inherit'}>
        <Molecule index={0}/>
      </HomeMotion>}
      <div className="indexmark desk"><b>01</b> / 04</div>
    </section>
    <Catalogue view={view}/>
  </div>
}

export function HomeHero({view}:{view:HomeView}) {
  const row = view.part('rd-maleic')
  if (!row) return <h1 className="pad">{view.page.title}</h1>
  return <div className="rd-opening" data-lead {...row.props}>
    {!view.textOnly && <Hero view={view} row={row}/>}
    <TextOpening view={view}/>
  </div>
}
