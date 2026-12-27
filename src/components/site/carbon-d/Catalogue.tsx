import React from 'react'
import { PublicFigure } from '../builder-primitives'
import { technicalRows } from '../Comparison'
import { Pagination } from '../Directory'
import { field, pagination } from '../operation-paths'
import { CatalogueApplications } from './CatalogueApplications'
import { Finder, Query } from './CatalogueFinder'
import { Art, CategoryGrid, Opening, Paths, SelectionPaths, Shelf, SplitUse } from './CatalogueParts'
import { Action, Mark } from './DetailActions'
import { cardHref, catalogueView, productAnchor, type CatalogueProps, type CatalogueView } from './catalogue-model'

export { CarbonApplication } from './CatalogueApplications'

function CatalogueIndex({ view }: { view: CatalogueView }) {
  const { en, links, list, categories, all } = view
  const featured = all.filter(row => row.featured && (row.sample ? row.sample.image : row.record?.image))
  const samples = (featured.length ? featured : all.filter(row => row.sample?.image || row.record?.image)).slice(0, 3)
  return <>
    <section className="libhero white fit pad">
      <figure><Art id="C-M04" lead /><figcaption>{en ? 'Needle coke · AI illustration' : '针状焦意象　/　AI 示意'}</figcaption></figure>
      <article><div className="route">Product index</div><h1>{en ? 'Product catalogue' : '产品中心'}</h1>
        <p>{en ? 'Explore petroleum needle coke by product name or application.' : '从油系针状焦出发，按品名查找或按用途选材。'}</p>
        <Query view={view} />
        <div className="buttons"><Action href="#categories" icon="down">{en ? 'All categories' : '全部分类'}</Action>
          <Action href={links.uses} icon="right">{en ? 'Choose by use' : '按用途选材'}</Action></div>
      </article>
    </section>
    <section className="allcat pad" id="categories">
      <div className="flex subbar">
        <h2>{en ? 'Product categories' : '八类产品'}</h2>
        <Action href={list({ tab: 'filters' })} icon="right">{en ? 'Show filters' : '展开筛选'}</Action>
      </div>
      <CategoryGrid items={categories.filter(item => item.design)} en={en} />
      {categories.some(item => !item.design) && <div className="hints">
        {categories.filter(item => !item.design).map(item => <a key={item.value} href={item.href}>{item.label}</a>)}
      </div>}
      <p>{en ? 'The directory identifies categories. Confirm specifications and supply arrangements with sales.'
        : '目录用于识别品类，具体规格与供应安排请向业务人员确认。'}</p>
    </section>
    <section className="selectsup pad white"><div className="route">Petroleum needle coke</div>
      <h2>{en ? 'Three paths by application' : '三种用途，三条路径'}</h2></section>
    <SelectionPaths view={view} />
    <section className="further pad"><div className="flex subbar">
      <h2>{en ? 'Selected samples' : '精选实物'}</h2>
      <Action href={list({ tab: 'filter' })} icon="right">{en ? 'View catalogue' : '查看样品目录'}</Action>
    </div>
    {samples.length > 0 && <Shelf view={view} cards={samples} />}
    </section>
  </>
}

function ChooseByUse({ view }: { view: CatalogueView }) {
  const { en, links, downloads, pair } = view
  const three = pair && technicalRows(pair.sheet, [pair.body, pair.nipple]).filter(row => row.state === 'different').length === 3
  const href = pair?.href
  return <>
    <section className="usepath white pad">
      <div><div className="route">Material selector</div><h1>{en ? 'Choose by use' : '按用途选材'}</h1></div>
      <p>{en ? 'What are you making?' : '你要制造哪种部件？'}<br />
        {en ? 'Find needle coke for the downstream application.' : '从下游用途找到对应的针状焦。'}</p>
    </section>
    <SelectionPaths view={view} />
    <Opening route="Compare specifications" title={en ? 'Chosen your application?' : '已经选好用途？'}>
      {href && (en ? 'Compare specifications for electrode bodies and nipples or review the test methods.'
        : (three ? '电极本体和接头的公开用途表有三项差异。' : '') + '查看完整对照，或分别查阅检验方法。')}
    </Opening>
    <section className="nextact pad"><Paths items={[
      { href, label: en ? 'Compare both applications' : '对照两种用途的技术指标' },
      { href: downloads ? links.methods ?? links.downloads : undefined, label: en ? 'Inspection tables and methods' : '查阅检验表与方法' },
      { href: links.sales ?? links.contact, label: en ? 'Discuss requirements with sales' : '带着需求咨询业务人员' },
    ]} /></section>
  </>
}

type Category = CatalogueView['categories'][number]

function CategorySamples({ view, category }: { view: CatalogueView; category: Category }) {
  const { links, en, list, lang, result, filters, pair } = view
  const green = category.value === 'zzj1'
  const calcined = category.value === 'zzj2'
  const pager = pagination(result, lang, page => list(filters, page) + '#samples')
  const single = green && result.totalDocs === 1 ? result.docs[0] : undefined
  const sample = single && !single.target?.formKey && ['生焦', '针状焦（生焦）', 'green needle coke'].includes(single.name.trim().toLowerCase())
    ? single : undefined
  const photo = sample?.sample ? sample.sample.image : sample?.record?.image
  return <section className="slist pad" id="samples">
    <div className="flex">
      <h2>{green ? (en ? 'Green coke sample' : '生焦样品') : calcined ? (en ? 'Calcined coke' : '熟焦目录') : category.label}</h2>
      {green ? <Action href={links.plant ?? links.tour}>{en ? 'Production process' : '生产工序'}</Action>
        : calcined && <Action href={pair?.href}>{en ? 'Compare specifications' : '按指标对照'}</Action>}
    </div>
    {sample && photo ? <div className="greenCase" id={productAnchor(sample)} tabIndex={-1}>
      <PublicFigure image={photo} />
      <article><div className="route">Green needle coke</div><h2>{en ? 'The fracture surface' : '观察生焦断面'}</h2>
        <p>{en ? 'The photograph shows the whole piece and sample tray. Refer to the sieving record for particle size.'
          : '这张样品照片保留了整块生焦与样品盘。可放大查看断面纹理，颗粒规格请查对应筛分记录。'}</p>
        <Action href={cardHref(view, sample, filters)}>{en ? 'Green coke record' : '生焦档案'}</Action>
      </article>
    </div> : result.docs.length ? <Shelf view={view} cards={result.docs} filters={filters} page={result.page} />
      : <p role="status">{pager.empty || (en ? 'No matching products' : '没有匹配的产品')}</p>}
    {calcined && <p>{en ? 'Numbers follow the original labels. Confirm units separately. Green electrode coke remains in its original category. Verify its processing stage before selection.'
      : '数字沿用原目录标识，单位需另行核实。“煅前电极焦”按原目录保留，选用前请确认加工状态。'}</p>}
    <Pagination data={{ ...pager, groups: [] }} lang={lang} />
  </section>
}

function CategoryPage({ view, category }: { view: CatalogueView; category: Category }) {
  const { links, en, categories, list, usages } = view
  const { value, design, label } = category
  if (!design) return null
  const carbon = value === 'zzj1' || value === 'zzj2'
  const object = value === 'fjcl' || value === 'zzj3'
  const other = ['zzj2', 'zjxlq', 'txwz', 'fjcl', 'djysm', 'hgcp1', 'zzj3', 'zzj1']
    .flatMap(slug => categories.filter(item => item.value === slug && item !== category)).slice(0, 4)
  const requirements = [...design.requirements, en
    ? ['Supply', 'Confirm product name, supply scope and lead time with sales']
    : ['供货确认', '与业务人员核对具体品名、供应范围及交期']]
  const caption = value === 'zzj2' ? (en ? 'Needle coke · AI illustration' : '针状焦意象 · AI 示意')
    : value === 'zzj1' ? (en ? 'Green coke · Detail' : '生焦样品 · 局部') : (en ? 'Category image' : '官网分类配图')
  return <div className={design.scene}>
    <section className={'category pad fit ' + (object ? 'photoobject' : 'photowide') + (carbon ? ' iscarb' : '')}>
      <div className="trail"><a href={list()}>{en ? 'Products' : '产品中心'}</a><i>/</i>
        <a href={list({ tab: 'filter', category: value })}>{en ? 'Category' : '分类目录'}</a><i>/</i><span>{label}</span>
      </div>
      <article><div className="route">{design.title}</div><h1>{label}</h1><p>{design.intro}</p>
        <div className="buttons">
          <Action primary href={carbon ? '#samples' : links.sales ?? links.contact} icon={carbon ? 'down' : 'ne'}>
            {carbon ? (en ? 'View samples' : '查阅样品') : (en ? 'Enquire' : '咨询产品')}
          </Action>
          <Action href={carbon ? links.sales ?? links.contact : links.contact}>{carbon ? (en ? 'Enquire' : '产品咨询') : (en ? 'Contact sales' : '业务联系')}</Action>
        </div>
      </article>
      <figure><Art id={value === 'zzj2' ? 'C-M04' : design.image} lead /><figcaption>{caption}</figcaption></figure>
    </section>
    {carbon && <CategorySamples view={view} category={category} />}
    <section className="requirements pad"><article>
      <div className="route">Enquiries</div><h2>{carbon ? (en ? 'Before selection' : '选材时先确认') : (en ? 'Before you enquire' : '咨询前准备')}</h2>
      <Action href={value==='zzj3' ? links.contact : links.sales ?? links.contact}>{value === 'zzj3' ? (en ? 'Contact market service' : '联系市场服务部') : (en ? 'Enquiry checklist' : '填写咨询清单')}</Action>
    </article><div>{requirements.map(([title, text], i) => <section key={title}>
      <em>{String(i + 1).padStart(2, '0')}</em><h3>{title}</h3><p>{text}</p>
    </section>)}</div></section>
    {value === 'fjcl' && <SplitUse en={en} coke={links.anode} material={list({ tab: 'filter', category: value })} />}
    {value === 'zzj2' && <section className="other pad">
      <div className="flex"><h2>{en ? 'Other uses' : '按用途继续选材'}</h2>
        <Action href={list()} icon="right">{en ? 'All products' : '全部产品'}</Action></div>
      <div className="ot">{usages.filter(item => item.key !== 'anode' && item.href).map(item =>
        <a className="flex" key={item.key} href={item.href}><Art id={item.small} />
          <div><small>{item.part}</small><h3>{item.title}</h3></div><Mark /></a>)}</div>
    </section>}
    {!!other.length && <section className="further pad"><div className="flex">
      <h2>{en ? 'Other categories' : '浏览其他分类'}</h2>
      <Action href={list()} icon="right">{en ? 'Product catalogue' : '产品目录'}</Action>
    </div><CategoryGrid items={other} en={en} /></section>}
  </div>
}

export function CarbonCatalogue(props: CatalogueProps) {
  const view = catalogueView(props)
  const { filters, categories, sp, result } = view
  const tab = field(sp.tab)
  const category = categories.find(item => item.value === filters.category)
  const filtered = !!(filters.use || filters.kind || filters.order || filters.process || filters.size || filters.grade.length)
  const lookup = tab === 'name' || (!tab && !!filters.q && !filters.category && !filtered)
  const index = !tab && !filtered && !filters.q
  return <div className="cd-catalogue">
    {tab === 'applications' ? <CatalogueApplications view={view} />
      : tab === 'uses' ? <ChooseByUse view={view} />
      : index && category?.design && !!result.docs.length ? <CategoryPage view={view} category={category} />
      : index && !filters.category && result.page === 1 ? <CatalogueIndex view={view} />
      : <Finder view={view} lookup={lookup} open={tab === 'filters'} />}
  </div>
}
