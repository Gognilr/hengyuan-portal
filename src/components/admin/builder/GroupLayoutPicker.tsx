import React, { useState } from 'react'
import { groupPageMatches, groupTemplates } from '../../../lib/design/group-layout'
import { ruilaiPageMatches, ruilaiTemplates } from '../../../lib/design/ruilai-layout'
import { carbonPageMatches, carbonTemplates } from '../../../lib/design/carbon-layout'
import { sectionTemplates } from '../../../lib/design/section-templates'
import { industryTemplate } from '../../../lib/design/industry-template'
import { pageTemplates } from '../../../lib/design/registry'
import { templateDraft } from './template-draft'
import type { GroupSection, GroupTemplate } from '../../../lib/design/group-template'
import type { EditableBlock, Locale, PageFields, PageSummary } from './contracts'
import s from './studio.module.css'

const homeLabels:Record<string,string> = {RD01:'完整首页',RD03:'英文首页',CD01:'油系针状焦',CD03:'生产基地',CD04:'研究院',CD34:'英文首页',GD01:'完整首页',GD18:'实景 · 临邑产业园',
  GD19:'实景 · 碳材料研发',GD20:'实景 · 海运现场',GD21:'英文首页'}

type Options = {
  brand?:import('../../../lib/design/brand-assets').BrandKey
  modules?:readonly string[]
  name?:string
  fields:PageFields
  page:PageSummary
  pages:PageSummary[]
  locale:Locale
  news:boolean
  procurement?:boolean
  carbon?:boolean
  ruilai?:boolean
  disabled:boolean
  apply:(fields:PageFields,key:string)=>boolean
}

// Resolve hints just once to readable records. After insertion the ordinary
// inspector owns target IDs, locations and the language/device overrides.
function pageRolePreservesForm(options:Options,template:GroupTemplate) {
  return options.page.role==='contact' && template.scene.startsWith('section-')
}
function draft(template:GroupTemplate,options:Options,targets:Map<string,number>) {
  const {fields,locale,news} = options
  const missing = new Set<string>()
  const old = new Map(fields.layout.map(b => [b.blockKey,b]))
  const lookup = (slug?:string) => {
    if (!slug) return
    if (template.slug === 'home' && (slug === 'news' || slug === 'careers' || slug.startsWith('contact/'))) return
    const alternate = slug==='research' ? 'institute' : slug==='institute' ? 'research' : undefined
    const other = options.ruilai && slug==='research' ? 'technology' : options.carbon ? alternate : undefined
    const id = targets.get(slug) ?? (other ? targets.get(other) : undefined)
    if (!id) missing.add(slug)
    return id
  }
  function block(section:GroupSection):EditableBlock[] {
    const previous = old.get(section.key)
    const common = {blockKey:section.key,version:1,hidden:false,title:section.title,...(previous?.id && {id:previous.id})}
    if (section.news) return news ? [{...common,blockType:'contentList',source:'news',
      variant:'gallery',limit:section.news}] : []
    if (section.links) {
      const items = section.links.flatMap(link => {
        const pageId = lookup(link.to)
        const prior = previous?.items?.find(item => item.pageId === pageId && item.label === link.title)
        return pageId ? [{...prior,label:link.title,pageId}] : []
      })
      return items.length ? [{...common,blockType:'contentList',variant:'rows',
        source:'manual',limit:12,items}] : []
    }
    const intro:EditableBlock = {...common,blockType:'intro',variant:section.locations ? 'locations' : 'split',
      body:section.body ?? '',imageSlots:previous?.imageSlots ?? []}
    if (section.showcase) intro.showcase=previous?.showcase?.kind===section.showcase.kind
      ? previous.showcase : section.showcase
    if (section.locations) {
      intro.locations = section.locations.map((city,i) => {
        const key = i === 0 ? 'left' : 'right'
        const targetPageId = previous?.locations?.find(row => row.key === key)?.targetPageId ?? lookup(city.to)
        return {key,title:{[locale]:city.title},targetPageId}
      })
    } else intro.targetPageId = previous?.targetPageId ?? lookup(section.to)
    return [intro]
  }
  function translate(row:EditableBlock):EditableBlock {
    const section = template.sections.find(item => item.key === row.blockKey)
    if (!section) return row
    const next = {...row,title:section.title}
    if (row.blockType === 'intro') next.body = section.body ?? ''
    if (row.locations && section.locations) next.locations = row.locations.map((city,i) =>
      ({...city,title:{[locale]:section.locations?.[i]?.title ?? city.title[locale]}}))
    if (row.items && section.links) next.items = row.items.map(item => {
      const link = section.links?.find(entry => targets.get(entry.to) === item.pageId)
      return link ? {...item,label:link.title} : item
    })
    return next
  }
  // Language changes never recreate shared arrays or overwrite the other
  // locale's placements, even when a translation has fewer sections.
  const layout = locale === 'en' ? fields.layout.map(translate) : template.sections.flatMap(block)
  if (locale==='zh' && (options.carbon && template.scene==='CD71' || options.ruilai && template.scene==='RD18')) {
    layout.push(...fields.layout.filter(row=>row.blockType==='embeddedForm'))
  }
  if (pageRolePreservesForm(options,template)) layout.push(...fields.layout.filter(row=>row.blockType==='embeddedForm'))
  const next:PageFields = {...fields,layout,title:template.title,leadMode:locale === 'en' ? fields.leadMode : 'auto',
    ...(options.page.role !== 'home' && {pageHero:{eyebrow:template.eyebrow ?? '',summary:template.description ?? ''}})}
  return {next,missing:[...missing]}
}

export function GroupLayoutPicker(options:Options) {
  const {fields,locale,page,pages,disabled,apply} = options
  const matches = options.ruilai ? ruilaiPageMatches : options.carbon ? carbonPageMatches : groupPageMatches
  const choices:GroupTemplate[] = (options.modules && !options.brand ? [] : options.ruilai ? ruilaiTemplates : options.carbon ? carbonTemplates : groupTemplates).filter(item => item.lang === locale &&
    matches(item,page.slug,page.role) && (!['CD32','RD11'].includes(item.scene) || options.procurement) &&
    (locale === 'zh' || item.sections[0]?.key === fields.layout[0]?.blockKey))
  if (page.role!=='home' && locale==='zh' && options.modules)
    choices.unshift(...sectionTemplates(fields.title,options.modules,page.role))
  if (page.role==='home' && locale==='zh' && options.modules && options.name)
    choices.unshift(industryTemplate(options.name,options.modules,options.brand))
  const [selected,select] = useState('')
  const [confirmed,confirm] = useState(false)
  const [overrides,assign] = useState<Record<string,string>>({})
  const choice = choices.find(t => t.scene === selected)
  const standards = locale === 'zh' && options.modules ? pageTemplates.filter(t => t.roles.includes(page.role)) : []
  const standard = standards.find(item => item.scene === selected)
  const proposal = standard && templateDraft(standard,page.role,fields,options.modules ?? [])
  if (!choices.length && !standards.length) return null
  const available = pages.filter(p => p.siteId === page.siteId && p.id !== page.id && p.permissions?.readable &&
    p.permissions.readLocales.includes(locale) && !p.withdrawn)
  const targets = new Map(available.map(p => [p.slug,Number(p.id)]))
  for (const [slug,id] of Object.entries(overrides)) {
    if (available.some(p => p.id === id)) targets.set(slug,Number(id))
    else targets.delete(slug)
  }
  const universal=choice?.scene==='industry'||choice?.scene.startsWith('section-')
  const result = choice && draft(universal ? {...choice,title:fields.title || choice.title} : choice,options,targets)
  const unmatched = new Set([...(result?.missing ?? []),...Object.keys(overrides)])
  const otherTargets = [...unmatched].filter(slug => !choice?.sections[0]?.locations?.some(city => city.to === slug))
  const cities = result?.next.layout[0]?.locations
  const needsCity = cities && (!cities[0]?.targetPageId || !cities[1]?.targetPageId ||
    cities[0].targetPageId === cities[1].targetPageId)
  return <details className={s.group}>
    <summary>{options.modules ? '选用页面模板' : (options.ruilai ? '瑞来' : options.carbon ? '碳材' : '股份')+' D · 选用定稿版式'}</summary>
    <label>页面样稿
      <select value={selected} disabled={disabled} onChange={event => {
        select(event.target.value);confirm(false);assign({})
      }}>
        <option value="">选择当前语言的样稿</option>
        {!!standards.length && <optgroup label="页面模板">
          {standards.map(item => <option key={item.scene} value={item.scene}>{item.scene} · {item.title}</option>)}
        </optgroup>}
        {choices.map(item => <option key={item.scene} value={item.scene}>{item.scene==='industry' ? '工业展示 · 全幅图文与业务栏目' : item.scene.startsWith('section-') ? item.title : item.scene+' · '+(homeLabels[item.scene] ?? item.title)}</option>)}
      </select>
    </label>
    {proposal && <>
      <small>{proposal.next.layout.length} 个区段，可逐项编辑、排序或隐藏。保留页面标题与地址。</small>
      {!!proposal.skipped.length && <small>当前模块或表单设置下不添加{proposal.skipped.join('、')}。</small>}
      {proposal.binding && <small>应用后请在内容栏选择本站已核准的技术表和对照列。</small>}
      {proposal.intake && <small>联系页将使用本站商务咨询入口。</small>}
      <label><input type="checkbox" checked={confirmed} disabled={disabled}
        onChange={event => confirm(event.target.checked)} />替换本页草稿区段，其他语言共用区段结构。</label>
      <button type="button" disabled={disabled || !confirmed} onClick={() => {
        if (apply(proposal.next,proposal.binding ?? proposal.next.layout[0].blockKey)) {select('');confirm(false)}
      }}>应用到草稿</button>
    </>}
    {choice && result && <>
      {universal ? <small>按已启用的模块组合，可逐项移动、增删或隐藏。请在各区段选择本站素材、已发布企业数据和链接。产品、新闻与部门沿用原管理入口。</small> :
        <small>R14 · {result.next.layout.length} 个区段。保留当前页面地址。素材可在对应区段的图片位置替换。</small>}
      {!universal && options.carbon && choice.slug==='home' && <small>分类、样品和指标取自本站已发布的产品与技术表。请在产品与服务中维护。</small>}
      {options.carbon && ['CD32','CD71','CD68'].includes(choice.scene) &&
        <small>请在渠道、表单与隐私中维护本站受理方式。咨询清单仅供本机整理。</small>}
      {options.ruilai && <small>在产品档案中分别维护交付形态、包装、资料和供应状态。已产出不代表可供。</small>}
      {!universal && choice.slug === 'home' && !options.carbon && !options.ruilai && <small>新闻、招聘和联络入口随本站已发布的栏目与服务渠道更新。</small>}
      {locale === 'zh' && choice.sections[0].locations?.map((city,index) => {
        const existing = fields.layout.find(b => b.blockKey === choice.sections[0].key)?.locations
          ?.find(row => row.key === (index === 0 ? 'left' : 'right'))?.targetPageId
        return <label key={city.to}>{index === 0 ? '临邑' : '波德申'} · {city.title}
          <select disabled={disabled || !!existing} value={existing ?? targets.get(city.to) ?? ''}
            onChange={event => {assign({...overrides,[city.to]:event.target.value});confirm(false)}}>
            <option value="">选择站内目标</option>
            {available.map(p => <option key={p.id} value={p.id}>{p.title} /{p.slug}</option>)}
          </select>
        </label>
      })}
      {needsCity && <small>请先配置两个不同的产业页面。已有入口请在双城区段单独修改。</small>}
      {!!otherTargets.length && <details>
        <summary>为未匹配的入口选择本站页面</summary>
        <small>未选择的页面不生成链接。新闻、招聘等专用入口沿用本站已公开的导航。</small>
        {otherTargets.map(slug => <label key={slug}>/{slug}
          <select disabled={disabled} value={overrides[slug] ?? ''}
            onChange={event => {assign({...overrides,[slug]:event.target.value});confirm(false)}}>
            <option value="">暂不绑定页面</option>
            {available.map(p => <option key={p.id} value={p.id}>{p.title} /{p.slug}</option>)}
          </select>
        </label>)}
      </details>}
      <label><input type="checkbox" checked={confirmed} disabled={disabled}
        onChange={event => confirm(event.target.checked)} />
        {locale === 'zh' ? '用定稿替换本页草稿标题、摘要与区段，其他语言共用区段结构。' :
          '填写当前版式的英文标题和正文，保留共享结构、图片与去向。'}</label>
      <button type="button" disabled={disabled || !confirmed || !!needsCity}
        onClick={() => {
          if (apply(result.next,choice.sections[0].key)) {select('');confirm(false);assign({})}
        }}>应用到草稿</button>
    </>}
  </details>
}
