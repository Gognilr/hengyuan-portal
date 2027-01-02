'use client'

import React, { useState } from 'react'
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { blockRegistry, editableVariant, registeredType, type EditableType as Core } from '../../../lib/design/registry'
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
}

type InspectorProps = ImageControlsProps & {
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
    <button type="button" className={s.icon} title="上移" aria-label="上移" disabled={!index} onClick={() => move(-1)}><ArrowUp size={17} /></button>
    <button type="button" className={s.icon} title="下移" aria-label="下移" disabled={index === count - 1} onClick={() => move(1)}><ArrowDown size={17} /></button>
    <button type="button" className={s.icon} title="复制" aria-label="复制区块" data-field="copy" aria-describedby={description}
      disabled={count >= 24} onClick={copy}><Copy size={16} /></button>
    <button type="button" className={s.icon} aria-label={hidden ? '显示区块' : '隐藏区块'} title={hidden ? '显示' : '隐藏'}
      onClick={toggle}>{hidden ? <EyeOff size={17} /> : <Eye size={17} />}</button>
  </>
}

export function BlockInspector(props: InspectorProps) {
  const { block, canArrange, patch, index, remove, site, locale } = props
  const [confirmRemove, setConfirmRemove] = useState(false)
  React.useEffect(() => { if (!canArrange) setConfirmRemove(false) }, [canArrange])
  if (!supported(block)) return <Notice tone="warning">历史区块已保留，当前无法在这里编辑。</Notice>
  const pages = props.pages.filter(page => page.siteId === site.id &&
    page.permissions?.readable && page.permissions.readLocales.includes(locale))
  const type = block.blockType as Core
  const productList = type === 'contentList' && block.source === 'products'
  const withMedia = type === 'intro' || type === 'mediaFigure'
  const titleLimit = type === 'contentList' || type === 'contactInfo' ? 80 : 120
  const textLimit = type === 'richText' ? 6000 : type === 'mediaFigure' ? 240 : 600
  const effects = availableEffects(type,block.variant,block.source)
  const config = resolveBlockMotion(block.motion,type,block.variant,block.source)
  const motion = config.motion
  return <>
    {canArrange && props.actions && <div className={s.row}>{props.actions}</div>}
    {block.hidden && <Notice tone="warning">已隐藏，内容保留但不在前台显示。</Notice>}
    <details open className={s.group}>
      <summary>{productList ? '内容与版式' : '内容'}</summary>
      {type !== 'mediaFigure' && <label>标题<input data-field="title" value={block.title ?? ''} maxLength={titleLimit}
        onChange={e => patch({ title: e.target.value }, 'title')} /></label>}
      {type !== 'contentList' && <label>{type === 'mediaFigure' ? '题注' : '正文'}
        <textarea data-field="body" rows={type === 'richText' ? 8 : 4} value={block.body ?? ''} maxLength={textLimit}
          onChange={e => patch({ body: e.target.value }, 'body')} /></label>}
      {type==='intro' && canArrange && block.variant!=='locations' &&
        <DisplayFields block={block} layout={props.layout ?? []} choices={props.displayChoices} modules={site.modules} patch={patch}/>}
      {type === 'intro' && block.variant !== 'locations' && !block.showcase?.article && <label>站内目标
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
    </details>
    {canArrange && <details className={s.group}>
      <summary data-field="style">排版</summary>
      {!(productList && props.catalogue?.data) && <label>布局<select data-field="variant" value={block.variant} disabled={block.variant === 'locations'}
        onChange={e => patch(e.target.value === 'locations' ? {variant:'locations',
          locations:[{key:'left',title:{}},{key:'right',title:{}}]} : { variant: e.target.value })}>
        {blockRegistry[type].variants.filter(v => v !== 'locations' || block.variant === v ||
          (!block.showcase && props.page.role === 'home' && !index && props.canEditShared && !block.targetPageId &&
            (!block.motion?.key || block.motion.key === 'off') && !placementsOf(block).some(hasPlacement)))
          .map(v => <option value={v} key={v}>{variants[v] ?? v}</option>)}
      </select></label>}
      <label>色面<select value={block.tone ?? 'inherit'} onChange={e => patch({ tone: e.target.value as EditableBlock['tone'] })}>
        <option value="inherit">跟随主题</option><option value="light">浅色</option><option value="dark">深色</option>
      </select></label>
      <label>密度<select value={block.density ?? 'inherit'} onChange={e => patch({ density: e.target.value as EditableBlock['density'] })}>
        <option value="inherit">跟随主题</option><option value="airy">宽松</option><option value="normal">标准</option><option value="compact">紧凑</option>
      </select></label>
    </details>}
    {withMedia && <ImageControls {...props} enabled={!!props.imagePickerEnabled} pageTitle={props.page.title || '/' + props.page.slug} />}
    <details className={s.group}>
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
    {canArrange && <div className={s.row}>
      <button type="button" data-field="replace" onClick={props.replace}>替换</button>
      <button type="button" className={s.icon} title="移除" aria-label="移除区块" onClick={() => setConfirmRemove(true)}><Trash2 size={18} /></button>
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
        const clear = block.source === 'products' ? {catalogView:null} : {}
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
            disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={18} /></button>
          <button type="button" className={s.icon} title="下移" aria-label={'下移条目 ' + (i + 1)}
            disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown size={18} /></button>
          <button type="button" disabled={items.length <= 1}
            onClick={() => patch({ items: items.filter((_, index) => i !== index) })}>移除这条链接</button>
        </div>}
      </fieldset>)}
      {canArrange && <button type="button" disabled={!firstPage || items.length >= 12} onClick={() => patch({
        items: [...items, { label: '', pageId: Number(firstPage.id) }],
      })}><Plus size={16} />添加条目</button>}
    </>}
  </>
}
