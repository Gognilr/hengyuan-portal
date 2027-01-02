import '@/components/site/portal.css'
import '@/components/site/roles/roles.css'
import '@/components/site/technical.css'
import { CarbonDetail } from '@/components/site/carbon-d/Detail'
import { RuilaiDetail } from '@/components/site/ruilai-d/Detail'
import { carbonDirectory } from '@/lib/site/carbon-read'
import { ruilaiR14Product } from '@/lib/site/ruilai-r14'
import { IndustryProduct } from '@/components/site/roles'
import { IndustrySlot } from '@/components/site/IndustrySlot'
import { OriginalCells } from '@/components/site/Comparison'
import { selectTechnical, technicalGrades } from '@/components/site/technical-selection'
import { readProductCover, readIndustryProduct } from '@/lib/site/industry-read'
import { catalogueTerms } from '@/lib/site/catalogue-contract'
import { PublicFigure } from '@/components/site/builder-primitives'
import { Relations } from '@/components/site/roles/IndustryPage'
import { publicFormNames } from '@/lib/site/applications'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import { listHref } from '@/lib/site/routes'
import { productPageParam, productPath } from '@/lib/site/product-routes'
import { hasCatalogueLookup } from '@/components/site/operation-paths'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { modulePresentation } from '@/lib/design/module-presentation'
import { usesComparison } from '@/lib/builder/legacy'
import {OriginalDownload} from '@/components/OriginalDownload'
import { hasOriginal } from '@/lib/trust/records'
import {EditionProducts} from '@/components/site/showcase/EditionProducts'
import {PortalFrame} from '@/components/site/PortalPage'
import {getPublicSiteShell} from '@/lib/site/queries'
import React from 'react'
import { QuoteLedger } from '@/components/site/QuoteLedger'
import type { PublicQuote } from '@/lib/trust/quotes'
import {publicMaterial} from '@/components/pilot/materials'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import SiteMissing, { missingResponse } from '../../not-found'
import type { Metadata } from 'next'
import { ArrowLeft, CheckCircle2, FileText, Package, ShieldCheck } from 'lucide-react'
import {
  siteSwitches, getAllSites,
  getProductBySlug,
  getSiteBySlug,
  getSitePrices,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { MaterialWorkbench } from '@/components/pilot/MaterialWorkbench'
import { ProductGradeInquiryButton } from '@/components/ProductGradeInquiryButton'
import { InquirySection } from '@/components/InquirySection'
import { publicIntake } from '@/lib/intake/public'
import { inquirySite, visitorIntake } from '@/lib/site/intake'
import { SiteFooter } from '@/components/SiteFooter'

export const dynamic = 'force-dynamic'

type DetailRequest = {
  params: Promise<{ slug: string; productSlug: string }>
  searchParams: Promise<{ lang?:string; category?:string; page?:string; use?:string; app?:string; q?:string
    grade?:string | string[]; form?:string | string[]; kind?:string; order?:string
    tab?:string; process?:string; size?:string; sample?:string; zoom?:string
    sheet?:string | string[]; column?:string | string[]; diff?:string | string[] }>
}

export async function generateMetadata({
  params,
  searchParams,
}: DetailRequest): Promise<Metadata> {
  const { slug, productSlug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await getSiteBySlug(slug, lang)
  if (!site || !site.enabledModules.products) return hiddenMetadata(lang)
  const key = productPageParam(productSlug)
  const path = productPath(key)
  if (!path || !key) return hiddenMetadata(lang)
  const product = await getProductBySlug(site.id,key,lang,true)
  if (!product) return hiddenMetadata(lang)
  const source = {id:product.id,updatedAt:product.updatedAt}
  if (sp.form !== undefined) {
    if (product.entryKind === 'service' || typeof sp.form !== 'string' || !publicFormNames(product.forms).has(sp.form)) {
      return hiddenMetadata(lang)
    }
    return siteMetadata(site,sp,path,{...source,form:sp.form})
  }
  return siteMetadata(site,sp,path,{...source,seo:product.seo,description:product.summary})
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: DetailRequest) {
  const { slug, productSlug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  if (await missingResponse()) return <SiteMissing/>
  const site = await getSiteBySlug(slug, lang)
  const key = productPageParam(productSlug)
  if (!site || !site.enabledModules.products || !key) notFound()

  const product = await getProductBySlug(site.id, key, lang,sp.form !== undefined)
  if (!product) notFound()
  const service = product.entryKind === 'service'
  const copy = catalogueTerms(site,lang,service)
  const requested = Array.isArray(sp.grade) ? sp.grade : sp.grade ? [sp.grade] : []
  const [industry, pricesData, cover] = await Promise.all([
    readIndustryProduct(site,product,lang,service ? [] : requested,sp.form),
    !service && site.enabledModules.prices ? getSitePrices(site.id, lang) : { active: [], archived: [] },
    sp.form === undefined ? readProductCover(site,product,lang) : undefined,
  ])
  if (!industry) notFound()
  if (site.designVersion==='v1'&&lang==='zh'&&!service&&product.cataloguePhotoOnly===true&&!hasCatalogueLookup(sp)&&
      sp.form===undefined&&!industry.technical?.sheets.length&&!industry.technical?.samples.length&&
      !site.enabledModules.prices&&!product.forms?.length&&!product.grades?.length&&!product.tdsFile&&!product.specMatrix?.length&&!product.highlights?.length) {
    const shell=await getPublicSiteShell(slug,lang,productPath(key)!)
    if(shell?.fullCover&&shell.enabledModules?.products) return <PortalFrame lang={lang} site={shell} surface="detail">
      <EditionProducts owner={site} site={shell} sp={sp} slug={key} title={copy.title}/>
    </PortalFrame>
  }

  const presentation = modulePresentation(site)
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  const table = industry.table
  const grades = table.state === 'ready' ? table.columns : []
  const formKey = industry.product.formKey
  const applies = (row:PublicQuote) => row.product === product.id && row.productRevision === product.updatedAt &&
    row.formKey === (formKey ?? '')
  const prices = {active:pricesData.active.filter(applies),archived:pricesData.archived.filter(applies)}
  const approvedPrices = prices.active.length || prices.archived.length ?
    <QuoteLedger prices={prices} siteId={site.id} lang={lang} standalone={false} primary={tokens.primary} canInquire={false}/> : null
  const technical = service || formKey ? undefined : selectTechnical(industry.technical, sp, table)
  const selected = technical ? technicalGrades(technical,industry.grades) : grades.map(g => g.gradeCode)
  const carbon = site.designVersion==='v1' && site.identity?.key==='carbon'
  const ruilai = site.designVersion==='v1' && site.identity?.key==='ruilai'
  const sample = carbon && !formKey ? industry.technical?.samples.find(row=>row.id===sp.sample) : undefined
  const filters = {q:sp.q,category:sp.category,page:sp.page,use:sp.use,app:sp.app,kind:sp.kind,order:sp.order,
    ...(carbon && {tab:sp.tab,process:sp.process,size:sp.size}),...(ruilai && {tab:sp.tab})}
  const backHref = listHref(site.slug,'products',lang,{...filters,grade:selected}) + '#product-' + product.id +
    (formKey ? '-' + formKey : sample ? '-sample-' + sample.id : '')
  const path = '/products/' + product.slug
  const technicalFilters = technical?.sheet && technical.columns.length ? {
    sheet:technical.sheet.id, column:technical.columns.map(column => column.id), diff:technical.diff,
  } : undefined
  const detail = { id: product.id, revision: product.updatedAt, filters: { ...filters, form:formKey, grade:selected, ...(sample && {sample:sample.id}),
    ...(!carbon || sp.sheet!==undefined || sp.column!==undefined ? technicalFilters : {}) } }
  if (service) {
    const en = lang === 'en'
    const label = copy.title
    const eyebrow = en ? 'Service' : '服务'
    return <PublicModuleFrame site={site} lang={lang} path={path} detail={detail}
      publicHeading={{title:product.name,eyebrow,summary:product.subtitle || undefined,image:cover,crumbs:[{label,href:backHref}]}}
      legacyHero={<SubpageHero site={{...site,coverImageUrl:undefined}} lang={lang} title={product.name}
        eyebrow={eyebrow} imageUrl={cover?.src} breadcrumbs={[{label,href:backHref},{label:product.name}]} />}>
      <section className="hyb-wrap hyr-section hyr-copy">
        <h2>{en ? 'Service overview' : '服务介绍'}</h2>
        <p className="hyr-point-text">{product.summary}</p>
        {!!product.applications?.length && <p>{product.applications.map(item => item.label).filter(Boolean).join(' / ')}</p>}
        {product.highlights?.map((item,index) => <div key={item.id || index}>
          <h3>{item.title}</h3>{item.detail && <p className="hyr-point-text">{item.detail}</p>}
        </div>)}
        <a href={backHref}>{en ? 'Back to results' : '返回目录'}</a>
      </section>
      <Relations site={'/sites/' + site.slug} lang={lang} applications={industry.product.applications} />
    </PublicModuleFrame>
  }
  // Keep one row order in both templates. The standard historical template
  // retains its per-grade enquiry buttons and the comparison template uses
  // the same server projection, without a second client-side table.
  const compare = usesComparison(site)
  const specMatrix = !compare && !technical && table.state !== 'needs-review' && table.rows.some(row => row.original)
    ? table.rows.filter(row => grades.length || row.original) : []
  const channel = site.designVersion !== 'v1' && site.enabledModules.inquiries === true
    ? await publicIntake(site.id, lang, 'product:' + product.id) : null
  const intake = channel?.kind === 'inquiry' ? visitorIntake(channel) : null
  const allowInquiry = !!intake?.open && intake.optional.includes('productInterest')
  const industryView = (published:typeof industry.product.applications) => <IndustrySlot site={site} lang={lang}>
    <IndustryProduct lang={lang} {...industry} product={{...industry.product,applications:published}} separateTable={!ruilai && !!specMatrix.length}
    codeLabel={copy.code} useLabel={copy.use} compact={compare} technicalSelection={technical}
    filters={{...filters,grade:requested}}/></IndustrySlot>
  const details = industryView(industry.product.applications)
  if (ruilai) {
    const binding = formKey ? product.forms?.find(row=>row.key===formKey) : product
    const image = formKey ? industry.delivery?.image : cover
    const picture = image ?? (binding?.image!=null || binding?.imageRevision!=null ? null : undefined)
    return <PublicModuleFrame site={site} lang={lang} path={path} detail={detail}
      ruilaiContent={shell=>shell.ruilaiLinks && <RuilaiDetail lang={lang} industry={industry}
        links={shell.ruilaiLinks} back={backHref} slug={product.slug}
        picture={picture} {...(!formKey && ruilaiR14Product(product,lang))} packaging={formKey?undefined:product.packaging}>
        {industryView(industry.product.applications.filter(row=>shell.ruilaiLinks?.uses?.some(item=>
          item.id===row.id && item.href===row.href)))}
        {!formKey && site.enabledModules.downloads && <OriginalDownload row={product}
          endpoint={'/api/tds/'+encodeURIComponent(product.slug)} siteSlug={site.slug} lang={lang}/>}
        {approvedPrices}
      </RuilaiDetail>}>{details}</PublicModuleFrame>
  }
  // Both historical templates contain product-level claims. Keep their TDS,
  // summary, images, grade tables and packaging on the original URL. Each
  // price is scoped separately to its exact product or form.
  if (formKey) {
    const title = industry.product.title
    const eyebrow = industry.delivery?.substance?.name || product.name
    const image = industry.delivery?.image
    const label = copy.title
    return <PublicModuleFrame site={site} lang={lang} path={path} detail={detail}
      publicHeading={{title,eyebrow,image,crumbs:[{label,href:backHref}]}}
      legacyHero={<SubpageHero site={{...site,coverImageUrl:undefined}} lang={lang} title={title}
        eyebrow={eyebrow} imageUrl={image?.src} breadcrumbs={[{label,href:backHref},{label:title}]} />}>
      {details}
      {approvedPrices}
      {intake && <InquirySection site={inquirySite(site)} intake={intake} lang={lang}
        selection={{ productId:String(product.id), gradeCodes:[], locale:lang, formKey }}
        defaultProductInterest={[product.name,title].join(' · ')}
        sourcePage={'/sites/' + site.slug + productPath(product.slug)} />}
    </PublicModuleFrame>
  }
  if (carbon) {
    const {records} = await carbonDirectory(site,lang)
    const selectedSlug = product.slug
    function checklist(sales?:string) {
      if (!sales || technical?.issue) return
      const [path,query] = sales.split('#')[0].split('?')
      const params = new URLSearchParams(query)
      params.set('product',selectedSlug)
      if (formKey) params.set('form',formKey)
      else {
        for (const code of selected) params.append('grade',code)
        if (technical?.columns.length===2 && technical.columns.every(c=>c.kind==='application')) params.set('compare','1')
      }
      return path+'?'+params+'#sales'
    }
    return <PublicModuleFrame site={site} lang={lang} path={path} detail={detail}
      carbonContent={shell=><CarbonDetail product={product} industry={industry} lang={lang} sp={sp}
        cover={cover} technical={technical} backHref={backHref} links={shell.carbonLinks ?? {home:''}}
        records={records} inquiryHref={checklist(shell.carbonLinks?.sales) ?? shell.carbonLinks?.contact}>
        {site.enabledModules.downloads && hasOriginal(product.originalApproval) && <OriginalDownload row={product}
          label={product.tdsTitle?.trim() || (lang==='en'?'Technical data sheet (TDS)':'TDS 技术数据手册')}
          endpoint={'/api/tds/'+encodeURIComponent(product.slug)} siteSlug={site.slug} lang={lang}/>}
        {approvedPrices}
      </CarbonDetail>}>{details}</PublicModuleFrame>
  }
  if (compare) {
    const material = <MaterialWorkbench backHref={backHref} industry={details} controlledGrades={selected}
      useLabel={copy.use} cover={cover && <PublicFigure image={cover} lead />}
      site={inquirySite(site)} intake={intake} lang={lang} product={publicMaterial({...product,specMatrix:undefined})}
      applicationId={!technical && typeof sp.app==='string'?sp.app:''} embedded={site.designVersion === 'v1'}
      approvedPrices={approvedPrices}
      document={site.enabledModules.downloads && <OriginalDownload row={product} endpoint={'/api/tds/'+encodeURIComponent(product.slug)} siteSlug={site.slug} lang={lang}/>}/>
    if (site.designVersion === 'v1') {
      return <PublicModuleFrame site={site} lang={lang} path={path} detail={detail}>{material}</PublicModuleFrame>
    }
    const legacySites = siteSwitches(site, await getAllSites(lang))
    return <div>
      <SiteHeader site={site} allSites={legacySites} lang={lang} selectedGrades={selected}
        technicalSelection={technicalFilters} overlayHero={false}/>
      <main>{material}</main>
      <SiteFooter site={site} allSites={legacySites} lang={lang}/>
    </div>
  }
  const defaultInterest = [product.name, ...(technical ? selected : selected.slice(0,1))].join(' · ')
  const imgSrc = cover?.src || (!product.image && site.designVersion !== 'v1' ? product.imageUrl || undefined : undefined)
  const applications = product.applications || []
  const highlights = product.highlights || []

  const textOnly = !imgSrc
  const tdsTitle = product.tdsTitle || (site.designVersion === 'v1'
    ? [product.seriesCode, lang === 'en' ? 'Technical data sheet (TDS)' : 'TDS 技术数据手册'].filter(Boolean).join(' · ')
    : [product.seriesCode,'TDS 技术数据手册'].filter(Boolean).join(' '))
  const dataSheet = site.enabledModules.downloads && (
    <div
      className={(textOnly ? '' : 'mt-6 ') + 'border p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4'}
      style={{
        borderColor: borderCol,
        backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
      }}
    >
      <div className="flex items-start gap-3.5">
        <FileText
          className="h-6 w-6 shrink-0 mt-0.5"
          style={{ color: isDark ? tokens.accent : tokens.primary }}
        />
        <div className="min-w-0 break-words text-base font-bold">{tdsTitle}</div>
      </div>
      <OriginalDownload row={product} endpoint={`/api/tds/${encodeURIComponent(product.slug)}`} siteSlug={site.slug} lang={lang} />
    </div>
  )

  return (
    <PublicModuleFrame site={site} lang={lang} path={path} detail={detail}
      publicHeading={{
        title: product.name, summary: product.subtitle || product.summary || undefined,
        eyebrow: [product.seriesCode, product.standardCode].filter(Boolean).join(' · '),
        crumbs: [{ label: copy.title, href: backHref }],
      }}
      legacyHero={
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={[product.seriesCode,product.standardCode || (lang === 'en' ? 'INDUSTRIAL SPECIFICATION' : '工业技术规格')].filter(Boolean).join(' · ')}
          title={product.name}
          summary={product.subtitle || product.summary || undefined}
          imageUrl={imgSrc}
          breadcrumbs={[
            {
              label: copy.title,
              href: backHref,
            },
            { label: product.seriesCode || product.name },
          ]}
        />
      }>

        {/* 产品概览与主图双栏 */}
        <section
          className="hyp-product-section py-16 lg:py-24 border-b"
          style={{
            backgroundColor: presentation ? tokens.pageBg : isDark ? tokens.surfaceDark : '#FFFFFF',
            borderColor: borderCol,
          }}
        >
          <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
            <div className="mb-8">
              <Link
                href={backHref}
                className="inline-flex items-center gap-2 text-base font-semibold"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{lang === 'en' ? 'Back to results' : '返回目录'}</span>
              </Link>
            </div>

            <div className={'grid grid-cols-1 gap-12 items-start ' + (textOnly ? 'max-w-4xl' : 'lg:grid-cols-12')}>
              {!textOnly && <div className="lg:col-span-6">
                <div
                  className="relative aspect-[16/10] w-full overflow-hidden border"
                  style={{ borderColor: borderCol }}
                >
                  {cover ? <PublicFigure image={cover} lead /> :
                    imgSrc && <img src={imgSrc} alt={product.name} className="h-full w-full object-cover" />}
                </div>

                {dataSheet}
              </div>}

              <div className={textOnly ? 'min-w-0 space-y-8' : 'lg:col-span-6 space-y-8'}>
                <div>
                  <div
                    className="text-xs font-semibold uppercase tracking-[0.2em] mb-3"
                    style={{ color: mutedText }}
                  >
                    {lang === 'en' ? 'TECHNICAL OVERVIEW' : '产品技术概述'}
                  </div>
                  <p style={{ color: presentation ? tokens.pageText : isDark ? '#CBD5E1' : '#334155' }}>
                    {product.summary}
                  </p>
                </div>

                {applications.length > 0 && (
                  <div>
                    <div
                      className="text-xs font-semibold uppercase tracking-[0.2em] mb-3"
                      style={{ color: mutedText }}
                    >
                      {lang === 'en' ? 'TARGET APPLICATIONS' : '典型应用领域'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {applications.map((app, i) => (
                        <span
                          key={i}
                          className="border px-3.5 py-1.5 text-sm font-medium"
                          style={{
                            borderColor: borderCol,
                            backgroundColor: isDark ? tokens.surfaceDarkAlt : '#F8FAFC',
                          }}
                        >
                          {app.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {highlights.length > 0 && (
                  <div className="border-t pt-6 space-y-4" style={{ borderColor: borderCol }}>
                    <div
                      className="text-xs font-semibold uppercase tracking-[0.2em]"
                      style={{ color: mutedText }}
                    >
                      {lang === 'en' ? 'KEY PERFORMANCE ADVANTAGES' : '核心工艺与性能优势'}
                    </div>
                    {highlights.map((h, i) => (
                      <div key={i} className="flex items-start gap-3">
                        <CheckCircle2
                          className="h-5 w-5 shrink-0 mt-0.5"
                          style={{ color: isDark ? tokens.accent : tokens.primary }}
                        />
                        <div>
                          <div className="font-bold">{h.title}</div>
                          {h.detail && (
                            <p className="mt-1" style={{ color: mutedText }}>
                              {h.detail}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {!specMatrix.length && product.packaging && <div>
                  <h2 className="text-sm font-semibold">{lang === 'en' ? 'Packaging and handling' : '包装与储运'}</h2>
                  <p className="whitespace-pre-line">{product.packaging}</p>
                </div>}
                {textOnly && dataSheet}

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  {allowInquiry && <ProductGradeInquiryButton
                    productInterest={defaultInterest}
                    label={lang === 'en' ? 'Request Sample & Quotation' : '一键带入此产品询价 / 申样'}
                    primaryColor={tokens.primary}
                  />}
                  {product.standardCode && (
                    <span
                      className="inline-flex items-center gap-1.5 text-sm font-mono"
                      style={{ color: mutedText }}
                    >
                      <ShieldCheck className="h-4 w-4" style={{ color: tokens.accent }} />
                      {lang === 'en' ? 'Standard: ' : '执行标准：'}
                      {product.standardCode}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {details}
        {/* 未证实列序的原值跨列只读，保留与按码行的相对位置。 */}
        {specMatrix.length > 0 && (
          <section
            className="hyp-product-section py-20 lg:py-24 border-b"
            style={{
              backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
              borderColor: borderCol,
            }}
          >
            <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
                <div>
                  <div className="flex items-center gap-3 mb-3">
                    <span
                      className="h-[2px] w-8"
                      style={{ backgroundColor: isDark ? tokens.accent : tokens.primary }}
                    />
                    <span
                      className="text-xs font-semibold uppercase tracking-[0.2em]"
                      style={{ color: mutedText }}
                    >
                      {lang === 'en' ? 'TECHNICAL DATA' : '技术指标'}
                    </span>
                  </div>
                  <h2 className="font-bold">
                    {lang === 'en' ? 'Technical specifications' : copy.code + '参数表'}
                  </h2>
                </div>
                {allowInquiry && grades.length > 0 && <p style={{ color: mutedText }}>
                  {lang === 'en'
                    ? 'Select a column below to prefill your inquiry.'
                    : '选择对应列的询价按钮，可将当前选择带入下方商务询价表单。'}
                </p>}
              </div>

              <div
                className="overflow-x-auto border shadow-sm"
                style={{
                  borderColor: borderCol,
                  backgroundColor: isDark ? '#080D17' : '#FFFFFF',
                }}
              >
                <table className="w-full text-left border-collapse">
                  <caption>{lang === 'en'
                    ? 'Rows pending review retain their original values and are excluded from comparisons.'
                    : '待核实的行保留原值，不计入差异。'}</caption>
                  <thead>
                    <tr
                      className="text-white"
                      style={{ backgroundColor: isDark ? '#111C33' : tokens.surfaceDark }}
                    >
                      <th className="px-6 py-5 text-sm font-semibold tracking-wider border-r border-white/15">
                        {lang === 'en' ? 'Property / Indicator' : '检测指标'}
                      </th>
                      <th className="px-5 py-5 text-sm font-semibold tracking-wider border-r border-white/15">
                        {lang === 'en' ? 'Unit' : '单位'}
                      </th>
                      <th className="px-5 py-5 text-sm font-semibold tracking-wider border-r border-white/15">
                        {lang === 'en' ? 'Test Method' : '检测标准/方法'}
                      </th>
                      {!grades.length && <th scope="col">{lang === 'en' ? 'Original values' : '原始值'}</th>}
                      {grades.map((g, gIdx) => (
                        <th
                          key={gIdx}
                          className="px-6 py-5 border-r border-white/15 last:border-r-0 min-w-[180px]"
                        >
                          <div className="font-mono text-base font-bold text-white">
                            {g.gradeCode}
                          </div>
                          {g.gradeTag && (
                            <div className="mt-1 text-xs font-normal text-slate-300">
                              {g.gradeTag}
                            </div>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y text-base" style={{ borderColor: borderCol }}>
                    {specMatrix.map((row, rIdx) => (
                      <tr
                        key={row.id + '/' + rIdx}
                        data-row-id={row.id}
                        style={{
                          borderColor: borderCol,
                          backgroundColor:
                            rIdx % 2 === 0
                              ? isDark
                                ? '#080D17'
                                : '#FFFFFF'
                              : isDark
                                ? '#0C1425'
                                : '#F8FAFC',
                        }}
                      >
                        <td
                          className="px-6 py-4 font-semibold border-r"
                          style={{ borderColor: borderCol }}
                        >
                          {row.indicator}
                        </td>
                        <td
                          className="px-5 py-4 font-mono text-sm border-r"
                          style={{ borderColor: borderCol, color: mutedText }}
                        >
                          {row.unit || '—'}
                        </td>
                        <td
                          className="px-5 py-4 font-mono text-sm border-r"
                          style={{ borderColor: borderCol, color: mutedText }}
                        >
                          {row.method || '—'}
                        </td>
                        {row.original ? <td colSpan={grades.length || 1} className="px-6 py-4">
                          <OriginalCells lang={lang} original={row.original} />
                        </td> : row.cells.map(cell => (
                          <td
                            key={cell.gradeCode}
                            className="px-6 py-4 font-mono font-bold tabular-nums border-r last:border-r-0"
                            style={{
                              borderColor: borderCol,
                              color: isDark ? '#F8FAFC' : '#0F172A',
                            }}
                          >
                            {cell.state === 'provided' ? cell.value : lang === 'en' ? 'Not provided' : '未提供'}
                          </td>
                        ))}
                      </tr>
                    ))}

                    {allowInquiry && grades.length > 0 && <tr
                      className="border-t-2"
                      style={{
                        borderColor: borderCol,
                        backgroundColor: isDark ? '#0E172B' : '#F1F5F9',
                      }}
                    >
                      <td
                        colSpan={3}
                        className="px-6 py-4 text-sm font-semibold border-r"
                        style={{ borderColor: borderCol, color: mutedText }}
                      >
                        {lang === 'en' ? 'Request a quote' : '选择' + copy.code + '询价'}
                      </td>
                      {grades.map((g, gIdx) => (
                        <td
                          key={gIdx}
                          className="px-6 py-4 border-r last:border-r-0"
                          style={{ borderColor: borderCol }}
                        >
                          <ProductGradeInquiryButton
                            productInterest={`${product.name} · ${g.gradeCode}`}
                            label={lang === 'en' ? `Quote ${g.gradeCode}` : '询此' + copy.code}
                            primaryColor={isDark ? tokens.accent : tokens.primary}
                            variant="outline"
                          />
                        </td>
                      ))}
                    </tr>}
                  </tbody>
                </table>
              </div>

              <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
                {product.packaging && (
                  <div
                    className="lg:col-span-6 border p-7"
                    style={{
                      borderColor: borderCol,
                      backgroundColor: isDark ? '#080D17' : '#FFFFFF',
                    }}
                  >
                    <div className="flex items-center gap-2.5 text-sm font-bold uppercase tracking-wider mb-3">
                      <Package
                        className="h-4 w-4"
                        style={{ color: isDark ? tokens.accent : tokens.primary }}
                      />
                      <span>{lang === 'en' ? 'Packaging & Logistics' : '包装、交付与储运规范'}</span>
                    </div>
                    <p style={{ color: mutedText }}>
                      {product.packaging}
                    </p>
                  </div>
                )}

              </div>
            </div>
          </section>
        )}

        {approvedPrices}
        {intake && (
          <InquirySection
            site={inquirySite(site)}
            intake={intake}
            lang={lang}
            defaultProductInterest={defaultInterest}
            sourcePage={'/sites/' + site.slug + productPath(product.slug)}
          />
        )}
    </PublicModuleFrame>
  )
}
