import { randomUUID } from 'node:crypto'
import { hasAsciiControl } from '../ascii-controls'
import { readableSegment, validSlug } from '../site/routes'
import { fail, fields, id, language, positive, record, type Obj } from './command-utils'
import { emptyNewsText, maxNewsImages, newNews, newsDay, newsSummaryText, type NewsBody,
  type NewsCommand, type NewsDraft, type NewsLocale, type NewsText } from './news-contract'
import { parseRules } from './news-display-store'
import { hasVisiblePublicationText } from './publication-language'
import { publicWebAddress } from './channel-links'

function plain(value:unknown,max:number,path:string,multiline=false) {
  if (typeof value !== 'string') fail('FORMAT',path,'请使用纯文本。')
  const text = multiline ? value.replace(/\r\n?/g,'\n') : value
  if (hasAsciiControl(text,multiline ? 'TAB+LF' : undefined) || /[\u202a-\u202e\u2066-\u2069\uD800-\uDFFF]/u.test(text) ||
      Array.from(text).length>max) fail('INVALID_PLAN',path,'请去除不可见的控制符，文字不得超过 '+max+' 字。')
  return text.trim()
}
function day(value:unknown,path:string) {
  if (value === '') return ''
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0,10)!==value) fail('FORMAT',path,'请填写有效的日期。')
  return value
}
function textFields(input:Obj,locale:NewsLocale):NewsText {
  const prefix = '/'+locale+'/'
  const text = {title:plain(input.title,200,prefix+'title'),summary:plain(input.summary,1200,prefix+'summary',true),
    source:plain(input.source,300,prefix+'source'),content:plain(input.content,60000,prefix+'content',true)}
  return {...text,summary:newsSummaryText(text)}
}
export function parseNewsBody(value:unknown):NewsBody {
  const data = fields(value,['kind','originalUrl','images'])
  const {kind} = data
  if (kind!=='poster' && kind!=='article' || !Array.isArray(data.images) || data.images.length>maxNewsImages)
    fail('FORMAT','/zh/body','请核对稿件类型和图片数量。')
  const originalUrl = plain(data.originalUrl,2048,'/zh/body')
  if (originalUrl && !publicWebAddress(originalUrl)) fail('FORMAT','/zh/body','请填写有效的公开原文网址。')
  const images = data.images.map(item=>{
    const image = fields(item,['id','revision','caption'])
    return {id:positive(image.id),revision:positive(image.revision),caption:plain(image.caption,200,'/zh/body')}
  })
  if (new Set(images.map(row=>row.id)).size!==images.length) fail('FORMAT','/zh/body','同一张正文配图只能选用一次。')
  return {kind,originalUrl,images}
}
export function completeText(text:NewsText,locale:NewsLocale,body?:NewsBody) {
  const poster = body?.kind==='poster'
  if (poster && !body.images.length) fail('PUBLISH_BLOCKED','/zh/body','海报稿至少要有一张正文图片。')
  const labels = {title:'标题',summary:'摘要',content:'正文',source:'来源'}
  for (const key of Object.keys(labels) as (keyof NewsText)[]) {
    if (poster && (key==='summary' || key==='content') && !text[key]) continue
    if (!hasVisiblePublicationText(text[key])) fail('PUBLISH_BLOCKED','/'+locale+'/'+key,
      '请填写'+(locale==='en'?'英文':'中文')+labels[key]+'。')
  }
}
function parseDraft(value:unknown,create:boolean):NewsDraft {
  const input = fields(value,[...Object.keys(newNews()),'body'])
  const {category,recommended,cover} = input
  const slug = create && input.slug === '' ? 'news-'+randomUUID() : input.slug
  if (!readableSegment(slug) || create && !validSlug(slug)) fail('INVALID_PLAN','/slug','请用小写字母、数字和短横线填写网址标识。')
  if (typeof recommended !== 'boolean' || category !== 'company_news' && category !== 'industry_news') fail('FORMAT')
  const image = cover===null ? null : fields(cover,['id','revision'])
  return {...textFields(input,'zh'),...('body' in input && {body:parseNewsBody(input.body)}),
    category,slug,recommended,publishedAt:day(input.publishedAt,'/publishedAt'),
    eventDate:day(input.eventDate,'/eventDate'),cover:image && {id:positive(image.id),revision:positive(image.revision)}}
}
function reason(value:unknown) {
  const text = plain(value,500,'/reason',true)
  if (!hasVisiblePublicationText(text)) fail('INVALID_PLAN','/reason','请填写处理说明。')
  return text
}
export function parseNews(body:Obj):NewsCommand {
  const {action} = body
  const check = action === 'check'
  const operation = check ? body.operation : action
  const rules = operation === 'rules' || operation === 'publishRules'
  const postId = body.postId === null ? null : id(body.postId)
  if (rules && postId || !rules && !postId && action !== 'save') fail('FORMAT')
  const baseRevision = postId || body.baseRevision!==0 ? positive(body.baseRevision) : 0
  if (!rules && !postId && baseRevision) fail('FORMAT')
  const base = {siteRevision:positive(body.siteRevision),postId,baseRevision}
  const exact = (...keys:string[])=>fields(body,['action','siteRevision','postId','baseRevision',
    check ? 'operation' : 'requestId',...keys])
  if (action === 'save') {
    exact('draft')
    return {...base,action,draft:parseDraft(body.draft,postId===null)}
  }
  if (action === 'translate') {
    exact('translation','terms')
    const translation = textFields(fields(body.translation,Object.keys(emptyNewsText())),'en')
    if (!Array.isArray(body.terms) || body.terms.length>30) fail('FORMAT')
    const terms = body.terms.map(value=>plain(value,80,'/terms'))
    if (new Set(terms).size !== terms.length || terms.some(term=>!hasVisiblePublicationText(term))) fail('FORMAT')
    return {...base,action,translation,terms}
  }
  if (action === 'restore' && 'versionId' in body) {
    exact('versionId')
    return {...base,action,versionId:id(body.versionId)}
  }
  if (action === 'proof' || action === 'claim' || action === 'restore') {
    exact()
    return {...base,action}
  }
  if (action === 'defer') {
    exact('reason','until')
    const until = day(body.until,'/until')
    if (until<=newsDay() || until>newsDay(Date.now()+90*86400000)) fail('INVALID_PLAN','/until','请选择未来 90 天内的日期。')
    return {...base,action,until,reason:reason(body.reason)}
  }
  if (action === 'return') {
    exact('path','reason')
    if (typeof body.path !== 'string' || !/^\/(zh|en)\/(title|summary|content|source)$/.test(body.path) &&
      body.path!=='/zh/body') fail('FORMAT')
    return {...base,action,path:body.path,reason:reason(body.reason)}
  }
  if (action === 'rules') {
    exact('rules')
    return {...base,action,rules:parseRules(body.rules)}
  }
  if (operation !== 'submit' && operation !== 'publish' && operation !== 'withdraw' && operation !== 'publishRules') fail('FORMAT')
  exact('locales',...(!check ? ['revisionSet'] : []))
  if (!Array.isArray(body.locales) || body.locales.length>2) fail('FORMAT')
  const locales = body.locales.map(language)
  if (rules !== (locales.length===0) || new Set(locales).size!==locales.length) fail('FORMAT')
  locales.sort((a,b)=>b.localeCompare(a))
  if (check) return {...base,action:'check',operation,locales}
  const revisionSet = Object.fromEntries(Object.entries(record(body.revisionSet)).map(([k,v])=>[k,positive(v)]))
  return {...base,action:operation,locales,revisionSet}
}
