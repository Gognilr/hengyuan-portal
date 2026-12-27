import { isDeepStrictEqual } from 'node:util'
import { isBrandIdentity } from '../design/brand-contract'

// Server-only. Both snapshots are trusted Payload reads of the SAME site, depth:0,
// locale:'all', fallbackLocale:false. This is a scope guard, not access control.
// Re-fetch actor + grants and lock revisions in the request's transaction before use.
type Snapshot = Readonly<Record<string, unknown>>
type Difference = { path: string; before: unknown; after: unknown }
type Patch = { changes: Record<string, unknown>; diff: Difference[] }

export const appearanceKeys: readonly string[] = Object.freeze([
  'theme', 'themeVersion', 'colorMode', 'brandPrimary', 'brandAccent', 'shell', 'brandIdentity',
])
const metadata = new Set(['updatedAt', '_status', '_version'])
const shellKeys = new Set(['header', 'footer', 'density', 'fontPreset'])

function group(value: unknown): value is Snapshot {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value))
}

function shellValue(value: unknown) {
  return value == null || (group(value) && Object.entries(value).every(([key, item]) =>
    shellKeys.has(key) && (item == null || typeof item === 'string')))
}

function visualField(key: string, value: unknown) {
  if (key === 'brandIdentity') return value == null || isBrandIdentity(value)
  if (key === 'shell') return shellValue(value)
  if (key === 'themeVersion') return value == null || (Number.isSafeInteger(value) && Number(value) > 0)
  return value == null || typeof value === 'string'
}

export function changedSiteFields(a: Snapshot, b: Snapshot) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(key =>
    !metadata.has(key) && (Object.hasOwn(a,key) !== Object.hasOwn(b,key) || !isDeepStrictEqual(a[key],b[key])))
}

export const siteFieldPath = (key: string) => '/' + key.replaceAll('~', '~0').replaceAll('/', '~1')

/** Fields that prevent publishing the draft as a whole. */
export function appearanceConflicts(draft: Snapshot, published: Snapshot): string[] {
  return changedSiteFields(draft,published).filter(key => !appearanceKeys.includes(key) ||
    !visualField(key,draft[key]) || !visualField(key,published[key])).map(siteFieldPath).sort()
}

export function appearanceConflict(draft: Snapshot, published: Snapshot): boolean {
  return appearanceConflicts(draft, published).length !== 0
}

// Payload starts an update from the latest draft. Supply the public values of
// unrelated fields explicitly and keep their originals for the next draft.
// Never replay identity, lifecycle or an unrecognised future field this way.
const reversible = new Set([...appearanceKeys, 'navigation', 'name', 'shortName', 'industrySector',
  'tagline', 'overview', 'catalogMode', 'catalogTerms', 'enabledModules', 'contact', 'seo', 'filing',
  'listed', 'directoryGroup'])

// Never replay the legacy registration fields or a future footer member. A
// missing locale is not evidence that its previously recorded value was erased.
function copyrightPatch(from: unknown, to: unknown) {
  const source = from ?? {}
  if (!group(source) || !group(to)) return
  const { copyright: previous, ...oldFields } = source
  const { copyright, ...newFields } = to
  if (!isDeepStrictEqual(oldFields,newFields) || !group(copyright)) return
  const valid = (pair: Snapshot) => Object.entries(pair).every(([lang,value]) =>
    (lang === 'zh' || lang === 'en') && (value === null || typeof value === 'string'))
  if (!valid(copyright) || (previous != null && (!group(previous) || !valid(previous) ||
      Object.keys(previous).some(lang => !Object.hasOwn(copyright,lang))))) return
  return { copyright }
}

export function siteReleaseProjection(live: Snapshot, latest: Snapshot,
  release: { scope:'navigation'; navigation:Snapshot[] } | { scope:'appearance' | 'footer' } |
    { scope:'domain'; domain:string | null; filing:Snapshot | null }) {
  const published = { ...live }
  const retained = { ...latest }
  const conflicts = new Set<string>()
  const changes: Record<string,unknown> = {}
  if (release.scope === 'domain') {
    // Both fields form one binding. Never overwrite a pending S10 edit or
    // publish a host from a historical site draft.
    for (const key of ['domain','filing'] as const) {
      if (!isDeepStrictEqual(live[key],latest[key])) conflicts.add(key)
      published[key] = retained[key] = changes[key] = release[key]
    }
  } else if (release.scope === 'navigation') {
    // Re-apply even unchanged URLs in every language, carrying the row IDs.
    published.navigation = retained.navigation = release.navigation
    changes.navigation = release.navigation
  } else if (release.scope === 'footer') {
    if (!isDeepStrictEqual(live.footer,latest.footer)) {
      const patch = copyrightPatch(live.footer,latest.footer)
      if (!patch) conflicts.add('footer')
      else {
        published.footer = latest.footer
        changes.footer = patch
      }
    }
  } else {
    for (const key of appearanceKeys) {
      if (!Object.hasOwn(latest,key) && !Object.hasOwn(live,key)) continue
      if (!Object.hasOwn(latest,key) || !visualField(key,latest[key]) || !visualField(key,live[key])) {
        conflicts.add(key)
      } else published[key] = latest[key]
    }
  }
  for (const key of changedSiteFields(latest,published)) {
    if (release.scope === 'domain' && (key === 'domain' || key === 'filing')) continue
    if (key === 'footer') {
      const patch = copyrightPatch(latest.footer,published.footer)
      if (!patch) conflicts.add(key)
      else changes.footer = patch
    } else if (!reversible.has(key) || !Object.hasOwn(latest,key) || published[key] === undefined ||
        (appearanceKeys.includes(key) && (!visualField(key,latest[key]) || !visualField(key,published[key])))) {
      conflicts.add(key)
    } else changes[key] = published[key]
  }
  const pending = changedSiteFields(published,retained)
  return { published, retained, changes, pending, conflicts: [...conflicts] }
}

/**
 * Only draft changes. Missing historical fields mean "not recorded" rather than
 * "delete". A legacy field must never erase a later shell setting. Revalidate
 * the combined design before saving; never use this as an unfiltered update.
 */
export function restoreAppearance(current: Snapshot, historical: Snapshot): Patch {
  const changes: Record<string, unknown> = {}
  const diff: Difference[] = []
  for (const key of appearanceKeys) {
    if (!Object.hasOwn(historical, key)) continue
    const original = current[key]
    let value = historical[key]
    if (value === undefined || !visualField(key, value) || !visualField(key, original)) continue
    if (key === 'shell' && group(value)) {
      value = { ...(group(original) ? original : {}), ...value }
    }
    if (isDeepStrictEqual(original, value)) continue
    changes[key] = structuredClone(value)
    diff.push({ path: '/' + key, before: structuredClone(original ?? null), after: structuredClone(value) })
  }
  return { changes, diff }
}

export type OperationSummary = {
  actorId: string
  siteId: string
  objectKind: 'site' | 'page'
  objectId: string
  action: 'restore' | 'publish'
  fromRev: number
  toRev: number
  outcome: 'success' | 'failure'
  requestId: string
  time: string
}

/** Fit P04 BuilderEvents. Never spread the backing object or store input/versions/secrets. */
export function operationSummary(event: OperationSummary): OperationSummary {
  const { actorId, siteId, objectKind, objectId, action, fromRev, toRev, outcome, requestId, time } = event
  if (![actorId, siteId, objectId].every(id => typeof id === 'string' && /^[1-9]\d*$/.test(id)) ||
      !['site', 'page'].includes(objectKind) || (objectKind === 'site' && siteId !== objectId) ||
      !['restore', 'publish'].includes(action) || !['success', 'failure'].includes(outcome) ||
      typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(requestId) ||
      !Number.isSafeInteger(fromRev) || fromRev < 1 || !Number.isSafeInteger(toRev) ||
      toRev !== fromRev + (outcome === 'success' ? 1 : 0) ||
      typeof time !== 'string' || !Number.isFinite(Date.parse(time)) || new Date(time).toISOString() !== time) {
    throw new TypeError('INVALID_OPERATION_SUMMARY')
  }
  return { actorId, siteId, action, objectKind, objectId, fromRev, toRev, time, outcome, requestId }
}
