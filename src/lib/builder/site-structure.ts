import { createHmac, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { can, hasPlatform, policyVersion, siteIds } from '../../access/policy'
import { resolveDesign } from '../design/resolve'
import { records } from '../design/text'
import { resolveBlockMotion } from '../motion/options'
import { industryPagePath } from '../site/routes'
import { documentById, fail, fields, id, positive, scoped, type Obj } from './command-utils'
import { paragraphs } from './compile'
import { structurePlan, type SiteStructure, type StructureBlock } from './site-structure-contract'
import type { SitePlanV1 } from './site-plan-contract'
import { getRevision } from './store'

type Target = { to: string; label: string }
type LinkTo = (value: unknown) => Target | undefined
const oneDay = 86400000
const invalid = (message: string) => fail('INVALID_PLAN', '/copyFrom', message)
const stale = () => fail('STALE', '/copyFrom', '来源版本或授权已变化，请重新选择来源并核对结构。')
const pick = <T extends string>(value: unknown, fallback: T, ...choices: T[]): T =>
  choices.find(choice => choice === value) ?? fallback

export function canCopyStructure(user: unknown, siteId: string) {
  // Single-page and language-only grants cannot enumerate a site's structure.
  return hasPlatform(user, 'site.create') && can(user, 'read', siteId, 'sites', siteId) &&
    can(user, 'read', siteId, 'pages')
}

export async function structureSources(req: PayloadRequest) {
  if (!hasPlatform(req.user, 'site.create')) fail('DENIED')
  const allowed = siteIds(req.user).filter(site => canCopyStructure(req.user, String(site)))
  if (!allowed.length) return { sources: [] }
  const rows = await req.payload.find({ ...scoped(req), collection: 'sites', draft: true,
    where: { and: [{ designVersion: { equals: 'v1' } }, { id: { in: allowed } }] },
    select: { name: true, designVersion: true, theme: true, themeVersion: true },
    pagination: false, limit: 0, sort: 'id' })
  return { sources: rows.docs.filter(site => allowed.includes(site.id) && resolveDesign(site).kind === 'v1')
    .map(site => ({ id: String(site.id), name: site.name || '站点 ' + site.id })) }
}

// No source identifiers, labels, HTML, file references or arbitrary JSON
// cross the boundary. References are converted to keys in this projection.
function slot(row: Readonly<Obj>, target: LinkTo): StructureBlock | undefined {
  if (row.version !== 1) return
  const style = { hidden: row.hidden === true, tone: pick(row.tone, 'inherit', 'light', 'dark'),
    density: pick(row.density, 'inherit', 'normal', 'airy', 'compact'),
    motion: resolveBlockMotion(row.motion,row.blockType,row.variant,row.source).motion?.key ?? 'off' as const }
  switch (row.blockType) {
    case 'intro': {
      const variant = pick(row.variant, 'text', 'split', 'locations')
      if (variant === 'locations') {
        const side = (key: string) => target(records(row.locations).find(item => item.key === key)?.targetPageId)?.to
        return { ...style, type: 'intro', variant, left: side('left'), right: side('right') }
      }
      return { ...style, type: 'intro', variant, target: target(row.targetPageId)?.to }
    }
    case 'richText': return { ...style, type: 'richText', variant: 'reading' }
    case 'mediaFigure': return { ...style, type: 'mediaFigure', variant: pick(row.variant, 'wide', 'portrait') }
    case 'contactInfo': return { ...style, type: 'contactInfo', variant: pick(row.variant, 'inline', 'columns') }
    case 'contentList': {
      const source = pick(row.source, 'manual', 'pages', 'products', 'news', 'procurement')
      const items = source === 'manual' ? records(row.items).flatMap(item => target(item.pageId) ?? []) : []
      if (items.length > 12) return invalid('单个手工列表最多复用 12 个站内目标。')
      const limit = typeof row.limit === 'number' && Number.isInteger(row.limit) && row.limit >= 1 && row.limit <= 12 ? row.limit : 6
      return { ...style, type: 'contentList', variant: pick(row.variant, 'rows', 'gallery'), source, limit, items }
    }
  }
}

export async function readStructure(req: PayloadRequest, siteId: string, expiresAt = Date.now() + oneDay): Promise<SiteStructure> {
  if (!canCopyStructure(req.user, siteId)) fail('DENIED')
  const site = await documentById(req, 'site', siteId)
  const design = resolveDesign(site)
  if (design.kind !== 'v1') fail('DENIED')
  const revision = await getRevision(req, 'site', siteId)
  const result = await req.payload.find({ ...scoped(req), collection: 'pages', draft: true,
    where: { site: { equals: +siteId } }, pagination: false, limit: 0, sort: 'id',
    select: { site: true, pageRole: true, isHome: true, slug: true, featureKind: true, tourStops: true,
      layout: true, leadMode: true } })
  const targets = new Map<number, Target>()
  const versions: [number, number][] = []
  let excluded = 0
  const pages: SiteStructure['pages'] = []
  const layouts: unknown[] = []
  for (const page of result.docs) {
    if (page.site !== +siteId || !can(req.user, 'read', siteId, 'pages', page.id)) fail('DENIED')
    if (industryPagePath(page.slug, page)) { excluded++; continue }
    if (Boolean(page.isHome) !== (page.pageRole === 'home')) return invalid('请先核对来源网站的首页。')
    const role = pick(page.pageRole, 'standard', 'feature', 'contact', 'home')
    const key = role === 'home' ? 'home' : 'page-' + (pages.length + 1)
    const label = role === 'home' ? '首页' :
      ({ standard: '页面', feature: '专题页', contact: '联系页' })[role] + ' ' + (pages.length + 1)
    const leadMode = pick(page.leadMode, 'none', 'auto', 'story', 'finder', 'split', 'gallery')
    targets.set(page.id, { to: key, label })
    pages.push({ key, slug: key, title: label, role, leadMode, blocks: [] })
    layouts.push(page.layout)
    if (pages.length > 24) return invalid('起步结构最多支持 24 个页面，请先调整来源或改用其他建站方式。')
    versions.push([page.id, await getRevision(req, 'page', page.id)])
  }
  if (pages.filter(page => page.role === 'home').length !== 1) return invalid('来源网站需要一个可用首页。')
  const target: LinkTo = value => {
    if (value == null) return
    const key = positive(value)
    if (targets.has(key)) return targets.get(key)
    if (!result.docs.some(page => page.id === key)) fail('SCOPE_VIOLATION', '/copyFrom', '来源包含不属于本站的页面引用。')
  }
  for (const [i, layout] of layouts.entries()) {
    for (const row of records(layout)) {
      const block = slot(row, target)
      if (block) pages[i].blocks.push(block)
      else excluded++
    }
    if (pages[i].blocks.length > 24) return invalid('单页最多复用 24 个区段。')
  }
  const menu = (row: Readonly<Obj>) => {
    const link = row.targetKind === 'page' && !row.hidden && target(row.pageId)
    if (!link) excluded++
    return link || undefined
  }
  const navigation = records(site.navigation).flatMap(row => {
    const link = menu(row)
    if (!link) return []
    const children = records(row.children).flatMap(child => menu(child) ?? [])
    if (children.length > 8) return invalid('每组最多复用 8 个二级菜单。')
    return [{ ...link, children }]
  })
  if (navigation.length > 12) return invalid('最多复用 12 个主菜单。')
  const starter = pick(site.starterKey, 'brand', 'blank', 'catalog', 'services')
  const shape = { revision, pages, navigation, excluded, theme: design.theme,
    starter: starter === 'blank' && pages.length > 1 ? 'brand' as const : starter }
  // Bind the proposal to this actor and all participating versions. A new
  // authenticated session can still resume the same actor's prepared request.
  const basis = createHmac('sha256', req.payload.secret).update('qy/structure/v1\0')
    .update(JSON.stringify([req.user!.id, policyVersion(req.user), siteId, expiresAt, versions, shape])).digest('hex')
  return { ...shape, copyFrom: { siteId, expiresAt, basis } }
}

export async function resolveStructure(req: PayloadRequest, input: unknown, plan: SitePlanV1) {
  const ref = fields(input, ['siteId', 'expiresAt', 'basis'])
  const siteId = id(ref.siteId)
  const expiresAt = positive(ref.expiresAt)
  if (expiresAt <= Date.now() || expiresAt > Date.now() + oneDay) stale()
  const structure = await readStructure(req, siteId, expiresAt)
  if (expiresAt <= Date.now() || ref.basis !== structure.copyFrom.basis) stale()
  const omit = structure.pages.filter(page => !plan.pages.some(p => p.key === page.key)).map(page => page.key)
  if (!isDeepStrictEqual(plan, structurePlan(structure, plan.site, omit))) {
    fail('SCOPE_VIOLATION', '/copyFrom', '只可选择获准页面和新站设置，不能加入原站内容、素材或其他引用。')
  }
  return structure
}

export function emptyLayout(structure: SiteStructure, key: string, ids: Map<string, number>) {
  const page = structure.pages.find(row => row.key === key)
  if (!page) fail('STALE')
  const destination = (target?: string) => target && ids.has(target) ? { targetPageId: ids.get(target) } : {}
  return page.blocks.map(block => {
    const base = { blockType: block.type, blockKey: 'slot-' + randomUUID(), version: 1,
      variant: block.variant, hidden: block.hidden, tone: block.tone, density: block.density,
      motion: { key: block.motion, version: 1, mobile: 'reduce' } }
    switch (block.type) {
      case 'intro': return block.variant === 'locations' ? { ...base, locations: [
        { key: 'left', title: {}, ...destination(block.left) }, { key: 'right', title: {}, ...destination(block.right) },
      ] } : { ...base, ...destination(block.target) }
      case 'richText': return { ...base, body: paragraphs('') }
      case 'contentList': return { ...base, source: block.source, limit: block.limit,
        items: block.items.filter(item => ids.has(item.to)).map(item => ({ label: item.label, pageId: ids.get(item.to) })) }
      default: return base
    }
  })
}
