'use client'

import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import css from './page-studio.module.css'
import { blockRegistry, editableVariant, listVariantIssue, registeredType, type EditableType as Core } from '../../../lib/design/registry'
import { availableEffects, motionOptions, resolveBlockMotion } from '../../../lib/motion/options'
import type { BuilderTransport, EditableBlock, Locale, PageSummary, Session, SiteContext } from './contracts'
import { requestKey } from './transport'
import { Dialog, Notice } from './ui'
import { DisplayFields } from './DisplayFields'
import { displays, type DisplayChoices } from '../../../lib/design/showcase'
import { ImageControls, type ImageControlsProps } from './ImageControls'
import { CatalogueFields } from './CatalogueDisplay'
import type { useCatalogueSource } from './catalogue-source'
import { hasPlacement, placementsOf } from '../../../lib/builder/image-slots'
import s from './studio.module.css'

export function supported(block: EditableBlock) {
  return block.version === 1 && editableVariant(block.blockType,block.variant)
}
export function blockName(block: EditableBlock) {
  if (block.showcase) return displays[block.showcase.kind]
  if (block.blockType === 'contentList' && block.source === 'products') return '产品与服务展示'
  return registeredType(block.blockType) ? blockRegistry[block.blockType].label : '历史区块'
}
export const blockTitle = (block: EditableBlock) => block.title || block.alt || blockName(block)
export function cloneBlock(block: EditableBlock): EditableBlock {
  const { id: _id, blockName: _name, ...rest }: EditableBlock & { blockName?: string | null } = block
  const copy = { ...rest, blockKey: 'b-' + requestKey() }
  if (block.items) copy.items = block.items.map(({ label, pageId }) => ({ label, pageId }))
  return copy
}
export const variants: Record<string, string> = {
  text: '纯文字', split: '分栏', locations: '双城首屏', reading: '阅读', wide: '横图', portrait: '竖图',
  rows: '列表', gallery: '图廊', inline: '行内', columns: '多列',
  featuredAndList:'头条与列表', threeColEditorial:'三列画报', minimalDateRows:'日期行', procurementSplit:'招采双栏',
  precisionTwoCol:'精密双列卡', categoryFourCol:'四列分类索引',
}

const tabs = ['内容','图片与焦点','版式与动效'] as const
export type InspectorTab = typeof tabs[number]

export function fieldTab(field: string): InspectorTab {
  if (/^(?:alt|media|locations\.(?:left|right)\.media|imageSlots|focal[XY]|mobile(?:Media|Focal[XY]))(?:\/|$)/.test(field)) return '图片与焦点'
  if (/^(?:variant|tone|density|motion|style|showcase)(?:\/|$)/.test(field)) return '版式与动效'
  return '内容'
}

export function InspectorTabs({ id, active, select }: { id:string; active:InspectorTab; select:(next:InspectorTab)=>void }) {
  return <div className={css.tabs} role="tablist" aria-label="区块设置">
    {tabs.map((tab,index) => <button key={tab} type="button" role="tab"
      id={id + '-' + index} aria-controls={id} aria-selected={active === tab} tabIndex={active === tab ? 0 : -1}
      onClick={() => select(tab)} onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
        const next = event.key === 'ArrowRight' ? (index+1)%tabs.length :
          event.key === 'ArrowLeft' ? (index+tabs.length-1)%tabs.length :
          event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : undefined
        if (next === undefined) return
        event.preventDefault()
        select(tabs[next])
        document.getElementById(id + '-' + next)?.focus()
      }}>{tab}</button>)}
  </div>
}

type InspectorProps = ImageControlsProps & {
  active: InspectorTab
  panelId: string
  session: Session
  site: SiteContext
  block: EditableBlock
  canArrange: boolean
  index: number
  page: PageSummary
  pages: PageSummary[]
  request: BuilderTransport
  locale: Locale
  imagePickerEnabled?: boolean
  patch: (patch: Partial<EditableBlock>, group?: string) => void
  actions?: React.ReactNode
  replace: () => void
  remove: () => void
  tryMotion?: () => void
  motionReady: boolean
  catalogue?: ReturnType<typeof useCatalogueSource>
  leadGallery?: boolean
  displayChoices?:DisplayChoices
}

export function BlockActions({ index, count, hidden, move, copy, toggle, description }: {
  index: number; count: number; hidden?: boolean; move: (offset: number) => void
  copy: () => void; toggle: () => void; description?: string
}) {
  return <>
    <button type="button" className={s.icon} title="上移" aria-label="上移" disabled={!index} onClick={() => move(-1)}><SymbolIcon name="arrow_upward" /></button>
    <button type="button" className={s.icon} title="下移" aria-label="下移" disabled={index === count - 1} onClick={() => move(1)}><SymbolIcon name="arrow_downward" /></button>
    <button type="button" className={s.icon} title="复制" aria-label="复制区块" data-field="copy" aria-describedby={description}
      disabled={count >= 24} onClick={copy}><SymbolIcon name="content_copy" /></button>
    <button type="button" className={s.icon} aria-label={hidden ? '显示区块' : '隐藏区块'} title={hidden ? '显示' : '隐藏'}
      onClick={toggle}>{hidden ? <SymbolIcon name="visibility_off" /> : <SymbolIcon name="visibility" />}</button>
  </>
}

export function BlockInspector(props: InspectorProps) {
  const { block, canArrange, patch, index, remove, site, locale, active, panelId } = props
  const [confirmRemove, setConfirmRemove] = useState(false)
  React.useEffect(() => { if (!canArrange) setConfirmRemove(false) }, [canArrange])
  if (!supported(block)) return <Notice tone="warning">历史区块已保留，当前无法在这里编辑。</Notice>
  const pages = props.pages.filter(page => page.siteId === site.id &&
    page.permissions?.readable && page.permissions.readLocales.includes(locale))
  const type = block.blockType as Core
  const withMedia = type === 'intro' || type === 'mediaFigure'
  const titleLimit = type === 'contentList' || type === 'contactInfo' ? 80 : 120
  const textLimit = type === 'richText' ? 6000 : type === 'mediaFigure' ? 240 : 600
  const effects = availableEffects(type,block.variant,block.source)
  const config = resolveBlockMotion(block.motion,type,block.variant,block.source)
  const motion = config.motion
  return <>
    {canArrange && props.actions && <div className={s.row}>{props.actions}</div>}
    {block.hidden && <Notice tone="warning">已隐藏，内容保留但不在前台显示。</Notice>}
    <div className={css.fields} role="tabpanel" id={panelId} aria-labelledby={panelId + '-' + tabs.indexOf(active)}>
      {active === '内容' && <>
      {type !== 'mediaFigure' && <label>标题<input data-field="title" value={block.title ?? ''} maxLength={titleLimit}
        onChange={e => patch({ title: e.target.value }, 'title')} /></label>}
      {type !== 'contentList' && <label>{type === 'mediaFigure' ? '题注' : '正文'}
        <textarea data-field="body" rows={type === 'richText' ? 8 : 4} value={block.body ?? ''} maxLength={textLimit}
          onChange={e => patch({ body: e.target.value }, 'body')} /></label>}
      {type==='intro' && canArrange && block.variant!=='locations' &&
        <DisplayFields part="content" catalogue={props.catalogue?.data} block={block} layout={props.layout ?? []} choices={props.displayChoices} modules={site.modules} patch={patch}/>}
      {type === 'intro' && block.variant !== 'locations' && !block.showcase?.article && !['specComparison','resourceSearch','usageFinder','honorsCredentials'].includes(block.showcase?.kind ?? '') && <label>站内目标
        <select data-field="targetPageId" value={block.targetPageId ?? ''} onChange={e => patch({ targetPageId: Number(e.target.value) || null })}>
          <option value="">不设置</option>
          <PageOptions pages={pages} target={block.targetPageId} />
        </select>
      </label>}
      {type === 'intro' && block.variant === 'locations' && block.locations?.map((item,i) =>
        <fieldset key={item.key} disabled={!canArrange || !props.canEditShared}>
          <legend>{item.key === 'left' ? '左侧位置' : '右侧位置'}</legend>
          <label>名称<input data-field={'locations/' + i + '/title'} maxLength={80} value={item.title[locale] ?? ''}
            onChange={e => patch({locations:block.locations?.map(row => row.key === item.key ?
              {...row,title:{...row.title,[locale]:e.target.value}} : row)},item.key + '/title')} /></label>
          <label>站内目标<select data-field={'locations/' + i + '/targetPageId'} value={item.targetPageId ?? ''}
            onChange={e => patch({locations:block.locations?.map(row => row.key === item.key ?
              {...row,targetPageId:Number(e.target.value) || undefined} : row)})}>
            <option value="">不设置</option><PageOptions pages={pages} target={item.targetPageId} />
          </select></label>
        </fieldset>)}
      {type === 'contentList' && <ListFields {...props} pages={pages} />}
      </>}
      {active === '图片与焦点' && (withMedia ?
        <ImageControls {...props} enabled={!!props.imagePickerEnabled} pageTitle={props.page.title || '/' + props.page.slug} /> :
        <small>{block.source === 'products' ? '配图与许可由产品档案管理。' : '当前版块没有独立图位。'}</small>)}
      {active === '版式与动效' && <>
      {canArrange && <>
      <label>布局变体<select data-field="variant" value={block.variant} disabled={block.variant === 'locations'}
        onChange={e => patch(e.target.value === 'locations' ? {variant:'locations',
          locations:[{key:'left',title:{}},{key:'right',title:{}}]} : { variant: e.target.value })}>
        {blockRegistry[type].variants.filter(v => !listVariantIssue(v,block.source))
          .filter(v => v !== 'locations' || block.variant === v ||
          (!block.showcase && props.page.role === 'home' && !index && props.canEditShared && !block.targetPageId &&
            (!block.motion?.key || block.motion.key === 'off') && !placementsOf(block).some(hasPlacement)))
          .map(v => <option value={v} key={v}>{variants[v] ?? v}</option>)}
      </select></label>
      {type === 'intro' && block.variant !== 'locations' &&
        <DisplayFields part="layout" block={block} layout={props.layout} choices={props.displayChoices} modules={site.modules} patch={patch}/>}
      {props.leadGallery && type === 'contentList' && block.variant === 'rows' &&
        <small>当前首屏指定为图廊。要显示清单，请先在页面属性中调整首屏布局。</small>}
      <label>色面<select data-field="tone" value={block.tone ?? 'inherit'} onChange={e => patch({ tone: e.target.value as EditableBlock['tone'] })}>
        <option value="inherit">跟随主题</option><option value="light">浅色</option><option value="dark">深色</option>
      </select></label>
      <label>密度<select data-field="density" value={block.density ?? 'inherit'} onChange={e => patch({ density: e.target.value as EditableBlock['density'] })}>
        <option value="inherit">跟随主题</option><option value="airy">宽松</option><option value="normal">标准</option><option value="compact">紧凑</option>
      </select></label>
      </>}
    <details className={s.group} open>
      <summary>动效与三维</summary>
      <p>{motion ? motionOptions[motion.key].label : '静态画面'}</p>
      <small>{block.variant === 'locations' ? '双城首屏保留原静帧、两地入口和方针文字。' :
        withMedia ? '静态后备沿用本区块对应设备的图片和文字。' : '静态后备保留本区块文字和可用入口。'}</small>
      {config.issue && <Notice tone="warning">原动效与当前区块或版本不兼容，已回到静帧。</Notice>}
      {props.tryMotion && effects.length > 0 && <>
        <button type="button" data-field="motion" disabled={!props.motionReady || block.hidden}
          onClick={props.tryMotion}>动效中心</button>
        <small>{block.hidden ? '请先显示本区块。' : !props.motionReady ? '草稿保存并载入同版预览后可试看。' :
          '仅在应用后修改本区块的草稿，中英文共用。'}</small>
      </>}
      {config.issue && canArrange && <button type="button" onClick={() => patch({ motion:{ key:'off', version:1 } })}>
        移除失效动效
      </button>}
    </details>
      </>}
    </div>
    {canArrange && <div className={s.row}>
      <button type="button" data-field="replace" onClick={props.replace}>替换</button>
      <button type="button" className={s.icon} title="移除" aria-label="移除区块" onClick={() => setConfirmRemove(true)}><SymbolIcon name="delete" /></button>
    </div>}
    {canArrange && confirmRemove && <Dialog title="移除这个区块？" close={() => setConfirmRemove(false)}>
      <p>仅从此页草稿移除“{blockTitle(block)}”，可撤销。引用的素材不会从库中删除。</p>
      <div className={s.row}>
        <button type="button" onClick={() => setConfirmRemove(false)}>取消</button>
        <button type="button" className={s.danger} onClick={remove}>移除区块</button>
      </div>
    </Dialog>}
  </>
}

function PageOptions({ pages, target }: { pages: PageSummary[]; target?: number | null }) {
  return <>
    {target != null && !pages.some(page => page.id === String(target)) &&
      <option value={target} disabled>原目标不可用</option>}
    {pages.map(page => <option key={page.id} value={page.id}>{page.title} · /{page.slug}</option>)}
  </>
}

type ManualItem = NonNullable<EditableBlock['items']>[number]
const itemKey = (item: ManualItem) => item.localKey ?? (item.id ? 'row:' + item.id : undefined)

function ListFields({ block, patch, site, pages, canArrange, catalogue, page, leadGallery }: InspectorProps) {
  const items = block.items ?? []
  const firstPage = pages[0]
  function replace(i: number, entry: Pick<ManualItem, 'label'> | Pick<ManualItem, 'pageId'>) {
    const key = itemKey(items[i])
    patch({ items: items.map((item, index) => i === index ? { ...item, ...entry } : item) },
      key && 'label' in entry ? 'item:' + key : undefined)
  }
  function move(i: number, offset: -1 | 1) {
    const to = i + offset
    if (!canArrange || to < 0 || to >= items.length) return
    const next = [...items]
    next.splice(to, 0, ...next.splice(i, 1))
    patch({ items: next })
  }
  return <>
    {canArrange && <>
      <label>内容来源<select data-field="source" value={block.source ?? 'pages'} onChange={e => {
        const source = e.target.value as EditableBlock['source']
        const clear = {...(block.source === 'products' && {catalogView:null}), ...(listVariantIssue(block.variant,source) && {variant:'rows'})}
        if (source !== 'manual') return patch({ source, items: [], ...clear })
        if (!firstPage) return
        const label = firstPage.title.length <= 24 ? firstPage.title : ''
        patch({ source, ...clear, items: items.length ? items : [{ label, pageId: Number(firstPage.id) }] })
      }}>
        <option value="pages">本站页面</option><option value="manual" disabled={!firstPage}>手工链接</option>
        <option value="products" disabled={!site.modules.includes('products')}>本站产品与服务档案</option>
        <option value="news" disabled={!site.modules.includes('news')}>新闻</option>
        <option value="procurement" disabled={!site.modules.includes('procurement')}>采购与披露</option>
      </select></label>
      {block.source === 'products' ? <>
        <small>档案信息只读。修改来源会清除展示规则，切换清单与图廊保留筛选。</small>
        {catalogue && <CatalogueFields source={catalogue} block={block} patch={patch} page={page} leadGallery={!!leadGallery}/>}
      </> : <>
        <small>产品与服务、新闻、采购与披露需由站点管理员先启用对应模块。变更来源会清空本块手工条目，可撤销。</small>
        {!firstPage && <small>当前语言暂无可选目标页面，无法添加手工链接。</small>}
      </>}
      {!(block.source === 'products' && catalogue?.data) && <label>最多展示<select data-field="limit" value={block.limit ?? 3} onChange={e => patch({ limit: Number(e.target.value) })}>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1} 条</option>)}
      </select></label>}
    </>}
    {block.source === 'manual' && <>
      {items.map((item, i) => <fieldset key={itemKey(item)} onKeyDown={e => {
        if (!canArrange || !e.altKey || (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) || e.target instanceof HTMLSelectElement ||
          !['ArrowUp', 'ArrowDown'].includes(e.key)) return
        e.preventDefault()
        move(i, e.key === 'ArrowUp' ? -1 : 1)
      }}>
        <legend>条目 {i + 1}</legend>
        <label>链接文字<input data-field={'items/' + i + '/label'} value={item.label ?? ''} maxLength={24} onChange={e => replace(i, { label: e.target.value })} /></label>
        <label>目标页面<select data-field={'items/' + i + '/pageId'} value={item.pageId} onChange={e => replace(i, { pageId: Number(e.target.value) })}>
          <PageOptions pages={pages} target={item.pageId} />
        </select></label>
        {canArrange && <div className={s.row}>
          <button type="button" className={s.icon} title="上移" aria-label={'上移条目 ' + (i + 1)}
            disabled={i === 0} onClick={() => move(i, -1)}><SymbolIcon name="arrow_upward" /></button>
          <button type="button" className={s.icon} title="下移" aria-label={'下移条目 ' + (i + 1)}
            disabled={i === items.length - 1} onClick={() => move(i, 1)}><SymbolIcon name="arrow_downward" /></button>
          <button type="button" disabled={items.length <= 1}
            onClick={() => patch({ items: items.filter((_, index) => i !== index) })}>移除这条链接</button>
        </div>}
      </fieldset>)}
      {canArrange && <button type="button" disabled={!firstPage || items.length >= 12} onClick={() => patch({
        items: [...items, { label: '', pageId: Number(firstPage.id) }],
      })}><SymbolIcon name="add" />添加条目</button>}
    </>}
  </>
}
