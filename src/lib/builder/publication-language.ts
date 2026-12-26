import { readingLines, record } from '../design/text'
import { resolveImage, slotsOf } from './image-slots'
import type { Issue, Language, Obj } from './command-utils'

// This is presence checking, not translation generation or human approval.
// Locale snapshots are server-read with fallbackLocale:false. An explicitly
// supplied proper name may legitimately be written identically in both languages.
export function hasVisiblePublicationText(value: unknown) {
  return typeof value === 'string' &&
    value.replace(/[\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}]/gu, '').length > 0
}

function missing(path: string, field: string, locale: Language): Issue {
  return {
    path,
    code: locale === 'en' ? 'MISSING_TRANSLATION' : 'MISSING_REQUIRED_TEXT',
    message: (locale === 'en' ? '请补英文' : '请填写中文') + field,
    severity:'error',
  }
}

/** Sites.name and shortName are always localized and required. Only first
 * publication introduces the navigation graph, so only it checks all nav labels
 * here. Optional badges and descriptions are not promoted to required fields. */
export function siteLanguageIssues(snapshot: Obj, locale: Language, first: boolean) {
  const issues: Issue[] = []
  function check(path: string, field: string, value: unknown) {
    if (!hasVisiblePublicationText(value)) issues.push(missing(path,field,locale))
  }
  check('/site/name','站点名称',snapshot.name)
  check('/site/shortName','站点简称',snapshot.shortName)
  if (first && Array.isArray(snapshot.navigation)) {
    for (const [i, item] of snapshot.navigation.entries()) {
      const row = record(item)
      if (!row) continue // Structural errors remain the layout/target validator's job.
      const path = '/site/navigation/' + i
      check(path + '/label','主菜单名称',row.label)
      if (Array.isArray(row.children)) for (const [j, child] of row.children.entries()) {
        const sub = record(child)
        if (sub) check(path + '/children/' + j + '/label','子菜单名称',sub.label)
      }
    }
  }
  return issues
}

/** Only required localized text of the five v1 block types. Do not treat
 * language-neutral paths/IDs, hidden blocks, optional text, content managed in
 * other modules, or old unknown block schemas as assumed requirements. */
export function firstPageLanguageIssues(snapshot: Obj, locale: Language) {
  const issues: Issue[] = []
  function check(path: string, field: string, value: unknown, rich = false) {
    const present = rich ? readingLines(value).some(p => hasVisiblePublicationText(p.text)) :
      hasVisiblePublicationText(value)
    if (!present) issues.push(missing(path,field,locale))
  }
  check('/title','页面标题',snapshot.title)
  if (!Array.isArray(snapshot.layout)) return issues
  for (const [i, input] of snapshot.layout.entries()) {
    const block = record(input)
    if (!block || block.hidden === true) continue
    const path = '/layout/' + i
    if (block.blockType === 'intro' || block.blockType === 'contentList' || block.blockType === 'contactInfo') {
      check(path + '/title','区块标题',block.title)
    }
    if (block.blockType === 'richText' || block.blockType === 'contactInfo') {
      check(path + '/body','区块正文',block.body,block.blockType === 'richText')
    }
    if (block.blockType === 'mediaFigure') {
      for (const device of ['desk','tablet','phone'] as const) {
        const image = resolveImage(block,'media',locale,device)
        if (!hasVisiblePublicationText(image.alt)) { check(path + '/alt','图片替代文字',image.alt); break }
      }
    }
    if (block.blockType === 'intro' && block.variant === 'locations') {
      for (const [index,slot] of slotsOf(block).entries()) {
        const location = Array.isArray(block.locations) && block.locations[index]
        check(path + '/' + slot,'位置名称',location?.title?.[locale])
      }
    }
    if (block.blockType === 'contentList' && block.source === 'manual' && Array.isArray(block.items)) {
      for (const [j, input] of block.items.entries()) {
        const item = record(input)
        if (item) check(path + '/items/' + j + '/label','手工索引链接文字',item.label)
      }
    }
  }
  return issues
}
