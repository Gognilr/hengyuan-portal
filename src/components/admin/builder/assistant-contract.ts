import fixture from '../../../../docs/v2/plan/data/site-plan.example.json'
import { parseSitePlan } from '../../../lib/builder/site-plan-contract'
import { planOffline, type LayoutReference } from '../../../lib/builder/offline/planner'
import { fixedEnglish } from '../../../lib/builder/offline/policy'
import type {
  BuilderReply, BuilderRequest, Issue, PageSnapshot, PageSummary, SiteContext, SitePlanV1, Starter, Theme,
} from './contracts'
import { api, isObject, issuesOf, validSegment } from './transport'
import { defaultIntent, invalidField, type Intent } from './starter'

export const sampleBrief = '为虚构的砾川空间事务所制作中文站，突出项目与联系，采用人文画册，无图'
export const requirementNames = {
  text: '正文', 'no-image': '无图排版', contact: '联系页', products: '产品目录', 'project-index': '项目索引',
}
export type Need = keyof typeof requirementNames
export type Purpose = 'create' | 'reference'
export type Form = {
  name: string; shortName: string; slug: string
  audience: string; brief: string; starter: Starter | ''; theme: Theme | ''
  requirements: Need[]; key: string; device: 'desktop' | 'mobile'; sample: boolean
}
export const emptyForm: Form = {
  name: '', shortName: '', slug: '', audience: '', brief: '', starter: '', theme: '',
  requirements: [], key: '', device: 'desktop', sample: false,
}
export type UndoRecord = { siteId: string; pageId: string; revision: number; requestId: string }
export type PageGoal = {
  kind: 'page'; site: SiteContext; current: PageSummary; snapshot: PageSnapshot
  sourceTitle?: string; blockKey?: string; undo?: UndoRecord
}
export type Goal = { kind: 'new'; mode: Purpose } | PageGoal
type Lock =
  | { kind: 'site'; mode: Purpose; input: Form }
  | { kind: 'layout'; index: number; before: 'rows' | 'gallery'; after: 'rows' | 'gallery' }
  | { kind: 'translation'; title: string }
export type Prompt = { command: BuilderRequest; path: string; base: number; lock: Lock }
export type Reference = {
  key: string; owner: string; grantVersion: string; expiresAt: string; device: Form['device']
  purpose: 'new-site'; scope: 'layout'; tone: 'light' | 'dark'; index: 'gallery' | 'rows'
  usedTone: boolean; usedIndex: boolean
}
export type Candidate = {
  ticket: string; expires: number; unverified: string[]; issues: Issue[]
  plan?: SitePlanV1; source?: Reference
}

export function manualSeed(form: Form, plan?: SitePlanV1): Intent {
  if (form.sample) return defaultIntent
  return {
    ...defaultIntent, name: form.name, shortName: form.shortName, slug: form.slug,
    starter: form.starter || plan?.site.starterKey ||
      (form.requirements.includes('products') ? 'catalog' : form.requirements.includes('project-index') ? 'services' : 'brand'),
    theme: plan?.site.theme ?? (form.theme || defaultIntent.theme),
  }
}

function createFields(form: Form) {
  return {
    name: form.name.trim(), slug: form.slug, requirements: form.requirements,
    ...(form.shortName.trim() ? { shortName: form.shortName.trim() } : {}),
    ...(form.theme ? { theme: form.theme } : {}), ...(form.starter ? { starterKey: form.starter } : {}),
  }
}

function describe(form: Form) {
  return form.sample ? sampleBrief : (form.audience.trim() ? '受众：' + form.audience.trim() + '。' : '') + form.brief.trim()
}

export function buildPrompt(goal: Goal, form: Form): Prompt | string {
  function prompt(mode: string, brief: string, path: string, base: number, lock: Lock, target: object, sourceKeys: string[] = []): Prompt {
    return { path, base, lock, command: { method: 'POST', path: api + '/assist/preview',
      body: { mode, brief, sourceKeys, target, allowPaths: [path] } } }
  }
  if (goal.kind === 'new') {
    const { mode } = goal
    const reference = mode === 'reference'
    const lock: Lock = { kind: 'site', mode, input: form }
    if (form.sample && !reference) return prompt(mode, sampleBrief, '/plan', 0, lock, {})
    const invalid = invalidField(manualSeed(form))
    if (invalid) return invalid.text
    const brief = describe(form)
    if (!form.brief.trim() || Array.from(brief).length > 2000) return '请填写建站目标，受众和目标合计不超过 2000 字。'
    if (reference && !validSegment(form.key)) return '请提供有效的预登记授权键，不能填网址或文件。'
    return prompt(mode, brief, '/plan', 0, lock,
      { ...createFields(form), ...(reference ? { device: form.device } : {}) }, reference ? [form.key] : [])
  }
  const { site, current, snapshot, sourceTitle, undo, blockKey } = goal
  const target = { siteId: site.id, pageId: current.id, baseRevision: snapshot.revision }
  if (site.id !== current.siteId || current.id !== snapshot.id || current.siteId !== snapshot.siteId ||
      current.revision !== snapshot.revision || !site.permissions.edit) return '编辑范围或版本已改变，请重新进入此页。'
  if (snapshot.locale === 'en') {
    if (!site.locales.includes('en') || snapshot.fields.title !== '') return '仅可为尚未填写的英文标题提供建议，现有内容请手工编辑。'
    const title = fixedEnglish(sourceTitle)
    if (!title) return '这个标题不在离线通用词表内。品牌、单位、数值和链接请手工核对后录入。'
    return prompt('translate', '仅补全当前页面缺少的英文标题', '/title', snapshot.revision,
      { kind: 'translation', title }, { ...target, locale: 'en' })
  }
  const layout = snapshot.fields.layout
  const index = layout.findIndex(b => b.blockKey === 'projects')
  const block = layout[index]
  if (current.role !== 'home' || current.slug !== 'home' || !snapshot.editableLayout || blockKey !== 'projects' ||
      !block || !block.id || block.blockType !== 'contentList' || block.version !== 1 ||
      layout.filter(b => b.blockKey === 'projects').length !== 1) {
    return '局部改版仅支持选中首页的项目索引。其他位置请直接编辑。'
  }
  const reverse = block.variant === 'gallery'
  if (!reverse && block.variant !== 'rows') return '仅支持从列表改为图廊。'
  if (reverse && (!undo || undo.siteId !== site.id || undo.pageId !== current.id ||
      undo.revision !== snapshot.revision)) return '助手只允许撤销本人刚采用的版式，其他图廊请手工调整。'
  return prompt('revise', reverse ? '仅撤销刚采用的项目图廊' : '仅把首页项目列表换作图廊',
    '/layout/' + index + '/variant', snapshot.revision,
    { kind: 'layout', index, before: reverse ? 'gallery' : 'rows', after: reverse ? 'rows' : 'gallery' },
    { ...target, blockKey, ...(reverse && undo ? { undoRequestId: undo.requestId } : {}) })
}

function referenceOf(value: unknown, form: Form, now: number): value is Reference {
  return isObject(value) && value.scope === 'layout' && value.purpose === 'new-site' && value.key === form.key &&
    typeof value.owner === 'string' && !!value.owner.trim() && value.owner.length <= 80 &&
    typeof value.grantVersion === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value.grantVersion) &&
    typeof value.expiresAt === 'string' && Date.parse(value.expiresAt) > now && value.device === form.device &&
    (value.tone === 'light' || value.tone === 'dark') && (value.index === 'gallery' || value.index === 'rows') &&
    typeof value.usedTone === 'boolean' && typeof value.usedIndex === 'boolean'
}

function same(a: unknown, b: unknown) {
  const stable = (v: unknown) => JSON.stringify(v, (_, item: unknown) => isObject(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item)
  return stable(a) === stable(b)
}

// Independently reproduce the allowed recipe before displaying an adoption
// control. A well-shaped but different page, changed source or extra field
// must not be accepted. A projection is never treated as a permission grant.
function checkedRecipe(lock: Extract<Lock, { kind: 'site' }>, raw: unknown, unverified: string[], index: number, now: number) {
  const { input, mode } = lock
  if (mode === 'create' && raw !== undefined) return
  if (input.sample) {
    if (mode !== 'create' || index !== 0 || !same(unverified, ['/site/name','/pages'])) return
    return { plan: fixture, source: undefined }
  }
  let source: Reference | undefined
  let grants: LayoutReference[] = []
  if (mode === 'reference') {
    if (!referenceOf(raw, input, now)) return
    source = raw
    grants = [{ key: source.key, active: true, scope: 'layout', expiresAt: Date.parse(source.expiresAt),
      device: source.device, layout: { index: source.index, tone: source.tone } }]
  }
  const result = planOffline({ ...createFields(input), brief: describe(input), ...(source ? { referenceKey: source.key } : {}) },
    source ? { now, grants, device: source.device } : undefined)
  if (result.state !== 'review' || (source && (result.rationale.usedIndex !== source.usedIndex ||
    result.rationale.usedTone !== source.usedTone))) return
  const expected = result.candidates[index]
  if (expected && same(expected.unverified, unverified)) return { plan: expected.plan, source }
}

/** Tickets are in-memory only. A valid server receipt is still required for every save. */
export function readCandidates(reply: BuilderReply, prompt: Prompt, now: number): Candidate[] | undefined {
  const { body } = reply
  const { lock, path, base } = prompt
  const count = lock.kind === 'site' && !lock.input.sample ? 2 : 1
  if (reply.status !== 200 || !isObject(body) || body.offline !== true ||
      !Array.isArray(body.candidates) || body.candidates.length !== count) return
  const results: Candidate[] = []
  for (const [i, value] of body.candidates.entries()) {
    if (!isObject(value) || value.estimatedCost !== 0 || typeof value.candidateId !== 'string' ||
      !/^[A-Za-z0-9_-]{40,8192}$/.test(value.candidateId) || value.baseRevision !== base ||
      results.some(item => item.ticket === value.candidateId) || typeof value.expiresAt !== 'string' ||
      !Array.isArray(value.diff) || value.diff.length !== 1 || !Array.isArray(value.unverified) ||
      !value.unverified.every((v: unknown) => typeof v === 'string')) return
    const issues = issuesOf(value)
    const expires = Date.parse(value.expiresAt)
    const change: unknown = value.diff[0]
    if (!issues || !Number.isFinite(expires) || expires <= now || expires > now + 16 * 60_000 ||
        !isObject(change) || change.path !== path || Object.keys(change).length !== 3 ||
        !Object.hasOwn(change, 'before') || !Object.hasOwn(change, 'after')) return
    const candidate: Candidate = { ticket: value.candidateId, expires, issues, unverified: value.unverified }
    if (lock.kind === 'site') {
      const expected = checkedRecipe(lock, value.source, candidate.unverified, i, now)
      if (!expected || change.before !== null || !same(expected.plan, value.plan)) return
      const parsed = parseSitePlan(JSON.stringify(value.plan))
      if (!parsed.ok || !same(change.after, parsed.summary)) return
      candidate.plan = parsed.plan
      candidate.source = expected.source
      if (candidate.source) candidate.expires = Math.min(candidate.expires, Date.parse(candidate.source.expiresAt))
      if (i && !same(candidate.source, results[0].source)) return
    } else {
      if (value.plan !== undefined || value.source !== undefined) return
      if (lock.kind === 'layout') {
        if (change.before !== lock.before || change.after !== lock.after || candidate.unverified.length) return
      } else if (!(change.before === null || change.before === '') ||
        change.after !== lock.title || !same(candidate.unverified, ['/title'])) return
    }
    results.push(candidate)
  }
  return results
}

export function adoption(candidate: Candidate, prompt: Prompt, requestId: string): BuilderRequest {
  return { method: 'POST', path: api + '/assist/apply', body: {
    requestId, candidateId: candidate.ticket, baseRevision: prompt.base, selectedPaths: [prompt.path],
  } }
}
