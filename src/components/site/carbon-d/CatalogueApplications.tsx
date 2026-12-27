import React from 'react'
import type { readIndustryPage } from '../../../lib/site/industry-read'
import { supplyLabel } from '../../../lib/site/applications'
import { Art, Opening, Paths, SplitUse, TechnicalBand } from './CatalogueParts'
import { catalogueView, type CatalogueProps, type CatalogueView } from './catalogue-model'
import { Action, Mark } from './DetailActions'
import { CarbonSummary } from './DetailTechnical'
import { carbonUse, detailLink, type Use } from './detail-model'

type Application = Extract<NonNullable<Awaited<ReturnType<typeof readIndustryPage>>>, { kind: 'application' }>['data']
type ApplicationProps = Omit<CatalogueProps, 'sp'> & { application: Application; sp?: CatalogueProps['sp'] }
type Scene = 'steel' | 'battery'

// Titles select only the R14 editorial layout. Never infer related products
// or their form keys from a title, an illustration or a reciprocal use label.
function sceneOf(title: string): Scene | undefined {
  switch (title.trim().toLowerCase()) {
    case '钢铁冶炼': case '钢铁冶炼 · 电极与接头': case 'steelmaking': case 'electric arc furnace':
      return 'steel'
    case '锂电负极': case '锂电负极 · 人造石墨': case 'lithium-ion batteries': case 'lithium-ion battery anodes':
      return 'battery'
  }
}

function scenes(view: CatalogueView) {
  const { en, topics } = view
  return (['steel', 'battery'] as const).map(key => {
    const steel = key === 'steel'
    const matches = topics.filter(item => sceneOf(item.title) === key)
    return {
      key, id: steel ? 'C-M01' : 'C-M02', topic: matches.length === 1 ? matches[0] : undefined,
      title: steel ? (en ? 'Steelmaking' : '钢铁冶炼') : (en ? 'Battery anodes' : '锂电负极'),
      text: steel ? (en ? 'Electrode bodies and threaded nipples' : '电极本体与螺纹接头')
        : (en ? 'Synthetic graphite anode materials' : '人造石墨负极材料'),
      caption: steel ? (en ? 'Steelmaking' : '冶炼行业影像') : (en ? 'AI illustration' : 'AI 应用示意'),
    }
  })
}

export function CatalogueApplications({ view }: { view: CatalogueView }) {
  const { en, topics, usages } = view
  const scenesByTopic = scenes(view)
  const other = topics.filter(topic => !scenesByTopic.some(scene => scene.topic?.id === topic.id))
  return <>
    <section className="apduo white">
      <div className="appsintro pad"><div className="route">Applications</div>
        <h1>{en ? 'Applications' : '行业应用'}</h1>
        <p>{en ? 'Petroleum needle coke in two manufacturing settings.' : '一块油系针状焦，走向两种制造现场。'}</p></div>
      <div className="dual">{scenesByTopic.map((scene, i) => <article key={scene.key}>
        <figure><Art id={scene.id} lead /></figure><div><em>{'0' + (i + 1)}</em>
          <h2>{scene.topic?.title ?? scene.title}</h2>
          {scene.topic ? <Action href={scene.topic.href}>{scene.text}</Action> : <span>{scene.text}</span>}
        </div><small>{scene.caption}</small>
      </article>)}</div>
    </section>
    {!!other.length && <section className="pad"><Paths items={other.map(item => ({
      href: item.href, label: [item.title, item.summary, '#' + item.id].filter(Boolean).join(' · '),
    }))} /></section>}
    <Opening route="From material to application" title={en ? 'From material to application' : '从材料找到用途'}>
      {en ? 'Electrode and nipple coke are used in different parts of a graphite electrode. Anode coke is used in materials for lithium-ion batteries.'
        : '电极焦与接头焦进入石墨电极的不同部位。负极焦则沿另一条路径，进入锂离子电池的负极材料。'}
    </Opening>
    <section className="bridges pad">{usages.map(({ key, title, part, small, href, id }, i) => <article key={key} id={id} tabIndex={id ? -1 : undefined}>
      <em>{'0' + (i + 1)}</em><Art id={small} />
      <h3>{href ? <a href={href} className="coverlink">{title}</a> : title}</h3><Mark icon="right" />
      <span>{en ? part : ['石墨电极本体', '电极螺纹接头', '人造石墨负极材料'][i]}</span>
      <small>{key === 'anode' ? (en ? 'Li-ion batteries' : '锂离子电池') : (en ? 'Electric arc furnace' : '电弧炉炼钢')}</small>
      {href && <Mark />}
    </article>)}</section>
    <TechnicalBand view={view} />
  </>
}

function applicationView(view: CatalogueView, application: Application) {
  const { en, links } = view
  const use = 'page:' + application.id
  const applicationFilters = { tab: 'applications', use }
  const products = application.products.map(product => {
    const row = view.data.rows.find(row => row.target?.href === product.href && row.target.id === product.id &&
      row.target.formKey === product.formKey && row.target.applications.some(page => page.id === application.id))
    const anchor = 'product-' + product.id + (product.formKey ? '-' + product.formKey : '')
    return { ...product, row, anchor, href: detailLink(product.href, applicationFilters) }
  })
  function targetFor(key: Use) {
    const choices = products.flatMap(item => {
      if (item.service || item.formKey || !item.row) return []
      const apps = item.row.applications?.filter(app => app.id && carbonUse(app.label) === key) ?? []
      if (apps.length === 1 && apps[0].id) return [{ id: item.anchor, href: detailLink(item.href, { app: apps[0].id }) }]
      return carbonUse(item.title) === key ? [{ id: item.anchor, href: item.href }] : []
    })
    return choices.length === 1 ? choices[0] : undefined
  }
  const materials = products.filter(item => !item.service && !item.formKey && item.row?.category?.slug === 'fjcl' &&
    carbonUse(item.title) !== 'anode')
  const related = view.comparisons.filter(pair => products.some(product => product.id === pair.record.id &&
    !product.formKey && product.row?.updatedAt === pair.record.revision))
  const comparison = related.length === 1 ? related[0] : undefined
  const current = sceneOf(application.title)
  const electrode = targetFor('electrode')
  const nipple = targetFor('nipple')
  const anode = targetFor('anode')
  const material = materials.length === 1 && materials[0].anchor !== anode?.id
    ? { id: materials[0].anchor, href: materials[0].href } : undefined
  const represented = current === 'steel' ? [electrode, nipple] : current === 'battery' ? [anode, material] : []
  return {
    ...view, application, comparison, applicationFilters, current, electrode, nipple, anode, material,
    byTopic: links.products && view.list({ tab: 'filter', use }),
    products: products.filter(item => !represented.some(link => link?.id === item.anchor)).map(item => ({
      href: item.href, id: item.anchor, label: [item.productName, item.title, !item.service && supplyLabel(item.supplyState, view.lang)]
        .filter(Boolean).join(en ? ' · ' : '　/　'),
    })),
  }
}

type Guide = ReturnType<typeof applicationView>

function Steel({ guide }: { guide: Guide }) {
  const { en, lang, comparison, applicationFilters, electrode, nipple, usages, application } = guide
  return <>
    <Opening route="Inside the electrode" title={en ? 'One electrode, two kinds of coke' : '一根电极，两种焦'}>
      {application.body || (en ? 'Graphite electrodes conduct current in an electric arc furnace. As the lower end is consumed, a tapered nipple connects a new section above.'
        : '石墨电极在电弧炉中传导电流。随着下端消耗，新的电极从上方接入，双锥螺纹接头将相邻两段连接起来。')}
    </Opening>
    <section className="exploded fit">
      <figure><Art id="C-M03" /></figure>
      <div className="explode-label a"><span>{en ? 'Body' : '电极本体'}</span>{en ? 'Electrode coke' : '电极焦'}</div>
      <div className="explode-label b"><span>{en ? 'Threaded nipple' : '螺纹接头'}</span>{en ? 'Nipple coke' : '接头焦'}</div>
      <small>{en ? 'Exploded graphite electrode · Not to scale' : '石墨电极分解示意　/　非等比例'}</small>
    </section>
    <section className="steelchoice pad">{usages.slice(0, 2).map(({ key, title, part }) => {
      const href = key === 'electrode' ? electrode?.href : nipple?.href
      const id = key === 'electrode' ? electrode?.id : nipple?.id === electrode?.id ? undefined : nipple?.id
      return <article key={key} id={id} tabIndex={id ? -1 : undefined}>
        <div className="plate"><Art id={key === 'electrode' ? 'C-M16' : 'C-M14'} /></div>
        <div><h3>{href ? <a className="coverlink" href={href}>{title}</a> : title}</h3>
          <p>{en ? part : part + '用'}</p></div>{href && <Mark />}</article>
    })}</section>
    {comparison && <CarbonSummary lang={lang} sheet={comparison.sheet} columns={[comparison.nipple, comparison.body]}
      href={detailLink(comparison.record.href, applicationFilters)} />}
  </>
}

function Battery({ guide }: { guide: Guide }) {
  const { en, links, application, anode, material } = guide
  return <>
    <section className="cutaway pad">
      <article><div className="route">Inside the anode</div><h2>{en ? 'On copper foil' : '在一层铜箔上'}</h2>
        <p>{application.body || (en ? 'Synthetic graphite is a common anode material. Its coating takes up and releases lithium ions during charging and discharging.'
          : '人造石墨是锂离子电池常用的负极材料之一。负极片上的石墨层在充放电过程中容纳和释放锂离子。')}</p>
        <Paths items={[{ label: en ? 'Anode coke feedstock' : '负极焦原料', ...anode },
          { label: en ? 'Synthetic graphite anode materials' : '人造石墨负极材料', ...material }]} />
      </article>
      <figure><Art id="C-M36" /><b>{en ? 'Copper foil' : '铜箔'}</b><b>{en ? 'Graphite coating' : '石墨涂层'}</b>
        <i className="callout" /><figcaption>{en ? 'Anode illustration · Not to scale' : '负极片示意　/　非等比例'}</figcaption>
      </figure>
    </section>
    <SplitUse en={en} coke={anode?.href} material={material?.href} />
    <section className="researchBand pad"><figure><Art id="C-M09" /></figure>
      <article><div className="route">Research</div><h2>{en ? 'Materials research' : '回到材料研究'}</h2>
        <p>{en ? 'The institute studies how coating pitch relates to the performance of anode materials.'
          : '在高端碳材料研究院，研究人员关注包覆沥青与负极材料性能之间的关系。'}</p>
        <Action href={links.institute ?? links.research}>{en ? 'Visit the institute' : '走进研究院'}</Action>
      </article>
    </section>
  </>
}

export function CarbonApplication(props: ApplicationProps) {
  const { application } = props
  const guide = applicationView(catalogueView({ ...props, sp: props.sp ?? {} }), application)
  const { en, links, products, byTopic, current } = guide
  const choices = scenes(guide)
  const scene = choices.find(item => item.key === current)
  const next = current && choices.find(item => item.key !== current && item.topic)
  const steel = current === 'steel'
  return <div className="cd-catalogue">
    <div className="apphero fit white pad">
      {scene && <figure><Art id={scene.id} lead />
        <figcaption>{steel ? scene.caption : (en ? 'Cylindrical cells · AI illustration' : '圆柱电芯　/　AI 应用示意')}</figcaption></figure>}
      <div className="trail"><a href={links.applications}>{en ? 'Applications' : '行业应用'}</a><i>/</i><span>{application.title}</span></div>
      <article>
        <div className="route">{scene ? (steel ? 'Electric arc furnace' : 'Lithium-ion batteries') : 'Applications'}</div>
        <h1>{application.title}</h1>
        <p>{application.summary || (scene && (steel
          ? (en ? 'Threaded nipples connect graphite electrodes above an electric arc furnace. Each component has its own coke requirements.'
            : '电弧炉上方，一节节石墨电极由螺纹接头连接。两种部件，各有一套用焦要求。')
          : (en ? 'From anode coke to synthetic graphite to the active coating on copper foil.'
            : '从负极焦到人造石墨，再到涂覆在铜箔上的活性材料。')))}</p>
        {!!application.products.length && <Action primary href={byTopic} icon="down">{en ? 'Explore materials' : '探索材料'}</Action>}
      </article>
    </div>
    {scene ? (steel ? <Steel guide={guide} /> : <Battery guide={guide} />)
      : application.body && <section className="allcat pad"><p>{application.body}</p></section>}
    {(!!products.length || !application.products.length) && <section className="nextact pad" id="materials">
      {products.length ? <Paths items={products} /> : <p>{en ? 'No related products are available.' : '暂无关联产品。'}</p>}
    </section>}
    {next && <div className="moreap white fit pad"><figure><Art id={next.id} /></figure>
      <div><div className="route">Next application</div><h2>{next.title}</h2>
        <Action href={next.topic?.href}>{steel ? (en ? 'From anode coke to synthetic graphite' : '从负极焦到人造石墨')
          : (en ? 'One electrode, two kinds of coke' : '一根电极，两种焦')}</Action>
      </div><small>{next.caption}</small></div>}
  </div>
}
