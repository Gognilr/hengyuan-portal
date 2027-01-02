import '@/components/site/portal.css'
import '@/components/site/roles/roles.css'
import { IndustryPage } from '@/components/site/roles'
import { IndustrySlot } from '@/components/site/IndustrySlot'
import { ApplicationDetail } from '@/components/site/ruilai-d/Applications'
import { RuilaiMap } from '@/components/site/ruilai-d/Navigation'
import { ruilaiLayout, ruilaiScene } from '@/lib/design/ruilai-layout'
import { ruilaiResearchAlternate } from '@/lib/site/ruilai-read'
import { readRuilaiResearch } from '@/lib/site/ruilai-corporate'
import { readRuilaiProcurement } from '@/lib/site/ruilai-procurement'
import { CarbonApplication } from '@/components/site/carbon-d/Catalogue'
import { Resources } from '@/components/site/carbon-d/Resources'
import { SiteIndex } from '@/components/site/carbon-d/Navigation'
import { catalogue } from '@/components/site/Catalogue'
import { carbonDirectory } from '@/lib/site/carbon-read'
import { readCarbonServices } from '@/lib/site/carbon-services'
import { usesComparison } from '@/lib/builder/legacy'
import { readIndustryCatalogue, readIndustryPage } from '@/lib/site/industry-read'
import { PortalPage } from '@/components/site/PortalPage'
import { Footage } from '@/components/site/Footage'
import { PageFootage } from '@/components/site/PageFootage'
import { GroupJournal, JournalArchivePreview } from '@/components/site/group-d/Journal'
import { groupJournalFootage } from '@/lib/site/group-journal-read'
import { groupIndustryLinks } from '@/lib/site/group-industries'
import { readGroupServices } from '@/lib/site/group-services'
import { enterpriseContent } from '@/components/site/Enterprise'
import { getPublicSitePage } from '@/lib/site/queries'
import { portalPresentation } from '@/lib/site/portal-presentation'
import { discoveryLanguage, hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import { signedPage } from '@/lib/site/signed-preview'
import { encodeRouteSlug, readablePageSlug, readableSegment, routeEnabled } from '@/lib/site/routes'
import React from 'react'
import { notFound } from 'next/navigation'
import SiteMissing, { missingResponse } from '../not-found'
import type { Metadata } from 'next'
import {
  siteSwitches, getAllSites,
  getSiteBySlug,
  getSitePage,
  getProductBySlug,
  getSiteProducts,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens, heroImage } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { BlockRenderer } from '@/components/BlockRenderer'
import { InquirySection } from '@/components/InquirySection'
import { EmbeddedCustomForm } from '@/components/EmbeddedCustomForm'
import { ContactDetails, contactScope, type ContactQuery } from '@/components/site/ContactDetails'
import { ProtectedPanels } from '@/components/site/ProtectedChannels'
import { contactLayout, contactSummary } from '@/lib/site/legacy-intake-copy'
import { modulePresentation } from '@/lib/design/module-presentation'
import { carbonLayout, carbonScene as resolveCarbonScene } from '@/lib/design/carbon-layout'
import { planLayout } from '@/lib/design/registry'
import { records, words } from '@/lib/design/text'
import { publicIntake } from '@/lib/intake/public'
import { inquirySite, visitorIntake } from '@/lib/site/intake'
import { SiteFooter } from '@/components/SiteFooter'
import { LivePreviewListener } from '@/components/LivePreviewListener'

export const dynamic = 'force-dynamic'

function subpageSlug(path: string[]) {
  // Next has already decoded each parameter. Check the boundaries before
  // joining, otherwise an encoded slash could masquerade as two segments.
  if (!path.every(readableSegment)) return null
  const slug = path.join('/')
  return readablePageSlug(slug,false) ? slug : null
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; path: string[] }>
  searchParams: Promise<{ lang?: string; preview?: string; year?: string | string[]; total?:string | string[] }>
}): Promise<Metadata> {
  const { slug, path } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const preview = sp.preview
  const pageSlug = subpageSlug(path)
  if (preview !== undefined) return hiddenMetadata(lang,'页面预览')
  if (!pageSlug) return hiddenMetadata(lang)
  const site = await getSiteBySlug(slug, lang, preview, pageSlug)
  if (!site || site.slug !== slug || !routeEnabled(site,pageSlug)) return hiddenMetadata(lang)
  const page = await getSitePage(site.id, pageSlug, lang, preview, slug, true)
  if (!page || page.slug !== pageSlug || page.isHome || page.pageRole === 'home') return hiddenMetadata(lang)
  return siteMetadata(site,sp,'/' + encodeRouteSlug(pageSlug),{id:page.id,updatedAt:page.updatedAt,seo:page.seo})
}

export default async function CustomSiteSubpage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; path: string[] }>
  searchParams: Promise<ContactQuery & { lang?: string; preview?: string; year?: string | string[]; total?:string | string[]
    view?:string|string[]; stop?:string|string[]; mode?:string|string[]; film?:string|string[]; issue?:string|string[]; tab?:string|string[]; grade?:string|string[] }>
}) {
  const { slug, path } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const preview = sp.preview

  const pageSlug = subpageSlug(path)
  if (await missingResponse()) return <SiteMissing/>
  if (!pageSlug || !discoveryLanguage(sp.lang)) notFound()
  if (preview !== undefined) {
    if (!preview || sp.lang !== lang) notFound()
    const signed = await signedPage(preview,{site:slug,page:pageSlug,lang,scene:sp.view})
    if (!signed) notFound()
    if (!signed.legacy) {
      const {props,scene} = signed.value
      const archive = portalPresentation(props.site, props.page)?.journal && /^journal(?:\/[^/]+)?$/.test(pageSlug) &&
        !!props.page.special?.length
      return <div data-preview-candidate={signed.value.candidateId} style={{display:'contents'}}>
        <LivePreviewListener enabled /><PortalPage {...props} carbonView={scene} ruilaiData={{view:scene}} groupBody={archive ?
          <JournalArchivePreview page={props.page} lang={props.lang} bindings={props.bindings}
            archive={pageSlug === 'journal'}/> : undefined} />
      </div>
    }
  }
  const site = await getSiteBySlug(slug, lang, preview, pageSlug)
  if (!site || site.slug !== slug || !routeEnabled(site,pageSlug)) notFound()

  const entry = preview ? null : await readIndustryPage(site,pageSlug,lang,sp.year,sp.total)
  const roleContent = entry && <IndustryPage lang={lang} siteSlug={slug} path={pageSlug}
    year={typeof sp.year==='string' ? sp.year : undefined} entry={entry}/>
  const sourcePage = '/sites/' + site.slug + '/' + encodeRouteSlug(pageSlug)
  const canReceive = !preview && (site.enabledModules.inquiries || site.enabledModules.customForms)
  if (site.designVersion === 'v1') {
    if (preview) notFound()
    const published = await getPublicSitePage(slug, pageSlug, lang)
    if (!published) notFound()
    const templates = portalPresentation(published.site, published.page)
    if (!templates) notFound()
    const props = ['GD05','GD81'].includes(published.page.group?.scene ?? '')
      ? await groupIndustryLinks(site,published) : published
    const contact = !props.page.state && props.page.pageRole === 'contact'
    const services = !props.page.state && pageSlug === 'services' && templates.services
    const scope = contact || services ? await contactScope(site, lang, sp, services) : null
    const servicePage = !props.page.state && ['GD14','GD38','GD60','GD70','GD90'].includes(props.page.group?.scene ?? '')
    const serviceData = servicePage ? await readGroupServices(site,lang,pageSlug,scope,sp,props.page.group?.enterprise) : undefined
    const ruilai = !props.page.state && templates.applications
    const rdScene = ruilai ? props.page.ruilai?.scene : undefined
    const tour = rdScene==='RD19' ? entry :
      rdScene==='RD04' && ruilai && ruilai.tour ? await readIndustryPage(site,'tour',lang) : null
    const points = tour?.kind==='tour' ? tour.data.points : undefined
    if (rdScene==='RD19' && !points?.length) {
      return <div data-public-page={props.publicPageId} data-public-language={lang}
        data-public-version={props.publicVersion} style={{display:'contents'}}>
        <PortalPage {...props} page={{...props.page,state:lang==='en'?'missing-translation':'unavailable',
          back:lang==='en' ? props.site.alternate : undefined}}/>
      </div>
    }
    const rdContact = rdScene==='RD18' && contact
    // Keep the original form-specific #checklist links local. A retired
    // planner must not fall through to an unrelated submission form.
    const rdChecklist = rdContact && (sp.view==='RD39' ||
      sp.view===undefined && (sp.product!==undefined || sp.form!==undefined))
    if (rdChecklist && (!ruilai || !ruilai.inquiry || !site.enabledModules.inquiries)) notFound()
    const rdView = rdChecklist ? 'RD39' : sp.view
    const research = rdScene==='RD16' || rdChecklist ? await readRuilaiResearch(site,lang,sp) : undefined
    const procurement = rdScene==='RD11' || rdScene==='RD17'
      ? await readRuilaiProcurement(site,lang,props.site.navigation ?? [],rdScene) : undefined
    const carbonScene = !props.page.state ? props.page.carbon?.scene : undefined
    const carbonContact = contact && carbonScene==='CD71'
    const checklist = rdChecklist || carbonContact && (sp.tab==='sales' || sp.product!==undefined || sp.grade!==undefined ||
      sp.form!==undefined || sp.compare!==undefined)
    const carbonServices = carbonScene && ['CD71','CD32','CD68'].includes(carbonScene)
      ? await readCarbonServices(site,lang,pageSlug,scope,sp) : undefined
    const journal = !props.page.state && templates.journal && entry?.kind === 'journal' ? entry : undefined
    const page = contact ? { ...props.page, layout:contactLayout(props.page.layout),
      description:contactSummary(props.page.description) } : props.page
    const channel = contact && !checklist && canReceive ? await publicIntake(site.id, lang, 'page:' + props.publicPageId) : null
    const intake = channel && visitorIntake(channel)
    const message=props.site.fullCover&&records(props.page.layout).some(b=>b.hidden!==true&&
      b.blockType==='intro'&&(b.showcase as {kind?:string}|undefined)?.kind==='message')
    const interest=props.site.fullCover&&intake?.open&&intake.kind==='inquiry'&&
      intake.optional.includes('productInterest')&&site.enabledModules.products&&typeof sp.product==='string'
      ? (await getProductBySlug(site.id,sp.product,lang,true))?.name : undefined
    const embedded = records(props.page.layout).find(block => block.blockType === 'embeddedForm')
    const presentation = modulePresentation(site)
    const enterprise = props.page.group ? undefined :
      await enterpriseContent({siteId:site.id,pageId:props.publicPageId,locale:lang,supplement:props.page.enterpriseSupplement})
    // Keep only explicit filters in the current anonymous projection.
    const activeIssue = entry?.kind === 'journal' && 'issue' in entry ? entry.issue : undefined
    const year = entry?.kind === 'journal' && typeof sp.year === 'string'
      ? entry.data.years.find(value => String(value) === sp.year && (!activeIssue || activeIssue.year === value))
      : undefined
    const alternate = props.site.alternate
    const params = new URLSearchParams()
    if (alternate && rdScene && typeof rdView==='string') {
      const enabledModules = props.site.enabledModules
      const current = planLayout({...page,locale:lang,enabledModules})
      const view = ruilaiScene(rdScene,current.blocks,rdView)
      if (view!==rdScene) {
        const locale = lang==='zh' ? 'en' : 'zh'
        const other = await getSitePage(site.id,pageSlug,locale,undefined,slug,true)
        if (other?.id===props.publicPageId && other.pageRole===page.pageRole) {
          const plan = planLayout({layout:other.layout ?? [],pageRole:page.pageRole,locale,enabledModules,
            leadMode:other.leadMode ?? 'auto'})
          const template = plan.leadKey && !plan.finder && ruilaiLayout(plan.blocks,locale,{slug:pageSlug,role:page.pageRole})
          if (template && template.scene===rdScene && ruilaiScene(rdScene,plan.blocks,view)===view) params.set('view',view)
        }
      }
    }
    if (alternate && rdScene==='RD19' && points?.some(point=>point.key===sp.stop) && typeof sp.stop==='string') {
      const translated = await readIndustryPage(site,'tour',lang==='zh'?'en':'zh')
      if (translated?.kind==='tour' && translated.data.points.some(point=>point.key===sp.stop)) {
        params.set('stop',sp.stop)
        if (sp.mode==='text') params.set('mode','text')
      }
    }
    if (alternate && carbonScene && ['CD20','CD22','CD24'].includes(carbonScene) && typeof sp.view==='string') {
      const enabledModules = props.site.enabledModules
      const current = planLayout({...page,locale:lang,enabledModules})
      const view = resolveCarbonScene(carbonScene,current.blocks,sp.view)
      if (view!==carbonScene) {
        const locale = lang==='zh' ? 'en' : 'zh'
        const other = await getSitePage(site.id,pageSlug,locale,undefined,slug,true)
        if (other?.id===props.publicPageId && other.pageRole===page.pageRole) {
          const plan = planLayout({layout:other.layout ?? [],pageRole:page.pageRole,locale,enabledModules,
            leadMode:other.leadMode ?? 'auto'})
          const template = plan.leadKey && !plan.finder && carbonLayout(plan.blocks,locale,{slug:pageSlug,role:page.pageRole})
          if (template && template.scene===carbonScene && resolveCarbonScene(carbonScene,plan.blocks,view)===view) {
            params.set('view',view)
          }
        }
      }
    }
    if (scope?.alternate) params.set('dept',scope.alternate.key)
    if (year) params.set('year',String(year))
    if (journal && !activeIssue && year && typeof sp.issue === 'string' && journal.data.entries.some(
      item => item.year === year && item.number && String(item.number) === sp.issue)) params.set('issue',sp.issue)
    if (journal && !activeIssue && typeof sp.view === 'string' && ['index','reports','films'].includes(sp.view)) {
      params.set('view',sp.view)
    }
    if (entry?.kind === 'journal' && typeof sp.total === 'string' && entry.data.entries.some(i =>
        i.total && String(i.total) === sp.total && (!activeIssue || activeIssue.total === i.total))) params.set('total',sp.total)
    const translatedSelection = alternate && research && ['RD27','RD28','RD39'].includes(params.get('view') ?? '')
      ? await ruilaiResearchAlternate(site,lang,sp,research) : null
    translatedSelection?.forEach((value,key)=>params.set(key,value))
    const shell = scope?.alternate === null || translatedSelection===undefined ||
      rdChecklist && params.get('view')!=='RD39' ? { ...props.site, alternate:undefined }
      : params.size && alternate ? { ...props.site, alternate: { ...alternate,
        href: alternate.href + (alternate.href.includes('?') ? '&' : '?') + params +
          (scope?.alternate ? '#' + scope.alternate.anchor : '') } } : props.site
    const contactHref = '/sites/' + slug + '/contact' + (lang === 'en' ? '?lang=en' : '')
    const contactLink = shell.groupLinks?.contact ?? shell.navigation?.flatMap(item => [item,...(item.children ?? [])])
      .find(item => !item.approvedExternal && !item.disabledReason && item.href === contactHref)
    let ruilaiBody:React.ReactNode
    if (ruilai && entry?.kind==='application' && ruilai.products && entry.data.href===sourcePage+(lang==='en'?'?lang=en':'') &&
        ruilai.uses?.some(use=>use.id===props.publicPageId && use.href===entry.data.href)) {
      ruilaiBody = <ApplicationDetail application={entry.data} lang={lang} links={ruilai}/>
    } else if (ruilai && pageSlug==='sitemap' && page.pageRole==='standard') {
      ruilaiBody = <RuilaiMap site={shell} lang={lang}/>
    }
    const carbon = !page.state && templates.materials
    let carbonBody:React.ReactNode
    if (carbon && entry?.kind==='application' && carbon.products && entry.data.href===sourcePage+(lang==='en'?'?lang=en':'')) {
      const [{categories,products},{records}] = await Promise.all([getSiteProducts(site.id,lang),carbonDirectory(site,lang)])
      const directory = '/sites/'+slug+'/products'
      const data = catalogue(site.id,categories,products,directory,{},await readIndustryCatalogue(site,lang,products),lang)
      carbonBody = <CarbonApplication data={data} lang={lang} path={directory} links={carbon}
        application={entry.data} siteSlug={slug} records={records.filter(r=>data.rows.some(row=>
          Number(row.id)===r.id && row.updatedAt===r.revision))} compare={usesComparison(site)}
        downloads={site.enabledModules.downloads===true}/>
    } else if (carbon && carbon.quality && pageSlug==='quality' && page.pageRole==='standard' && !entry) {
      const {records} = await carbonDirectory(site,lang)
      carbonBody = <Resources lang={lang} links={carbon} records={records} files={[]} sp={{tab:'quality'}}/>
    } else if (carbon && pageSlug==='sitemap' && page.pageRole==='standard') {
      carbonBody = <SiteIndex site={shell} lang={lang}/>
    }
    const journalBody = journal && <GroupJournal siteId={site.id} siteSlug={slug} pageId={props.publicPageId}
      lang={lang} page={page} entry={journal} query={sp} bindings={props.bindings} contact={contactLink}
      footage={await groupJournalFootage(site.id,props.publicPageId,lang)} IssueMedia={Footage} />
    return <div data-public-page={props.publicPageId} data-public-language={lang}
      data-public-version={props.publicVersion} style={{display:'contents'}}>
      <PortalPage {...props} site={shell} page={page} services={serviceData} groupBody={journalBody} carbonBody={carbonBody}
        carbonServices={carbonServices} carbonView={sp.view} ruilaiBody={ruilaiBody}
        ruilaiData={rdScene ? {view:rdView,sp,points,research,procurement,contactPublished:!!scope?.cards.length} : undefined}
        contactPanels={contact && !checklist && scope && <ProtectedPanels siteId={site.id} siteSlug={slug} lang={lang}
          brand={templates.brand} channels={scope.channels}
          privacyHref={serviceData?.links.privacy ?? shell.carbonLinks?.privacy ?? shell.ruilaiLinks?.privacy} />}
        footageFor={block=>!journal && <PageFootage siteId={site.id} pageId={props.publicPageId} locale={lang} block={block}/>}
        formFor={key =>
        intake?.kind === 'form' && embedded && key === embedded.blockKey
          ? <EmbeddedCustomForm intake={intake} siteSlug={slug} theme={site.theme} lang={lang}
            presentation={presentation} eyebrow={words(embedded.eyebrow)} heading={words(embedded.heading)} />
          : null}>
        {!journal && !carbonBody && !ruilaiBody && rdScene!=='RD19' && roleContent}
        {enterprise?.content}
        {!journal && !page.positionsFootage && <PageFootage siteId={site.id} pageId={props.publicPageId} locale={lang} />}
        {!servicePage && !carbonContact && !rdChecklist && !props.site.fullCover && scope && <ContactDetails site={site} lang={lang}
          brand={templates.brand} query={sp} scope={scope} hidePlanner={rdContact}/>}
        {!embedded && intake?.kind === 'inquiry' && <InquirySection intake={intake} site={inquirySite(site)}
          lang={lang} presentation={presentation} sourcePage={sourcePage} messageMode={message} defaultProductInterest={interest} />}
      </PortalPage>
    </div>
  }
  const allSites = await getAllSites(lang)
  // 2. 加载自定义页面与区块编排
  const page = await getSitePage(site.id, pageSlug, lang, preview, slug)
  if (!page || page.slug !== pageSlug || page.isHome || page.pageRole === 'home') notFound()
  const productsData = site.enabledModules.products &&
    page.layout?.some((b: any) => b.blockType === 'featuredProducts' && !b.hidden)
    ? await getSiteProducts(site.id,lang) : { products: [] }

  const tokens = getThemeTokens(site.theme)
  const layoutBlocks = Array.isArray(page.layout) ? page.layout : []
  const hasHeroSlider = layoutBlocks.some((b: any) => b.blockType === 'heroSlider')
  const imageLead = hasHeroSlider ? layoutBlocks[0]?.blockType === 'heroSlider' && !!heroImage(layoutBlocks[0].slides?.[0]) :
    !!(page.pageHero?.imageUrl || site.coverImageUrl)
  const channel = canReceive ? await publicIntake(site.id, lang, 'page:' + page.id) : null
  const intake = channel && visitorIntake(channel)
  const embedded = layoutBlocks.some((block: any) => block.blockType === 'embeddedForm' && !block.hidden)
  const scope = !preview && (page.pageRole === 'contact' || pageSlug === 'contact' || pageSlug === 'services')
    ? await contactScope(site, lang, sp, pageSlug === 'services') : null

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: tokens.pageBg,
        color: tokens.pageText,
      }}
    >
      <LivePreviewListener enabled={Boolean(preview)} />
      <SiteHeader site={site} allSites={siteSwitches(site, allSites)} lang={lang} overlayHero={imageLead}
        department={scope?.alternate} />

      <main>
        {scope && !scope.services && <ProtectedPanels siteId={site.id} siteSlug={slug} lang={lang}
          channels={scope.channels} legacy />}
        {!hasHeroSlider && (
          <SubpageHero
            site={site}
            lang={lang}
            eyebrow={page.pageHero?.eyebrow || site.shortName}
            title={page.title}
            summary={scope ? contactSummary(page.pageHero?.summary) : page.pageHero?.summary}
            imageUrl={page.pageHero?.imageUrl || site.coverImageUrl}
            breadcrumbs={[{ label: page.title }]}
          />
        )}

        <BlockRenderer
          blocks={scope ? contactLayout(layoutBlocks) : layoutBlocks}
          intake={intake ?? undefined}
          site={site}
          products={productsData.products}
          lang={lang}
        />

        {roleContent && <IndustrySlot site={site} lang={lang}>{roleContent}</IndustrySlot>}
        {scope && <ContactDetails site={site} lang={lang} query={sp} scope={scope} />}
        {!embedded && intake?.kind === 'inquiry' && <InquirySection intake={intake}
          site={inquirySite(site)} lang={lang} sourcePage={sourcePage} />}
      </main>

      <SiteFooter site={site} allSites={siteSwitches(site, allSites)} lang={lang} />
    </div>
  )
}
