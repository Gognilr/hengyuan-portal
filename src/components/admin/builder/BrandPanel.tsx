'use client'

import React, { useState } from 'react'
import { textIdentity, type BrandIdentity, type BrandOption } from '../../../lib/design/brand-contract'
import { contrast, type DesignV1 } from '../../../lib/design/resolve'
import type { Appearance, SiteSettingsProps } from './SiteSettings'
import { themeNames } from './contracts'
import { Notice } from './ui'
import s from './studio.module.css'
import b from './brand.module.css'

const slots = { header:'页眉标志', footer:'页脚标志' } as const
const areas = ['header','footer'] as const
const sizes = { desk:'桌面', tablet:'平板', phone:'手机' } as const

export function requiresMarkSelection({ brandIdentity: value, brandReview: review }: Appearance) {
  if (!review) return false
  if (!value) return review.hasLegacyLogo || review.unavailable
  return areas.some(slot => value[slot] !== 'text' && !review.options.some(item => item.ref === value[slot]))
}

function Mark({ option, text }: { option?: BrandOption; text: string }) {
  const [failed, setFailed] = useState(false)
  if (!option || failed) return <strong>{text}</strong>
  return <span className={b.mark} data-paper={option.background}>
    <img src={option.src} width={option.width} height={option.height} alt={option.combined ? text : ''}
      onError={() => setFailed(true)} />
    {!option.combined && <strong>{text}</strong>}
  </span>
}

type Props = Pick<SiteSettingsProps,'onProfile'|'onFiling'|'onImages'|'onChannels'> & {
  style: Appearance; design?: DesignV1; children: React.ReactNode; name: string; title?: string
  select: (value: BrandIdentity) => void; dirty: boolean; focusMark: boolean
}

export function BrandPanel({ style, design, children, name, title, select, dirty, focusMark,
  onProfile, onFiling, onImages, onChannels }: Props) {
  const { brandReview: review, brandIdentity } = style
  const invalid = requiresMarkSelection(style)
  const [marks, showMarks] = useState(focusMark || invalid)
  const [size, resize] = useState<keyof typeof sizes>('desk')
  const [tone, setTone] = useState<'light'|'dark'>()
  const current = brandIdentity ?? textIdentity
  const shortName = review?.shortName || name
  const item = (slot: keyof BrandIdentity) => review?.options.find(row => row.ref === current[slot])
  const surface = design?.surfaces[tone ?? design.tone]
  const base = design?.surfaces[design.tone]
  const waiting = dirty ? '请先保存草稿或取消试调，再进入其他设置。' : undefined
  return <div className={b.grid}>
    <section className={s.panel + ' ' + b.editor}>
      <div className={b.tabs}>
        <button type="button" aria-pressed={!marks} onClick={() => showMarks(false)}>色彩与字体</button>
        {review && <button type="button" aria-pressed={marks} onClick={() => showMarks(true)}>标志与名称</button>}
      </div>
      {invalid && <Notice tone="warning">旧标志缺少本站许可，或原件、版本和底色已变化。请重新指定标志或改用本站简称。</Notice>}
      {review && marks ? <div className={s.stack}>
        <h3>{shortName}</h3>
        <p>{name}</p>
        {areas.map(slot => {
          const mark = item(slot)
          const missing = !mark && current[slot] !== 'text'
          return <div key={slot} className={b.choice}>
            <label>{slots[slot]}<select value={current[slot]} aria-invalid={missing}
              onChange={event => select({ ...current, [slot]: event.target.value })}>
              {missing && <option disabled value={current[slot]}>原选择已失效</option>}
              <option value="text">使用本站简称</option>
              {review.options.map(row => <option key={row.ref} value={row.ref}>
                {row.label} · {row.version} · {row.background === 'light' ? '白底' : '深底'}
              </option>)}
            </select></label>
            {mark && <><Mark key={mark.ref} option={mark} text={shortName} />
              <small>来源　{mark.source} · {mark.version}</small>
              <small>许可　{mark.license}{mark.expiresAt && ' · 有效至 ' + mark.expiresAt}</small></>}
          </div>
        })}
        {invalid && <button type="button" onClick={() => select(textIdentity)}>两处均改用本站简称</button>}
        <small>保留原件颜色和比例。更换原件可在素材库指定本站标志及适用底色，再到这里选择新版本。</small>
        <div className={s.row}>
          {onProfile && <button type="button" disabled={dirty} onClick={onProfile}>网站基本信息</button>}
          {onImages && <button type="button" disabled={dirty} onClick={onImages}>管理标志原件</button>}
        </div>
      </div> : <div className={b.options}>
        {base && design && <section className={b.paint}>
          <div className={b.paintTitle}><h3>网站配色</h3><small>{themeNames[design.theme]}</small></div>
          <div className={b.palette}>
            {([['品牌主色',base.action],['辅助色',base.accent],['页面背景',base.paper]] as const).map(([label,color]) =>
              <div key={label}>{label}<span><i style={{ background:color }} />{color}</span></div>)}
          </div>
          <div className={b.ratio} role="group" aria-label="文字对比度">
            <span><strong aria-hidden="true" style={{ background:base.paper, color:base.ink }}>Aa</strong>正文与背景</span>
            <span><strong aria-hidden="true" style={{ background:base.action, color:base.onAction }}>Aa</strong>主色与文字</span>
            <div>
              <span aria-label="正文与背景对比度">{contrast(base.ink,base.paper).toFixed(2)} ∶ 1</span>
              <span aria-label="主色与文字对比度">{contrast(base.action,base.onAction).toFixed(2)} ∶ 1</span>
            </div>
          </div>
        </section>}
        {children}
      </div>}
      {onFiling && <button type="button" disabled={dirty} onClick={onFiling}>备案与版权</button>}
      {onChannels && <div className={s.row}>
        <button type="button" disabled={dirty} onClick={() => onChannels('links')}>管理友情链接</button>
        <button type="button" disabled={dirty} onClick={() => onChannels('accounts')}>社交账号与二维码</button>
      </div>}
      {waiting && <small>{waiting}</small>}
    </section>
    <section className={s.panel + ' ' + b.preview}>
      <div className={s.row}><h2 className={s.grow}>效果预览</h2><small>仅试调</small></div>
      <div className={s.row}>
        {(Object.keys(sizes) as (keyof typeof sizes)[]).map(value =>
          <button type="button" key={value} aria-pressed={size === value} onClick={() => resize(value)}>{sizes[value]}</button>)}
        {(['light','dark'] as const).map(value =>
          <button type="button" key={value} aria-pressed={(tone ?? design?.tone) === value} onClick={() =>
            setTone(tone === value ? undefined : value)}>{value === 'light' ? '浅底' : '深底'}</button>)}
      </div>
      {surface && <div className={b.stage}>
        <div className={b.page} data-size={size} data-font={design?.shell.fontPreset} data-density={style.shell.density}
          style={{ background:surface.paper, color:surface.ink }}>
          <div className={b.head}>
            <Mark key={current.header} option={item('header')} text={shortName} />
            {!!review?.labels.length && <span>{review.labels.join('　')}</span>}
          </div>
          <div className={b.body}>
            <strong>{title || name}</strong>
            {name !== title && title && <span>{name}</span>}
          </div>
          <div className={b.foot} style={{ background:surface.action, color:surface.onAction }}>
            <Mark key={current.footer} option={item('footer')} text={shortName} />
            {style.shell.footer === 'directory' && !!review?.labels.length && <span>{review.labels.join('　')}</span>}
            {review?.copyright && <span>{review.copyright}</span>}
          </div>
        </div>
      </div>}
      <small>这里试看本站标志、色彩与文字。原件始终使用获准底色。保存外观草稿后可在页面预览中核对实际布局，公开网站保持不变。</small>
    </section>
  </div>
}
