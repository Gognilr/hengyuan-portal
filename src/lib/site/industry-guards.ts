import { isDeepStrictEqual } from 'node:util'
import { sql } from '@payloadcms/db-sqlite'
import { APIError, type CollectionBeforeChangeHook, type PayloadRequest } from 'payload'
import { database, BuilderStoreError, firstRow, isBuilderTransaction } from '../builder/store'
import { featureIds } from '../builder/feature-contract'
import { validApplicationForms } from '../builder/special-contract'
import { relId } from '../trust/records'
import { validGradeCode } from './materials/grade-matrix'
import { specialPage, validSlug } from './routes'
import { issueIdentity } from './journal'
import { fail } from '../builder/command-utils'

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
          !isDeepStrictEqual(previous.indicator,row.indicator) ||
          (previous.unit ?? null) !== (row.unit ?? null) || (previous.method ?? null) !== (row.method ?? null) ||
          !isDeepStrictEqual(previous.gradeValues ?? [],row.gradeValues ?? [])) {
        bad('旧指标的名称、顺序、原值、单位和方法只读。新指标请选择按牌号编码。')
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
  if (journal && (!issueIdentity(page) ||
      !page.slug?.startsWith('journal/') || !validSlug(page.slug.slice(8)))) {
    bad('请填写总期号或完整的年度期号，并使用期刊详情地址。')
  }
  const present = (v:unknown) => v != null && v !== ''
  const localized = (v:unknown) => v && typeof v === 'object' ? Object.values(v).some(present) : present(v)
  // Rows predating the selection guide have no new fields. Preserve them
  // until an explicit P07 edit, without attaching defaults to unrelated pages.
  if (present(page.applicationForms) || present(page.applicationSource) || localized(page.applicationBody)) {
    if (specialPage(page) !== 'application' || page.isHome || !await isBuilderTransaction(req)) {
      bad('选型依据和适用形态只可在本站应用专题中维护。')
    }
    const products = page.relatedProducts ?? []
    if (!featureIds(products) || !validApplicationForms(page.applicationForms ?? [],products)) {
      bad('请保留有效的应用产品关联和对应的交付形态。')
    }
    if (typeof page.applicationSource !== 'string' || !page.applicationSource.trim() ||
        page.applicationSource.length > 500 || /\p{Cc}/u.test(page.applicationSource) || !localized(page.applicationBody)) {
      bad('请填写选型依据和应用说明。')
    }
  }
  if (!journal && ([page.issueYear,page.issueNumber,page.issueTotal,page.coverMedia,page.coverRevision,
    page.journalKey,page.issueDate].some(present) || [page.journalName,page.issueContents].some(localized) ||
    (Array.isArray(page.archivePostIds) ? page.archivePostIds.length : present(page.archivePostIds)))) {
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
  const identity = page.featureKind === 'journalIssue' ? issueIdentity(page) : null
  const own = new Set(identity?.keys.map(k => prefix+k) ?? [])
  const live = await firstRow<Row>(db,sql`SELECT journal_key AS journalKey,issue_year AS issueYear,
    issue_number AS issueNumber,issue_total AS issueTotal FROM pages
    WHERE id=${pageId} AND site_id=${site} AND _status='published' AND feature_kind='journalIssue'`)
  if (live) for (const key of issueIdentity(live)?.keys ?? []) own.add(prefix+key)
  // Include pre-migration editions without claims. Never expose the id or
  // draft title of another editor's record when reporting a conflict.
  if (identity) {
    const others = await db.all<Row>(sql`SELECT id, journal_key AS journalKey,issue_year AS issueYear,
        issue_number AS issueNumber,issue_total AS issueTotal FROM pages
      WHERE site_id=${site} AND id<>${pageId} AND feature_kind='journalIssue'
        AND (_status='published' OR NOT EXISTS (SELECT 1 FROM _pages_v v WHERE v.parent_id=pages.id AND v.latest=1))
      UNION ALL SELECT parent_id,version_journal_key,version_issue_year,version_issue_number,version_issue_total
      FROM _pages_v WHERE latest=1 AND version_site_id=${site} AND parent_id<>${pageId}
        AND version_feature_kind='journalIssue'`)
    const matches = new Set(others.filter(row =>
      issueIdentity(row)?.keys.some(k => identity.keys.includes(k))).map(row => row.id))
    if (matches.size) {
      if (await isBuilderTransaction(req)) fail('PATH_TAKEN','/issueTotal',matches.size > 1
        ? '总号与年度号分别对应不同记录，请核对两期后再处理。'
        : '本站本刊已有相同期号，请在目录中打开原记录补齐资料。')
      throw new BuilderStoreError('PATH_TAKEN')
    }
  }
  for (const key of own) {
    const row = await firstRow(db, sql`INSERT INTO route_claims(site_id,path,kind,owner_key,normalized_key)
      VALUES(${String(site)},${'/'+page.slug},'issue',${owner},${key})
      ON CONFLICT(normalized_key) DO UPDATE SET path=excluded.path WHERE owner_key=excluded.owner_key RETURNING id`)
    if (!row) throw new BuilderStoreError('PATH_TAKEN')
  }
  const retained = sql.join([...own,''].map(key => sql`${key}`),sql`,`)
  await db.run(sql`DELETE FROM route_claims WHERE owner_key=${owner} AND normalized_key NOT IN (${retained})`)
}
