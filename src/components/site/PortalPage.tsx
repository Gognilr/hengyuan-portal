import React, { type ReactNode } from 'react'
import { groupDisplays, editorial } from '../../lib/design/showcase'
import { emptySection } from './showcase/visibility'
import { Panel } from './showcase/Panel'
import { planLayout } from '../../lib/design/registry'
import type { BlockBinding, Locale, PortalPageProps, PortalSite } from '../../lib/design/public-model'
import { resolveDesign } from '../../lib/design/resolve'
import { records, words } from '../../lib/design/text'
import { catalogueTerms } from '../../lib/site/catalogue-contract'
import { PortalBlock, starterSection } from '../blocks/PortalBlocks'
import { PublicFigure, SiteFrame } from './builder-primitives'
import { Comparison } from './Comparison'
import { Directory, SearchForm } from './Directory'
import { OfficialAccounts } from './FooterChannels'
import { isImagePath, RouteLink, validLink, visibleLink } from './links'
import { SiteSearch } from './SiteSearch'
import { validSearchScope } from './search-model'
import { RuilaiFrame } from './ruilai-d/Navigation'
import { RuilaiContent } from './ruilai-d/Content'
import { applicationBlockKeys } from './ruilai-d/Applications'
import { RuilaiUnavailable } from './ruilai-d/Unavailable'
import { RuilaiAccess } from './ruilai-d/Service'
import type { RuilaiHomeProps } from './ruilai-d/model'
import { ruilaiLayout, ruilaiScene } from '../../lib/design/ruilai-layout'
import { CarbonFrame } from './carbon-d/Navigation'
import { CarbonContent } from './carbon-d/Content'
import type { CarbonServiceData } from './carbon-d/Services'
import { carbonLayout } from '../../lib/design/carbon-layout'
import { groupContent } from './group-d/GroupContent'
import type { GroupServiceData } from './group-d/Services'
import { GroupUnavailable } from './group-d/Navigation'
import { Action, Heading } from './group-d/HomeParts'
import { PortalStyles } from './PortalStyles'
import type { PortalSurface } from '../../lib/design/portal-styles'

const states = {
  'missing-translation': ['当前语言的内容尚未发布。', 'This page is not available in English yet.'],
  'not-found': ['未找到此页面。', 'Page not found.'],
  unavailable: ['内容已撤回或暂不可用。', 'This content is unavailable.'],
  error: ['暂时无法加载，请稍后重试。', 'Unable to load this page. Please try again later.'],
}

export function PortalFrame({ lang, site, children, imageLead = false, homeApplications, starter, surface = 'module' }: {
  lang: Locale; site: PortalSite; children: ReactNode; imageLead?: boolean; homeApplications?: boolean
  starter?: PortalSite['starterKey']
  surface?: PortalSurface
}) {
  const design = resolveDesign(site)
  if (design.kind !== 'v1') return null
  const styles = <PortalStyles site={site} surface={surface} starter={starter}/>
  if (!site.fullCover && site.identity?.key === 'ruilai') return <RuilaiFrame site={site} lang={lang} design={design}
    homeApplications={homeApplications}>{styles}{children}</RuilaiFrame>
  if (!site.fullCover && site.identity?.key === 'carbon') return <CarbonFrame site={site} lang={lang} design={design}>{styles}{children}</CarbonFrame>
  const tools = site.enabledModules?.bilingual === true && visibleLink(site.alternate) ? [site.alternate] : []
  const scope = site.searchScope
  const links = site.identity?.key === 'group' ? site.groupLinks : undefined
  const search = site.enabledModules?.search === true && validSearchScope(scope) &&
    site.home === '/sites/' + scope + (lang === 'en' ? '?lang=en' : '')
    ? <SiteSearch scope={scope} lang={lang} group={site.identity?.key === 'group' ? (site.navigation ?? []) : undefined} /> : undefined
  return <SiteFrame design={design} lang={lang} portal fullCover={site.fullCover} name={site.name} shortName={site.shortName ?? undefined}
    starter={starter} shellSettings={site.shell} tagline={site.tagline}
    imageLead={imageLead} identity={site.identity} home={site.home} homeDisabledReason={site.homeDisabledReason}
    navigation={site.navigation}
    footerLinks={site.footerLinks} registration={site.registration} filingPending={site.filingPending} contact={site.contact}
    channels={site.channels} groupLinks={links}
    footerText={site.footerText} tools={tools} searchControl={search}>
    {styles}{children}
    {links && !links.compact && links.services.length > 0 && <div className={lang === 'en' ? 'gd-site en' : 'gd-site'}>
      <section className="gd-footlinks night pad">
        <Heading name="Get in touch" title={lang === 'en' ? 'Contact us' : '联系恒源'}/>
        <div>{links.services.map(link => <Action key={link.href} to={link} diagonal/>)}</div>
      </section>
    </div>}
  </SiteFrame>
}

/** Import portal.css once at the host route. Call only for explicit v1. No fetching or client-side CMS queries.
 * The host handles redirects/404 status, unsupported versions and the legacy branch. */
export function PortalPage({ lang, site, page, bindings = {}, formFor, footageFor, children, policy, contactPanels,
  services, groupBody, carbonBody, carbonServices, carbonView, ruilaiBody, ruilaiData }: PortalPageProps & {
  children?: ReactNode
  contactPanels?: ReactNode
  services?: GroupServiceData
  groupBody?: ReactNode
  ruilaiBody?: ReactNode
  ruilaiData?: Pick<RuilaiHomeProps,'view'|'points'|'sp'|'research'|'procurement'|'contactPublished'>
  carbonBody?: ReactNode
  carbonServices?: CarbonServiceData
  carbonView?: unknown
  policy?: ReactNode
  formFor?: (blockKey: string) => ReactNode
  footageFor?: (block:import('../../lib/design/showcase').DisplayRow) => ReactNode
}) {
  const resolved = resolveDesign(site)
  if (resolved.kind !== 'v1') return null
  const design = resolved
  const en = lang === 'en'
  const homePolicy = page.pageRole === 'home' ? policy : undefined
  const surface = page.pageRole === 'home' ? 'home' : 'page'
  const home = { label: en ? 'Home' : '首页', href: site.home, disabledReason:site.homeDisabledReason }
  if (page.state==='missing-translation' && site.identity?.key==='ruilai' && en) {
    return <PortalFrame lang={lang} site={site}><RuilaiUnavailable site={site} back={page.back}/></PortalFrame>
  }
  if (site.identity?.key==='ruilai' && (page.state==='unavailable' || page.state==='not-found')) {
    return <PortalFrame lang={lang} site={site}>
      <RuilaiAccess site={site} lang={lang} status={page.state==='unavailable'?403:404} back={page.back}/>
    </PortalFrame>
  }
  if (page.state === 'missing-translation' && site.identity?.key === 'group' && en) {
    return <PortalFrame lang={lang} site={site}><GroupUnavailable site={site} back={page.back}/></PortalFrame>
  }
  if (page.state) return <PortalFrame lang={lang} site={site}>
    <div className="hyb-wrap hyp-status">
      <h1>{states[page.state][en ? 1 : 0]}</h1>
      <RouteLink link={page.back || home} back />
    </div>
  </PortalFrame>
  const starter = page.pageRole === 'home' && !site.identity?.key ? site.starterKey : undefined
  const plan = planLayout({ ...page, projected:true, locale: lang, enabledModules: site.enabledModules, catalogStarter:starter === 'catalog' })
  const first = plan.blocks[0]
  const bindingOf = (key: string): BlockBinding => Object.hasOwn(bindings, key) ? bindings[key] : {}
  // The application supplies its own H1. Keep other CMS modules in their
  // original order and let their headings remain subordinate to that H1.
  const applicationKeys = site.identity?.key==='ruilai' ? applicationBlockKeys(ruilaiBody) : undefined
  const displays=groupDisplays(plan.blocks,bindingOf,applicationKeys ? undefined : plan.leadKey)
  const lead = first && displays.groups.get(first.key)
  const hasLead = first && first.key === plan.leadKey &&
    (!lead || site.displayMode==='preview' || !emptySection(lead.main,lead.items)) &&
    (first.type !== 'heroSlider' || records(first.fields.slides).some(row => words(row.title)))
  const finder = plan.finder && (page.finder || {
    action: site.home.split(/[?#]/)[0].replace(/\/$/, '') + '/products',
    label: catalogueTerms({},lang).search,
  })
  const leadMode = page.leadMode === 'story' || page.leadMode === 'split' || page.leadMode === 'gallery' ? page.leadMode : undefined
  const entry = plan.finderIndexKey ? bindingOf(plan.finderIndexKey).items?.[0] : undefined
  const itemLabel = page.finder?.itemLabel
  const ordinal = design.theme === 'editorial-gallery' && itemLabel
    ? (en ? itemLabel + ' 01' : '第 01 号' + itemLabel) + '　/　' : ''
  const subject = entry ? ordinal + [entry.title, entry.seriesCode].filter(Boolean).join(' ') : undefined
  // A service's page title and its shorter menu label are independently
  // translated. Reuse a menu label only for that exact projected destination.
  const target = starter && hasLead && !finder ? bindingOf(first.key).action : undefined
  const menuLabel = validLink(target) ? site.navigation?.find(item =>
    !item.approvedExternal && validLink(item) && item.href === target.href)?.label : undefined
  // Gallery: group only the first uninterrupted run of images, never move a later
  // document block or infer a missing image. Without a usable picture, retain the text layout.
  const galleryStart = hasLead ? 1 : 0
  let galleryLength = 0
  let priorityStill: string | undefined
  if (leadMode === 'gallery' && !page.directory && !page.comparison) {
    const candidates = plan.blocks.slice(galleryStart)
    const end = candidates.findIndex(block => block.type !== 'mediaFigure')
    const figures = candidates.slice(0, end === -1 ? candidates.length : end)
    const firstStill = figures.find(block => {
      const image = bindingOf(block.key).image
      if (image && 'tablet' in image) return [image, image.tablet, image.phone].some(view =>
        isImagePath(view?.src) && !!words(view.alt))
      return isImagePath(image?.src) && !!(words(block.fields.alt) || words(image.alt))
    })
    if (firstStill) {
      galleryLength = figures.length
      // Never promote a later run or compete with the first hero image. A figure
      // leading this page's body may be its LCP even though the page owns the H1.
      if (galleryStart === 0 && figures[0] === firstStill) priorityStill = firstStill.key
    }
  }
  const accounts = page.pageRole==='contact' && site.channels?.contact?.length
    ? <OfficialAccounts lang={lang} placement="contact" accounts={site.channels.contact}/> : null
  const accountBlock = accounts && plan.blocks.find(b=>displays.groups.get(b.key)?.main.view.kind==='officialQrLinks')
  const remainingAccounts = accountBlock ? null : accounts
  function renderBlock(block: typeof plan.blocks[number], index: number) {
    const display=displays.groups.get(block.key)
    if (display?.main.view.kind==='footageArchive' && footageFor) {
      return <React.Fragment key={block.key}>{footageFor(display.main)}</React.Fragment>
    }
    if (display) return <React.Fragment key={block.key}>
      <Panel {...display} lang={lang} contact={site.contact}
        carbon={site.identity?.key==='carbon'} preview={site.displayMode==='preview'}/>
      {block===accountBlock && accounts}
    </React.Fragment>
    if (displays.used.has(block.key)) return null
    const isLead = !!hasLead && index === 0
    const mode = isLead || (index === 0 && leadMode === 'gallery' && block.type === 'contentList') ? leadMode : undefined
    return <PortalBlock key={block.key} design={design} block={block} lang={lang}
      starterSection={starterSection(plan,starter,design.theme,page.leadMode,block)}
      subject={isLead ? subject : undefined}
      actionLabel={isLead ? menuLabel : undefined}
      isLead={isLead} binding={bindingOf(block.key)} leadMode={mode} prioritizeStill={block.key === priorityStill}
      policy={isLead ? homePolicy : undefined}
      finder={isLead && finder ? finder : undefined}
      form={block.type === 'embeddedForm' && page.pageRole === 'contact' ? formFor?.(block.key) : null} />
  }
  const crumbs = page.breadcrumbs?.filter(validLink)
  const ruilai = site.identity?.key==='ruilai' && page.ruilai && hasLead && !finder
    ? ruilaiLayout(plan.blocks,lang) : undefined
  if (site.identity?.key==='ruilai' && (ruilaiBody || (ruilai && ruilai.scene===page.ruilai?.scene))) {
    const keys = applicationKeys ?? new Set(ruilai?.sections.map(row=>row.key))
    const blocks = plan.blocks.filter(b=>keys.has(b.key))
    const links = site.ruilaiLinks ?? {home:''}
    const contact = ruilai?.scene==='RD18' && page.pageRole==='contact'
    const checklist = contact && ruilaiScene('RD18',blocks,ruilaiData?.view,!!page.ruilai?.preview)==='RD39'
    const selected = ruilaiBody ?? (page.ruilai && <RuilaiContent {...page.ruilai} {...ruilaiData}
      site={site} page={page} lang={lang} blocks={blocks} bindings={bindings} links={links}/>)
    if (page.ruilai?.preview && ruilaiScene(page.ruilai.scene,blocks,ruilaiData?.view,true)==='RD80') {
      return <div className="rd-site"><PortalStyles site={site} surface={surface}/>{selected}</div>
    }
    const homeApplications = page.pageRole==='home' && !!bindings['rd-maleic']?.image &&
      ruilaiData?.view!=='RD48' && (['wind','yacht','coating'] as const)
      .some(key=>links[key] && blocks.some(b=>b.key==='rd-'+key))
    const frame:PortalSite = applicationKeys && site.fullCover
      ? {...site,fullCover:false,displayMode:site.displayMode ?? 'live'} : site
    return <PortalFrame lang={lang} site={frame} surface={surface} homeApplications={homeApplications}>
      {page.notice && <p role="status" className="hyb-wrap hyp-notice">{page.notice}</p>}
      {selected}
      {!checklist && <>
        {contact && contactPanels}
        {plan.blocks.filter(b=>!keys.has(b.key)).map(b=>renderBlock(b,-1))}
        {children}
        {contact && remainingAccounts}
      </>}
      {!!site.channels?.sidebar?.length && <OfficialAccounts lang={lang} placement="sidebar" accounts={site.channels.sidebar}/>}
      {validLink(page.back) && <div className="hyb-wrap hyp-return"><RouteLink link={page.back} back/></div>}
    </PortalFrame>
  }
  const carbon = site.identity?.key === 'carbon' && page.carbon && hasLead && !finder
    ? carbonLayout(plan.blocks,lang) : undefined
  if (site.identity?.key === 'carbon' && (carbonBody || (carbon && carbon.scene===page.carbon?.scene))) {
    const keys = new Set(carbon?.sections.map(row=>row.key))
    const contact = carbon?.scene==='CD71' && page.pageRole==='contact'
    const rest = <>
      {plan.blocks.filter(block=>!keys.has(block.key)).map(block=>renderBlock(block,-1))}
      {children}
    </>
    return <PortalFrame lang={lang} site={site} surface={surface}>
      {page.notice && <p role="status" className="hyb-wrap hyp-notice">{page.notice}</p>}
      {carbonBody ?? (page.carbon && <CarbonContent {...page.carbon} site={site} lang={lang} page={page}
        view={carbonView} services={carbonServices}
        blocks={plan.blocks.filter(block=>keys.has(block.key))} links={site.carbonLinks ?? {home:''}} bindings={bindings}/>)}
      {contact ? <div className="cd-contact-extra">
        {contactPanels}
        {rest}
        {remainingAccounts}
      </div> : rest}
      {!!site.channels?.sidebar?.length && <OfficialAccounts lang={lang} placement="sidebar" accounts={site.channels.sidebar}/>}
      {validLink(page.back) && <div className="hyb-wrap hyp-return"><RouteLink link={page.back} back/></div>}
    </PortalFrame>
  }
  const group = hasLead && !finder && !page.directory && !page.comparison
    ? groupContent({site,page,bindings,lang},plan.blocks,services) : undefined
  if (group || groupBody) return <PortalFrame lang={lang} site={site} surface={surface}>
    {page.pageRole === 'contact' && contactPanels}
    {page.notice && <p role="status" className="hyb-wrap hyp-notice">{page.notice}</p>}
    {groupBody ?? group?.content}
    {(group?.remaining ?? plan.blocks).map(block => renderBlock(block,groupBody ? -1 : block.index))}
    {children}
    {remainingAccounts}
    {!!site.channels?.sidebar?.length && <OfficialAccounts lang={lang} placement="sidebar" accounts={site.channels.sidebar}/>}
    {validLink(page.back) && <div className="hyb-wrap hyp-return"><RouteLink link={page.back} back /></div>}
  </PortalFrame>
  const imageLead = !!hasLead && !finder && !page.notice && !crumbs?.length && !page.directory && !page.comparison &&
    ((first.type === 'intro' && first.variant !== 'locations' || first.type === 'editorialSplit' || first.type === 'ctaBanner') &&
      !!bindingOf(first.key).image || first.type === 'heroSlider' && !!bindingOf(first.key).rows?.[
        String(records(first.fields.slides).find(row => words(row.title))?.id)]?.image)
  // Only a projected page reference may create a sidebar. Leave the lead in
  // its original full-width slot, including the overlay header relationship.
  const sidebar = page.pageRole === 'home' ? undefined : site.channels?.sidebar
  const separateLead = !!sidebar?.length && hasLead && !page.directory && !page.comparison
  const editorialPage=Array.from(displays.groups.values()).some(g=>editorial(g.main.view.kind))
  const current = site.navigation?.find(n=>n.current||n.children?.some(c=>c.current))
  const siblings = current?.children ?? []
  const content = <>
    {page.directory && <Directory data={page.directory} lang={lang} />}
    {page.comparison && site.enabledModules?.products === true &&
      <Comparison model={page.comparison} lang={lang} />}
    {plan.blocks.map((block, index) => {
      if (!index && separateLead) return null
      if (!galleryLength || index < galleryStart || index >= galleryStart + galleryLength) return renderBlock(block, index)
      return index === galleryStart ? <div key={block.key} className="hyb-wrap hyp-lead-gallery" data-lead-mode="gallery">
        {plan.blocks.slice(index, index + galleryLength).map((figure, offset) => renderBlock(figure, index + offset))}
      </div> : null
    })}
    {page.special?.map((row,index) => <section className="hyb-wrap hyr-section hyr-spread" key={index}>
      {row.image && <div className="hyr-cover"><PublicFigure image={row.image}/></div>}
      <div className="hyr-copy"><h2>{row.title}</h2>
        {row.body && <p className="hyr-point-text">{row.body}</p>}
        {!!row.links.length && <ul className="hyr-lines">{row.links.map((label,i) => <li key={i}>{label}</li>)}</ul>}
      </div>
    </section>)}
    {children}
    {remainingAccounts}
  </>
  return <PortalFrame lang={lang} site={site} surface={surface} imageLead={imageLead} starter={starter}>
    {page.pageRole === 'contact' && contactPanels}
    {editorialPage && <div className="hy-ed"><div className="ed-page"><div className="ed-sub">
      <div className="ed-trail">{validLink(home)&&<><a href={home.href}>{home.label}</a><i>/</i></>}{current?.label||page.title}</div>
      {siblings.length>1 && <nav className="ed-tabs" aria-label={en?'In this section':'栏目内导航'}>
        {siblings.filter(validLink).map(row=><a key={row.href} href={row.href} aria-current={row.current?'page':undefined}>{row.label}</a>)}
      </nav>}
    </div></div></div>}
    {!editorialPage && crumbs && crumbs.length > 0 && <nav className="hyb-wrap hyp-crumbs" aria-label={en ? 'Breadcrumbs' : '面包屑'}>
      {crumbs.map((item, i) => <a key={i} href={item.href} aria-current={item.current ? 'page' : undefined}>{item.label}</a>)}
    </nav>}
    {page.notice && <p role="status" className="hyb-wrap hyp-notice">{page.notice}</p>}
    {!hasLead && <header className="hyb-wrap hyp-title">
      {page.eyebrow && <p className="hyp-eyebrow" data-page-field="pageHero.eyebrow">{page.eyebrow}</p>}
      <h1 data-page-field={homePolicy ? undefined : 'title'}>{homePolicy || page.title || site.name}</h1>
      {(page.source || page.date) && <p className="hyp-meta">{[page.date, page.source].filter(Boolean).join(' · ')}</p>}
      {page.description && <p data-page-field="pageHero.summary">{page.description}</p>}
      {finder && <SearchForm lang={lang} search={finder} />}
    </header>}
    {separateLead && renderBlock(first, 0)}
    {sidebar?.length ? <div className="hyb-channel-sidebar">
      <div>{content}</div>
      <OfficialAccounts lang={lang} placement="sidebar" accounts={sidebar} />
    </div> : content}
    {validLink(page.back) && <div className="hyb-wrap hyp-return"><RouteLink link={page.back} back /></div>}
  </PortalFrame>
}
