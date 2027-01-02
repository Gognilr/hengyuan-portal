'use client'

import React, { useId, useRef, useState } from 'react'
import { planAppearance } from '../../../lib/builder/site-plan-contract'
import { contrast, resolveDesign, type DesignV1 } from '../../../lib/design/resolve'
import { SymbolIcon } from '../AdminBrand'
import { StatusBadge } from '../ui/StatusBadge'
import { themeKeys, themeNames, type Theme } from './contracts'
import type { Intent } from './starter'
import w from './wizard.module.css'

type Shell = NonNullable<Intent['shell']>
type Brand = NonNullable<Intent['brand']>
const options = {
  header: {top:'顶部导航', masthead:'报头式', rail:'侧栏导航', overlay:'叠加式'},
  footer: {simple:'简洁式', directory:'目录式'},
  density: {normal:'标准', compact:'紧凑', airy:'宽松'},
}
export function wizardDesign(fields: Intent) {
  const result = resolveDesign(planAppearance(fields))
  if (result.kind !== 'v1') throw new Error('未注册的建站主题')
  return result
}

function Samples({ theme }: {theme: Theme}) {
  const design = resolveDesign(planAppearance({theme}))
  if (design.kind !== 'v1') return null
  const {paper, ink} = design.surfaces[design.tone]
  return <span className={w.swatches} aria-hidden="true">
    <i style={{background:ink}} /><i style={{background:'color-mix(in srgb,' + ink + ' 48%,' + paper + ')'}} /><i style={{background:paper}} />
  </span>
}

export function WizardBrand({fields, design, patch, compare}: {
  fields: Intent; design: DesignV1; patch: (values: Partial<Intent>) => void; compare: () => void
}) {
  const prefix = useId()
  const previous = useRef<Brand | undefined>(undefined)
  const { brand } = fields
  const { action, accent, paper } = design.surfaces[design.tone]
  const ratio = contrast(action, paper).toFixed(1)
  const invalid = design.issues.some(issue => issue.code === 'invalid')
  const {header, footer, density} = design.shell
  function update(key: keyof Shell, value: string) {
    patch({shell: {header, footer, density, [key]:value}})
  }
  const color = (field: keyof Brand, label: string, preset: string) => {
    const value = brand?.[field] ?? preset
    const good = /^#[0-9a-f]{6}$/i.test(value)
    const change = (v: string) => {
      if (brand) patch({brand:{...brand,[field]:v}})
    }
    const id = prefix + field
    return <div className={w.color}>
      {brand ? <input type="color" aria-label={'选择' + label} value={good ? value : preset}
        onChange={e => change(e.target.value.toUpperCase())} /> : <i style={{background:preset}} />}
      <label htmlFor={brand ? id : undefined}>{label}</label>
      {brand && <input id={id} type="text" spellCheck={false} autoComplete="off" value={value} placeholder="#RRGGBB"
        aria-invalid={!good || (field === 'primary' && design.issues.some(i => i.code === 'low-contrast'))}
        aria-describedby={prefix + 'contrast'} onChange={e => change(e.target.value)} />}
    </div>
  }
  return <>
    <section className={w.group}>
      <div className={w.heading}><h2>主题令牌预设</h2>
        <button type="button" className={w.link} onClick={compare}><SymbolIcon name="compare" />比较外观</button>
      </div>
      <div className={w.themes} role="group" aria-label="主题令牌预设">
        {themeKeys.map(theme => <button key={theme} type="button" aria-pressed={fields.theme === theme}
          onClick={() => patch({theme})}>
          <SymbolIcon name={fields.theme === theme ? 'check_circle' : 'radio_button_unchecked'} filled={fields.theme === theme} />
          {themeNames[theme]}<Samples theme={theme} />
        </button>)}
      </div>
    </section>
    <section className={w.group}>
      <h2>品牌色与页头规范</h2>
      <div className={w.switches} role="group" aria-label="颜色策略">
        <button type="button" aria-pressed={!brand} onClick={() => { if (brand) { previous.current=brand; patch({brand:undefined}) } }}>跟随主题</button>
        <button type="button" aria-pressed={!!brand} onClick={e => {
          if (brand) return
          const signal = getComputedStyle(e.currentTarget).getPropertyValue('--qy-signal').trim()
          patch({brand:previous.current ?? {primary:action, accent:signal || accent}})
        }}>自定义品牌色</button>
      </div>
      <div className={w.colors}>
        {color('primary','品牌主色',action)}
        {color('accent','品牌辅色',accent)}
        <span role="status" id={prefix + 'contrast'}>
          <StatusBadge tone={design.issues.length ? 'error' : 'verified'}>
            <SymbolIcon name={design.issues.length ? 'error' : 'check_circle'} />
            {invalid ? '请使用 #RRGGBB' : design.issues.length ? '品牌主色对比度不足' : 'WCAG 通过 ' + ratio + ':1'}
          </StatusBadge>
        </span>
      </div>
      <div className={w.shells}>
        {([['header','页头形态'],['footer','页脚形态'],['density','排版密度']] as const).map(([key,label]) =>
          <select aria-label={label} key={key} value={design.shell[key]} onChange={e => update(key,e.target.value)}>
            {Object.entries(options[key]).map(([id,name]) => <option key={id} value={id}>{label} · {name}</option>)}
          </select>)}
      </div>
    </section>
  </>
}

function Lines({count = 3}: {count?: number}) {
  return <div className={w.lines}>{Array.from({length:count},(_,i)=><i key={i} />)}</div>
}

export function WizardPreview({design}: {design: DesignV1}) {
  const views = ['首页', '列表', '正文']
  const [tab, setTab] = useState(0)
  const {paper, action, ink, accent} = design.surfaces[design.tone]
  return <aside className={w.preview} aria-label="实时站点骨架预览">
    <h2>实时站点骨架预览</h2>
    <nav aria-label="预览页面">{views.map((name,i)=>
      <button type="button" key={name} aria-current={i === tab ? 'page' : undefined} onClick={() => setTab(i)}>{name}</button>)}</nav>
    <div className={w.stage} role="img" aria-label={views[tab] + ' · ' + themeNames[design.theme] + '布局示意'}>
      <div aria-hidden="true" className={w.sheet} data-layout={tab} data-header={design.shell.header}
        data-density={design.shell.density} data-footer={design.shell.footer}
        style={{'--paper':paper,'--ink':ink,'--action':action,'--accent':accent} as React.CSSProperties}>
        <div className={w.mast}><b /><i /><i /><i /><i /></div>
        <div className={w.lead}><Lines /><span /></div>
        {tab === 2 ? <div className={w.article}><Lines count={5}/><b /><Lines count={5}/></div> :
          <div className={w.cards}>{Array.from({length:tab ? 9 : 6},(_,i)=>
            <div key={i}><b /><Lines count={2} /><i /></div>)}</div>}
        {tab === 0 && <div className={w.feature}><Lines count={4} /><b /></div>}
        <div className={w.foot}><b />{design.shell.footer === 'directory' && <><Lines /><Lines /><Lines /></>}</div>
      </div>
    </div>
    <p>预览呈现主题令牌与版式骨架，不含业务数据</p>
  </aside>
}
