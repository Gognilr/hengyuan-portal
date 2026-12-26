import { isDeepStrictEqual } from 'node:util'
import { sql } from '@payloadcms/db-sqlite'
import { APIError, type CollectionBeforeChangeHook, type PayloadRequest } from 'payload'
import { database, BuilderStoreError, firstRow } from '../builder/store'
import { relId } from '../trust/records'
import { validGradeCode } from './materials/grade-matrix'
import { validSlug } from './routes'

type Row = Record<string, any>
const positive = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
function bad(message: string): never { throw new APIError(message,422) }

/** No assertion about a product's availability without an independent review record.
 * Existing positional rows cannot be relabelled by changing the current header.
 * No legacy conversion is attempted by this write path. */
export const validateProductFacts: CollectionBeforeChangeHook = ({req,data,originalDoc,operation}) => {
  const next = {...originalDoc,...data}
  if (operation === 'update' && String(relId(next.site)) !== String(relId(originalDoc?.site))) {
    bad('不能改变产品的所属站点。')
  }
  if (next.supplyState != null && next.supplyState !== 'unverified' &&
      next.supplyState !== originalDoc?.supplyState) bad('供应状态需要独立核实。')
  if (data.grades === undefined && data.specMatrix === undefined) return data
  // An unrelated edit may carry back an entire historical form. Do not
  // attempt to repair pre-existing duplicate headers or incomplete cells.
  if (operation === 'update' && isDeepStrictEqual(next.grades, originalDoc?.grades) &&
      isDeepStrictEqual(next.specMatrix, originalDoc?.specMatrix)) return data
  if (!Array.isArray(next.grades ?? []) || !Array.isArray(next.specMatrix ?? [])) bad('请核对牌号和指标行。')
  const old = (operation === 'update' ? originalDoc?.specMatrix ?? [] : []) as Row[]
  const headers = (value?: Row) => (value?.grades ?? []).map((g:Row)=>g?.gradeCode) as string[]
  const columnKeys = headers(next)
  const allowed = new Set(columnKeys)
  if (allowed.size !== columnKeys.length || !columnKeys.every(validGradeCode)) bad('牌号为空、格式错误或重复。')
  const changedOrder = !isDeepStrictEqual(columnKeys,headers(originalDoc))
  const fixture = req.payloadAPI === 'local' && process.env.NODE_ENV !== 'production' &&
    (process.env.PORTAL_PROFILE === 'demo' || process.env.NODE_ENV === 'test') && operation === 'create'
  const previousRows = new Map<string,Row>()
  for (const item of old) {
    if (!item?.id || previousRows.has(item.id)) bad('原指标行标识缺失或重复，请先核对旧记录。')
    previousRows.set(item.id,item)
  }
  const seen = new Set<string>()
  for (const row of next.specMatrix ?? []) {
    if (!row || !Array.isArray(row.gradeValues ?? []) || !Array.isArray(row.gradeEntries ?? [])) {
      bad('请核对指标行和各牌号原始值。')
    }
    if (row.id && seen.has(row.id)) bad('指标行标识重复。')
    if (row.id) seen.add(row.id)
    const previous = row.id ? previousRows.get(row.id) : undefined
    if (row.valueMode === 'gradeEntries') {
      if ((previous && previous.valueMode !== 'gradeEntries') || row.gradeValues?.length) {
        bad('不得以当前牌号顺序重写历史指标。')
      }
      const used = new Set<string>()
      for (const entry of row.gradeEntries ?? []) {
        if (!entry || !allowed.has(entry.gradeCode) || used.has(entry.gradeCode) ||
            typeof entry.value !== 'string' || !entry.value.trim()) bad('请按有效牌号逐项填写原始指标，空值不要增加条目。')
        used.add(entry.gradeCode)
      }
    } else {
      if (row.gradeEntries?.length || (row.valueMode != null && row.valueMode !== 'gradeValues')) bad('指标值方式不一致。')
      if (!previous && fixture) continue
      if (!previous || (previous.valueMode ?? null) !== (row.valueMode ?? null) || changedOrder ||
          (previous.unit ?? null) !== (row.unit ?? null) || (previous.method ?? null) !== (row.method ?? null) ||
          !isDeepStrictEqual(previous.gradeValues ?? [],row.gradeValues ?? [])) {
        bad('旧指标沿用原保存顺序、单位和方法。新指标请选择按牌号编码。')
      }
    }
  }
  if (old.some(item => item.valueMode !== 'gradeEntries' && !seen.has(item.id))) {
    bad('不能通过移除旧指标行绕过原始值核验。')
  }
  return data
}

export async function validateIndustryPage(req: PayloadRequest, page:Row, previous?:Row) {
  const journal = page.featureKind === 'journalIssue'
  if (journal && (!positive(page.issueYear) || !positive(page.issueNumber) ||
      !page.slug?.startsWith('journal/') || !validSlug(page.slug.slice(8)))) {
    bad('请指定正整数年份、期号和 journal/ 下的单期路径。')
  }
  if (!journal && (page.issueYear != null || page.issueNumber != null || page.coverMedia != null)) {
    bad('期号与封面仅供期刊使用。')
  }
  if (page.tourStops?.length && page.slug !== 'tour') bad('导览点位只可用于导览页。')
  const images = new Set<number>()
  function include(ref: unknown) {
    if (ref == null) return
    const id = Number(relId(ref))
    if (!positive(id)) bad('图片引用无效。')
    images.add(id)
  }
  include(page.coverMedia)
  const keys = new Set<string>()
  for (const row of page.tourStops ?? []) {
    const before = row.id && previous?.tourStops?.find((p:Row)=>p.id === row.id)
    if (!validSlug(row.key) || keys.has(row.key) || (before && before.key !== row.key) ||
        !Number.isSafeInteger(row.sortOrder) || row.sortOrder < 0) bad('请保留唯一的导览标识和有效次序。')
    keys.add(row.key)
    include(row.image)
  }
  if (!images.size) return
  const site = Number(relId(page.site))
  const {docs} = await req.payload.find({req,collection:'media',depth:0,overrideAccess:false,
    where:{and:[{id:{in:[...images]}},{site:{equals:site}}]},pagination:false,limit:0,
    select:{site:true,visibility:true,category:true,purpose:true,mimeType:true}})
  if (docs.length !== images.size || docs.some(m => !images.has(m.id) || Number(relId(m.site))!==site ||
      m.visibility !== 'public' || m.purpose !== 'editorial' || !['photo','brand'].includes(String(m.category)) ||
      !['image/png','image/jpeg','image/webp'].includes(String(m.mimeType)))) bad('只能使用本站已公开的编辑图片。')
}

/** Reserved independently of path aliases. The live edition and latest draft
 * may each hold an issue number until the same transaction replaces the live one. */
export async function claimIssue(req: PayloadRequest, site: number, pageId: number, page: Row) {
  const db = await database(req)
  const owner = 'issue/' + pageId
  const prefix = 'issue:' + site + ':'
  const key = page.featureKind === 'journalIssue' ? prefix + page.issueYear + ':' + page.issueNumber : ''
  if (key) {
    const conflict = await firstRow(db, sql`SELECT 1 FROM pages WHERE site_id=${site} AND id<>${pageId}
      AND feature_kind='journalIssue' AND issue_year=${page.issueYear} AND issue_number=${page.issueNumber}
      UNION ALL SELECT 1 FROM _pages_v WHERE latest=1 AND version_site_id=${site} AND parent_id<>${pageId}
      AND version_feature_kind='journalIssue' AND version_issue_year=${page.issueYear}
      AND version_issue_number=${page.issueNumber} LIMIT 1`)
    if (conflict) throw new BuilderStoreError('PATH_TAKEN')
    const row = await firstRow(db, sql`INSERT INTO route_claims(site_id,path,kind,owner_key,normalized_key)
      VALUES(${String(site)},${'/'+page.slug},'issue',${owner},${key})
      ON CONFLICT(normalized_key) DO UPDATE SET path=excluded.path WHERE owner_key=excluded.owner_key RETURNING id`)
    if (!row) throw new BuilderStoreError('PATH_TAKEN')
  }
  await db.run(sql`DELETE FROM route_claims WHERE owner_key=${owner} AND normalized_key<>${key}
    AND NOT EXISTS (SELECT 1 FROM pages WHERE id=${pageId} AND _status='published' AND feature_kind='journalIssue'
      AND route_claims.normalized_key=(${prefix}||issue_year||':'||issue_number))`)
}
