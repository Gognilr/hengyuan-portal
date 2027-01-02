'use client'

import React, { useRef, useState } from 'react'
import type { BlockType } from '../../../lib/design/block-contracts'
import { blockCategories, pageTemplates, standardBlockRegistry, standardLayout } from '../../../lib/design/registry'
import { currentThemeVersion, designThemes, resolveDesign, themePresets } from '../../../lib/design/resolve'
import { DataTable } from '../ui/DataTable'
import { MasterDetail } from '../ui/MasterDetail'
import { FilterBar } from '../ui/FilterBar'
import { SymbolIcon } from '../AdminBrand'
import o from './overview.module.css'
import c from './edition-library.module.css'

const blocks = Object.values(standardBlockRegistry)
type Entry = typeof blocks[number]
const variants = (entry:Entry) => Object.values(entry.variants).map(item => item.label)
const sources = (entry:Entry) => entry.sources.length ? entry.sources.join(' + ') : '页面自持'
const properties:Record<BlockType,string> = {
  hero:'标题、说明、图位、各帧目标', editorialSplit:'标题、正文、图片与说明',
  productCatalog:'内容来源、筛选、排序、数量', specComparison:'产品、核准指标表、对照列',
  statsMetrics:'共享指标与展示顺序', processTimeline:'节点、说明与图位',
  industryShowcase:'专题子项、图位、站内目标', mediaGallery:'图位、焦点、替代文字与题注',
  honorsCredentials:'已公开资质的类别与版式', newsFeed:'内容来源、版式与展示数量',
  resourceSearch:'资料分类与入口样式', contactHub:'联系部门与站内目标',
  intakeForm:'联系页配置询盘，自定义表单由原页面维护，清单仅供本地使用。',
  ctaBanner:'标题、正文、图片、站内目标', siteHeader:'站点共享设置', siteFooter:'站点共享设置',
}

// A structural preview uses no tenant media, made-up records or measurements.
function Diagram({type}:{type:BlockType}) {
  const columns = type === 'specComparison' || type === 'editorialSplit' || type === 'contactHub' ? 2 :
    type === 'productCatalog' || type === 'honorsCredentials' ? 4 :
    type === 'newsFeed' || type === 'mediaGallery' || type === 'industryShowcase' || type === 'statsMetrics' ? 3 : 1
  return <div className={c.diagram} aria-hidden="true">
    <div data-shape={type}>
      <div>{Array.from({length:columns},(_,i) => <i key={i}/>)}</div>
      {Array.from({length:4},(_,i) => <span key={i}>
        {Array.from({length:type === 'specComparison' ? 4 : columns},(_,j) => <i key={j} />)}
      </span>)}
    </div>
  </div>
}

function Details({entry,versions}:{entry?:Entry;versions:()=>void}) {
  const shell = entry?.type === 'siteHeader' || entry?.type === 'siteFooter'
  return <aside className={c.details} aria-label="版块契约详情（只读）" aria-live="polite">
    <h2>版块契约详情（只读）</h2>
    {entry ? <>
      <p>{entry.label} · <code>{entry.type}</code></p>
      <Diagram type={entry.type} />
      <div className={c.readOnly}><SymbolIcon name="lock" />仅限只读查阅 · {shell ? '站点外观设置' : '可用变体取决于站点配置'}</div>
      <dl>
        <dt>支持变体</dt><dd>{variants(entry).join('、')}</dd>
        <dt>区段属性</dt><dd>{properties[entry.type]}</dd>
        <dt>数据绑定</dt><dd><code>{sources(entry)}</code></dd>
        <dt>来源拆解</dt><dd>{entry.origin}</dd>
      </dl>
    </> : <p>没有匹配的版块</p>}
    <button type="button" className={o.button} onClick={versions}>查看版本发行记录</button>
  </aside>
}

export function BlockLibrary({versions}:{versions:()=>void}) {
  const [selected,select] = useState<BlockType>('specComparison')
  const [category,filter] = useState('全部版块')
  const [query,search] = useState('')
  const viewport = useRef<HTMLDivElement>(null)
  const needle = query.trim().toLowerCase()
  const entries = blocks.filter(entry => (category === '全部版块' || entry.category === category) &&
    [entry.label,entry.type,sources(entry),entry.origin,...variants(entry)].some(text => text.toLowerCase().includes(needle)))
  const entry = entries.find(item => item.type === selected) ?? entries[0]
  function resetScroll() {
    if (viewport.current) viewport.current.scrollTop = 0
  }
  return <div className={c.blocks}>
    <MasterDetail>
      <nav className={c.categories} aria-label="版块分类">
        <h2>版块分类</h2>
        {['全部版块',...blockCategories].map(name => {
          const count = name === '全部版块' ? blocks.length : blocks.filter(item => item.category === name).length
          return <button type="button" key={name} aria-pressed={category === name}
            onClick={() => {filter(name);resetScroll()}}>{name} ({count})</button>
        })}
      </nav>
      <section aria-label="版块库" className={c.panel}>
        <FilterBar label="查找版块">
          <label className={o.search}><SymbolIcon name="search" />
            <input type="search" aria-label="搜索版块名称、键名或来源" placeholder="搜索版块名称、键名或来源"
              value={query} onChange={event => {search(event.target.value);resetScroll()}} />
          </label>
        </FilterBar>
        <div className={c.viewport} ref={viewport}>
          <DataTable label="版块库" columns={['版块名称与键名','可用布局变体','数据来源边界','操作']}
            empty={!entries.length ? '没有匹配的版块，请调整分类或搜索词。' : null}>
            {entries.map(item => <tr key={item.type} data-block-type={item.type} aria-selected={entry === item}
              onClick={() => select(item.type)}>
              <td><strong>{item.label}</strong><code>{item.type}</code></td>
              <td>{variants(item).join(' / ')}</td>
              <td><code>{sources(item)}</code></td>
              <td><button type="button" aria-label={'预览变体 · '+item.label}
                aria-pressed={entry === item}>预览变体</button></td>
            </tr>)}
          </DataTable>
        </div>
      </section>
      <Details entry={entry} versions={versions} />
    </MasterDetail>
  </div>
}

const headers = {top:'顶部',overlay:'叠加',masthead:'刊头',rail:'侧边'}
const densities = {normal:'普通',compact:'紧凑',airy:'宽松'}
export function ThemeLibrary() {
  return <section className={c.catalog}>
    <DataTable label="主题令牌预设" columns={['主题名称与键名','纸面 / 文字 / 强调色','默认页眉','标题字体','排版密度']}>
      {designThemes.map(theme => {
        const design = resolveDesign({designVersion:'v1',themeVersion:currentThemeVersion,theme})
        if (design.kind !== 'v1') return null
        const {paper,ink,accent} = design.surfaces[design.tone]
        return <tr key={theme}>
          <td><strong>{themePresets[theme].label}</strong><code>{theme}</code></td>
          <td><div className={c.swatches}>{[paper,ink,accent].map((color,i) => <code key={i}>
            <i style={{background:color}} />{color}
          </code>)}</div></td>
          <td>{headers[design.shell.header]}</td>
          <td>{design.shell.fontPreset === 'editorial' ? '宋体' : '黑体'}</td>
          <td>{densities[design.shell.density]}</td>
        </tr>
      })}
    </DataTable>
    <p>新建网站时可选用以上预设。已有网站可在站点外观中试用并保存主题草稿。</p>
  </section>
}

const roles = {home:'首页',standard:'普通页',contact:'联系页',feature:'专题页'}
export function TemplateLibrary() {
  return <section className={c.catalog}>
    <DataTable label="页面模板" columns={['模板编号','模板名称','适用页面','初始版块组合']}>
      {pageTemplates.map(template => <tr key={template.scene}>
        <td><code>{template.scene}</code></td>
        <td><strong>{template.title}</strong></td>
        <td>{template.roles.map(role => roles[role]).join(' / ')}</td>
        <td>{template.sections.map(part => standardLayout(part.type,part.variant)?.label).join(' → ')}</td>
      </tr>)}
    </DataTable>
    <p>请在对应页面的版块编辑器中选用模板。初始组合按本站已启用的模块生成，引用的数据需在本站选择。</p>
  </section>
}
