import React from 'react'
import { ImagePlus, Plus } from 'lucide-react'
import {
  enterpriseLabels, enterpriseLimits as limits, factMetric, metricDisplay, metricLimits,
  unitCategories, type BusinessLine, type EnterpriseChoice, type EnterpriseDraft,
  type EnterpriseOptions, type FactMetric, type UnitDraft,
} from '../../../lib/builder/enterprise-contract'
import { requestKey } from './transport'
import e from './enterprise.module.css'
import s from './studio.module.css'

export function initialEnterprise(type:EnterpriseDraft['type'] | 'metric',options:EnterpriseOptions,original?:FactMetric):EnterpriseDraft {
  const pages = options.pages.filter(page => type !== 'culture' || !page.home)
  const common = {title:'',body:'',source:'',edition:'',confirmed:false,order:0,image:null,
    pageId:pages.length === 1 ? pages[0].id : 0}
  if (type === 'metric' || original) return {...common,type:'fact',pageId:null,metric:{
    key:original?.key ?? 'data-' + requestKey(),prefix:'',value:original?.value ?? '',suffix:'',unit:'',scope:'',
  }}
  if (type === 'unit') return {...common,type,unitType:'',category:'other',group:'',location:'',
    detailPageId:null,targetSiteId:null,businesses:[]}
  if (type === 'culture') return {...common,type,principles:[''],homePageId:options.pages.find(p => p.home)?.id ?? null}
  if (type === 'milestone') return {...common,type,period:''}
  return {...common,type}
}

function MetricFields({metric,fixed,edit}:{metric:FactMetric; fixed:boolean; edit:(value:FactMetric) => void}) {
  const input = (key:keyof FactMetric,label:string,placeholder?:string) => <label>{label}
    <input value={metric[key]} maxLength={metricLimits[key]} placeholder={placeholder}
      inputMode={key === 'value' ? 'decimal' : undefined} readOnly={key === 'key' && fixed}
      onChange={event => edit({...metric,[key]:event.target.value})}/>
  </label>
  return <section className={e.line}>
    <div className={s.split}>
      <h3>共享数据</h3>
      <output aria-label="数值预览">{metric.value && metricDisplay(metric)}</output>
    </div>
    <div className={e.fields}>
      {input('value','数值','保留原文精度')}
      {input('unit','计量单位','按原文填写')}
      {input('prefix','数值前的文字（选填）','如“约”')}
      {input('suffix','数值后的文字（选填）','如“余”“多”')}
    </div>
    {input('scope','公开统计口径（选填）','如统计时间或适用范围')}
    <small>发布后，在本站同语言的页面中按标题选择。再次发布时，所有引用位置同步更新。</small>
    <details>
      <summary>引用标识</summary>
      {input('key','站内唯一标识')}
      <small>{fixed ? '标识已经固定。' : '已自动生成。如需指定标识，请在首次保存前修改。'}</small>
    </details>
  </section>
}

function Choice({label,empty,choices,value,change}:{
  label:string; empty:string; choices:EnterpriseChoice[]; value:number | null; change:(value:number | null) => void
}) {
  return <label>{label}
    <select value={value || ''} onChange={event => change(Number(event.target.value) || null)}>
      <option value="">{empty}</option>
      {!!value && !choices.some(item => item.id === value) && <option value={value} disabled>#{value} · 暂不可用</option>}
      {choices.map(item => <option key={item.id} value={item.id}>{item.title} · #{item.id}</option>)}
    </select>
  </label>
}

function UnitFields({draft,options,change}:{
  draft:UnitDraft; options:EnterpriseOptions; change:(patch:Partial<UnitDraft>) => void
}) {
  const {businesses} = draft
  const pages = options.pages.filter(page => page.id !== draft.pageId)
  function add(kind:BusinessLine['kind']) {
    change({businesses:[...businesses,{kind,name:'',productId:null,detailPageId:null,contact:'',contactPageId:null}]})
  }
  function edit(index:number,patch:Partial<BusinessLine>) {
    change({businesses:businesses.map((item,i) => i === index ? {...item,...patch} : item)})
  }
  return <>
    <div className={e.fields}>
      <label>主体类型<input value={draft.unitType} maxLength={80} placeholder="按原资料填写"
        onChange={event => change({unitType:event.target.value})}/></label>
      <label>地点<input value={draft.location} maxLength={limits.title}
        onChange={event => change({location:event.target.value})}/></label>
      <label>业务分类<select value={draft.category}
        onChange={event => change({category:event.target.value as UnitDraft['category']})}>
        {Object.entries(unitCategories).map(([key,title]) => <option value={key} key={key}>{title}</option>)}
      </select></label>
      <label>展示分组<input value={draft.group} maxLength={limits.title} placeholder="留空按业务分类展示"
        onChange={event => change({group:event.target.value})}/></label>
      <Choice label="单位站内详情" empty="仅展示单位卡" choices={pages} value={draft.detailPageId}
        change={detailPageId => change({detailPageId})}/>
      <Choice label="获准外站" empty="无独立网站或不跳转" choices={options.sites} value={draft.targetSiteId}
        change={targetSiteId => change({targetSiteId})}/>
    </div>
    <small>单位详情展示该单位的全部联系方向，业务介绍和服务详情仅展示对应方向。
      外站暂停后保留本站说明和联系方向，互链不共享资料或管理权限。</small>
    {businesses.map((line,index) => <section key={index} className={e.line}>
      <div className={s.split}>
        <h3>{index + 1} · {line.kind === 'product' ? '产品' : '服务'}</h3>
        <button type="button" className={s.danger} onClick={() => change({businesses:businesses.filter((_,i) => i !== index)})}>
          移除这项业务
        </button>
      </div>
      <div className={e.fields}>
        <label>{line.kind === 'product' ? '产品名称' : '服务名称'}<input value={line.name} maxLength={limits.title}
          onChange={event => edit(index,{name:event.target.value})}/></label>
        {line.kind === 'product' && <Choice label="本站产品" empty="不关联产品详情" choices={options.products}
          value={line.productId} change={productId => edit(index,{productId})}/>}
        <Choice label={line.kind === 'product' ? '业务介绍' : '服务详情'} empty="仅展示文字" choices={pages}
          value={line.detailPageId} change={detailPageId => edit(index,{detailPageId})}/>
        <label>联系方向<input value={line.contact} maxLength={limits.title} placeholder="需要咨询或提供什么"
          onChange={event => edit(index,{contact:event.target.value})}/></label>
        <Choice label="咨询去向" empty="只显示联系方向" choices={pages} value={line.contactPageId}
          change={contactPageId => edit(index,{contactPageId})}/>
      </div>
    </section>)}
    <div className={s.row}>
      <button type="button" disabled={businesses.length >= limits.lines} onClick={() => add('product')}>
        <Plus size={16}/>添加产品</button>
      <button type="button" disabled={businesses.length >= limits.lines} onClick={() => add('service')}>
        <Plus size={16}/>添加服务</button>
    </div>
  </>
}

export function EnterpriseFields({draft,options,fixed,update,chooseImage}:{
  draft:EnterpriseDraft; options:EnterpriseOptions; fixed:boolean; update:(value:EnterpriseDraft) => void
  chooseImage:() => void
}) {
  const unit = draft.type === 'unit'
  const metric = factMetric(draft)
  const image = options.images.find(item => item.id === draft.image?.id && item.revision === draft.image?.revision)
  const pages = options.pages.filter(page => draft.type !== 'culture' || !page.home)
  const homes = options.pages.filter(page => page.home)
  function change(patch:Partial<EnterpriseDraft>) {
    update({...draft,...patch,confirmed:patch.confirmed ?? false} as EnterpriseDraft)
  }
  return <>
    <div className={e.fields}>
      {!unit && <label>资料类型<select disabled={fixed} value={metric ? 'metric' : draft.type} onChange={event => {
        const next = initialEnterprise(event.target.value as EnterpriseDraft['type'] | 'metric',options)
        const {title,body,order,source,edition,image} = draft
        if (next.type === 'fact' && next.metric) update({...next,title,order,source,edition})
        else update({...next,title,body,order,source,edition,image,pageId:draft.pageId ?? next.pageId ?? 0})
      }}>
        {Object.entries(enterpriseLabels).filter(([key]) => key !== 'unit').map(([key,label]) =>
          <option key={key} value={key}>{key === 'fact' ? label + ' · 图文' : label}</option>)}
        <option value="metric" disabled={!!draft.body || !!draft.image}>企业事实 · 共享数据</option>
      </select></label>}
      <label>{unit ? '单位展示名' : '标题'}<input value={draft.title} maxLength={limits.title}
        onChange={event => change({title:event.target.value})}/></label>
      {!metric && <Choice label={draft.type === 'culture' ? '文化页' : '展示页面'} choices={pages} empty="选择已公开的本站页面"
        value={draft.pageId} change={pageId => change({pageId:pageId ?? 0})}/>}
      <label>显示顺序<input type="number" min="0" max={limits.order} step="1" value={draft.order}
        onChange={event => change({order:Number(event.target.value)})}/></label>
      {draft.type === 'milestone' && <label>事件时间<input value={draft.period} maxLength={60}
        placeholder="按资料保留年份或原有精度" onChange={event => change({period:event.target.value})}/></label>}
    </div>
    {draft.type === 'culture' && <section className={e.line}>
      <div className={s.split}>
        <h3>企业方针</h3>
        <div className={s.row}>
          <button type="button" disabled={draft.principles.length === 4}
            onClick={() => change({principles:[...draft.principles,'']})}>增加一组</button>
          <button type="button" disabled={draft.principles.length === 1}
            onClick={() => change({principles:draft.principles.slice(0,-1)})}>移除末组</button>
        </div>
      </div>
      <div className={e.fields}>
        {draft.principles.map((word,index) => <label key={index}>第 {index+1} 组
          <input value={word} maxLength={limits.word} onChange={event => change({
            principles:draft.principles.map((value,i) => i === index ? event.target.value : value),
          })}/>
        </label>)}
      </div>
      <Choice label="首页首屏" empty="只在文化页展示" value={draft.homePageId} choices={homes}
        change={homePageId => change({homePageId})}/>
      <small>首页与文化页共用这一份方针，正文与配图仅在文化页展示。四组方针在手机上分两行。</small>
    </section>}
    {metric ? <MetricFields metric={metric} fixed={fixed} edit={metric => change({metric})}/> : <>
    <label>{unit ? '单位说明' : '公开正文'}
      <textarea rows={6} maxLength={limits.body} value={draft.body} onChange={event => change({body:event.target.value})}/>
    </label>
    <div className={s.row}>
      {image && <img className={e.photo} src={image.src} alt={image.alt} />}
      <button type="button" onClick={chooseImage}><ImagePlus size={17}/>{draft.image ? '更换配图' : '选择配图'}</button>
      {draft.image && <button type="button" onClick={() => change({image:null})}>移除配图</button>}
      {draft.image && <small>{image ? image.label + ' · 版本 ' + image.revision : '配图暂不可用或版本已更新'}</small>}
    </div>
    </>}
    {unit && <UnitFields draft={draft} options={options} change={change}/>}
    <div className={e.fields}>
      <label>事实出处<input value={draft.source} maxLength={limits.source}
        onChange={event => change({source:event.target.value})}/></label>
      <label>来源版本或日期<input value={draft.edition} maxLength={limits.edition}
        onChange={event => change({edition:event.target.value})}/></label>
    </div>
    <label className={s.check}><input type="checkbox" checked={draft.confirmed} disabled={!draft.source || !draft.edition}
      onChange={event => change({confirmed:event.target.checked})}/>已逐项核对资料和去向</label>
    <small>出处与核对状态仅在工作室可见。待核内容可以存为草稿，核对后才能发布。</small>
  </>
}
