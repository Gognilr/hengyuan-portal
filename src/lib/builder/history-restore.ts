import { createHash, randomBytes } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { record as object, records } from '../design/text'
import { validSlug } from '../site/routes'
import { chineseRestore, imageRestore } from './chinese-restore'
import { CommandError, documentById, fail, record, type Obj } from './command-utils'
import { pageDraft, pageRestoreData, siteDraft } from './draft'
import { editableLayout } from './editable-layout'
import { placementsOf } from './image-slots'
import { readSiteImageMap } from './media-picker'
import { changedSiteFields, restoreAppearance } from './operation-scope'
import { publicationFields, type HistoryReferences, type PublicationField } from './publication-fields'

type Scope = 'page' | 'appearance'
type Field = { path:string; label:string; current:string; historical:string; group:string; blocked?:string }

// Keep a layout with structural changes atomic. Rows can be selected separately
// only when key, type, identity and position are unchanged across both versions.
function splitLayout(a:unknown,b:unknown) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item,i) => {
    const from = object(item), to = object(b[i])
    return from && to && validSlug(from.blockKey) && from.blockKey === to.blockKey &&
      from.blockType === to.blockType && typeof from.id === 'string' && from.id === to.id
  })
}

function groupSelection(available:Set<string>, input:unknown) {
  if (input === undefined) return available
  if (!Array.isArray(input) || !input.length || input.length > available.size ||
      new Set(input).size !== input.length || input.some(k => typeof k !== 'string' || !available.has(k))) {
    fail('FORMAT','/groups','请重新选择本版本中可恢复的字段。')
  }
  return new Set<string>(input)
}

// Payload localizes block text, but explicit image addresses and the two
// location titles are JSON. Inspect the English keys separately, even on a
// site that switched back to Chinese.
function englishFields(current:Obj,next:Obj) {
  return publicationFields('page',current,next,'en').filter(field =>
    field.path.includes('/imageSlots/') && field.path.includes(':en:') ||
    field.path.includes('/locations/') && field.path.endsWith('/title'))
}

function proposal(scope:Scope, current:Obj, historical:Obj, all?:Obj,references?:HistoryReferences) {
  const zh = all && chineseRestore(all,historical)
  const pictures = all && !zh ? imageRestore(all,historical,current) : undefined
  if (all && !zh && !pictures) {
    fail('STALE','/scope','英文、共享内容或未完整翻译的字段存在差异，不能安全恢复。')
  }
  const source:Obj = zh?.changes ?? pictures?.changes ?? (scope === 'appearance'
    ? restoreAppearance(current,historical).changes : pageRestoreData(historical))
  const proposed = { ...current,...source }
  // Keep unrecorded properties and legacy banner images out of the patch.
  for (const key of ['pageHero','seo']) {
    if (object(source[key])) proposed[key] = { ...object(current[key]),...object(source[key]) }
    else proposed[key] = current[key]
  }
  const split = splitLayout(current.layout,source.layout)
  const differences = publicationFields(scope,current,proposed,'zh',references)
  if (scope === 'page' && 'layout' in source) differences.push(...englishFields(current,proposed))
  function field({path,label,before,after}:PublicationField):Field {
    const [,key,block] = path.split('/')
    return { path,label,current:before,historical:after,group:key === 'layout' && split ? 'layout.' + block : key }
  }
  const fields = differences.map(field)
  const available = new Set(fields.map(f => f.group))
  if (!fields.length) {
    if (source.layout != null && !editableLayout(source.layout)) {
      fail('INVALID_PLAN','/layout','历史区段含无法安全恢复的旧字段或内容。')
    }
    fail('INVALID_PLAN','/versionId','与当前草稿没有可恢复的差异')
  }
  function select(groups?:unknown) {
    const selected = groupSelection(available,groups)
    const changes:Obj = {}
    for (const [key,value] of Object.entries(source)) if (selected.has(key)) changes[key] = structuredClone(value)
    if (split && [...selected].some(k => k.startsWith('layout.'))) {
      const before = records(current.layout)
      changes.layout = records(source.layout).map((row,i) =>
        structuredClone(selected.has('layout.' + row.blockKey) ? row : before[i]))
    }
    // The proof above is always for the entire bilingual document. Choosing
    // fewer fields can only remove substitutions from that proof.
    const expected = zh && structuredClone(zh.expected)
    if (expected && all) {
      for (const key of Object.keys(source)) if (!selected.has(key)) expected[key] = all[key]
    }
    // Only the initial appearance response includes publicationFields summaries.
    // Page content stays out of the response.
    const diff = fields.filter(f => selected.has(f.group)).map(({path,current:before,historical:after}) =>
      scope === 'appearance' ? {path,before,after} : {path})
    return { changes,expected,diff,images:!!pictures }
  }
  return { fields,select,images:!!pictures,chinese:!!zh }
}

export function selectRecovery(scope:Scope,current:Obj,historical:Obj,all?:Obj,groups?:unknown) {
  return proposal(scope,current,historical,all).select(groups)
}

// A deleted row cannot reclaim a live internal ID from an old version. Retain
// only identities belonging to this block and this page, as in draft editing.
function restoreRows(current:Obj, value:unknown, preview:boolean) {
  if (!Array.isArray(value) || !editableLayout(value)) {
    fail('INVALID_PLAN','/layout','历史区段包含无法无损恢复的旧字段或内容。')
  }
  const prior = new Map(records(current.layout).map(row => [row.blockKey,row]))
  // Rebuilding a read-only comparison must preserve the projection. Its row
  // identities never become input to the separate, server-side restore write.
  let sequence = 0
  const fresh = () => preview
    ? createHash('sha256').update('restore-preview/' + current.id + '/' + ++sequence).digest('hex').slice(0,24)
    : randomBytes(12).toString('hex')
  for (const row of value.map(record)) {
    const before = prior.get(row.blockKey)
    if (before && before.blockType !== row.blockType) fail('INVALID_PLAN','/layout','同一区段的类型已变化。')
    row.id = before?.id ?? fresh()
    if (before?.blockName != null) row.blockName = before.blockName
    else delete row.blockName
    const ids = new Set(records(before?.items).map(item => item.id))
    if (Array.isArray(row.items)) for (const item of row.items.map(record)) if (!ids.has(item.id)) item.id = fresh()
  }
}

export async function recoveryPageDraft(req:PayloadRequest,site:Obj,current:Obj,patch:ReturnType<typeof selectRecovery>,
  preview = false) {
  if ('layout' in patch.changes) {
    restoreRows(current,patch.changes.layout,preview)
    const extra = englishFields(current,{ ...current,...patch.changes })
    if (extra.length && !patch.images) fail('STALE','/layout','历史区段包含未确认的英文改动。')
  }
  const data = await pageDraft(req,site,current,patch.changes,'zh',true)
  if ('layout' in data.changes) {
    const missing = data.issues.find(issue => issue.code === 'IMAGE_UNAVAILABLE')
    if (missing) fail('INVALID_PLAN',missing.path,missing.message)
    const ids = new Set(records(data.changes.layout).flatMap(block =>
      placementsOf(block).flatMap(row => row.scope === 'en' && row.media != null ? [row.media] : [])))
    if (ids.size && (await readSiteImageMap(req,String(site.id),'en',ids)).size !== ids.size) {
      fail('INVALID_PLAN','/layout','英文图位的原件或许可已失效，请先更换图片。')
    }
  }
  return data
}

function reason(error:unknown) {
  if (!(error instanceof CommandError) || !['FORMAT','INVALID_PLAN','PATH_TAKEN','SCOPE_VIOLATION','STALE'].includes(error.code)) throw error
  const issue = error.issues[0]
  return { path:issue?.path ?? '',message:issue?.message ?? '历史字段或引用已不可用，请先核对。' }
}

/** The listing and the write command derive the same groups. A field-level
 * failure can leave other groups available only after revalidating the rest. */
export async function recoverySummary(req:PayloadRequest,site:Obj,scope:Scope,current:Obj,historical:Obj,all?:Obj,
  references?:HistoryReferences) {
  const fields:Field[] = []
  const unavailable:string[] = []
  try {
    const plan = proposal(scope,current,historical,all,references)
    fields.push(...plan.fields)
    const remaining = new Set(fields.map(f => f.group))
    while (remaining.size) {
      try {
        const patch = plan.select([...remaining])
        if (scope === 'page') await recoveryPageDraft(req,site,current,patch)
        else await siteDraft(req,site,patch.changes)
        return { fields,unavailable,...(plan.chinese && {restoreLocale:'zh' as const}),
          ...(plan.images && {restoreImages:true}) }
      } catch (error) {
        const { path,message } = reason(error)
        const [,name,index] = path.replace(/^\/site\//,'/').split('/')
        const block = name === 'layout' && /^\d+$/.test(index) ? records(historical.layout)[+index] : undefined
        const key = block && remaining.has('layout.' + block.blockKey) ? 'layout.' + block.blockKey : name
        const failed = [...remaining].filter(g => g === key || key === 'layout' && g.startsWith('layout.'))
        if (!failed.length) throw error
        for (const f of fields) if (failed.includes(f.group)) f.blocked = message
        for (const group of failed) remaining.delete(group)
        if (!remaining.size) unavailable.push(message)
      }
    }
  } catch (error) {
    const { path,message } = reason(error)
    unavailable.push(message)
    // A bilingual version can be inspected without turning a readable change
    // into a new restore permission. Never return raw unsupported fields.
    if (all && path === '/scope' && !fields.length) for (const locale of ['zh','en'] as const) {
      for (const field of publicationFields('page',all,historical,locale,locale === 'zh' ? references : undefined)) {
        if (locale === 'en' && field.locale === 'shared') continue
        fields.push({ path:field.path,label:field.label,current:field.before,historical:field.after,
          group:field.path.split('/')[1],blocked:message })
      }
    }
  }
  return { fields,unavailable }
}

export async function confirmAppearanceRecovery(req:PayloadRequest,siteId:string,before:Obj,live:Obj,changes:Obj) {
  const draft = await documentById(req,'site',siteId,'all')
  const published = await documentById(req,'site',siteId,'all',false)
  if (draft._status !== 'draft' || changedSiteFields({ ...before,...changes },draft).length ||
      !isDeepStrictEqual(live._status === 'published' ? live : null,published._status === 'published' ? published : null)) {
    fail('STALE','/scope','外观、其他草稿或公开版本与预期不符，本次恢复已取消。')
  }
}
