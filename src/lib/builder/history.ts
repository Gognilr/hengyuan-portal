import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { CommandError, documentById, fail, id, needsBilingualGuard, record, requireGrant, scoped, type Obj } from './command-utils'
import { pageDraft, pageRestoreData, siteDraft } from './draft'
import { restoreAppearance } from './operation-scope'
import { compareNavigation, navigationCandidate } from './navigation-release'
import { isBrandIdentity } from '../design/brand-contract'
import { getRevision } from './store'
import { chineseRestore, imageRestore } from './chinese-restore'

const labels: Record<string,string> = {
  title: '标题', slug: '路径', pageRole: '页面角色', leadMode: '首屏', layout: '页面区块',
  pageHero: '横幅', seo: '搜索摘要', intakePlacement: '受理位置', theme: '主题', themeVersion: '主题版本',
  colorMode: '配色方式', brandPrimary: '品牌主色', brandAccent: '强调色', shell: '外壳', brandIdentity: '品牌标志',
}

const localizedLabels: Record<string,string> = {
  '/title':'标题', '/pageHero/eyebrow':'栏目眉标', '/pageHero/summary':'子页导语',
  '/seo/metaTitle':'搜索标题', '/seo/metaDescription':'搜索摘要', '/seo/metaKeywords':'关键词',
}

function describe(v: unknown) {
  if (isBrandIdentity(v)) {
    const label = (ref: string) => ref === 'text' ? '本站简称' :
      (ref.includes(':asset:') ? '原标' : '素材 #' + ref.split(':')[3] + ' v' + ref.split(':')[4]) +
      (ref.endsWith(':dark') ? ' · 深底' : ' · 白底')
    return '页眉 ' + label(v.header) + '，页脚 ' + label(v.footer)
  }
  if (v == null || v === '') return '未设置'
  if (typeof v === 'string' || typeof v === 'number') return String(v).slice(0, 120)
  if (Array.isArray(v)) {
    const names = v.map(entry => labelsForType(record(entry).blockType)).slice(0, 8)
    return v.length + ' 个区块 · ' + names.join(' / ') + (v.length > names.length ? '…' : '')
  }
  return '字段组（' + Object.keys(record(v)).length + ' 项）'
}
function labelsForType(type: unknown) {
  const known: Record<string,string> = { intro:'导语', richText:'正文', mediaFigure:'图片', contactInfo:'联系方式', contentList:'列表' }
  return typeof type === 'string' && Object.hasOwn(known, type) ? known[type] : '原生区块'
}
function differences(doc: Obj, patch: Obj) {
  return Object.entries(patch).filter(([name, value]) => !isDeepStrictEqual(doc[name], value))
    .map(([name, value]) => ({
      label: labels[name] ?? name, current: describe(doc[name]), historical: describe(value),
    }))
}

/** This is a summary, not a bearer grant. Restore resolves the same site's
 * version and relations again, in a separate write transaction with CAS. */
export async function history(req: PayloadRequest, siteId: string, scope: string, objectId: string) {
  if (scope !== 'page' && scope !== 'appearance' && scope !== 'navigation') fail('NOT_FOUND')
  const page = scope === 'page'
  if (!page && siteId !== objectId) fail('NOT_FOUND')
  requireGrant(req, siteId, page ? 'page' : 'site', 'restore', objectId)
  if (scope === 'navigation') requireGrant(req,siteId,'site','configure')
  const site = await documentById(req, 'site', siteId)
  const current = page ? await documentById(req, 'page', objectId) : await documentById(req, 'site', siteId, 'all')
  if (page && String(current.site) !== siteId) fail('NOT_FOUND')
  const all = page && await needsBilingualGuard(req, site)
    ? await documentById(req, 'page', objectId, 'all') : undefined
  const baseRevision = await getRevision(req, page ? 'page' : 'site', objectId)
  const rows = await req.payload.findVersions({
    ...scoped(req, page && !all ? 'zh' : 'all'), collection: page ? 'pages' : 'sites',
    where: { parent: { equals: +objectId } }, sort: '-id', limit: 20,
  })
  const versions = []
  const live = scope === 'navigation' ? await documentById(req,'site',siteId,'all',false) : undefined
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
          for (const {label,before,after} of changes) fields.push({label,current:before,historical:after})
          if (!fields.length) unavailable.push('与当前草稿没有可恢复的差异')
        }
      } catch (err) {
        if (!(err instanceof CommandError) || !['NOT_FOUND','FORMAT','INVALID_PLAN'].includes(err.code)) throw err
        unavailable.push('历史菜单或目标已不可用，请先核对')
      }
      versions.push({ versionId:id(String(row.id)),siteId,objectId,scope,baseRevision,fields,unavailable,
        title:'导航' + (historical._status === 'published' ? ' · 发布版' : ' · 草稿'),
        createdAt:row.createdAt,author:'原记录未注明' })
      continue
    }
    const zh = all ? chineseRestore(all, historical) : undefined
    const pictures = all && !zh ? imageRestore(all,historical,current) : undefined
    const patch = all ? zh?.changes ?? pictures?.changes ?? {} : page ? pageRestoreData(historical) : restoreAppearance(current, historical).changes
    const fields = pictures ? pictures.fields : zh ? zh.fields.map(({ path, current, historical }) => ({
      label: '中文 · ' + (localizedLabels[path] ?? path), current, historical,
    })) : differences(current, patch)
    const unavailable: string[] = []
    if (all && !zh && !pictures) unavailable.push('英文、共享内容或未完整翻译的字段存在差异')
    else if (!fields.length) unavailable.push('与当前草稿没有可恢复的差异')
    if (!unavailable.length) try {
      if (page) await pageDraft(req, site, current, patch, 'zh', true)
      else await siteDraft(req, site, patch)
    } catch (err) {
      if (!(err instanceof CommandError) || !['FORMAT','INVALID_PLAN','PATH_TAKEN','SCOPE_VIOLATION'].includes(err.code)) throw err
      unavailable.push(err.issues.find(issue => issue.path === '/site/brandIdentity')?.message ??
        (err.code === 'SCOPE_VIOLATION' ? err.issues[0]?.message ?? '恢复需要本站页面编排权限。' :
          err.code === 'PATH_TAKEN' ? '历史地址已被其他页面或跳转规则占用' : '历史字段或引用已不可用，请先核对'))
    }
    versions.push({
      ...(zh && !unavailable.length ? { restoreLocale: 'zh' } : {}),
      ...(pictures && !unavailable.length ? { restoreImages: true } : {}),
      versionId: id(String(row.id)), siteId, objectId, scope, baseRevision, fields, unavailable,
      title: (page ? '页面' : '外观') + (historical._status === 'published' ? ' · 发布版' : ' · 草稿'),
      createdAt: row.createdAt, author: '原记录未注明',
    })
  }
  return { versions }
}
