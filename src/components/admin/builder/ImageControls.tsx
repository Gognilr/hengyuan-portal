import React, { useEffect, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import css from './page-studio.module.css'
import { language, type BuilderAccess, type EditableBlock, type Locale, type MediaChoice, type SiteContext } from './contracts'
import {
  addressKey, devices, editPlacement, imageSources, placementsOf, resolveImage, slotLabel, slotsOf,
  type ImageAddress, type ImageDevice, type ImagePlacement, type ImageScope, type ImageSlot,
} from '../../../lib/builder/image-slots'
import { Notice } from './ui'
import { ImageLibrary } from './ImageLibrary'
import { ruilaiAsset } from '../../../lib/design/ruilai-assets'
import { ruilaiTemplates } from '../../../lib/design/ruilai-layout'
import { carbonTemplates } from '../../../lib/design/carbon-layout'
import { carbonAsset } from '../../../lib/design/carbon-assets'
import { groupAsset, groupTemplates } from '../../../lib/design/group-layout'
import s from './studio.module.css'

const names = { common:'通用', desk:'电脑', tablet:'平板', phone:'手机' }
type Target = ImageAddress & { blockKey: string }
export type ImageControlsProps = {
  groupDesign?:boolean
  carbonDesign?:boolean
  ruilaiDesign?:boolean
  layout: EditableBlock[]
  images: MediaChoice[]
  canEditShared: boolean
  basis: string
  imageFocus?: { blockKey: string; field: string }
  replaceImages: (basis: string, targets: Target[], choice: MediaChoice, alt: string) => void
}

export function chosenImage(block: EditableBlock, address: ImageAddress, image: MediaChoice, alt: string): EditableBlock {
  const { slot, scope, device } = address
  const main = slot === 'media' && block.blockType === 'mediaFigure' && device === 'common'
  const row: Partial<ImagePlacement> = { media:image.id, mediaVersion:image.revision, unavailable:undefined, none:undefined }
  if (scope !== 'shared') row.alt = main ? undefined : alt
  return { ...block, imageSlots:editPlacement(block, { slot,scope,device },row),
    ...(main && scope !== 'shared' && {alt}) }
}

type Props = BuilderAccess & ImageControlsProps & {
  site: SiteContext
  pageTitle: string
  locale: Locale
  block: EditableBlock
  enabled: boolean
  patch: (patch: Partial<EditableBlock>, group?: string) => void
}

export function ImageControls(props: Props) {
  const { block, locale, site, request, session, images, imageFocus, patch, enabled, canEditShared } = props
  const [scope,setScope] = useState<ImageScope>(locale)
  const [device,setDevice] = useState<ImageDevice>('common')
  const [slot,setSlot] = useState<ImageSlot>(() => slotsOf(block)[0])
  const [picker,setPicker] = useState(false)
  const slots = slotsOf(block)
  const active = slots.includes(slot) ? slot : slots[0]
  useEffect(() => {
    if (!enabled) setPicker(false)
  },[enabled])
  useEffect(() => {
    if (!imageFocus || imageFocus.blockKey !== block.blockKey) return
    const [key,lang,screen] = imageFocus.field.split('/')
    const target = slotsOf(block).find(s => s === key)
    if (!target) return
    setSlot(target)
    setScope(lang === 'shared' ? 'shared' : locale)
    setDevice(devices.find(d => d === screen) ?? 'common')
  },[imageFocus,block.blockKey,block.variant,locale])
  const address = {slot:active,scope,device}
  const row = placementsOf(block).find(item => addressKey(item) === addressKey(address))
  const sharedOnly = scope === 'shared'
  const source = sharedOnly ? {...block,imageSlots:placementsOf(block).filter(item => item.scope === 'shared')} : block
  const current = resolveImage(source,active,locale,device)
  const first = props.layout.find(b => !b.hidden)
  const still = locale === 'zh' && props.layout.find(b => !b.hidden && /^gd(18|19|20)-still$/.test(b.blockKey))
  const section = (props.groupDesign || props.carbonDesign || props.ruilaiDesign) && !imageSources(source,active,locale,device).file
    ? (props.ruilaiDesign ? ruilaiTemplates : props.carbonDesign ? carbonTemplates : groupTemplates).find(t => t.lang === locale && t.sections[0]?.key === first?.blockKey &&
      (!still || t.sections.some(s => s.key === still.blockKey)))?.sections.find(s => s.key === block.blockKey)
    : undefined
  const artwork = active === 'media' ? section : section?.locations?.[active === 'locations.left.media' ? 0 : 1]
  const original = props.ruilaiDesign ? ruilaiAsset(artwork?.asset) : props.carbonDesign ? carbonAsset(artwork?.asset) : groupAsset(artwork?.asset)
  const choice = images.find(image => image.id === current.media)
  const writable = enabled && (!sharedOnly || canEditShared)
  const label = slotLabel(block,active,locale)
  const scopeName = sharedOnly ? '本站共用' : language(locale)
  const figure = block.blockType === 'mediaFigure'
  const mainAlt = figure && device === 'common' && !sharedOnly
  const positionLabel = [label,scopeName,names[device]].join(' · ')
  const targetKey = (blockKey: string, id: ImageSlot) => blockKey + ':' + id
  const other = props.layout.flatMap((b,index) => slotsOf(b).flatMap(id => {
    if (b.blockKey === block.blockKey && id === active) return []
    const view = resolveImage(sharedOnly ? {...b,imageSlots:placementsOf(b).filter(item => item.scope === 'shared')} : b,id,locale,device)
    if (!current.media || current.media !== view.media) return []
    return [{key:targetKey(b.blockKey,id), current:view.media, blockKey:b.blockKey, slot:id,
      label:[(index+1) + '. ' + (b.title || slotLabel(b,id,locale)),id !== 'media' && slotLabel(b,id,locale),
        scopeName,names[device],b.hidden && '已隐藏'].filter(Boolean).join(' · ')}]
  }))
  function update(value: Partial<ImagePlacement> | null, group?: string) {
    if (!writable) return
    patch({imageSlots:editPlacement(block,address,value)},group && addressKey(address) + '/' + group)
  }
  function accept(image: MediaChoice, alt: string, extra: string[] = []) {
    if (!writable || new Set(extra).size !== extra.length) return
    const targets: Target[] = [{...address, blockKey:block.blockKey}]
    for (const key of extra) {
      const target = other.find(item => item.key === key)
      if (!target) return
      targets.push({slot:target.slot,blockKey:target.blockKey,scope,device})
    }
    props.replaceImages(props.basis,targets,image,alt)
    setPicker(false)
  }
  const bad = placementsOf(block).filter(item => item.unavailable)
  return <div className={css.fields}>
    {bad.map(item => <button key={addressKey(item)} type="button" data-field={item.slot + '/' + item.scope + '/' + item.device}
      className={s.action} onClick={() => {setSlot(item.slot);setScope(item.scope);setDevice(item.device)}}>
      修复{slotLabel(block,item.slot,locale)} · {item.scope === 'shared' ? '本站共用' : language(locale)} · {names[item.device]}
    </button>)}
    {slots.length > 1 && <div className={s.row}>{slots.map(id =>
      <button data-field={id} type="button" key={id} aria-pressed={active === id}
        onClick={() => setSlot(id)}>{slotLabel(block,id,locale)}</button>)}</div>}
    <label>适用语言
      <select value={scope} onChange={e => setScope(e.target.value as ImageScope)}>
        <option value={locale}>仅{language(locale)}</option>
        <option value="shared">本站共用{canEditShared ? '' : '（只读）'}</option>
      </select>
    </label>
    <div className={s.row} role="group" aria-label="取景设备">
      {devices.map(item => <button type="button" key={item} aria-pressed={device === item}
        onClick={() => setDevice(item)}>{names[item]}</button>)}
    </div>
    {current.unavailable ? <Notice tone="warning">原图已不可用。请在失效位置重新选图或移除引用。</Notice> :
      choice ? <div className={s.imageSummary}>
        <img alt="" src={choice.src} referrerPolicy="no-referrer" style={{objectPosition:current.x*100 + '% ' + current.y*100 + '%'}} />
        <div><strong>{choice.label}</strong><small>#{choice.id} · {label}</small>
          <small>使用许可 · {choice.license}</small>
          {choice.expiresAt && <small>有效期至 <time dateTime={choice.expiresAt}>
            {new Date(choice.expiresAt).toLocaleString('zh-CN', {timeZone:'Asia/Shanghai',hour12:false})}（北京时间）
          </time></small>}
        </div>
      </div> : original ? <div className={s.imageSummary}>
        <img src={original} alt="" style={{objectPosition:current.x*100 + '% ' + current.y*100 + '%'}} />
        <div><strong>{label}</strong><small>{props.ruilaiDesign ? '瑞来' : props.carbonDesign ? '碳材' : '股份'} D 定稿 · R14 · {artwork?.asset}</small></div>
      </div> : <small>{current.media ? '图片 #' + current.media : '尚未配图，保留文字'}</small>}
    {current.scope && current.device && <small>图源 · {current.scope === 'shared' ? '本站共用' : language(locale)} · {names[current.device]}
      {current.scope !== scope || current.device !== device ? '（继承）' : '（已指定）'}</small>}
    {sharedOnly && <small>只影响跟随这一位置的语言与设备。独立图片保留原图。</small>}
    {writable ? <button type="button" data-field={active === 'media' ? 'media' : undefined} onClick={() => setPicker(true)}>
      <SymbolIcon name="image" />{current.media || current.unavailable || original ? '更换' : '选择本站图片'}
    </button> : <small>此处只读。请联系有权维护该位置的编辑。</small>}
    {!sharedOnly && <label>替代文字 · {language(locale)}
      <input data-field="alt" maxLength={160} disabled={!writable}
        value={mainAlt ? block.alt ?? '' : row?.alt ?? ''} placeholder={mainAlt ? '' : current.alt || choice?.alt || artwork?.alt}
        onChange={e => {
          if (mainAlt) patch({alt:e.target.value},'alt')
          else update({alt:e.target.value || undefined},'alt')
        }} />
    </label>}
    {(current.media || original) && <fieldset disabled={!writable}>
      <legend>{names[device]}焦点</legend>
      {(['x','y'] as const).map(axis => <label key={axis}>{axis === 'x' ? '横向' : '纵向'} · {Math.round(current[axis]*100)}%
        <input type="range" min={0} max={100} step={1} value={Math.round(current[axis]*100)}
          onChange={e => update({[axis]:Number(e.target.value)/100},axis)} /></label>)}
      {(row?.x != null || row?.y != null) && <button type="button" onClick={() => update({x:undefined,y:undefined})}>清除焦点，恢复继承</button>}
    </fieldset>}
    {row && writable && <button type="button" onClick={() => update(null)}>
      {sharedOnly && device === 'common' ? '移除本站共用图' : '清除本项，恢复继承'}
    </button>}
    {!sharedOnly && device === 'common' && !figure && writable && (current.media || current.unavailable || original) &&
      <button type="button" onClick={() => update({none:true,media:undefined,mediaVersion:undefined,unavailable:undefined})}>此处只显示文字</button>}
    {picker && writable && <ImageLibrary {...{request,session,site,locale}} basis={props.basis} positionLabel={positionLabel} shared={sharedOnly}
      pageTitle={props.pageTitle} position={device === 'common' ? 'default' : device} current={current.media}
      figure={mainAlt} existingAlt={current.alt} targets={other} close={() => setPicker(false)} apply={accept} />}
  </div>
}
