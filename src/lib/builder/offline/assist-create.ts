import fixture from '../../../../docs/v2/plan/data/site-plan.example.json' with { type: 'json' }
import { parseSitePlan } from '../site-plan-contract'
import { CommandError, fail, fields, signature, type Obj } from '../command-utils'
import { planOffline, validAreas, type OfflineBrief } from './planner'
import { layoutGrant } from './policy'
import type { Ticket } from './candidate'

type CreateIntent = Extract<Ticket['intent'], { mode: 'create' | 'reference' }>
const fixedBrief = '为虚构的砾川空间事务所制作中文站，突出项目与联系，采用人文画册，无图'

function denied(): never {
  fail('SCOPE_VIOLATION', '/sourceKeys', '请提供当前账号、设备和目标站点仍有效的布局授权，或手工继续。')
}

function normalize(target: Obj) {
  const { name, shortName, slug, starterKey, theme, requirements } = target
  if (typeof name !== 'string' || typeof slug !== 'string' ||
      (shortName !== undefined && typeof shortName !== 'string') ||
      (starterKey !== undefined && typeof starterKey !== 'string') ||
      (theme !== undefined && typeof theme !== 'string') ||
      (requirements !== undefined && (!Array.isArray(requirements) || requirements.length > 32 ||
        requirements.some(r => typeof r !== 'string' || r.length > 32)))) fail('FORMAT')
  return { name, shortName, slug, starterKey, theme, requirements } satisfies Omit<OfflineBrief,'brief'>
}

export function createOptions(
  mode: 'create'|'reference', target: Obj, brief: string, sourceKeys: unknown[],
  actor: string, now: number, rawGrants: string | undefined,
) {
  const reference = mode === 'reference'
  fields(target, ['name','shortName','slug','starterKey','theme','requirements','enterpriseId','enterpriseName',
    ...(reference ? ['device','areas'] : [])])
  if (sourceKeys.length !== (reference ? 1 : 0)) denied()
  if (reference && (typeof sourceKeys[0] !== 'string' || !/^[a-z0-9-]{1,48}$/.test(sourceKeys[0]))) denied()
  const sourceKey = reference ? String(sourceKeys[0]) : null
  const sample = !reference && !Object.keys(target).length && brief.trim().replace(/。$/, '') === fixedBrief

  function make(raw: unknown, unverified: string[], choice: number, resolved: Obj, source?: Obj) {
    const checked = parseSitePlan(JSON.stringify(raw))
    if (!checked.ok) throw new CommandError('INVALID_PLAN', checked.issues)
    // Only a validated structured recipe is sealed; never retain the natural-language prompt.
    const intent: CreateIntent = { mode, target: resolved, sourceKey, sample, choice }
    const digest = signature('create-plan', { plan: checked.plan, source: source ?? null })
    return { intent, digest, proposal: {
      plan: checked.plan, unverified, issues: checked.issues, ...(source ? { source } : {}),
      diff: [{ path: '/plan', before: null, after: checked.summary }],
    } }
  }

  if (sample) return [make(fixture, ['/site/name','/pages'], 0, {})]
  const data = normalize(target)
  const device = target.device
  if (reference && device !== 'mobile' && device !== 'desktop') denied()
  const grant = sourceKey && (device === 'mobile' || device === 'desktop') ? layoutGrant(rawGrants, {
    key: sourceKey, device, actor, slug: data.slug, now,
  }) : undefined
  const areas = target.areas === undefined ? grant?.areas : target.areas
  if (reference && (!grant || !validAreas(areas) || areas.some(area => !grant.areas?.includes(area)))) denied()

  const result = planOffline(
    { ...data, brief, ...(sourceKey ? { referenceKey: sourceKey } : {}) },
    grant ? { device: grant.device, grants: [grant], now, areas: validAreas(areas) ? areas : undefined } : undefined,
  )
  if (result.state !== 'review') {
    throw new CommandError('INVALID_PLAN', result.issues.map(i => ({
      path: i.path, code: i.code, severity: 'error', message: i.reason,
    })))
  }
  const source = grant && {
    key: grant.key, scope: grant.scope, owner: grant.owner, purpose: grant.purpose,
    device: grant.device, expiresAt: new Date(grant.expiresAt).toISOString(),
    grantVersion: grant.grantVersion, areas: grant.areas, ...grant.layout,
    usedTone: result.rationale.usedTone, usedIndex: result.rationale.usedIndex,
  }
  return result.candidates.map(({ plan, unverified }, choice) =>
    make(plan, unverified, choice, { ...target, starterKey: plan.site.starterKey }, source))
}

export function reproduce(intent: CreateIntent, actor: string, now: number, rawGrants: string | undefined) {
  const candidate = createOptions(intent.mode, intent.target, intent.sample ? fixedBrief : '重新核对已选模板',
    intent.sourceKey ? [intent.sourceKey] : [], actor, now, rawGrants)[intent.choice]
  if (!candidate) fail('STALE')
  return candidate
}
