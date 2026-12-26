import type { PayloadRequest } from 'payload'
import { withHistoryRead } from '../../access/tenantAccess'
import { CommandError, documentById, fail, id, needsBilingualGuard, record, scoped, type Obj } from './command-utils'
import { historyReadOnly } from './history-access'
import { recoverySummary } from './history-restore'
import { compareNavigation, navigationCandidate } from './navigation-release'
import { restoreAppearance } from './operation-scope'
import { versionAuthors } from './publication-authors'
import { publicationFields, publicationReferences, summaryText } from './publication-fields'
import { getRevision } from './store'

// A history-only user gets the contrast for this target. Do not grant the
// page editor, resolve private dependencies or simulate a restoration.
function readOnlyFields(scope:'page'|'appearance'|'navigation',current:Obj,historical:Obj,bilingual:boolean) {
  if (scope === 'navigation') {
    return compareNavigation(current.navigation,historical.navigation).navigationChanges.map(({path,label,before,after}) => {
      const hidden = path.endsWith('/targetKind') || path.endsWith('/href') &&
        [before,after].some(value => /^(?:[a-z]+:|\/\/)|[?#]/i.test(value))
      return { label,current:hidden ? '当前去向' : summaryText(before),historical:hidden ? '不同的历史去向' : summaryText(after) }
    })
  }
  const after = scope === 'page' ? historical : { ...current,...restoreAppearance(current,historical).changes }
  const fields = publicationFields(scope,current,after,'zh')
  if (bilingual) fields.push(...publicationFields(scope,current,after,'en').filter(f => f.locale === 'en'))
  return fields.map(({label,before,after}) => ({label,current:before,historical:after}))
}

/** This is a summary, not a bearer grant. Restore resolves the same site's
 * version and relations again, in a separate write transaction with CAS. */
export async function history(req: PayloadRequest, siteId: string, scope: string, objectId: string) {
  if (scope !== 'page' && scope !== 'appearance' && scope !== 'navigation') fail('NOT_FOUND')
  const page = scope === 'page'
  const readOnly = historyReadOnly(req,siteId,scope,objectId)
  const site = await documentById(req, 'site', siteId)
  async function pageSource(locale:'zh'|'all') {
    if (!readOnly) return documentById(req,'page',objectId,locale)
    const doc = await withHistoryRead(req,siteId,'pages',() => req.payload.findByID({
      ...scoped(req,locale),collection:'pages',id:+objectId,draft:true,disableErrors:true,
    }))
    if (!doc || String(doc.id) !== objectId || String(doc.site) !== siteId) fail('NOT_FOUND')
    return record(doc)
  }
  const all = page && await needsBilingualGuard(req, site) ? await pageSource('all') : undefined
  const current = page ? readOnly && all ? all : await pageSource('zh') : await documentById(req,'site',siteId,'all')
  if (page && (String(current.site) !== siteId || all && String(all.site) !== siteId)) fail('NOT_FOUND')
  const baseRevision = await getRevision(req, page ? 'page' : 'site', objectId)
  const rows = await withHistoryRead(req,siteId,page ? 'pages' : 'sites',() => req.payload.findVersions({
    ...scoped(req, page && !all ? 'zh' : 'all'), collection: page ? 'pages' : 'sites',
    where: { parent: { equals: +objectId } }, sort: '-id', limit: 20,
  }))
  const authors = await versionAuthors(req,siteId,page ? 'page' : 'site',objectId,rows.docs.map(row => String(row.id)))
  const references = page && !readOnly ? await publicationReferences(req,siteId,[current,...rows.docs.flatMap(row =>
    String(row.parent) === objectId && row.version ? [record(row.version)] : [])],'zh') : undefined
  const versions = []
  const live = !readOnly && scope === 'navigation' ? await documentById(req,'site',siteId,'all',false) : undefined
  const menus = new Map<string,Awaited<ReturnType<typeof navigationCandidate>>>()
  async function resolveMenu(site:Obj, tree:unknown) {
    const key = JSON.stringify(tree)
    const known = menus.get(key)
    if (known) return known
    const result = await navigationCandidate(req,site,current,tree,{})
    menus.set(key,result)
    return result
  }
  for (const row of rows.docs) {
    if (String(row.parent) !== objectId || !row.version) continue
    const historical = record(row.version)
    if (page ? String(historical.site) !== siteId : historical.designVersion !== 'v1') continue
    const versionId = id(String(row.id))
    const identity = { versionId,siteId,objectId,scope,baseRevision,createdAt:row.createdAt,...(readOnly && {readOnly:true}),
      author:authors.get(versionId) ?? '原记录未注明' }
    if (historical._status !== 'draft' && historical._status !== 'published') {
      versions.push({...identity,title:'历史状态未注明',fields:[],unavailable:['无法确认该版本的内容状态，请在现有草稿中重新编辑。']})
      continue
    }
    if (readOnly) {
      const label = page ? '页面' : scope === 'navigation' ? '导航' : '外观'
      versions.push({ ...identity,fields:readOnlyFields(scope,current,historical,!!all),unavailable:[],
        title:label + (historical._status === 'published' ? ' · 发布版' : ' · 草稿') })
      continue
    }
    if (live) {
      const unavailable: string[] = []
      const fields: {label:string;current:string;historical:string}[] = []
      if (live.siteStatus !== 'active' || live._status !== 'published') unavailable.push('站点当前未开放')
      else try {
        // Appearance, contact and other edits can share one immutable menu.
        // Reuse that resolution only within this transaction's history read.
        const candidate = await resolveMenu(live,historical.navigation)
        const blocked = candidate.issues.find(issue => issue.severity === 'error')
        if (blocked) unavailable.push(blocked.message)
        else {
          const prior = await resolveMenu(live,current.navigation)
          const changes = compareNavigation(prior.navigation,candidate.navigation).navigationChanges
          for (const {label,before,after} of changes) fields.push({label,current:summaryText(before),historical:summaryText(after)})
          if (!fields.length) unavailable.push('与当前草稿没有可恢复的差异')
        }
      } catch (err) {
        if (!(err instanceof CommandError) || !['NOT_FOUND','FORMAT','INVALID_PLAN'].includes(err.code)) throw err
        unavailable.push('历史菜单或目标已不可用，请先核对')
      }
      versions.push({ ...identity,fields,unavailable,
        title:'导航' + (historical._status === 'published' ? ' · 发布版' : ' · 草稿') })
      continue
    }
    const summary = await recoverySummary(req,site,page ? 'page' : 'appearance',current,historical,all,references)
    versions.push({
      ...identity,...summary,
      title: (page ? '页面' : '外观') + (historical._status === 'published' ? ' · 发布版' : ' · 草稿'),
    })
  }
  return { versions }
}
