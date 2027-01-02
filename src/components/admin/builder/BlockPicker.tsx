'use client'

import React, { useState } from 'react'
import { blockRegistry, editableType, editableTypes, listVariantIssue, planLayout, standardBlockRegistry, standardLayout, standardModule, type BlockType, type EditableType } from '../../../lib/design/registry'
import type { BuilderAccess, EditableBlock, MediaChoice } from './contracts'
import { blockTitle, variants } from './BlockInspector'
import { chosenImage } from './ImageControls'
import { DisplayFields } from './DisplayFields'
import { ImageLibrary } from './ImageLibrary'
import { BlockExample, type CanvasData } from './LiveCanvas'
import { same } from './merge'
import { requestKey } from './transport'
import { Dialog, Notice } from './ui'
import { StudioHeader } from './StudioHeader'
import s from './studio.module.css'
import c from './block-picker.module.css'

export type Position = 'before' | 'after' | 'replace'
const categories = { intro:'图文', richText:'图文', contentList:'列表', mediaFigure:'媒体', contactInfo:'业务' }
const hints = {
  intro:'主视觉、指标对照、资料检索、精选产品、相册、流程、图文专题、共享数据和部门联系', richText:'正文段落和小标题', contentList:'按本站页面或已启用的业务来源展示',
  mediaFigure:'需要本站图片和替代文字', contactInfo:'仅展示联系说明，不添加受理表单',
}

function initial(type: EditableType, key: string): EditableBlock {
  return {
    blockType:type, blockKey:key, version:1, variant:blockRegistry[type].variants[0], hidden:false,
    motion:{ key:'off', version:1 },
    ...(type === 'intro' && { imageSlots:[] }),
    ...(type === 'contentList' && { source:'pages', limit:3 }),
  }
}

export function place(layout: EditableBlock[], index: number, block: EditableBlock, position: Position) {
  const next = [...layout]
  const at = index < 0 ? next.length : index + Number(position === 'after')
  next.splice(at, Number(position === 'replace'), block)
  return next
}

export function BlockPicker({ data, access, basis, index, start, allowImage, allowLocations, apply, close }: {
  data: CanvasData; access: BuilderAccess; basis: string; index: number; start: Position; allowImage: boolean; allowLocations: boolean
  apply: (block: EditableBlock, position: Position, media?: MediaChoice) => void
  close: () => void
}) {
  const { site, fields, locale } = data
  const current = fields.layout[index]
  const [position,setPosition] = useState(start)
  const [type,setType] = useState<EditableType>(() => editableType(current?.blockType) ? current.blockType : 'intro')
  const [key] = useState(() => 'b-' + requestKey())
  const [category,setCategory] = useState('全部')
  const [query,setQuery] = useState('')
  const [width,setWidth] = useState(1440)
  const [selecting,setSelecting] = useState(false)
  const [media,setMedia] = useState<MediaChoice>()
  const [draft,setDraft] = useState<Partial<EditableBlock>>({})
  const replace = position === 'replace'
  const block = { ...(replace ? current : initial(type,key)), ...draft }
  const preview = media ? { ...data, images:[media,...data.images] } : data
  const at = index < 0 ? fields.layout.length : index + Number(position === 'after')
  const layout = place(fields.layout,index,block,position)
  const plan = planLayout({ layout, pageRole:data.role, leadMode:fields.leadMode, locale,
    catalogStarter:data.starterKey === 'catalog',
    enabledModules:Object.fromEntries(site.modules.map(name => [name,true])) })
  const problem = plan.issues.find(issue => issue.severity === 'error' && (
    issue.code === 'BAD_PLACEMENT' || issue.code === 'LEAD_CONFLICT' || issue.code === 'MODULE_OFF' ||
    issue.path.startsWith('/layout/' + at + '/')))
  const full = fields.layout.length >= 24
  const changed = !replace || !same(block,current)
  const choices = editableTypes.filter(item => (category === '全部' || categories[item] === category) &&
    (blockRegistry[item].label + hints[item]).includes(query.trim()))
  function choose(next: EditableType, placeAt: Position) {
    if (type === next && position === placeAt) return
    if (type !== next || (placeAt === 'replace') !== replace) {
      setMedia(undefined)
      setDraft({})
    }
    setType(next)
    setPosition(placeAt)
  }
  function applyStandard(token:string) {
    const [name,variant]=token.split('/')
    const recipe=standardLayout(name,variant)?.runtime
    if (replace || !recipe || !('blockType' in recipe)) return
    setCategory('全部')
    setQuery('')
    setMedia(undefined)
    setType(recipe.blockType)
    setDraft({
      ...structuredClone(recipe),
      ...(draft.title && recipe.blockType!=='mediaFigure' && {title:draft.title.slice(0,recipe.blockType==='contentList'?80:120)}),
      ...(recipe.variant==='locations' && {locations:[{key:'left',title:{}},{key:'right',title:{}}]}),
    })
  }
  function sample(item: EditableType) {
    if (item === type && (replace || draft.title || draft.body || media)) return block
    return fields.layout.find(row => row.blockType === item && !row.hidden)
  }
  return <Dialog title="组件库" size="preview" close={close} actions={
    <div className={s.pickerCrumbs}><span>工作台</span><b>{site.name}</b>页面编辑</div>
  }>
    <div className={s.pickerMast}><StudioHeader leave={false} /></div>
    <div className={c.library}>
      <div className={c.catalogue}>
        <div className={c.filters}>
          {['全部','图文','列表','媒体','业务'].map(label =>
            <button type="button" key={label} aria-pressed={category === label} onClick={() => setCategory(label)}>{label}</button>)}
          <input className={s.grow} type="search" value={query} aria-label="查找组件" placeholder="查找组件"
            onChange={event => setQuery(event.target.value)} />
        </div>
        {!replace && <label className={c.standard}>标准版块
          <select value="" onChange={e=>applyStandard(e.target.value)}>
            <option disabled value="">选择模板库中的版块与布局</option>
            {Object.values(standardBlockRegistry).map(entry=>{
              const variants=Object.entries(entry.variants).flatMap(([id,item])=>{
                const recipe=item.runtime
                if (!('blockType' in recipe)) return []
                const source=standardModule(recipe)
                const reason=source && !site.modules.includes(source) ? '需启用对应业务模块' :
                  recipe.blockType==='mediaFigure' && !allowImage ? '无选图权限' :
                  recipe.variant==='locations' && (!allowLocations || data.role!=='home' || at!==0 || fields.leadMode==='none') ? '需在首页首位启用首屏' : ''
                return <option key={id} value={entry.type+'/'+id} disabled={!!reason}>{item.label}{reason && ' · '+reason}</option>
              })
              return variants.length ? <optgroup label={entry.label} key={entry.type}>{variants}</optgroup> : null
            })}
          </select>
        </label>}
        <div className={c.cards}>
          {choices.map(item => {
            const example = sample(item)
            const mismatch = replace && current?.blockType !== item
            const disabled = mismatch || item === 'mediaFigure' && !allowImage && !replace
            const meta = blockRegistry[item]
            return <article key={item} className={c.card} data-selected={type === item}>
              <div className={c.sample} inert>
                {example && <BlockExample data={preview} block={example} width={width} />}
                <span>{meta.empty}</span>
              </div>
              <button type="button" disabled={disabled} aria-pressed={type === item} onClick={() => choose(item,position)}>
                {meta.label}
              </button>
              <small>{mismatch ? '仅能同类替换' : disabled ? '选图未启用，可用文字引言。' : hints[item]}</small>
            </article>
          })}
          {!choices.length && <p>没有匹配的组件，请调整分类或关键词。</p>}
        </div>
        <details className={s.group}>
          <summary>旧组件与使用条件</summary>
          <p>以下组件由原页面维护。含旧组件的布局只读，不在这里转换或启用模块。</p>
          {(Object.keys(blockRegistry) as BlockType[]).filter(item => !editableType(item)).map(item => {
            const meta = blockRegistry[item]
            const missing = meta.dependency && !site.modules.some(name => name === meta.dependency)
            return <p key={item}><strong>{meta.label}</strong> · v{meta.version} · {meta.empty}
              {item === 'embeddedForm' && ' · 仅限联系页'}
              {missing && ' · 模块未启用，可用正文说明'}</p>
          })}
        </details>
      </div>
      <aside className={s.stack}>
        <h3>放置位置</h3>
        <p>{fields.title} {current && ' / ' + (index + 1) + ' ' + blockTitle(current)}</p>
        {current && <div className={s.row}>
          <button type="button" disabled={full} aria-pressed={position === 'before'} onClick={() => choose(type,'before')}>之前插入</button>
          <button type="button" disabled={full} aria-pressed={position === 'after'} onClick={() => choose(type,'after')}>之后插入</button>
          <button type="button" aria-pressed={replace} onClick={() => {
            setCategory('全部')
            setQuery('')
            if (editableType(current.blockType)) choose(current.blockType,'replace')
          }}>替换</button>
        </div>}
        <strong>{blockRegistry[type].label} · v{block.version}</strong>
        {replace && <small>原位替换保留区块标识和未调整的内容。{block.hidden && '此区块仍为隐藏状态。'}</small>}
        {blockRegistry[type].variants.length > 1 && <label>布局
          <select value={block.variant} disabled={block.variant === 'locations'}
            onChange={event => setDraft({ ...draft, variant:event.target.value })}>
            {blockRegistry[type].variants.filter(value => !listVariantIssue(value,block.source))
              .filter(value => value !== 'locations' || block.variant === value)
              .map(value => <option key={value} value={value}>{variants[value]}</option>)}
          </select>
        </label>}
        {type !== 'mediaFigure' && <label>标题<input value={block.title ?? ''}
          maxLength={type === 'contactInfo' || type === 'contentList' ? 80 : 120}
          onChange={event => setDraft({ ...draft, title:event.target.value })} /></label>}
        {type !== 'contentList' && <label>{type === 'mediaFigure' ? '题注' : '正文'}
          <textarea rows={3} value={block.body ?? ''} maxLength={type === 'richText' ? 6000 : type === 'mediaFigure' ? 240 : 600}
            onChange={event => setDraft({ ...draft, body:event.target.value })} />
        </label>}
        {!replace && block.variant==='locations' && block.locations?.map((row,i)=>
          <label key={row.key}>{i?'右侧位置名称':'左侧位置名称'}
            <input maxLength={80} value={row.title[locale] ?? ''} onChange={e=>setDraft({...draft,locations:block.locations?.map(
              item=>item===row ? {...item,title:{[locale]:e.target.value}} : item)})}/>
          </label>)}
        {type==='intro' && block.variant!=='locations' && <DisplayFields block={block} layout={fields.layout}
          modules={site.modules} catalogue={data.catalogue} choices={data.displayChoices} patch={patch=>setDraft({...draft,...patch})}/>}
        {type === 'contentList' && !replace && <label>内容来源
          <select value={block.source} onChange={event => setDraft({ ...draft, source:event.target.value as EditableBlock['source'],
            ...(block.source==='products' && {catalogView:null}), ...(listVariantIssue(block.variant,event.target.value) && {variant:'rows'}) })}>
            <option value="pages">本站页面</option>
            <option value="products" disabled={!site.modules.includes('products')}>本站产品与服务档案</option>
            <option value="news" disabled={!site.modules.includes('news')}>新闻</option>
            <option value="procurement" disabled={!site.modules.includes('procurement')}>采购与披露</option>
          </select>
          <small>未启用的来源不可选，可改用本站页面或在插入后设置手工链接。</small>
        </label>}
        {type === 'mediaFigure' && allowImage && <button type="button" onClick={() => setSelecting(true)}>
          {replace || media ? '更换图片' : '选择本站图片'}
        </button>}
        <div className={s.row}>{[1440,768,390].map(value => <button type="button" key={value}
          aria-pressed={width === value} onClick={() => setWidth(value)}>{value} px</button>)}</div>
        <div className={c.preview} aria-label="放置预演">
          {layout[at - 1] && <small>{at}　{blockTitle(layout[at - 1])}</small>}
          <strong>{at + 1}　{blockTitle(block)}</strong>
          <div className={c.sample} inert>
            <BlockExample data={preview} block={block} width={width} /><span>{blockRegistry[type].empty}</span>
          </div>
          {layout[at + 1] && <small>{at + 2}　{blockTitle(layout[at + 1])}</small>}
        </div>
        {!choices.includes(type) ? <Notice>请在当前分类中选择组件，或清除筛选。</Notice> :
          problem && <Notice tone="warning">{problem.message}</Notice>}
        <div className={s.row}>
          <button type="button" onClick={close}>返回画布</button>
          <button type="button" className={s.primary} disabled={!choices.includes(type) || !changed || !!problem || !replace && full}
            onClick={() => apply(block,position,media)}>{replace ? '确认替换' : '插入' + blockRegistry[type].label}</button>
        </div>
      </aside>
    </div>
    {selecting && allowImage && <ImageLibrary {...access} site={site} locale={locale} figure
      pageTitle={fields.title || '/' + fields.slug} position={replace ? 'default' : 'insert'} basis={basis}
      close={() => setSelecting(false)} apply={(image,alt) => {
        if (image.owner.siteId !== site.id) return
        const chosen = chosenImage(block,{slot:'media',scope:locale,device:'common'},image,alt)
        setDraft({ ...draft, imageSlots:chosen.imageSlots, alt:chosen.alt })
        setMedia(image)
        setSelecting(false)
      }} />}
  </Dialog>
}
