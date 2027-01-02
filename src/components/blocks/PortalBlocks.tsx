import React, { type ReactNode } from 'react'
import type { BlockBinding, Locale, PortalItem, PortalSearch, PortalSite } from '../../lib/design/public-model'
import { isProductGrid, type LayoutPlan, type LeadMode, type PlannedBlock } from '../../lib/design/registry'
import { resolveSection, type DesignV1 } from '../../lib/design/resolve'
import { readingLines, records, words } from '../../lib/design/text'
import { PublicFigure } from '../site/builder-primitives'
import { Disclosure } from '../site/builder-primitives/enhancements'
import { StarterIndex } from '../site/StarterIndex'
import { anchorId, IndexList, SearchForm } from '../site/Directory'
import { NewsHighlights } from '../site/NewsHighlights'
import { isImagePath, isPublicPath, linkAttributes, RouteLink, visibleLink } from '../site/links'
import { palette } from '../site/surface'
import { MotionStage } from './motion/MotionStage'

interface BlockView {
  block: PlannedBlock
  design: DesignV1
  lang: Locale
  binding: BlockBinding
  starterSection?: 'blank' | 'cover' | 'chapter' | 'index'
  subject?: string
  actionLabel?: string
  isLead: boolean
  policy?: ReactNode
  leadMode?: 'story' | 'split' | 'gallery'
  /** One leading gallery image can be above the fold without carrying the H1. */
  prioritizeStill?: boolean
  finder?: PortalSearch
  /** Caller is responsible for resolving a scoped, published custom form. Never put it on a home page. */
  form?: ReactNode
}

function Words({ value }: { value: unknown }) {
  const lines = readingLines(value)
  if (!lines.length) return null
  const result: ReactNode[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.kind === 'li') {
      const list = [line]
      while (lines[i + 1]?.kind === 'li') list.push(lines[++i])
      result.push(<ul key={i}>{list.map((v, j) => <li key={j}>{v.text}</li>)}</ul>)
    } else {
      const Tag = line.kind
      result.push(<Tag key={i}>{line.text}</Tag>)
    }
  }
  return <div className="hyp-copy">{result}</div>
}

function Actions({ action, secondary }: Pick<BlockBinding, 'action' | 'secondary'>) {
  if (!visibleLink(action) && !visibleLink(secondary)) return null
  return <div className="hyp-actions"><RouteLink link={action} action /><RouteLink link={secondary} /></div>
}

function rowBinding(binding: BlockBinding, id: unknown) {
  const key = typeof id === 'string' || typeof id === 'number' ? String(id) : ''
  return key && binding.rows && Object.hasOwn(binding.rows, key) ? binding.rows[key] : undefined
}

function Facts({ facts, lang }: { facts: BlockBinding['facts']; lang: Locale }) {
  const valid = facts?.filter(f => words(f.label) && words(f.unit) && words(f.date) && words(f.source) &&
    (words(f.value) || Number.isFinite(f.value)))
  if (!valid?.length) return null
  return <dl className="hyp-facts">
    {valid.map((f, i) => <div key={i}>
      <dt>{f.label}</dt>
      <dd><strong>{f.value}</strong> {f.unit}</dd>
      <dd className="hyp-meta">{f.date} · {lang === 'en' ? 'Source: ' : '依据：'}{f.source}</dd>
    </div>)}
  </dl>
}

function BulletinColumns({ items,lang }: {items:readonly PortalItem[];lang:Locale}) {
  const en = lang==='en'
  const labels = {procurement:en ? 'Procurement' : '采购招标', disclosure:en ? 'Public notices' : '信息公示'}
  return <div className="hyp-bulletin-columns">
    {(['procurement','disclosure'] as const).map(type=>{
      const group=items.filter(item=>item.bulletinType===type)
      return group.length ? <section key={type} aria-label={labels[type]}>
        <p className="hyp-eyebrow">{labels[type]}</p>
        <IndexList items={group}/>
      </section> : null
    })}
  </div>
}

function bodyFor({ block, lang, binding, isLead, leadMode, prioritizeStill, finder, form, policy }: BlockView): ReactNode {
  const { type, fields: f, variant } = block
  const title = words(f.title) || words(f.heading)
  const Title = isLead ? 'h1' : 'h2'
  const head = <>
    {words(f.eyebrow) && <p className="hyp-eyebrow">{words(f.eyebrow)}</p>}
    {(policy || title) && <Title>{policy || title}</Title>}
  </>
  const actions = <Actions action={binding.action} secondary={binding.secondary} />
  const figure = <PublicFigure image={binding.image} lead={isLead} slot={type === 'intro' ? 'media' : undefined} />
  switch (type) {
    case 'intro':
    case 'editorialSplit':
    case 'ctaBanner':
    case 'contactInfo': {
      if (type === 'intro' && variant === 'locations') {
        return <div className="hyp-feature" data-primary-lead={isLead || undefined}>
          <div className="hyp-feature-copy">{head}<Words value={f.body} /></div>
          <div className="hyp-lead-gallery">
            {(['left', 'right'] as const).map(key => {
              const location = binding.locations?.[key]
              if (!location?.title) return null
              return <div key={key} data-image-slot={`locations.${key}.media`}>
                <PublicFigure image={location.image} lead={isLead} />
                <h2>{visibleLink(location.action)
                  ? <a {...linkAttributes(location.action)}>{location.title}</a> : location.title}</h2>
              </div>
            })}
          </div>
        </div>
      }
      const bullets = records(f.bullets).map(row => words(row.text)).filter(Boolean)
      const split = leadMode
        ? leadMode === 'split' && isImagePath(binding.image?.src) && !!words(binding.image?.alt)
        : variant === 'split' || variant === 'columns' || type === 'ctaBanner'
      if (!title && !words(f.body) && !words(f.description) && !binding.image) return null
      return <div className="hyp-feature" data-split={split || undefined} data-primary-lead={isLead || undefined}
        data-image-first={!leadMode && f.imagePosition === 'left' || undefined}>
        <div className="hyp-feature-copy">
          {head}
          <Words value={f.body ?? f.description} />
          {bullets.length > 0 && <ul className="hyp-points">{bullets.map((item, i) => <li key={i}>{item}</li>)}</ul>}
          {actions}
        </div>
        {finder ? <SearchForm lang={lang} search={finder} /> : figure}
        {type === 'contactInfo' && !!binding.items?.length && <IndexList items={binding.items} />}
      </div>
    }
    case 'richText':
      return title || readingLines(f.body).length ?
        <div className="hyp-reading">{head}<Words value={f.body} /></div> : null
    case 'mediaFigure':
      return binding.image || words(f.body) ? <div className="hyp-gallery-plate">
        <PublicFigure image={binding.image && !('tablet' in binding.image)
          ? { ...binding.image, alt: words(f.alt) || binding.image.alt } : binding.image}
          slot="media" caption={words(f.body)} lead={prioritizeStill} /></div> : null
    case 'contentList':
    case 'featuredProducts': {
      const rawLimit = type === 'featuredProducts' ? f.maxItems : f.limit
      const limit = typeof rawLimit === 'number' && Number.isInteger(rawLimit) && rawLimit > 0 ? rawLimit : 6
      const items = binding.items?.slice(0, limit) ?? []
      if (!items.length && !binding.directory) return null
      return <>
        <div className="hyp-title-row"><div>{head}<Words value={f.description} /></div>{actions}</div>
        {items.length && variant==='procurementSplit' && f.source==='procurement'
          ? <BulletinColumns items={items} lang={lang} />
          : items.length ? binding.news && f.source === 'news'
          ? <NewsHighlights items={items} {...binding.news} lang={lang} />
          : <IndexList items={items} showArrow={type !== 'featuredProducts' && f.source !== 'products'}
            variant={isProductGrid(variant) ? variant : leadMode === 'gallery' || variant === 'gallery' ? 'gallery' : 'rows'} /> :
          <div className="hyp-state">
            <p>{binding.directory?.message || (lang === 'en' ? 'No items found.' : '暂无符合条件的内容。')}</p>
            <RouteLink link={binding.directory?.clear} />
          </div>}
      </>
    }
    case 'heroSlider': {
      // One readable feature and an ordinary list in document order, never a timed barrier to navigation.
      const slides = records(f.slides).filter(slide => words(slide.title))
      if (!slides.length) return null
      return <div className="hyp-stories">{slides.map((slide, i) => {
        const ref = rowBinding(binding, slide.id)
        const Heading = i === 0 ? Title : 'h2'
        const primary = i === 0 && isLead
        const split = !primary || !leadMode || leadMode === 'split' && isImagePath(ref?.image?.src) && !!words(ref?.image?.alt)
        return <article key={i} className="hyp-feature" data-split={split || undefined} data-primary-lead={primary || undefined}>
          <div className="hyp-feature-copy">
            {words(slide.eyebrow) && <p className="hyp-eyebrow">{words(slide.eyebrow)}</p>}
            <Heading>{primary && policy || words(slide.title)}</Heading>
            <Words value={slide.subtitle} />
            <Actions action={ref?.action} secondary={ref?.secondary} />
          </div>
          <PublicFigure image={ref?.image} lead={!i && isLead} />
        </article>
      })}</div>
    }
    case 'industryAccordion': {
      const items = records(f.items).filter(row => words(row.title))
      return items.length ? <>
        {head}
        <Words value={f.description} />
        <ol className="hyp-industry">{items.map((row, i) => {
          const ref = rowBinding(binding, row.id)
          return <li key={i}>
            <details name={'industry-' + block.key} open={i === 0}>
              <summary>
                <span className="hyp-meta">{words(row.code) || String(i + 1).padStart(2, '0')}</span>
                <span>{words(row.title)}</span>
              </summary>
              <div>
                {words(row.subtitle) && <p className="hyp-eyebrow">{words(row.subtitle)}</p>}
                <Words value={row.description} />
                <Actions action={ref?.action} secondary={ref?.secondary} />
                <PublicFigure image={ref?.image} />
              </div>
            </details>
          </li>
        })}</ol>
      </> : null
    }
    case 'timeline':
    case 'honors':
    case 'processChain':
    case 'globalFootprint': {
      const rows = records(type === 'timeline' ? f.milestones : type === 'honors' ? f.items
        : type === 'processChain' ? f.steps : f.locations).filter(row => words(row.title ?? row.name))
      if (!rows.length) return null
      return <>
        {head}
        <Words value={f.description} />
        <ol className="hyp-sequence">{rows.map((row, i) => <li key={i}>
          <span className="hyp-serial">{words(row.year ?? row.stepNumber ?? row.region ?? row.code)}</span>
          <div>
            <h3>{words(row.title ?? row.name)}</h3>
            <Words value={[row.subtitle, row.category, row.issuer, row.description, row.address]
              .map(words).filter(Boolean).join('\n')} />
            <RouteLink link={rowBinding(binding, row.id)?.action} />
          </div>
        </li>)}</ol>
      </>
    }
    case 'statsWall':
    case 'dataAnalytics':
    case 'rdInnovation': {
      const capabilities = records(f.capabilities).filter(row => words(row.title))
      if (!binding.facts?.length && (type !== 'rdInnovation' ||
          !capabilities.length && !words(f.description) && !binding.image)) return null
      return <>
        <div className="hyp-feature" data-split>
          <div className="hyp-feature-copy">
            {head}
            <Words value={f.description} />
            {capabilities.map((row, i) => <div key={i}><h3>{words(row.title)}</h3>
              <Words value={row.description} /></div>)}
            {actions}
          </div>
          {figure}
        </div>
        <Facts facts={binding.facts} lang={lang} />
      </>
    }
    case 'embeddedForm':
      return form || (visibleLink(binding.action) ? <>{head}{actions}</> : null)
  }
}

/** Only the starter's own lead and adjacent section change composition.
 * Keep subsequent user blocks in order and honour explicit page modes. */
export function starterSection(plan: LayoutPlan, starter: PortalSite['starterKey'], theme: DesignV1['theme'],
  mode: LeadMode | undefined, block: PlannedBlock): BlockView['starterSection'] {
  const [first, second] = plan.blocks
  if (!starter || first?.type !== 'intro' || plan.leadKey !== first.key) return
  if (plan.finderIndexKey) {
    if (block === first) return 'cover'
    if (block === second && !isProductGrid(block.variant) && (block.variant === 'rows' || theme === 'enterprise-navy')) return 'index'
    return
  }
  if (mode && mode !== 'auto') return
  if (starter === 'blank' && first.variant === 'text' && block === first) return 'blank'
  if ((starter === 'brand' || starter === 'services') && first.variant === 'split') {
    if (block === first) return 'cover'
    if (block === second && block.type === 'intro' && block.variant === 'text') return 'chapter'
  }
}

function starterBody(view: BlockView) {
  const { block, binding, lang, design, starterSection, finder, subject, policy } = view
  const { title, body } = block.fields
  const en = lang === 'en'
  const target = visibleLink(binding.action) ? binding.action : undefined
  const editorial = design.theme === 'editorial-gallery'
  const heading = policy || words(title)
  if (starterSection === 'index') {
    const items = binding.items?.slice(0, Number(block.fields.limit))
    if (!items?.length) return bodyFor(view)
    return <StarterIndex lang={lang} title={words(title)} items={items} theme={design.theme}
      categories={binding.categories} />
  }
  const image = <PublicFigure image={binding.image} lead={view.isLead} slot="media"
    caption={editorial && starterSection === 'cover' ? binding.image?.alt : undefined} />
  const link = target && <a className={starterSection === 'cover' ? 'st-action' : 'st-line'}
    {...linkAttributes(target)}>{view.actionLabel || target.label}</a>
  if (starterSection === 'blank') return <div className="st-frame st-article"><div className="st-station">
    <h1>{heading}</h1><Words value={body} />{link}{image}
  </div></div>
  if (starterSection === 'chapter') {
    if (!heading && !words(body) && !binding.image) return null
    return <div className="st-frame st-chapter st-read">
      {heading && <h2>{heading}</h2>}<div><Words value={body} />{link}{image}</div>
    </div>
  }
  const label = subject || target?.label
  const directory = finder && !finder.disabledReason && isPublicPath(finder.action) && !/[?#]/.test(finder.action)
    ? finder.action + (en ? '?lang=en' : '') + '#material-finder' : ''
  return <div className="st-frame st-cover">
    <div className="st-lead">
      {label && <div className="st-subject">
        {finder && target ? <a {...linkAttributes(target)}>{label}</a> : label}
      </div>}
      <h1>{heading}</h1>
      <Words value={body} />
      {finder ? <div className="st-finders">
        <a {...linkAttributes({label:en ? 'Find by name' : '按品名查找',href:directory,disabledReason:finder.disabledReason})}>
          {en ? 'Find by name' : '按品名查找'}
        </a>
        <Disclosure label={en ? 'Find by use' : '按用途查找'}>
          <SearchForm lang={lang} search={finder} />
        </Disclosure>
      </div> : link}
    </div>
    {image}
  </div>
}

export function PortalBlock(view: BlockView) {
  const { block, design, isLead, binding, lang, leadMode } = view
  const body = view.starterSection ? starterBody(view) : bodyFor(view)
  if (!body) return null
  const { fields: f } = block
  const section = resolveSection(design, {
    tone: f.tone ?? (f.styleVariant === 'dark' || f.styleVariant === 'light' ? f.styleVariant : 'inherit'),
    density: f.density,
  })
  const motion = block.motion && <MotionStage motion={block.motion} lang={lang}
    materialIndex={block.type === 'contentList' && f.source === 'products'} />
  return <section id={anchorId(binding.anchor)} className={view.starterSection ? 'st-section' : 'hyb-section hyp-section'}
    data-starter-section={view.starterSection} data-section-tone={view.starterSection ? words(f.tone) : undefined}
    data-block-key={block.key} data-kind={block.type} data-layout={block.variant} data-density={section.density}
    data-lead={isLead || undefined} data-lead-mode={leadMode} style={palette(section.surface)}>
    {view.starterSection ? <>{body}{motion}</> : <div className="hyb-wrap">{body}{motion}</div>}
  </section>
}
