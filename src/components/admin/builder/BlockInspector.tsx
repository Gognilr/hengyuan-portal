'use client'

import React, { useState } from 'react'
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { blockRegistry, type BlockType } from '../../../lib/design/registry'
import { motionOptions, resolveMotion } from '../../../lib/motion/options'
import type { BuilderTransport, EditableBlock, Locale, Motion, PageSummary, Session, SiteContext } from './contracts'
import { requestKey } from './transport'
import { Dialog, Notice } from './ui'
import { ImageControls, type ImageControlsProps } from './ImageControls'
import { hasPlacement, placementsOf } from '../../../lib/builder/image-slots'
import s from './studio.module.css'

const editableTypes = ['intro', 'richText', 'contentList', 'mediaFigure', 'contactInfo'] as const
type Core = typeof editableTypes[number]
export function supported(block: EditableBlock) {
  return block.version === 1 && editableTypes.some(t => t === block.blockType)
}
export function blockName(block: EditableBlock) {
  return Object.hasOwn(blockRegistry, block.blockType) ? blockRegistry[block.blockType as BlockType].label : '历史区块'
}
export const blockTitle = (block: EditableBlock) => block.title || block.alt || blockName(block)
export function cloneBlock(block: EditableBlock): EditableBlock {
  const { id: _id, blockName: _name, ...rest }: EditableBlock & { blockName?: string | null } = block
  const copy = { ...rest, blockKey: 'b-' + requestKey() }
  if (block.items) copy.items = block.items.map(({ label, pageId }) => ({ label, pageId }))
  return copy
}
function initialBlock(type: Core): EditableBlock {
  const shared: EditableBlock = {
    blockType: type, blockKey: 'b-' + requestKey(), version: 1,
    variant: blockRegistry[type].variants[0], hidden: false,
    motion: { key: 'off', version: 1 },
  }
  switch (type) {
    case 'intro': return { ...shared, title: '' }
    case 'richText': return { ...shared, body: '' }
    case 'contentList': return { ...shared, title: '', source: 'pages', limit: 3 }
    case 'mediaFigure': return { ...shared, alt: '' }
    case 'contactInfo': return { ...shared, title: '', body: '' }
  }
}
const variants: Record<string, string> = {
  text: '纯文字', split: '分栏', locations: '双城首屏', reading: '阅读', wide: '横图', portrait: '竖图',
  rows: '列表', gallery: '图廊', inline: '行内', columns: '多列',
}
const hints: Record<Core, string> = {
  intro: '标题、说明和一个站内入口', richText: '正文段落，可选小标题',
  contentList: '本站页面、产品、新闻、招采或手工索引',
  mediaFigure: '本站已公开的编辑图片、替代文字和题注', contactInfo: '已核对的联系方式',
}
export function BlockPicker({ insert, allowImage, selected, close }: {
  insert: (block: EditableBlock, before: boolean) => void
  allowImage: boolean; selected: boolean; close: () => void
}) {
  const [before, setBefore] = useState(false)
  return <Dialog title="添加区块" close={close}>
    {selected && <fieldset><legend>插入位置</legend><div className={s.row}>
      <button type="button" aria-pressed={before} onClick={() => setBefore(true)}>选中区块前</button>
      <button type="button" aria-pressed={!before} onClick={() => setBefore(false)}>选中区块后</button>
    </div></fieldset>}
    <div className={s.choices}>
      {editableTypes.map(key => <button type="button" key={key} className={s.choice}
        disabled={key === 'mediaFigure' && !allowImage} onClick={() => insert(initialBlock(key), before)}>
        <span aria-hidden="true" className={s.glyph} data-kind={key}><i /><i /><i /></span>
        <strong>{blockRegistry[key].label}</strong><span>{hints[key]}</span>
        <small>{key === 'mediaFigure' && !allowImage ? '选图入口未启用，可选文字引言。' : blockRegistry[key].empty}</small>
      </button>)}
    </div>
    <small>已有专业区块保留原稿，这里不自动转换。</small>
  </Dialog>
}

type InspectorProps = ImageControlsProps & {
  session: Session
  site: SiteContext
  block: EditableBlock
  canArrange: boolean
  index: number
  count: number
  page: PageSummary
  pages: PageSummary[]
  request: BuilderTransport
  locale: Locale
  imagePickerEnabled?: boolean
  patch: (patch: Partial<EditableBlock>, group?: string) => void
  move: (offset: number) => void
  copy: () => void
  remove: () => void
  upload?: () => void
  renderMotion?: (value: NonNullable<ReturnType<typeof resolveMotion>['motion']>) => React.ReactNode
}

export function BlockInspector(props: InspectorProps) {
  const { block, canArrange, patch, move, index, count, copy, remove, site, locale } = props
  const [confirmRemove, setConfirmRemove] = useState(false)
  React.useEffect(() => { if (!canArrange) setConfirmRemove(false) }, [canArrange])
  if (!supported(block)) return <Notice tone="warning">历史区块已保留，当前无法在这里编辑。</Notice>
  const pages = props.pages.filter(page => page.siteId === site.id &&
    page.permissions?.readable && page.permissions.readLocales.includes(locale))
  const type = block.blockType as Core
  const withMedia = type === 'intro' || type === 'mediaFigure'
  const titleLimit = type === 'contentList' || type === 'contactInfo' ? 80 : 120
  const textLimit = type === 'richText' ? 6000 : type === 'mediaFigure' ? 240 : 600
  const motion: Motion = block.motion ?? { key: 'off', version: 1 }
  const config = resolveMotion(motion)
  return <>
    {canArrange && <div className={s.row}>
      <button type="button" className={s.icon} title="上移" aria-label="上移" disabled={!index} onClick={() => move(-1)}><ArrowUp size={18} /></button>
      <button type="button" className={s.icon} title="下移" aria-label="下移" disabled={index === count - 1} onClick={() => move(1)}><ArrowDown size={18} /></button>
      <button type="button" className={s.icon} title="复制" aria-label="复制区块" disabled={count >= 24} onClick={copy}><Copy size={18} /></button>
      <button type="button" className={s.icon} aria-label={block.hidden ? '显示区块' : '隐藏区块'} title={block.hidden ? '显示' : '隐藏'}
        onClick={() => patch({ hidden: !block.hidden })}>{block.hidden ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      <button type="button" className={s.icon} title="移除" aria-label="移除区块" onClick={() => setConfirmRemove(true)}><Trash2 size={18} /></button>
    </div>}
    {block.hidden && <Notice tone="warning">已隐藏，内容保留但不在前台显示。</Notice>}
    <details open className={s.group}>
      <summary>内容</summary>
      {type !== 'mediaFigure' && <label>标题<input data-field="title" value={block.title ?? ''} maxLength={titleLimit}
        onChange={e => patch({ title: e.target.value }, 'title')} /></label>}
      {type !== 'contentList' && <label>{type === 'mediaFigure' ? '题注' : '正文'}
        <textarea data-field="body" rows={type === 'richText' ? 8 : 4} value={block.body ?? ''} maxLength={textLimit}
          onChange={e => patch({ body: e.target.value }, 'body')} /></label>}
      {type === 'intro' && block.variant !== 'locations' && <label>站内目标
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
      <summary>排版</summary>
      <label>布局<select data-field="variant" value={block.variant} disabled={block.variant === 'locations'}
        onChange={e => patch(e.target.value === 'locations' ? {variant:'locations',
          locations:[{key:'left',title:{}},{key:'right',title:{}}]} : { variant: e.target.value })}>
        {blockRegistry[type].variants.filter(v => v !== 'locations' || block.variant === v ||
          (props.page.role === 'home' && !index && props.canEditShared && !block.targetPageId && !placementsOf(block).some(hasPlacement)))
          .map(v => <option value={v} key={v}>{variants[v] ?? v}</option>)}
      </select></label>
      <label>色面<select value={block.tone ?? 'inherit'} onChange={e => patch({ tone: e.target.value as EditableBlock['tone'] })}>
        <option value="inherit">跟随主题</option><option value="light">浅色</option><option value="dark">深色</option>
      </select></label>
      <label>密度<select value={block.density ?? 'inherit'} onChange={e => patch({ density: e.target.value as EditableBlock['density'] })}>
        <option value="inherit">跟随主题</option><option value="airy">宽松</option><option value="normal">标准</option><option value="compact">紧凑</option>
      </select></label>
    </details>}
    {withMedia && <ImageControls {...props} enabled={!!props.imagePickerEnabled} pageTitle={props.page.title || '/' + props.page.slug} />}
    {canArrange && <details className={s.group}>
      <summary>动效</summary>
      <label>效果<select data-field="motion" value={motion.key} onChange={e => {
        const key = e.target.value as Motion['key']
        patch({ motion: { key, version: 1, ...(key === 'off' ? {} : { mobile: 'reduce', intensity: 1 }),
          ...(key === 'ribbon' ? { periodMs: 12000 } : {}) } })
      }}>
        <option value="off">关闭 · 静帧</option>
        {Object.entries(motionOptions).map(([key, definition]) => <option key={key} value={key}>{definition.label}</option>)}
      </select></label>
      {motion.key !== 'off' && <>
        <Focal value={motion.intensity ?? 1} label="强度"
          change={intensity => patch({ motion: { ...motion, intensity } }, 'intensity')} />
        {motion.key === 'ribbon' && <label>周期 · {motion.periodMs ?? 12000} 毫秒
          <input type="range" min={500} max={30000} step={100} value={motion.periodMs ?? 12000}
            onChange={e => patch({ motion: { ...motion, periodMs: Number(e.target.value) } }, 'periodMs')} />
        </label>}
        <label>手机策略<select value={motion.mobile ?? 'reduce'}
          onChange={e => patch({ motion: { ...motion, mobile: e.target.value as Motion['mobile'] } })}>
          <option value="inherit">继承</option><option value="reduce">减弱</option><option value="off">关闭</option>
        </select></label>
        {config.issue && <Notice tone="danger">请检查动效参数，当前只显示静帧。</Notice>}
        {config.motion && props.renderMotion?.(config.motion)}
      </>}
    </details>}
    {canArrange && confirmRemove && <Dialog title="移除这个区块？" close={() => setConfirmRemove(false)}>
      <p>仅从此页草稿移除“{blockTitle(block)}”，可撤销。引用的素材不会从库中删除。</p>
      <div className={s.row}>
        <button type="button" onClick={() => setConfirmRemove(false)}>取消</button>
        <button type="button" className={s.danger} onClick={remove}>移除区块</button>
      </div>
    </Dialog>}
  </>
}

function Focal({ label, value, change }: { label: string; value: number; change: (n: number) => void }) {
  return <label>{label} · {Math.round(value * 100)}%
    <input type="range" value={value} min={0} max={1} step={0.01} onChange={e => change(Number(e.target.value))} />
  </label>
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

function ListFields({ block, patch, site, pages, canArrange }: InspectorProps) {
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
        if (source !== 'manual') return patch({ source, items: [] })
        if (!firstPage) return
        const label = firstPage.title.length <= 24 ? firstPage.title : ''
        patch({ source, items: items.length ? items : [{ label, pageId: Number(firstPage.id) }] })
      }}>
        <option value="pages">本站页面</option><option value="manual" disabled={!firstPage}>手工链接</option>
        <option value="products" disabled={!site.modules.includes('products')}>产品</option>
        <option value="news" disabled={!site.modules.includes('news')}>新闻</option>
        <option value="procurement" disabled={!site.modules.includes('procurement')}>采购与披露</option>
      </select></label>
      <small>产品、新闻、采购与披露需由站点管理员先启用对应模块。变更来源会清空本块手工条目，可撤销。</small>
      {!firstPage && <small>当前语言暂无可选目标页面，无法添加手工链接。</small>}
      <label>最多展示<select data-field="limit" value={block.limit ?? 3} onChange={e => patch({ limit: Number(e.target.value) })}>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1} 条</option>)}
      </select></label>
    </>}
    {block.source === 'manual' && <>
      {items.map((item, i) => <fieldset key={itemKey(item)} onKeyDown={e => {
        if (!canArrange || !e.altKey || e.nativeEvent.isComposing || e.target instanceof HTMLSelectElement ||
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
