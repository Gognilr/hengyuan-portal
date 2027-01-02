import { hasAsciiControl } from '../../../lib/ascii-controls'
import {
  maxNewsImages, newsCategories, newsTranslationLabels, type NewsCheck, type NewsCommand, type NewsEntry,
  type NewsLibrary, type NewsLocale, type NewsQueue, type NewsReceipt, type NewsRules, type NewsText, type NewsVersion,
} from '../../../lib/builder/news-contract'
import { readableSegment } from '../../../lib/site/routes'
import { isObject, isRevision, numericId } from './transport'

export const textFields = {title:'标题',summary:'摘要',content:'正文',source:'来源'} as const
export const fieldNames = Object.keys(textFields) as (keyof NewsText)[]
export const languageName = (locale:NewsLocale) => locale === 'en' ? '英文' : '中文'
export const names = (locales:NewsLocale[]) => locales.map(languageName).join('、')
export const labels = {
  save:'保存草稿',translate:'保存译文',proof:'标记校对完毕',claim:'领取',defer:'延期',return:'退回修改',
  rules:'保存设置',publishRules:'发布展示规则',submit:'提交核对',publish:'发布单稿',withdraw:'撤回整稿',restore:'恢复为草稿',
} as const
export type NewsWrite = Exclude<NewsCommand,{action:'check'}>
export type NewsBase = Pick<NewsCommand,'siteRevision'|'baseRevision'|'postId'>
export function baseOf(library:NewsLibrary,entry?:NewsEntry,display=false):NewsBase {
  return {siteRevision:library.siteRevision,postId:entry?.id ?? null,
    baseRevision:display ? library.rulesRevision : entry?.revision ?? 0}
}
const string = (v:unknown):v is string => typeof v === 'string'
const bool = (v:unknown) => typeof v === 'boolean'
const strings = (v:unknown):v is string[] => Array.isArray(v) && v.every(string)
const optional = (v:unknown) => v === undefined || string(v)
const optionalDeadline = (v:unknown) => v === undefined || string(v) && v.endsWith('Z') && Number.isFinite(Date.parse(v))
const revision = (value:unknown) => value === 0 || isRevision(value)
const category = (value:unknown) => string(value) && Object.hasOwn(newsCategories,value)
function locales(v:unknown) {
  return strings(v) && v.every(lang => lang === 'zh' || lang === 'en') && new Set(v).size === v.length
}
function photo(value:unknown) {
  return string(value) && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !hasAsciiControl(value)
}
function newsText(value:unknown) {
  return isObject(value) && fieldNames.every(name => string(value[name]))
}
function newsBody(value:unknown) {
  return value===undefined || isObject(value) && (value.kind==='poster' || value.kind==='article') &&
    string(value.originalUrl) && Array.isArray(value.images) && value.images.length<=maxNewsImages &&
    value.images.every(img=>isObject(img) && isRevision(img.id) && isRevision(img.revision) && string(img.caption))
}
export function readNewsVersions(body:unknown,library:NewsLibrary,entry:NewsEntry):NewsVersion[]|undefined {
  if (!isObject(body) || body.siteId!==library.siteId || body.siteRevision!==library.siteRevision ||
      body.postId!==entry.id || body.baseRevision!==entry.revision || !Array.isArray(body.versions) ||
      body.versions.length>20 || !body.versions.every(v=>isObject(v) && numericId(v.id) &&
        string(v.createdAt) && Number.isFinite(Date.parse(v.createdAt)) && newsText(v.text) &&
        strings(v.omittedAttachments))) return
  return body.versions
}
function rules(value:unknown):value is NewsRules {
  return isObject(value) && (value.category === 'all' || category(value.category)) &&
    (value.order === 'latest' || value.order === 'recommended') && isRevision(value.limit) && value.limit <= 12 &&
    (value.layout === 'lead' || value.layout === 'cards' || value.layout === 'list') &&
    bool(value.showCategory) && bool(value.showDate) && (value.leadId === null || numericId(value.leadId))
}
function taskFields(task:unknown) {
  return isObject(task) && string(task.label) && string(task.path) &&
    optional(task.title) && (task.locale === undefined || task.locale === 'zh' || task.locale === 'en') &&
    bool(task.mine) && optional(task.until) && optional(task.reason) &&
    (task.kind === 'edit' || task.kind === 'translate' || task.kind === 'review')
}
export function readNewsQueue(body:unknown,siteId:string):body is NewsQueue {
  return isObject(body) && body.siteId === siteId && isRevision(body.siteRevision) && bool(body.translate) &&
    Array.isArray(body.entries) && body.entries.every(row => isObject(row) &&
      Object.keys(row).every(key => ['id','revision','task'].includes(key)) &&
      numericId(row.id) && isRevision(row.revision) && taskFields(row.task)) &&
    new Set(body.entries.map(row => row.id)).size === body.entries.length
}
function entry(value:unknown):value is NewsEntry {
  if (!isObject(value) || !numericId(value.id) || !isRevision(value.revision)) return false
  const {draft,live,task,returned,translationState} = value
  if (value.schedule !== undefined && (!isObject(value.schedule) || value.publish !== true ||
      !isRevision(value.schedule.baseRevision) || !string(value.schedule.runAt) ||
      !optionalDeadline(value.schedule.runAt))) return false
  if (!isObject(draft) || !newsText(draft) || !newsBody(draft.body) || !category(draft.category) || !string(draft.slug) ||
      !string(draft.publishedAt) || !string(draft.eventDate) || !bool(draft.recommended) ||
      !(draft.cover === null || isObject(draft.cover) && isRevision(draft.cover.id) && revision(draft.cover.revision))) return false
  if (live !== undefined && (!isObject(live) || live.id !== value.id || !category(live.category) ||
      !newsText(live) || !newsBody(live.body) || !string(live.publishedAt) || !optional(live.eventDate) ||
      !optionalDeadline(live.publicUntil) ||
      live.coverUrl !== undefined && !photo(live.coverUrl))) return false
  if (task !== undefined && !taskFields(task)) return false
  if (!optionalDeadline(value.publicUntil) || value.canExpire !== undefined && !bool(value.canExpire)) return false
  return [value.withdrawn,value.pending,value.edit,value.translate,value.publish,value.withdraw,value.restore,value.canPublishEnglish].every(bool) &&
    (value.canRestoreText === undefined || bool(value.canRestoreText)) &&
    (value.liveTranslation === undefined || newsText(value.liveTranslation)) &&
    (value.liveEnglishCoverUrl === undefined || photo(value.liveEnglishCoverUrl)) &&
    (value.coverUrl === undefined || photo(value.coverUrl)) && optional(value.visitorPath) &&
    (value.translation === undefined || newsText(value.translation)) && (value.original === undefined || newsText(value.original)) &&
    (translationState === undefined || string(translationState) && Object.hasOwn(newsTranslationLabels,translationState)) &&
    strings(value.terms) && locales(value.published) && locales(value.submitted) && strings(value.attachments) &&
    (returned === undefined || isObject(returned) && string(returned.path) && string(returned.reason))
}
export function readNews(body:unknown,siteId:string):body is NewsLibrary {
  if (!isObject(body) || body.siteId !== siteId || !isRevision(body.siteRevision) ||
      body.groupDesign !== undefined && body.groupDesign !== true ||
      body.carbonDesign !== undefined && (body.carbonDesign !== true || body.groupDesign === true) ||
      body.ruilaiDesign !== undefined && (body.ruilaiDesign !== true || body.groupDesign === true || body.carbonDesign === true) ||
      ![body.bilingual,body.create,body.design,body.publishRules].every(bool) ||
      !Array.isArray(body.glossary) || !body.glossary.every(term => isObject(term) && string(term.zh) && string(term.en)) ||
      !revision(body.rulesRevision) || !rules(body.rules) || body.activeRules !== undefined && !rules(body.activeRules) ||
      !Array.isArray(body.covers) || !body.covers.every(c => isObject(c) && isRevision(c.id) &&
        isRevision(c.revision) && string(c.label) && photo(c.url)) ||
      !Array.isArray(body.entries) || !body.entries.every(entry)) return false
  return new Set(body.entries.map(row => row.id)).size === body.entries.length
}
export function readNewsCheck(body:unknown,siteId:string,command:Extract<NewsCommand,{action:'check'}>):body is NewsCheck {
  const target = command.postId ? 'post/' + command.postId : 'news-display/' + siteId
  return isObject(body) && Array.isArray(body.fields) && !!body.fields.length && body.fields.every(field => isObject(field) &&
    [field.path,field.label,field.before,field.after].every(string) &&
    (field.locale === 'shared' || field.locale === 'zh' || field.locale === 'en')) &&
    strings(body.before) && strings(body.after) && string(body.visitorPath) &&
    isObject(body.revisionSet) && body.revisionSet[target] === command.baseRevision &&
    body.revisionSet['site/' + siteId] === command.siteRevision &&
    Object.keys(body.revisionSet).some(key => key.startsWith('confirmation/')) && Object.values(body.revisionSet).every(isRevision) &&
    string(body.expiresAt) && Number.isFinite(Date.parse(body.expiresAt))
}
export function readNewsReceipt(body:unknown,command:NewsWrite):body is NewsReceipt {
  if (!isObject(body) || !isRevision(body.revision) || body.revision !== command.baseRevision + 1 || !numericId(body.eventId) ||
      !optional(body.visitorPath)) return false
  if (command.action === 'rules' || command.action === 'publishRules') return body.postId === null
  return numericId(body.postId) && (!command.postId || command.postId === body.postId)
}
export const newsDeadline = (entry?:NewsEntry) => entry?.live?.publicUntil ?? entry?.publicUntil
export function newsExpired(entry?:NewsEntry) {
  const deadline = newsDeadline(entry)
  return !!deadline && Date.parse(deadline) <= Date.now()
}
export function articleLink(siteSlug:string,entry:NewsEntry,locale:NewsLocale) {
  if (newsExpired(entry) || !entry.published.includes(locale) || !readableSegment(siteSlug) || !readableSegment(entry.draft.slug)) return
  const path = '/sites/' + encodeURIComponent(siteSlug) + '/news/' + encodeURIComponent(entry.draft.slug)
  if (entry.visitorPath !== path) return
  return path + (locale === 'en' ? '?lang=en' : '')
}
export const coverFor = (library:NewsLibrary,cover:NewsEntry['draft']['cover']) =>
  cover && library.covers.find(row => row.id === cover.id && row.revision === cover.revision)
export function statusOf(row:NewsEntry) {
  if (row.live && newsExpired(row)) return '已到期'
  if (row.withdrawn) return '已撤回'
  if (row.submitted.length) return '待核对'
  if (row.returned) return '已退回'
  if (row.pending) return '草稿'
  return row.published.length ? '已发布' : '草稿'
}
export function translationOf(row:NewsEntry) {
  if (!row.translationState) return '中文'
  if (row.translationState === 'missing' && !row.translation?.title.trim()) return '英文标题待补'
  return newsTranslationLabels[row.translationState]
}
