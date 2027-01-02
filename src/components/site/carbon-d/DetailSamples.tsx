import React from 'react'
import type { Locale, PortalImage } from '@/lib/design/public-model'
import type { PublicTechnicalSheet } from '@/lib/site/materials/technical-contract'
import { categoryDesigns } from './catalogue-copy'
import { carbonAsset } from './assets'
import { Action, Mark } from './DetailActions'
import { DetailPhoto } from './DetailPhoto'
import { columnUse, detailLink, sheetLink } from './detail-model'
import type { Column, Sample } from './detail-model'
import type { CarbonLinks } from './model'

type SampleInputs = {
  lang:Locale; sample?:Sample; samples:Sample[]; href:string; links:CarbonLinks; inquiryHref?:string
  sheet?:PublicTechnicalSheet; column?:Column; category?:string; categorySlug?:string; back:string; title:string
}

export function Trail({back,category,title,lang,archive}: {
  back:string;category?:string;title:string;lang:Locale;archive?:boolean
}) {
  return <div className="trail">
    <a href={back}>{lang === 'en' ? 'Products' : archive ? '产品中心' : '产品与选型'}</a>
    {category && <><i>/</i><span>{category}</span></>}<i>/</i><span>{title}</span>
  </div>
}

export function Viewer({image,lang,href,title,category,detail}: {
  image:PortalImage; lang:Locale; href:string; title:string; category?:string; detail:boolean
}) {
  const en = lang === 'en'
  const back = href + '#material-sample'
  const whole = detailLink(href,{zoom:'1'})
  const close = detailLink(href,{zoom:'2'})
  return <div className={detail ? 'r43' : 'r05'} data-carbon-zoom>
    <section className="zoomstage white pad">
      <div className="flex"><h1>{title} <em>/</em> {detail ? (en ? 'Sample detail' : '样品局部') : (en ? 'Original photo' : '样品原图')}</h1>
        <a href={back} className="circle" aria-label={en ? 'Close' : '关闭'}><Mark icon="close"/></a>
      </div>
      <div className="zoomlayout">
        <figure className="fit"><DetailPhoto key={image.src} image={image} lang={lang} zoom retry={detail ? close : whole}/></figure>
        <article><div className="route">Sample viewer</div><h2>{title}</h2>
          {category && <p>{category}</p>}
          {detail && <figure className="inset"><img className="shot" src={image.src} alt=""/><i/></figure>}
          <div className="zbar row">
            <a className="circle" aria-disabled={!detail} aria-label={en ? 'Zoom out' : '缩小'} href={detail ? whole : undefined}><Mark icon="minus"/></a>
            <span>{detail ? '200%' : '100%'}</span>
            <a className="circle" aria-disabled={detail} aria-label={en ? 'Zoom in' : '放大'} href={detail ? undefined : close}><Mark icon="plus"/></a>
          </div>
          <small>{en ? 'For visual inspection only. Do not measure particle size from this image.' : '画面倍率仅供观察，无法据此测量粒径。'}</small>
          <Action href={back} icon="back">{en ? 'Back to details' : '返回' + title + '详情'}</Action>
        </article>
      </div>
    </section>
  </div>
}

function photoLink(href:string,sample:Sample) {
  return sample.image ? detailLink(href,{sample:sample.id,zoom:'1'}) : undefined
}

function Lens({sample,lang,href}: {sample:Sample;lang:Locale;href:string}) {
  const caption = [sample.name,sample.particleSize].filter(Boolean).join('　')
  const en = lang === 'en'
  const zoom = photoLink(href,sample)
  if (!zoom || !sample.image) return null
  return <figure>
    <a className="lpic" href={zoom} aria-label={en ? 'View original photo' : '查看样品原图'}>
      <DetailPhoto key={sample.image.src} image={sample.image} lang={lang} retry={href}/><b><Mark icon="lens"/></b>
    </a>
    <figcaption>{en ? 'Catalogue photograph · ' : '样品实拍　/　'}{caption}</figcaption>
  </figure>
}

function Sizes({samples,href,sample,lang}: SampleInputs) {
  if (!sample?.particleSize) return null
  return <div className="sizes" role="group" aria-label={lang === 'en' ? 'Particle size' : '粒度'}>
    {samples.filter(s => s.particleSize && s.sheetId === sample.sheetId && s.columnId === sample.columnId &&
      s.processing === sample.processing && (sample.columnId || s.name===sample.name)).map(s =>
      <a key={s.id} href={detailLink(href,{sample:s.id}) + '#material-sample'} aria-current={s === sample ? 'page' : undefined}>
        <span className={s === sample ? 'pick' : undefined}>{s.particleSize}</span>
      </a>)}
  </div>
}

function Unavailable({lang,href,inquiryHref}: Pick<SampleInputs,'lang'|'href'|'inquiryHref'>) {
  const en = lang === 'en'
  return <div>
    <p role="status">{en ? 'Sample photograph unavailable. You can still check specifications or request a current photograph.'
      : '样品照片暂时无法加载。可先查阅用途指标，或索取当前样品图片。'}</p>
    <div className="buttons">
      <Action href={href + '#material-sample'} primary icon="right">{en ? 'Reload' : '重新加载'}</Action>
      <Action href={inquiryHref}>{en ? 'Request a photograph' : '索取样品照片'}</Action>
    </div>
  </div>
}

export function Specimen(props: SampleInputs) {
  const {lang,sample,href,column,title,category} = props
  const en = lang === 'en'
  const nipple = columnUse(column) === 'nipple'
  const name = sample?.name || title
  const heading = nipple ? (en ? name + ' sample' : name + '实物') : name
  const label = <div className="route">{en ? 'Material' : 'Material sample'}</div>
  if (!sample?.image) return <div className="unavailable pad" id="material-sample" tabIndex={-1}>
    <div>{label}<h2>{heading}</h2>{sample?.processing && <p>{sample.processing}</p>}<Sizes {...props}/></div>
    <Unavailable {...props}/>
  </div>
  return <section className="specimen pad" id="material-sample" tabIndex={-1}>
    <Lens sample={sample} href={href} lang={lang}/>
    <article>{label}<h2>{heading}</h2>
      {nipple && <p>{en ? 'Select a sample to view its surface. Refer to the agreed test method and sieve analysis for particle size.'
        : '放大观察接头焦的表面与颗粒形态。需要核对粒度分布时，请向业务人员索取筛分数据和检验方法。'}</p>}
      {sample.particleSize && <>
        <p>{en ? 'Select a catalogue size to see the corresponding sample.' : '选择目录中的粒度标识，查看对应的实物。'}</p>
        <Sizes {...props}/>
        <p className="explain">{en ? 'Include the range, unit and sieving method in your enquiry.'
          : '咨询时请一并说明所需的粒度范围、单位和筛分方法。'}</p>
      </>}
      {(nipple || sample.processing) && <dl>
        {category && <div><dt>{en ? 'Category' : '产品分类'}</dt><dd>{category}</dd></div>}
        {nipple && <div><dt>{en ? 'End use' : '下游用途'}</dt><dd>{en ? 'Electrode nipples' : '石墨电极接头'}</dd></div>}
        {sample.processing && <div><dt>{en ? 'Processing' : '加工状态'}</dt><dd>{sample.processing}</dd></div>}
      </dl>}
      <Action href={photoLink(href,sample)} icon="lens">{en ? 'View original photo' : '查看样品原图'}</Action>
    </article>
  </section>
}

export function SampleShelf({samples,sample,href,sheet,column,lang}: SampleInputs) {
  const en = lang === 'en'
  const others = samples.filter(s => s.id !== sample?.id)
  if (!others.length) return null
  return <section className="slist pad"><div className="flex">
    <h2>{en ? 'Other samples' : '对照其他样品'}</h2>
    {sheet && column && <Action href={sheetLink(href,sheet,[column])}>
      {en ? 'View specifications' : '查看' + column.label + '指标'}</Action>}
  </div>
    <div className="shelf">{others.map(item => <a key={item.id} href={detailLink(href,{sample:item.id})}>
      <article>{item.image && <figure><img src={item.image.src} alt={item.image.alt} className="shot" loading="lazy"/></figure>}
        <div>
          {item.particleSize && <small>{en ? 'Catalogue label · ' : '目录标识　'}{item.particleSize}</small>}
          <h3>{item.name}</h3>
          {item.processing && <small>{item.processing}</small>}
          {!item.image && <small>{en ? 'Sample photograph unavailable.' : '样品照片暂时无法加载。'}</small>}
        </div><Mark/>
      </article></a>)}</div>
  </section>
}

function RelatedCategories({links,lang,category}: Pick<SampleInputs,'links'|'lang'|'category'>) {
  const en = lang === 'en'
  const designs = categoryDesigns(lang)
  const related = ['zzj2','zjxlq','txwz','fjcl','djysm','hgcp1','zzj3','zzj1'].flatMap(slug => {
    const item = links.categories?.find(c => c.slug === slug && c.label !== category)
    const design = designs.find(d => d.slug === slug)
    return item && design ? [{...item,design}] : []
  }).slice(0,4)
  if (!related.length) return null
  return <section className="further pad">
    <div className="flex"><h2>{en ? 'Other categories' : '浏览其他分类'}</h2>
      <Action href={links.catalogue || links.products} icon="right">{en ? 'Products' : '产品目录'}</Action></div>
    <div className="catgrid">{related.map(c => <a key={c.slug} href={c.href} className="citem">
      <figure><img className="shot" src={carbonAsset(c.design.image)} alt="" loading="lazy"/></figure>
      <div>{!en && <small>{c.design.title}</small>}<h3>{c.label}</h3></div><Mark/>
    </a>)}</div>
  </section>
}

export function Archive(props: SampleInputs & {sample:Sample}) {
  const {lang,sample,href,links,inquiryHref} = props
  const en = lang === 'en'
  const green = props.categorySlug === 'zzj1' || sample.id.startsWith('r14-zzj1-')
  const fines = sample.id==='fines' || sample.id==='coke-fines' || props.categorySlug==='coke-fines'
  const before = sample.id === 'r14-zzj2-13'
  const calcined = sample.id === 'r14-zzj2-11' || sample.id === 'r14-zzj2-10'
  const tag = before ? 'Before calcination' : green ? 'Green needle coke' : fines ? 'Coke fines'
    : calcined ? 'Calcined electrode coke' : 'Material sample'
  const note = before ? (en ? 'Confirm the required calcination stage against the sample and supply documents.'
    : '原目录将本条目列于熟焦分类。请按所需煅烧状态核对样品和供货文件。')
    : green ? (en ? 'Confirm the processing stage and sample specifications.' : '针状焦煅烧前的实物形态。按后续加工的需要，向业务人员确认原料状态与样品规格。')
    : fines ? (en ? 'Include the test method and range when specifying particle size or moisture.' : '查看粉焦的实物形态。对粒度或含水量有要求时，请提供试验方法与目标范围。')
    : sample.particleSize ? (en ? 'Specify the unit and sieving conditions in your enquiry.' : '选择目录所标的粒度范围。咨询时另附粒度单位和筛分条件。') : ''
  return <>
    <section className="indiv pad" id="material-sample" tabIndex={-1}>
      <Trail {...props} title={sample.name} archive/>
      <div className="indgrid">
        {sample.image ? <Lens sample={sample} href={href} lang={lang}/> : <Unavailable {...props}/>}
        <article><div className="route">{tag}</div><h1>{sample.name}</h1>
          <Sizes {...props}/>
          {sample.processing && <p>{sample.processing}</p>}
          {note && <p>{note}</p>}
          <div className="buttons">
            <Action href={inquiryHref} primary>{en ? 'Enquire' : '咨询此样品'}</Action>
            <Action href={photoLink(href,sample)} icon="lens">{en ? 'View original photo' : '查看原图'}</Action>
          </div>
        </article>
      </div>
    </section>
    {(green || before || fines) && links.plant && <div className="unavailable pad white">
      <div><div className="route">Further reading</div>
        <h2>{en ? 'Needle coke production' : fines ? '认识针状焦' : '从生焦到熟焦'}</h2></div>
      <article><p>{en ? 'Explore petroleum needle coke production at the Linyi plant.'
        : '在临邑生产基地，沿油浆脱固、萃取和富芳精制等环节，了解油系针状焦的生产过程。'}</p>
        <Action href={links.plant}>{en ? 'Visit the plant' : '参观生产基地'}</Action></article>
    </div>}
    <SampleShelf {...props}/>
    <RelatedCategories {...props}/>
  </>
}
