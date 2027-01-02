'use client'

import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { groupDisplays, pickKeys, usesContacts, usesMemberDirectory } from '../../../lib/design/showcase'
import { Panel } from '../../site/showcase/Panel'
import { isProductGrid, newsLayoutFor, planLayout } from '../../../lib/design/registry'
import { resolveDesign } from '../../../lib/design/resolve'
import type { BlockBinding, PlacedImage } from '../../../lib/design/public-model'
import { imageSources, resolveImage, type ImageSlot } from '../../../lib/builder/image-slots'
import { PortalBlock, starterSection } from '../../blocks/PortalBlocks'
import { catalogueTree } from '../../../lib/site/catalogue-contract'
import { groupBinding, groupLayout } from '../../../lib/design/group-layout'
import { ruilaiLayout, selectedRuilaiView } from '../../../lib/design/ruilai-layout'
import { RuilaiContent } from '../../site/ruilai-d/Content'
import { carbonLayout, selectedCarbonView } from '../../../lib/design/carbon-layout'
import { CarbonContent } from '../../site/carbon-d/Content'
import { applicationPair, columnLabel } from '../../site/carbon-d/detail-model'
import { selectedSpecifications } from '../../../lib/design/portable-sections'
import { technicalRows } from '../../site/Comparison'
import { groupContent } from '../../site/group-d/GroupContent'
import { SiteFrame } from '../../site/builder-primitives'
import { isImagePath } from '../../site/links'
import { palette } from '../../site/surface'
import { CanvasControls, type ControlProps } from './CanvasFrame'
import { catalogueRows, type CatalogueDisplay } from './catalogue-source'
import type { EditableBlock, Locale, MediaChoice, PageFields, PageSummary, SiteContext, Starter } from './contracts'
import { deviceHeight } from './DraftPreview'
import type { Appearance } from './SiteSettings'
import { Viewport } from './ui'
import { DataTable } from '../ui/DataTable'
import s from './studio.module.css'
import css from './page-studio.module.css'

export type CanvasData = {
  displayChoices?:import('../../../lib/design/showcase').DisplayChoices
  starterKey?:Starter
  groupDesign?:boolean
  carbonDesign?:boolean
  ruilaiDesign?:boolean
  site: SiteContext
  appearance?: Appearance
  fields: PageFields
  role: PageSummary['role']
  pages: PageSummary[]
  images: MediaChoice[]
  locale: Locale
  catalogue?: CatalogueDisplay
}

// No template, user markup, preview URL or script enters srcDoc. React renders
// the authorized local draft into a separate layout viewport.
const sheet = '<!doctype html><html><head><meta name="referrer" content="no-referrer"></head><body></body></html>'

function siteStyles() {
  const rules: string[] = ['body{margin:0}html{scrollbar-width:none}']
  function collect(source: CSSStyleSheet) {
    if (source.href && new URL(source.href).origin !== location.origin) return
    for (const rule of Array.from(source.cssRules)) {
      if (rule instanceof CSSImportRule) {
        if (rule.styleSheet) collect(rule.styleSheet)
      } else if (/\.hy[bpn]-|\.hy-display|\.hy-portable|\.hy-ed\b|\.ed-|--hy-|IndustrySC|\.gd-|\.rd-|\.carbon-d|\.cd-|font-family:\s*["']?(?:ns|song)\b/.test(rule.cssText)) rules.push(rule.cssText)
    }
  }
  for (const source of Array.from(document.styleSheets)) {
    try { collect(source) } catch { /* Cross-origin stylesheets are not site styles. */ }
  }
  return rules.join('\n')
}

function Surface({ width, height, children, sample = false }: {
  width: number; height: number; sample?: boolean; children: (doc: Document) => React.ReactNode
}) {
  const [doc, setDoc] = useState<Document>()
  return <>
    <iframe className={s.frame} title={sample ? '本站组件示例' : '正在编辑的页面画布'}
      width={width} height={height} srcDoc={sheet} sandbox="allow-same-origin"
      tabIndex={sample ? -1 : undefined} aria-hidden={sample || undefined}
      referrerPolicy="no-referrer" onLoad={event => {
        const page = event.currentTarget.contentDocument
        if (!page || page.URL !== 'about:srcdoc') return
        const style = page.createElement('style')
        style.textContent = siteStyles()
        page.head.append(style)
        setDoc(page)
      }} />
    {doc && children(doc)}
  </>
}

// Resolve from the page reader and image picker only. A draft never borrows
// an image from a different tenant, language, stale version or unrelated slot.
function bind(data: CanvasData, block: EditableBlock, width: number): BlockBinding {
  const { site, locale } = data
  const pages = data.pages.filter(page => page.siteId === site.id && page.permissions?.readable &&
    page.permissions.readLocales.includes(locale))
  function picture(slot: ImageSlot): PlacedImage | undefined {
    const device = width < 768 ? 'phone' : width < 1200 ? 'tablet' : 'desk'
    const resolved = resolveImage(block, slot, locale, device)
    const source = imageSources(block, slot, locale, device).file
    const media = data.images.find(row => row.id === resolved.media && row.owner.siteId === site.id &&
      row.revision === source?.mediaVersion)
    if (!media || resolved.unavailable || !isImagePath(media.src)) return
    const alt = (resolved.alt ?? media.alt).trim()
    if (!alt) return
    // React is hosted in the outer window. All three native picture sources
    // use the choice resolved for this specific inner viewport.
    const view = { src:media.src, alt, width:media.width, height:media.height, focalX:resolved.x, focalY:resolved.y }
    return { ...view, phone:view, tablet:view }
  }
  function action(id?: number | null) {
    const target = pages.find(page => page.id === String(id))
    return target?.title ? { label:target.title, href:'', disabledReason:'编辑画布内不跳转' } : undefined
  }
  if (block.variant === 'locations') {
    const locations = Object.fromEntries((block.locations ?? []).map(row => [row.key, {
      title:row.title?.[locale] ?? '', action:action(row.targetPageId),
      image:picture(row.key === 'left' ? 'locations.left.media' : 'locations.right.media'),
    }]))
    return { locations }
  }
  if (block.blockType === 'intro' || block.blockType === 'mediaFigure') {
    const view=block.showcase
    const source=data.displayChoices
    const story=view?.article && source?.articles.find(a=>a.id===view.article)
    const catalogue=data.catalogue
    const samples=view?.kind==='samples' && catalogue?.siteId===site.id && catalogue.locale===locale
      ? catalogueRows(catalogue,{...block,blockType:'contentList',source:'products',catalogView:{kind:'product',featuredOnly:true},limit:view.sampleLimit??5})
        .map(row=>({title:row.name,image:row.image,summary:row.summary})) : undefined
    const ref=view?.specification
    const product=ref && catalogue?.siteId===site.id && catalogue.locale===locale ?
      catalogue.rows.find(row=>String(row.id)===ref.productId) : undefined
    const sheet=ref && selectedSpecifications(ref,product?.technical)
    return {image:picture('media'),samples,specification:sheet && product ? {name:product.name,sheet} : undefined,highlights:pickKeys(view?.facts,source?.facts??[]),
      members:usesMemberDirectory(view) ? source?.members : undefined,
      departments:view && usesContacts(view.kind) ? view.contacts?.length ? pickKeys(view.contacts,source?.contacts??[]) : source?.contacts : undefined,
      action:view?.article ? story ? {label:story.title,href:'',disabledReason:'编辑画布内不跳转'} : undefined : action(block.targetPageId)}
  }
  const layout = newsLayoutFor(block.variant)
  if (block.source==='news' && data.displayChoices && (layout || data.fields.layout.some(b=>b.showcase?.kind==='aside'))) {
    return {news:layout ? {layout} : undefined,
      items:data.displayChoices.articles.slice(0,block.limit).map(a=>({title:a.title,disabledReason:'编辑画布内不跳转'}))}
  }
  if (block.blockType !== 'contentList') return {}
  if (block.source === 'manual') return { items:block.items?.flatMap(row =>
    action(row.pageId) && row.label ? [{ title:row.label }] : []) }
  if (block.source === 'pages') return { items:pages.filter(page =>
    page.publicLocales?.includes(locale) && !page.withdrawn).map(page => ({ title:page.title })) }
  const catalogue = data.catalogue
  if (block.source === 'products' && site.modules.includes('products') &&
      catalogue && catalogue.siteId === site.id && catalogue.locale === locale) {
    const categories = block.variant === 'categoryFourCol' && catalogue.categoryAccess ? catalogueTree(catalogue.categories) : undefined
    const gallery = isProductGrid(block.variant) || block.variant === 'gallery' || data.fields.leadMode === 'gallery' &&
      data.fields.layout.find(row => !row.hidden)?.blockKey === block.blockKey
    return {
      items:catalogueRows(catalogue,block).map(row => ({
        title:row.name,summary:row.summary,seriesCode:row.code,image:gallery ? row.image : undefined,
        eyebrow:categories?.get(Number(row.category))?.category.name ?? undefined,
      })),
      ...(data.starterKey === 'catalog' && catalogue.categoryAccess && { categories:
        Array.from(catalogueTree(catalogue.categories).values(), ({path}) => ({
          label:path.map(row => row.name).join(' / '),href:'',disabledReason:'编辑画布内不跳转',
        })) }),
    }
  }
  // Other business collections are bound only by the signed server renderer.
  return {}
}

function designOf({ site, appearance }: CanvasData) {
  return resolveDesign({ ...appearance, theme:site.theme, designVersion:'v1', themeVersion:site.themeVersion ?? 1 })
}

function plan(data: CanvasData, layout: EditableBlock[]) {
  return planLayout({ layout, pageRole:data.role, leadMode:data.fields.leadMode, locale:data.locale,
    catalogStarter:data.starterKey === 'catalog',
    enabledModules:Object.fromEntries(data.site.modules.map(key => [key,true])) })
}

export function BlockExample({ data, block, width }: { data: CanvasData; block: EditableBlock; width: number }) {
  const design = designOf(data)
  const view = plan(data,[{ ...block, hidden:false }]).blocks[0]
  if (design.kind !== 'v1' || !view) return null
  const height = Math.round(width * 0.52)
  const binding = bind(data,block,width)
  if (view.type === 'richText' && !block.title && !block.body ||
      view.type === 'contentList' && !binding.items?.length ||
      view.type === 'mediaFigure' && !binding.image && !block.body) return null
  return <Viewport width={width} height={height} actual={false} label="组件版式">
    <Surface sample width={width} height={height}>{doc => createPortal(
      <div inert className="hyb-frame hyp-portal" data-font={design.shell.fontPreset} data-theme={design.theme}
        data-density={design.shell.density} style={palette(design.surfaces[design.tone])}>
        <PortalBlock block={{ ...view, motion:null }} binding={binding} design={design} lang={data.locale} isLead={false} />
      </div>, doc.body)}
    </Surface>
  </Viewport>
}

// Mirror the signed home renderer's unique application pair. An ambiguous
// binding must not silently choose the first product or infer a grade by order.
function homeComparison(data:CanvasData) {
  const source = data.catalogue
  if (!source?.publicDirectory || source.siteId !== data.site.id || source.locale !== data.locale) return
  const sheets = source.rows.flatMap(row => row.technical ?? []).filter(sheet => applicationPair(sheet).length === 2)
  const original = sheets.filter(sheet => sheet.id === 'r14-needle-coke')
  const candidates = original.length ? original : sheets
  if (candidates.length === 1) return {sheet:candidates[0],samples:[],href:''}
}

// Read-only source evidence stays outside the signed iframe and the editable
// layout. Use the same catalogue filters and column identities as the block.
export function CanvasComparison({ block, catalogue }: { block:EditableBlock; catalogue:CatalogueDisplay }) {
  const [chosen, setChosen] = useState('')
  const tables = catalogueRows(catalogue,block).flatMap(product => (product.technical ?? []).map(sheet => ({
    key:product.id + '/' + sheet.id, label:[product.name,sheet.title,sheet.version].join(' · '), sheet,
  })))
  const current = tables.find(table => table.key === chosen) ?? tables[0]
  if (!current) return null
  const { sheet, label } = current
  const rows = technicalRows(sheet,sheet.columns)
  return <section className={css.comparison} aria-label="已发布技术指标对照" data-sheet-id={sheet.id}>
    <div><strong>已发布技术表</strong>
      {tables.length === 1 ? <span>{label}</span> :
        <select aria-label="已发布技术表" value={current.key} onChange={e => setChosen(e.target.value)}>
          {tables.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
        </select>}
    </div>
    <div tabIndex={0} role="region" aria-label="指标对照">
      <div style={{minWidth:(sheet.columns.length+1)*104}}>
        <DataTable label={label} columns={['检验项目',...sheet.columns.map(col => columnLabel(sheet,col,catalogue.locale))]}>
          {rows.map(row => <tr key={row.id}>
            <th scope="row">{row.name}{row.state === 'incomparable' && <small>不可直接比较</small>}</th>
            {row.cells.map((cell,i) => <td key={sheet.columns[i].id} data-column-id={sheet.columns[i].id}
              title={cell && [cell.method,cell.version,cell.condition,cell.specimen,cell.scope].filter(Boolean).join(' · ')}>
              {!cell || cell.operator === 'missing' ? '未提供' : <bdi>{cell.raw}
                {cell.unit && !cell.raw.trimEnd().endsWith(cell.unit) && ' ' + cell.unit}</bdi>}
              {cell?.pending && <small>限值待核</small>}
              {cell?.condition && <small>{cell.condition}</small>}
            </td>)}
          </tr>)}
        </DataTable>
      </div>
    </div>
  </section>
}

export function LiveCanvas({ data, ...controls }: ControlProps & { data: CanvasData }) {
  const { layout, width, actual } = controls
  const { fields, site, locale } = data
  const height = deviceHeight(width)
  const design = designOf(data)
  if (design.kind !== 'v1') return <p>当前主题版本无法在画布编辑。</p>
  const projection = plan(data,layout)
  const { blocks, leadKey, finderIndexKey } = projection
  const displays=groupDisplays(blocks,key=>{
    const row=layout.find(b=>b.blockKey===key)
    return row ? bind(data,row,width) : {}
  },leadKey)
  const initialItem = finderIndexKey ? bind(data,layout[blocks[1].index],width).items?.[0] : undefined
  const mode = fields.leadMode
  const template = data.groupDesign && leadKey && mode !== 'finder'
    ? groupLayout(blocks,data.role === 'home',locale) : undefined
  const ruilai = data.ruilaiDesign && leadKey && mode !== 'finder'
    ? ruilaiLayout(blocks,locale,{slug:fields.slug,role:data.role}) : undefined
  const carbon = data.carbonDesign && leadKey && mode !== 'finder'
    ? carbonLayout(blocks,locale,{slug:fields.slug,role:data.role}) : undefined
  const group = template && groupContent({
    lang:locale,
    site:{theme:site.theme,designVersion:'v1',themeVersion:site.themeVersion ?? 1,identity:{key:'group'},name:site.name,home:''},
    page:{...fields,pageRole:data.role,eyebrow:fields.pageHero?.eyebrow,description:fields.pageHero?.summary,
      group:{scene:template.scene,preview:true}},
    bindings:Object.fromEntries(blocks.map(b => [b.key,groupBinding(template,b,bind(data,layout[b.index],width),width)])),
  },blocks)
  return <Viewport width={width} actual={actual} onScale={controls.onScale} label="区块编辑画布" height={height}>
    <Surface width={width} height={height}>{doc => <>
      {createPortal(<div inert>
        <SiteFrame design={design} lang={locale} name={site.name} home="" portal
          fullCover={!!leadKey && displays.groups.get(leadKey)?.main.view.kind==='cover'}
          starter={data.starterKey} shellSettings={data.appearance?.shell}>
          {!leadKey && <header className="hyb-wrap hyp-title">
            {fields.pageHero?.eyebrow && <p className="hyp-eyebrow" data-page-field="pageHero.eyebrow">{fields.pageHero.eyebrow}</p>}
            <h1 data-page-field="title">{fields.title || '填写页面标题'}</h1>
            {fields.pageHero?.summary && <p data-page-field="pageHero.summary">{fields.pageHero.summary}</p>}
          </header>}
          {ruilai && <div className="rd-site"><RuilaiContent lang={locale} scene={ruilai.scene} preview
            blocks={blocks.filter(b=>ruilai.sections.some(s=>s.key===b.key))}
            view={selectedRuilaiView(controls.selection)} links={{home:''}}
            site={{theme:site.theme,designVersion:'v1',themeVersion:site.themeVersion ?? 1,identity:{key:'ruilai'},name:site.name,home:''}}
            page={{...fields,pageRole:data.role,eyebrow:fields.pageHero?.eyebrow,description:fields.pageHero?.summary,
              ruilai:{scene:ruilai.scene,preview:true}}}
            bindings={Object.fromEntries(blocks.map(b=>[b.key,groupBinding(ruilai,b,bind(data,layout[b.index],width),width)]))}/>
          </div>}
          {carbon && <div className="carbon-d"><CarbonContent lang={locale} blocks={blocks} scene={carbon.scene}
            view={selectedCarbonView(controls.selection)} feature={homeComparison(data)}
            site={{theme:site.theme,designVersion:'v1',themeVersion:site.themeVersion ?? 1,identity:{key:'carbon'},name:site.name,home:''}}
            page={{...fields,pageRole:data.role,eyebrow:fields.pageHero?.eyebrow,description:fields.pageHero?.summary}}
            preview links={{home:''}}
            bindings={Object.fromEntries(blocks.map(b=>[b.key,groupBinding(carbon,b,bind(data,layout[b.index],width),width)]))}/>
          </div>}
          {group?.content}
          {(group?.remaining ?? blocks).map(view => {
            if ((carbon ?? ruilai)?.sections.some(section=>section.key===view.key)) return null
            const panel=displays.groups.get(view.key)
            if (panel) return <Panel key={view.key} {...panel} lang={locale} carbon={data.carbonDesign} still preview selected={controls.selection}/>
            if (displays.used.has(view.key)) return null
            const block = layout[view.index]
            const binding = bind(data, block, width)
            const lead = view.key === leadKey
            if (view.type === 'contentList' && !binding.items?.length ||
                view.type === 'mediaFigure' && !binding.image && !block.body ||
                view.type === 'richText' && !block.title && !block.body) {
              return <section key={view.key} data-block-key={view.key} className="hyb-section hyb-wrap">
                <h2>{block.title}</h2>
                <p>{view.type === 'contentList' ? '保存后按本站来源预览，空推荐自动收起。' :
                  view.type === 'mediaFigure' ? '当前设备缺图，请核对图片和替代文字。' : '请填写正文。'}</p>
              </section>
            }
            return <PortalBlock key={view.key} block={{ ...view, motion:null }} binding={binding}
              design={design} lang={locale} isLead={lead}
              starterSection={starterSection(projection,data.starterKey,design.theme,mode,view)}
              subject={lead && initialItem ? [initialItem.title,initialItem.seriesCode].filter(Boolean).join(' ') : undefined}
              finder={lead && finderIndexKey ? { action:'',disabledReason:'编辑画布内不跳转' } : undefined}
              leadMode={mode === 'gallery' && view === blocks[0] && view.type === 'contentList' ? 'gallery' :
                lead && (mode === 'split' || mode === 'story' || mode === 'gallery') ? mode : undefined} />
          })}
        </SiteFrame>
      </div>, doc.body)}
      <CanvasControls {...controls} page={doc} candidateId="local" fields={fields} />
    </>}</Surface>
  </Viewport>
}
