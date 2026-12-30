import { hasAsciiControl } from '../ascii-controls'
import { validPhotoText } from './editorial-image'
import type { SiteImageChoice } from './media-picker'

export type EnterpriseKind = 'profiles' | 'units'
export type EnterpriseLocale = 'zh' | 'en'
export const enterpriseLabels = {
  intro:'企业介绍', culture:'企业文化与方针', milestone:'发展沿革', fact:'企业事实', unit:'单位卡',
}
export const unitCategories = { domestic:'国内产业', overseas:'海外业务', support:'配套服务', other:'其他业务' }
export const enterpriseLimits = { title:120, body:6000, source:360, edition:100, lines:24, word:48, order:9999 }
export const metricLimits = { key:64, prefix:20, value:32, suffix:20, unit:40, scope:160 }
// Preserve significant trailing zeroes and thousands separators as supplied.
export type FactMetric = { key:string; prefix:string; value:string; suffix:string; unit:string; scope:string }
export type PublicFact = FactMetric & { id:number; title:string; order:number; display:string }
export const metricDisplay = ({prefix,value,suffix,unit}:FactMetric) => prefix + value + suffix + unit
export const validFactKey = (value:unknown):value is string => typeof value === 'string' &&
  value.length <= metricLimits.key && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value) &&
  value !== 'constructor' && value !== 'prototype'
const validNumber = (v:unknown) => typeof v === 'string' && v.length <= metricLimits.value &&
  /^-?(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?$/.test(v)
type Base = {
  pageId:number
  title:string
  body:string
  source:string
  edition:string
  confirmed:boolean
  order:number
  image:{ id:number; revision:number } | null
}
export type BusinessLine = {
  kind:'product' | 'service'
  name:string
  productId:number | null
  detailPageId:number | null
  contact:string
  contactPageId:number | null
}
export type UnitDraft = Base & {
  type:'unit'
  unitType:string
  category:keyof typeof unitCategories
  group:string
  location:string
  detailPageId:number | null
  targetSiteId:number | null
  businesses:BusinessLine[]
}
export type EnterpriseDraft = UnitDraft
  | Base & { type:'intro' }
  | Omit<Base,'pageId'> & { type:'fact'; pageId:number | null; metric?:FactMetric }
  | Base & { type:'milestone'; period:string }
  | Base & { type:'culture'; principles:string[]; homePageId:number | null }

export type EnterpriseCommand = { requestId:string; locale:EnterpriseLocale; version:number } & (
  | { action:'save'; id:number | null; draft:EnterpriseDraft; originalId?:number }
  | { action:'publish' | 'withdraw'; id:number }
  | { action:'restore'; id:number; restoreVersion:number }
)
export type EnterpriseReceipt = { siteId:string; id:number; version:number }
export type EnterpriseEntry = {
  id:number; version:number; locale:EnterpriseLocale; draft:EnterpriseDraft
  originalId?:number
  publishedVersion:number | null
  history:{ version:number; title:string; publishedAt:string; pageId:number | null; display?:string }[]
  canEdit:boolean; canPublish:boolean; canWithdraw:boolean; canRestore:boolean
}
export type EnterpriseChoice = { id:number; title:string; href:string }
export type EnterpriseOptions = {
  locale:EnterpriseLocale
  siteAvailable?:boolean
  pages:(EnterpriseChoice & { home:boolean })[]
  products:EnterpriseChoice[]
  sites:EnterpriseChoice[]
  images:SiteImageChoice[]
}
export type EnterpriseLibrary = {
  siteId:string; kind:EnterpriseKind; canCreate:boolean
  options:EnterpriseOptions[]; entries:EnterpriseEntry[]
}

const object = (v:unknown):v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const exact = (v:Record<string,unknown>,keys:string[]) =>
  Object.keys(v).length === keys.length && keys.every(key => Object.hasOwn(v,key))
const positive = (v:unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0
const optional = (v:unknown) => v === null || positive(v)
const text = (v:unknown,max:number,blank = false) => blank && v === '' ||
  validPhotoText(v,max) && /[^\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}]/u.test(v)
const limits = enterpriseLimits

export function factMetric(draft:EnterpriseDraft) {
  return draft.type === 'fact' ? draft.metric : undefined
}

export function metricWarning(m:FactMetric) {
  if (!validFactKey(m.key)) return '请用小写字母开头，后续可用小写字母、数字和单个短横线。'
  if (!validNumber(m.value)) return '请按原文填写数字，可保留小数和千位分隔符。约数与单位请分开填写。'
  if (!text(m.unit,metricLimits.unit)) return '请按原文填写计量单位。'
  if (!text(m.prefix,metricLimits.prefix,true) || !text(m.suffix,metricLimits.suffix,true) ||
      !text(m.scope,metricLimits.scope,true)) return '请核对数值前后的文字和公开统计口径。'
}

function business(value:unknown) {
  return object(value) && exact(value,['kind','name','productId','detailPageId','contact','contactPageId']) &&
    (value.kind === 'product' || value.kind === 'service' && value.productId === null) &&
    optional(value.productId) && optional(value.detailPageId) && optional(value.contactPageId) &&
    text(value.name,limits.title) && text(value.contact,limits.title,value.contactPageId === null)
}

// Drafts may cite an unconfirmed source. Only the separate publication action
// can expose the checked copy, never the source or internal confirmation flag.
export function enterpriseDraft(v:unknown,kind:EnterpriseKind):v is EnterpriseDraft {
  const keys = ['type','pageId','title','body','source','edition','confirmed','order','image']
  if (!object(v) || !text(v.title,limits.title) ||
      typeof v.confirmed !== 'boolean' || !text(v.source,limits.source,true) || !text(v.edition,limits.edition,true) ||
      typeof v.order !== 'number' || !Number.isInteger(v.order) || v.order < 0 || v.order > limits.order ||
      typeof v.body !== 'string' || v.body.length > limits.body || hasAsciiControl(v.body.replaceAll('\r',''),'TAB+LF') ||
      /[\u202a-\u202e\u2066-\u2069\uD800-\uDFFF]/u.test(v.body) ||
      v.image !== null && !(object(v.image) && exact(v.image,['id','revision']) && positive(v.image.id) &&
        positive(v.image.revision))) return false
  if (kind === 'profiles' && v.type === 'fact' && v.pageId === null)
    return exact(v,keys.concat('metric')) && v.image === null && v.body === '' &&
      object(v.metric) && exact(v.metric,Object.keys(metricLimits)) && !metricWarning(v.metric as FactMetric)
  if (!positive(v.pageId)) return false
  if (kind === 'units') return v.type === 'unit' &&
    exact(v,keys.concat('unitType','category','group','location','detailPageId','targetSiteId','businesses')) &&
    text(v.unitType,80) && text(v.group,limits.title,true) && text(v.location,limits.title,true) &&
    typeof v.category === 'string' && Object.hasOwn(unitCategories,v.category) && optional(v.detailPageId) &&
    optional(v.targetSiteId) && Array.isArray(v.businesses) && v.businesses.length <= limits.lines && v.businesses.every(business)
  if (v.type === 'milestone') return exact(v,keys.concat('period')) && text(v.period,60)
  if (v.type === 'culture') return exact(v,keys.concat('principles','homePageId')) && optional(v.homePageId) &&
    Array.isArray(v.principles) && v.principles.length >= 1 && v.principles.length <= 4 &&
    v.principles.every(word => text(word,limits.word))
  return (v.type === 'intro' || v.type === 'fact') && exact(v,keys)
}

export function enterpriseWarning(draft:EnterpriseDraft,options:EnterpriseOptions,publish:boolean) {
  const page = (id:number | null) => id === null || options.pages.some(option => option.id === id)
  if (!page(draft.pageId)) return '请选择本站已公开且有对应语言的展示页面。'
  if (draft.image && !options.images.some(i => i.id === draft.image?.id && i.revision === draft.image?.revision))
    return '配图已变更或许可失效，请重新选择或移除。'
  if (draft.type === 'culture') {
    if (options.pages.some(p => p.id === draft.pageId && p.home)) return '请选择独立的文化页，首页只引用方针。'
    if (draft.homePageId && !options.pages.some(p => p.id === draft.homePageId && p.home)) return '请重新选择本站首页。'
  }
  if (draft.type === 'unit') {
    if (draft.detailPageId === draft.pageId || draft.businesses.some(line =>
      line.detailPageId === draft.pageId || line.contactPageId === draft.pageId))
      return '单位详情或业务联系请另选页面。'
    if (draft.targetSiteId && !options.sites.some(s => s.id === draft.targetSiteId))
      return '该外站暂不可用，请取消跳转或重新选择已获准的站点。'
    if (!page(draft.detailPageId) || draft.businesses.some(line => !page(line.detailPageId) || !page(line.contactPageId)))
      return '站内详情或联系方向暂不可用，请重新选择或移除。'
    if (draft.businesses.some(line => line.productId && !options.products.some(p => p.id === line.productId)))
      return '关联产品暂不可用，请重新选择或移除。'
    if (publish && (!draft.businesses.length || draft.businesses.some(line => !line.contact.trim())))
      return '请添加产品或服务，并逐项填写联系方向。'
  }
  if (publish && (!draft.confirmed || !draft.source || !draft.edition)) return '请核对资料出处和版本，确认后再发布。'
  if (draft.type === 'fact' && draft.metric) {
    if (publish && options.siteAvailable !== true) return '请先公开本站及对应语言，再发布共享数据。'
    return metricWarning(draft.metric)
  }
  if (publish && !/[^\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}]/u.test(draft.body))
    return '请补充公开正文或单位说明。'
}
