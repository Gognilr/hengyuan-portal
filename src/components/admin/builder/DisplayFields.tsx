'use client'
import { credentialCategories, type CredentialCategory } from '../../../lib/design/portable-sections'
import { DocumentFields, SpecificationFields } from './SectionBindings'
import type { CatalogueDisplay } from './catalogue-source'
import {ComparisonFields} from './ComparisonFields'
import React from 'react'
import { editorial, editorialVariant, editorialVariants, displays, hasItems, usesContacts, destinations, type Display, type Showcase, type DisplayChoices, type EditorialVariant } from '../../../lib/design/showcase'
import type { EditableBlock } from './contracts'
import s from './studio.module.css'

type Props={
  part?:'layout'|'content'|'all'
  block:EditableBlock
  layout:EditableBlock[]
  catalogue?:CatalogueDisplay | null
  choices?:DisplayChoices
  modules:readonly string[]
  patch:(patch:Partial<EditableBlock>,group?:string)=>void
}
type Option={key:string;label:string}
const standardLabels:Record<EditorialVariant,string> = {mediaLeft:'左图右文',mediaRight:'右图左文',
  horizontalAccordion:'横向交互手风琴',capacityBars:'产能标尺',memberDirectory:'成员单位筛选目录'}
function References({title,available,selected=[],apply,limit=8}:{title:string;available:Option[];selected?:string[];apply:(keys:string[])=>void;limit?:number}) {
  function move(i:number,d:number) {
    const copy=[...selected]
    copy.splice(i+d,0,...copy.splice(i,1))
    apply(copy)
  }
  return <fieldset><legend>{title}</legend>
    {selected.map((key,i)=><div key={key}>
      <span>{available.find(x=>x.key===key)?.label ?? '引用已不可用'}</span>
      <div className={s.row}>
        <button type="button" disabled={!i} onClick={()=>move(i,-1)}>上移</button>
        <button type="button" disabled={i+1===selected.length} onClick={()=>move(i,1)}>下移</button>
        <button type="button" onClick={()=>apply(selected.filter(k=>k!==key))}>移除</button>
      </div></div>)}
    <select aria-label={'添加'+title} disabled={selected.length>=limit} value=""
      onChange={e=>e.target.value && apply([...selected,e.target.value])}>
      <option value="">{available.length?'选择要引用的内容':'暂无可引用的内容'}</option>
      {available.filter(x=>!selected.includes(x.key)).map(x=><option key={x.key} value={x.key}>{x.label}</option>)}
    </select>
  </fieldset>
}
export function DisplayFields({block,layout,choices,catalogue,modules,patch,part='all'}:Props) {
  const view=block.showcase
  const parents=layout.filter(b=>b.blockKey!==block.blockKey && hasItems(b.showcase?.kind))
  function set(next:Partial<Showcase>,name?:string) {
    if (!view) return
    patch({showcase:{...view,...next}},name && 'showcase/'+name)
  }
  const bound = view?.kind==='specComparison' || view?.kind==='resourceSearch' || view?.kind==='honorsCredentials'
  return <>
    {part !== 'content' && <>
    <label>展示方式<select data-field="showcase" value={editorialVariant(view?.kind) && view?.sectionVariant || view?.kind || ''}
      onChange={e=>{
        const entry=Object.entries(editorialVariants).find(([,value])=>value===e.target.value)
        const kind=(entry?.[0] ?? e.target.value) as Display
        if (entry || kind && view?.kind===kind) {
          const keep=view?.kind===kind || (kind==='overview'||kind==='chapter') && (view?.kind==='overview'||view?.kind==='chapter')
          patch({showcase:{...(keep ? view : {}),kind,sectionVariant:entry?.[1],
            sourceMode:entry?.[1]==='memberDirectory' ? 'enterpriseUnits' : undefined}})
          return
        }
        patch({showcase:kind ? {kind,...(kind==='honorsCredentials' && {categories:Object.keys(credentialCategories) as CredentialCategory[]}),
          ...(kind==='resourceSearch' && {docCategories:['tds','msds']}),...(kind==='item' && {parent:parents[0]?.blockKey})} : null})
      }}>
      <option value="">普通图文</option>
      <optgroup label="标准版块">
        {Object.values(editorialVariants).map(key=><option key={key} value={key}
          disabled={(key==='mediaLeft'||key==='mediaRight') && (view?.kind==='overview'||view?.kind==='chapter') && (view.facts?.length ?? 0)>4}>
          {standardLabels[key]}</option>)}
      </optgroup>
      {(Object.keys(displays) as Display[]).map(k=><option key={k} value={k}
        disabled={k==='honorsCredentials'&&!modules.includes('certificates') || (k==='samples'||k==='specComparison'||k==='usageFinder')&&!modules.includes('products') || k==='resourceSearch'&&!modules.includes('downloads') || k==='item'&&!parents.length}>{displays[k]}</option>)}
    </select></label>
    {bound && <label>版块变体<select value={view.sectionVariant ?? (view.kind==='specComparison'?'dualUsageCards':view.kind==='honorsCredentials'?'fourColGrid':'quickSearchBar')}
      onChange={e=>set({sectionVariant:e.target.value as Showcase['sectionVariant']})}>
      {view.kind==='specComparison' ? <>
        <option value="dualUsageCards">双牌号对照卡</option>
        <option value="fullMatrixLink">完整参数入口</option>
      </> : view.kind==='honorsCredentials' ? <>
        <option value="fourColGrid">四列资质卡</option>
        <option value="certBadgeStrip">认证徽章条</option>
      </> : <>
        <option value="quickSearchBar">快捷检索条</option>
        <option value="categoryEntryCards">资料分类入口</option>
      </>}
    </select></label>}
    {view && hasItems(view.kind) && view.sectionVariant!=='memberDirectory' && <label>默认显示第几项<input type="number" min={1} max={24} value={view.initial ?? ''}
      onChange={e=>set({initial:Number(e.target.value)||undefined})}/></label>}
    {view?.kind==='cover' && <label>标题在第几个字后换行<input type="number" min={1} max={119}
      value={view.splitAt ?? ''} onChange={e=>set({splitAt:Number(e.target.value)||undefined})}/></label>}
    </>}
    {part !== 'layout' && view?.kind==='specComparison' &&
      <SpecificationFields value={view.specification} catalogue={catalogue} apply={specification=>set({specification})}/>}
    {part !== 'layout' && view?.kind==='resourceSearch' &&
      <DocumentFields value={view.docCategories ?? []} apply={docCategories=>set({docCategories})}/>}
    {part !== 'layout' && view?.kind==='honorsCredentials' && <fieldset>
      <legend>使用本站已公开资质</legend>
      {(Object.keys(credentialCategories) as CredentialCategory[]).map(category=>{
        const selected=view.categories ?? []
        return <label key={category}><input type="checkbox" checked={selected.includes(category)}
          disabled={selected.length===1 && selected.includes(category)}
          onChange={e=>set({categories:e.target.checked ? [...selected,category] : selected.filter(c=>c!==category)})}/>
          {credentialCategories[category]}</label>
      })}
      <small>按展示顺序读取最多 8 条。请在资质管理中核对公开状态和到期设置。</small>
    </fieldset>}
    {part !== 'layout' && view && !bound && view.kind!=='usageFinder' && <>
      {view.sectionVariant==='memberDirectory' && <label>目录数据来源
        <select value={view.sourceMode ?? 'enterpriseUnits'} onChange={e=>set({sourceMode:e.target.value as Showcase['sourceMode']})}>
          <option value="enterpriseUnits">本页已发布的成员单位</option>
          <option value="manual">本区段的子项</option>
        </select>
        {view.sourceMode!=='manual' && <small>从企业资料与文化读取分配给当前页面和语言的单位，共 {choices?.members?.length ?? 0} 家。附加子项作为相关阅读。</small>}
      </label>}
      {view.sectionVariant==='horizontalAccordion' && <small>三项起可横向切换。少于三项时以等宽卡片并排展示。</small>}
      {view.sectionVariant==='capacityBars' && <small>至少选择一项共享数据。同单位、同口径的非负数字按组展示，三项起同步绘制雷达图。</small>}
      {(view.sectionVariant==='mediaLeft'||view.sectionVariant==='mediaRight') && <small>无图时自动切换为单栏阅读。可引用最多四项数据。</small>}
      {editorial(view.kind)&&<label>原文与资料来源<select value={view.citation??''} onChange={e=>set({citation:e.target.value||undefined})}>
        <option value="">不显示原文入口</option>
        {view.citation&&!choices?.citations?.some(c=>c.key===view.citation)&&<option disabled value={view.citation}>原链接不可用</option>}
        {choices?.citations?.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}
      </select><small>仅能引用本站已核准且生效的友情链接。</small></label>}
      {view.kind==='matrix'&&<ComparisonFields value={view.matrix} change={matrix=>set({matrix})}/>}
      {view.kind==='item' && <label>所属区段<select value={view.parent ?? ''} onChange={e=>set({parent:e.target.value})}>
        {!parents.some(p=>p.blockKey===view.parent) && <option value="">请选择所属区段</option>}
        {parents.map(p=><option key={p.blockKey} value={p.blockKey}>{p.title}</option>)}
      </select></label>}
      {hasItems(view.kind) && <>
        {view.kind==='cover' && <small>本区块是轮播的第一帧，后续各帧分别设置标题、图片和目标。</small>}
        <small>新增图文区块，选择“所属区段的子项”并关联到这里。按页面中的先后顺序展示。</small>
      </>}
      {view.kind==='localChecklist' && <small>正文每行对应一项，留空时使用通用咨询清单。访客可勾选、复制或清空，内容不会提交。</small>}
      {view.kind==='samples' && <>
        <label>精选产品数量<select value={view.sampleLimit ?? 5} onChange={e=>set({sampleLimit:Number(e.target.value)})}>
          {Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1} 条</option>)}
        </select></label>
        <small>引用产品档案中按展示顺序排列的精选产品。请在产品与服务中修改图片和样品。</small>
      </>}
      {view.kind==='aside' && <small>把此区段放在新闻列表后面，即可左右并排展示。</small>}
      <label>眉标<input value={view.eyebrow ?? ''} maxLength={40} onChange={e=>set({eyebrow:e.target.value},'eyebrow')}/></label>
      <label>图片说明<input value={view.caption ?? ''} maxLength={100} onChange={e=>set({caption:e.target.value},'caption')}/></label>
      <label>按钮文字<input value={view.button ?? ''} maxLength={40} placeholder="默认使用目标标题"
        onChange={e=>set({button:e.target.value},'button')}/></label>
      <label>业务入口<select value={view.destination??''} onChange={e=>set({
        destination:(e.target.value||undefined) as Showcase['destination'],article:undefined})}>
        <option value="">使用站内页面或关联报道</option>
        {Object.entries(destinations).map(([id,label])=><option key={id} value={id}
          disabled={!modules.includes(id)}>{label}</option>)}
      </select></label>
      {(modules.includes('news') || view.article) && <label>关联已发布报道<select value={view.article ?? ''}
        onChange={e=>set({article:Number(e.target.value)||undefined,destination:undefined})}>
        <option value="">不关联，使用站内目标</option>
        {view.article && !choices?.articles.some(a=>a.id===view.article) && <option disabled value={view.article}>原报道不可用</option>}
        {choices?.articles.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}
      </select></label>}
      {usesContacts(view.kind) && <>
        <References title="联系部门" selected={view.contacts} available={(choices?.contacts??[]).map(c=>({key:c.key,label:c.department}))}
          apply={contacts=>set({contacts})}/>
        <small>未指定时展示本站当前语言已核准的普通联系部门。投诉和举报渠道独立管理。</small>
      </>}
      <References title="共享企业数据" selected={view.facts} limit={view.sectionVariant==='mediaLeft'||view.sectionVariant==='mediaRight'?4:8}
        available={(choices?.facts??[]).map(f=>({key:f.key,label:f.title+' · '+f.display}))} apply={facts=>set({facts})}/>
      <small>从企业资料与文化中引用已发布数据。撤下后同步收起，正文无需重复录入数字。</small>
    </>}
  </>
}
