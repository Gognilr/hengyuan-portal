import React from 'react'
import { supplyLabel } from '@/lib/site/applications'
import { productLinkRoot } from '@/lib/site/product-routes'
import { carbonProductUse } from '@/lib/site/carbon-content'
import { pageNumber, validSlug } from '@/lib/site/routes'
import { PublicFigure } from '../builder-primitives'
import { isPublicPath } from '../links'
import { field, listingHref } from '../operation-paths'
import { IndustryProduct } from '../roles'
import { SplitUse } from './CatalogueParts'
import { carbonAsset } from './assets'
import { Action, Mark } from './DetailActions'
import { Archive, SampleShelf, Specimen, Trail, Viewer } from './DetailSamples'
import { CarbonSummary, DetailTechnical } from './DetailTechnical'
import { carbonUse, columnUse, detailLink, sheetLink, useArt } from './detail-model'
import type { DetailProps, Use } from './detail-model'
import type { CarbonLinks } from './model'

const descriptions = {
  electrode: {
    zh:'用于制造石墨电极本体，一节节连接成柱，进入炼钢电弧炉。',
    en:'For graphite electrode bodies connected in a column for electric arc steelmaking.',
  },
  nipple: {
    zh:'用于制造连接两段石墨电极的螺纹接头。选材时，先看接头用焦的三项关键指标。',
    en:'Petroleum needle coke for threaded graphite nipples that connect the sections of an electrode column.',
  },
  anode: {
    zh:'人造石墨负极材料的原料之一。从焦料到负极片，认识锂离子电池里的碳。',
    en:'A feedstock for synthetic graphite. Follow carbon from coke to the anode of a lithium-ion cell.',
  },
}

// Build both directions from the public product and the list filter allowlist.
// Only an actual relationship may return the visitor to an application page.
function detailView({lang,product,sp,industry,backHref,records,links,technical,inquiryHref}:DetailProps) {
  const en = lang === 'en'
  const record = records.find(row => row.id === product.id && row.revision === product.updatedAt)
  const category = links.categories?.find(item => item.slug === record?.category)
  const sheets = industry.technical?.sheets ?? []
  const all = industry.technical?.samples ?? []
  const requested = sp.sample === undefined ? undefined : all.find(s => s.id === sp.sample)
  const requestedSheet = requested?.sheetId ? sheets.find(s => s.id === requested.sheetId) : undefined
  const requestedColumn = requestedSheet?.columns.find(c => c.id === requested?.columnId)
  const app = (product.applications ?? []).filter(a => a.id && a.id === sp.app && a.label?.trim())
  const active = app.length === 1 ? app[0] : undefined
  const appConflict = !!active && requestedColumn?.kind === 'application' && active.id !== requestedColumn.target
  const stale = (sp.sample !== undefined && !requested) || (sp.app !== undefined && !active) || appConflict
  const sheet = requestedSheet ?? technical?.sheet
  const selection = requestedColumn ?? (active ? sheet?.columns.find(c => c.kind === 'application' && c.target === active.id)
    : technical?.columns[0])
  const productUse = carbonProductUse(product)
  const selectedUse = columnUse(selection)
  const use = stale ? undefined : columnUse(requestedColumn) ?? carbonUse(active?.id,industry.technical) ?? productUse ??
    (sheet?.id === 'r14-needle-coke' ? selectedUse : undefined)
  const matching = use && sheet?.columns.filter(c => columnUse(c) === use)
  const column = active || requestedColumn ? selection :
    matching?.length === 1 ? matching[0] : !use || use === selectedUse ? selection : undefined
  const columns = sheet && column ? [column,...sheet.columns.filter(c => c.id !== column.id).slice(0,1)] : []
  const samples = all.filter(s => (!s.sheetId || s.sheetId === sheet?.id) && (!s.columnId || s.columnId === column?.id))
  const bound = column ? samples.filter(s => s.columnId === column.id && s.sheetId === sheet?.id) : samples
  const sample = requested ?? (sheet?.id === 'r14-needle-coke' && use === 'electrode'
    ? bound.find(s => s.id === 'r14-zzj2-12') : bound.length === 1 ? bound[0] : undefined)
  const archive = !stale && !!sample && (requested ? use !== 'nipple' && sample.id !== 'r14-zzj2-12' : !use && all.length === 1)
  const names = industry.grades.map(g => g.gradeCode)
  const selected = Array.isArray(sp.grade) ? sp.grade : [sp.grade]
  const grade = selected.filter((g):g is string => typeof g === 'string' && names.includes(g))
  const tab = field(sp.tab)
  const filters = {
    tab,category:field(sp.category),q:field(sp.q),kind:field(sp.kind),order:field(sp.order),
    use:field(sp.use),app:active?.id || '',grade,process:field(sp.process),size:field(sp.size),
  }
  const page = pageNumber(sp.page)
  const base = listingHref(industry.product.href.split('?')[0],lang,filters,page)
  const href = detailLink(base,{sample:requested?.id})
  const application = tab === 'applications' && industry.product.applications.find(row => filters.use === 'page:' + row.id)
  const list = listingHref(backHref.split(/[?#]/)[0],lang,
    {...filters,app:filters.use && !filters.use.startsWith('page:') ? filters.app : ''},page)
  const anchor = '#product-' + product.id
  const back = application ? application.href + anchor :
    list + anchor + (requested ? '-sample-' + encodeURIComponent(requested.id) : '')
  const title = use && use!==productUse ? active?.label || useArt[use][lang] : product.name
  const contact = inquiryHref || links.contact
  const description = (use && use===productUse && product.summary?.trim()) ||
    (!en && use === 'nipple' && (sheet?.rows.filter(row => row.summary).length !== 3 || !columns.length)
      ? '用于制造连接两段石墨电极的螺纹接头。' : use && descriptions[use][lang])
  return {en,category,stale,sheet,sheets,use,sample,column,columns,archive,filters,base,href,back,title,contact,samples,description}
}

type View = ReturnType<typeof detailView>

function UseLinks({links,lang,use,other}: {links:CarbonLinks;lang:DetailProps['lang'];use:Use;other?:boolean}) {
  const en = lang === 'en'
  const choices = (['electrode','nipple','anode'] as const).filter(key => links[key] && (!other || key !== use))
  if (!choices.length) return null
  const items = choices.map(key => {
    const art = useArt[key]
    return <a className={other ? 'flex' : key === use ? 'row current' : 'row'} href={links[key]}
      key={key} aria-current={!other && key === use ? 'page' : undefined}>
      <img className="shot" src={carbonAsset(art.small)} alt=""/>
      <div><small>{en ? art.partEn : art.part}</small>
        {other ? <h3>{art[lang]}</h3> : <strong>{art[lang]}</strong>}</div>
      <Mark/>
    </a>
  })
  return other ? <section className="other pad">
    <div className="flex"><h2>{en ? 'Other uses' : '按用途继续选材'}</h2>
      <Action href={links.products} icon="right">{en ? 'View products' : '全部产品'}</Action></div>
    <div className="ot">{items}</div>
  </section> : <div className="tray"><div className="flex">{items}</div></div>
}

function UseHero({view,use,links,lang}: {view:View;use:Use;links:CarbonLinks;lang:DetailProps['lang']}) {
  const {en,back,title,contact,columns,sheet,description} = view
  const art = useArt[use]
  const anode = use === 'anode'
  const label = anode ? (en ? 'Anode materials' : '负极材料') : (en ? 'Specifications' : '技术指标')
  const target = anode ? '#anode-materials' : sheet && columns.length ? '#technical-summary' : '#product-record'
  const caption = use === 'nipple' ? (en ? 'Graphite nipple' : '双锥螺纹接头')
    : anode ? (en ? 'Cylindrical cell' : '圆柱电芯') : (en ? 'Graphite electrode body' : art.part)
  return <section className="show white pad fit">
    <Trail lang={lang} title={title} category={en ? 'Petroleum needle coke' : '油系针状焦'} back={back}/>
    <figure><div className="orbit"/><img className="shot" src={carbonAsset(art.big)} alt=""/>
      <figcaption>{en ? 'Application illustration · ' : '下游应用示意　/　'}{caption}</figcaption>
    </figure>
    <article><div className="route">{en ? anode ? 'Battery anodes' : 'Graphite electrodes' : art.en}</div>
      <h1>{title}</h1><p>{description}</p>
      <div className="buttons"><Action href={contact} primary>{en ? 'Enquire' : '咨询' + title}</Action>
        <Action href={target} icon="down">{label}</Action></div></article>
    <UseLinks links={links} lang={lang} use={use}/>
  </section>
}

function Anode({lang,links}: Pick<DetailProps,'lang'|'links'>) {
  const en = lang === 'en'
  const material = links.categories?.find(item => item.slug === 'fjcl')
  return <div id="anode-materials" tabIndex={-1}>
    <section className="foilcut pad"><article><div className="route">Anode materials</div>
      <h2>{en ? 'Coke, graphite and anodes' : '焦料、石墨、负极片'}</h2>
      <p>{en ? 'Anode coke can be processed into synthetic graphite. A graphite slurry is then applied to copper foil to form the anode.'
        : '负极焦经过下游加工，可制成人造石墨。石墨制成浆料后涂覆在铜箔上，形成负极片。'}</p>
      <Action href={links.applications}>{en ? 'Explore battery applications' : '查看锂电负极应用'}</Action>
    </article><figure><img src={carbonAsset('C-M36')} alt="" className="shot"/>
      <figcaption>{en ? 'Anode illustration · Not to scale' : '负极片结构示意　/　非等比例'}</figcaption>
    </figure></section>
    <SplitUse en={en} coke={links.anode} material={material?.href}/>
  </div>
}

function RecordTerms({props,view,showOriginal}: {props:DetailProps;view:View;showOriginal:boolean}) {
  const {industry,lang,sp} = props
  const {product,delivery,table} = industry
  const dedicated = !!view.use && !view.archive
  // A status alone needs no second heading. Leave all material, document,
  // grade and confirmed-supply details with their existing guarded renderer.
  if (dedicated && !product.formKey && product.supplyState === 'unverified' &&
      !delivery?.substance && !delivery?.producedAt && !delivery?.documents?.length &&
      (delivery?.choices.length ?? 0) < 2 && table.state === 'no-grades' && !table.rows.length &&
      isPublicPath(product.href) && productLinkRoot(product.href,lang)) {
    return <span className="cd-supply">{supplyLabel(product.supplyState,lang)}</span>
  }
  return <IndustryProduct lang={lang} {...industry} technical={undefined} codeLabel={view.en ? 'Grade' : '牌号'}
    product={dedicated ? {...product,applications:[]} : product}
    filters={{...view.filters,page:sp.page}} table={showOriginal ? table : {state:'no-grades',columns:[],rows:[]}}/>
}

function ProductRecord({props,view,lead}: {props:DetailProps;view:View;lead:boolean}) {
  const {lang,product,cover,industry,links} = props
  const {en,back,category,contact,base,use,archive,sample,description,title} = view
  // A use has its own heading and return trail. The selected application
  // can be different from the parent product on the same public record.
  const dedicated = !!use && !archive
  const codes = [product.seriesCode,product.standardCode].filter(Boolean).join(' · ')
  const distinct = (text:string) => !dedicated || (text.trim() !== description && text.trim() !== title)
  const applications = product.applications?.filter((app,_,all) => {
    if (!app.id || !app.label) return false
    const key = dedicated && carbonUse(app.id,industry.technical)
    if (!key || !links[key]) return true
    if (links[key] === detailLink(industry.product.href,{app:app.id})) return false
    return links[key] !== industry.product.href || key !== carbonProductUse(product) ||
      all.some(other => other.id !== app.id && carbonUse(other.id,industry.technical) === key)
  })
  // The use tray only represents product selections. Keep actual application
  // pages from the published relationship, with the same site and locale.
  const root = dedicated && productLinkRoot(industry.product.href,lang)
  const topics = root ? industry.product.applications.filter(({href}) => {
    const prefix = root + '/applications/'
    const path = href.split('?')[0]
    return isPublicPath(href) && path.startsWith(prefix) && validSlug(path.slice(prefix.length)) &&
      href === path + (en ? '?lang=en' : '')
  }) : []
  const facts = <>
    {product.subtitle && distinct(product.subtitle) && <p>{product.subtitle}</p>}
    {product.summary && distinct(product.summary) && (!dedicated || product.summary.trim() !== product.subtitle?.trim()) && <p>{product.summary}</p>}
    {cover && (!dedicated || cover.src !== sample?.image?.src) && <PublicFigure image={cover} lead={lead}/>}
    {product.highlights?.map((item,index) => <div key={item.id || index}>
      <h3>{item.title}</h3>{item.detail && <p>{item.detail}</p>}
    </div>)}
    {product.packaging && <><h3>{en ? 'Packaging and logistics' : '包装、交付与储运规范'}</h3><p>{product.packaging}</p></>}
    {!!applications?.length && <div className="xt-options">
      {applications.map((app,i) => app.id && <a key={app.id + '/' + i} href={detailLink(base,{app:app.id})}
        aria-current={view.filters.app === app.id ? 'page' : undefined}>{app.label}</a>)}
    </div>}
  </>
  if (dedicated) return <div className="cd-facts">
    {codes && <div className="route">{codes}</div>}
    {facts}
    {topics.map(topic => <a key={topic.href} href={topic.href}>{topic.title}
      {topics.some(other => other.id !== topic.id && other.title === topic.title) && ' · #' + topic.id}
      {topic.summary && topic.summary.trim() !== topic.title.trim() && ' · ' + topic.summary}
    </a>)}
  </div>
  return <section className="pad cd-text">
    {lead && <Trail lang={lang} title={product.name} category={category?.label} back={back}/>}
    {codes && <div className="route">{codes}</div>}
    {lead ? <h1>{product.name}</h1> : <h2>{product.name}</h2>}
    {facts}
    <div className="buttons">
      {lead && <Action href={contact} primary>{en ? 'Enquire' : '咨询产品'}</Action>}
      <a href={back}>{en ? 'Back to results' : '返回目录'}</a>
    </div>
  </section>
}

export function CarbonDetail(props: DetailProps) {
  const {lang,industry,links,sp,children,technical} = props
  const view = detailView(props)
  const {en,stale,href,back,base,title,archive,contact,category,column,columns,sheet,sample,sheets,use} = view
  const explicit = sp.sheet !== undefined || sp.column !== undefined
  if (!explicit && !stale && (sp.zoom === '1' || sp.zoom === '2') && sample?.image) {
    const selected = detailLink(href,{sample:sample.id})
    return <div className="cd-detail"><Viewer image={sample.image} lang={lang} href={selected} title={sample.name}
      category={category?.label} detail={sp.zoom === '2'}/></div>
  }
  const profile = {sample,lang,href,links,back,title,sheet,column,category:category?.label,categorySlug:category?.slug,
    samples:view.samples,inquiryHref:contact}
  const standard = !use && !archive
  const hasSummary = !!(sheet && columns.length && !stale && !archive)
  const showPhoto = !archive && !stale && (use === 'nipple' || use === 'electrode' || !!sample)
  const legacy = industry.table.state === 'needs-review' || industry.table.rows.length > 0
  const choices = industry.grades
  const original = legacy && choices.length && technical ?
    listingHref(industry.product.href.split('?')[0],lang,{...view.filters,grade:choices.slice(0,2).map(c => c.gradeCode)},pageNumber(sp.page)) +
      '#material-grades' : undefined
  const showOriginal = !technical || !original
  const fallback = en ? 'This sample or application is unavailable in the current language.' : '该样品或用途在当前语言下不可用。'
  return <div className="cd-detail">
    {explicit ? <DetailTechnical {...props} href={href} back={href + (archive ? '#material-sample' : hasSummary ? '#technical-summary' : '')}/> :
      <div className={en ? 'r35' : undefined}>
        {stale && <div className="pad cd-text" role="status">{fallback} <a href={detailLink(base,{app:undefined})}>
          {en ? 'Back to product' : '返回产品详情'}</a></div>}
        {archive && sample && !stale ? <Archive {...profile} sample={sample}/> :
          use ? <UseHero view={view} lang={lang} links={links} use={use}/> : <ProductRecord props={props} view={view} lead/>}
        {use === 'anode' && <Anode links={links} lang={lang}/>}
        {showPhoto && <Specimen {...profile}/>}
        {!archive && !stale && view.samples.length > (sample ? 1 : 0) && <SampleShelf {...profile}/>}
        {hasSummary && sheet && <CarbonSummary lang={lang} sheet={sheet} columns={columns} href={href}/>}
      </div>}
    {!explicit && use && !archive && <div className={en ? 'r35' : undefined}>
      <UseLinks links={links} lang={lang} use={use} other/>
    </div>}
    {!explicit && <div className={use && !archive ? 'cd-related cd-use-record' : 'cd-related'} id="product-record" tabIndex={-1}>
      {!standard && <ProductRecord props={props} view={view} lead={false}/>}
      {(original || sheets.length > 1 || (!hasSummary && !!sheets.length)) && <div className="xt-options">
        {sheets.map(item => <a key={item.id} href={sheetLink(href,item)}>{item.title} · {item.version}</a>)}
        {original && <a href={original}>{en ? 'Original specifications' : '查看原规格表'}</a>}
      </div>}
      {(use !== 'anode' || archive) && !sheets.length && !legacy && <p className="pad" role="status">
        {en ? 'No specifications have been published.' : '暂未发布可查指标。'}</p>}
      <RecordTerms props={props} view={view} showOriginal={showOriginal}/>
      {children}
    </div>}
  </div>
}
