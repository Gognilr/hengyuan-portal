import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { withHistoryRead } from '../../access/tenantAccess'
import { hasAsciiControl } from '../ascii-controls'
import { record as entry } from '../design/text'
import {
  CommandError, documentById, fail, fields, id, key, language, positive, record, requireGrant, save, scoped,
  type Issue, type Language, type Obj,
} from './command-utils'
import { publicCopyright } from './filing-contract'
import { historyReadOnly } from './history-access'
import { versionAuthors } from './publication-authors'
import { summaryText, type PublicationField } from './publication-fields'
import { hasVisiblePublicationText } from './publication-language'
import type { Mutation } from './request'
import { profileFields } from './settings-contract'
import { matchesSiteEnglishDraft } from './site-english-draft'
import { appendEvent, getRevision } from './store'

const locales = ['zh','en'] as const
const path = '/footer/copyright'
const limit = profileFields['footer.copyright'][1]
const label = (locale:Language) => (locale === 'zh' ? '中文' : '英文') + ' · 页脚版权声明'

// Only the localized copyright line belongs to this release. Registration,
// contacts, links, account codes, logos and shell layout have separate owners.
const copyright = (site:Obj) => entry(entry(site.footer)?.copyright)

function knownShape(site:Obj) {
  const footer = entry(site.footer)
  if (!footer) return site.footer == null
  if (footer.copyright == null) return true
  const pair = copyright(site)
  return !!pair && Object.keys(pair).every(lang => lang === 'zh' || lang === 'en')
}

function validLine(value:unknown) {
  if (value === null || value === '') return true
  if (typeof value !== 'string' || hasAsciiControl(value) || /[\p{Cs}\p{Bidi_Control}]/u.test(value) ||
      !hasVisiblePublicationText(value) || publicCopyright(value) !== value || summaryText(value) !== value) return false
  const chars = Array.from(value)
  return chars.length <= limit && !chars.some(c => c.charCodeAt(0) >= 128 && c.charCodeAt(0) <= 159)
}

export function footerIssues(site:Obj):Issue[] {
  if (!knownShape(site)) {
    return [{ path, code:'INVALID_PLAN',severity:'error',message:'无法区分页脚版权的语言，请重新核对。' }]
  }
  const pair = copyright(site)
  const issues:Issue[] = []
  for (const locale of locales) {
    if (!pair || !Object.hasOwn(pair,locale) || validLine(pair[locale])) continue
    issues.push({ path:path + '/' + locale,code:'INVALID_PLAN',severity:'error',
      message:label(locale) + '请填写不超过 ' + limit + ' 字的公开文字，备案号和查询地址须另行维护。' })
  }
  return issues
}

export function compareFooter(before:Obj, after:Obj):PublicationField[] {
  const a = copyright(before), b = copyright(after)
  const result:PublicationField[] = []
  for (const locale of locales) {
    const oldValue = a?.[locale] ?? '', nextValue = b?.[locale] ?? ''
    if (oldValue === nextValue) continue
    result.push({ path:path + '/' + locale,label:label(locale),locale,
      before:validLine(oldValue) ? summaryText(oldValue) : '原值不可展示',
      after:validLine(nextValue) ? summaryText(nextValue) : '内容待核对' })
  }
  return result
}

function authorize(req:PayloadRequest,siteId:string,objectId:string) {
  if (siteId !== objectId) fail('NOT_FOUND')
  requireGrant(req,siteId,'site','restore')
  requireGrant(req,siteId,'site','configure')
}

// A version can predate the second language. Only an explicitly recorded
// value (including an explicit null) can replace a value in today's draft.
export function footerRecovery(live:Obj,current:Obj,historical:Obj,groups?:unknown) {
  if (live.siteStatus !== 'active' || live._status !== 'published' || current.siteStatus !== 'active') {
    fail('STALE','/scope','站点当前未开放。')
  }
  const recorded = copyright(historical)
  if (historical.designVersion !== 'v1' || !recorded || !knownShape(current) ||
      (historical._status !== 'published' && historical._status !== 'draft')) {
    fail('INVALID_PLAN','/versionId','此版本未记录可恢复的页脚版权。')
  }
  const sourceIssues = footerIssues(historical)
  if (sourceIssues.length) throw new CommandError('INVALID_PLAN',sourceIssues)
  const bilingual = record(current.enabledModules).bilingual === true
  const pair = { ...copyright(current) }
  const available = locales.filter(lang => (lang === 'zh' || bilingual) && Object.hasOwn(recorded,lang) &&
    (pair[lang] ?? '') !== (recorded[lang] ?? ''))
  let selected = available
  if (groups !== undefined) {
    if (!Array.isArray(groups) || !groups.length || groups.length > locales.length ||
        new Set(groups).size !== groups.length) fail('FORMAT')
    selected = groups.map(language)
    if (selected.some(lang => !available.includes(lang))) fail('STALE','/groups','可恢复的版权声明已变化，请重新核对。')
  }
  if (!selected.length) fail('INVALID_PLAN','/versionId','与当前草稿没有可恢复的差异。')
  for (const lang of selected) pair[lang] = recorded[lang]
  if (selected.includes('en') && pair.en && !hasVisiblePublicationText(pair.zh)) {
    fail('INVALID_PLAN',path + '/zh','请先填写中文版权声明，再恢复英文。')
  }
  const expected = { ...current,footer:{ ...entry(current.footer),copyright:pair } }
  const issues = footerIssues(expected)
  if (issues.length) throw new CommandError('INVALID_PLAN',issues)
  const changes = compareFooter(current,expected)
  return { expected, selected, changes, patch:{ footer:{ copyright:pair } } }
}

export async function footerHistory(req:PayloadRequest,siteId:string,objectId:string) {
  const readOnly = historyReadOnly(req,siteId,'footer',objectId)
  const current = await documentById(req,'site',siteId,'all')
  const live = readOnly ? undefined : await documentById(req,'site',siteId,'all',false)
  const baseRevision = await getRevision(req,'site',siteId)
  const rows = await withHistoryRead(req,siteId,'sites',() => req.payload.findVersions({ ...scoped(req,'all'),collection:'sites',
    where:{ parent:{ equals:+objectId } },sort:'-id',limit:20 }))
  const authors = await versionAuthors(req,siteId,'site',objectId,rows.docs.map(row => String(row.id)))
  const versions = []
  for (const row of rows.docs) {
    if (String(row.parent) !== objectId || !row.version) continue
    const historical = record(row.version)
    if (historical.designVersion !== 'v1' || (historical._status !== 'published' && historical._status !== 'draft')) continue
    const versionId = id(String(row.id))
    const unavailable:string[] = []
    const fields:{ group?:string; label:string; current:string; historical:string }[] = []
    try {
      const changes = live ? footerRecovery(live,current,historical).changes : compareFooter(current,historical)
      for (const change of changes) fields.push({ ...(!readOnly && {group:change.path.slice(path.length + 1)}),label:change.label,
        current:change.before,historical:change.after })
    } catch (error) {
      if (!(error instanceof CommandError) || !['FORMAT','INVALID_PLAN','STALE'].includes(error.code)) throw error
      unavailable.push(error.issues[0]?.message ?? '历史页脚不可用，请重新核对。')
    }
    versions.push({ versionId,siteId,objectId,scope:'footer',baseRevision,fields,unavailable,...(readOnly && {readOnly:true}),
      title:'页脚版权' + (historical._status === 'published' ? ' · 发布版' : ' · 草稿'),
      createdAt:row.createdAt,author:authors.get(versionId) ?? '原记录未注明' })
  }
  return { versions }
}

export async function restoreFooter(req:PayloadRequest,siteId:string,body:Obj,requestId:string):Promise<Mutation> {
  fields(body,['requestId','baseRevision','objectId','scope','versionId','groups'])
  if (key(body.requestId) !== requestId || body.scope !== 'footer') fail('FORMAT')
  authorize(req,siteId,id(body.objectId))
  const base = positive(body.baseRevision), versionId = id(body.versionId)
  if (await getRevision(req,'site',siteId) !== base) fail('STALE','/baseRevision','站点已变化，请重新核对历史差异。')
  const current = await documentById(req,'site',siteId,'all')
  const live = await documentById(req,'site',siteId,'all',false)
  const source = await req.payload.findVersionByID({ ...scoped(req,'all'),collection:'sites',
    id:versionId,disableErrors:true })
  if (!source || String(source.id) !== versionId || String(source.parent) !== siteId || !source.version) fail('NOT_FOUND')
  const { expected,selected,changes,patch } = footerRecovery(live,current,record(source.version),body.groups)
  const revision = await save(req,'site',siteId,base,structuredClone(patch),'all')
  if (revision !== base + 1) fail('RETRY_LATER')
  if (!matchesSiteEnglishDraft(await documentById(req,'site',siteId,'all'),expected,current) ||
      !isDeepStrictEqual(live,await documentById(req,'site',siteId,'all',false))) {
    fail('STALE',path,'页脚版权或其他站点字段与预期不符，本次恢复已取消。')
  }
  authorize(req,siteId,siteId)
  const eventId = await appendEvent(req,{ actorId:req.user!.id,siteId,requestId,action:'restore',
    objectKind:'site',objectId:siteId,fromRev:base,toRev:revision,outcome:'success',
    details:JSON.stringify({ scope:'footer',versionId,locales:selected }) })
  return { siteId,result:{ revision,eventId,diff:changes.map(({path}) => ({path})),issues:[] } }
}
