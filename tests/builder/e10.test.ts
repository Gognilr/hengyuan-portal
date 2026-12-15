import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { PayloadRequest } from 'payload'
import { issueTicket, openTicket, candidateTTL, type Ticket } from '../../src/lib/builder/offline/candidate'
import { createOptions, reproduce } from '../../src/lib/builder/offline/assist-create'
import { needsTranslationReview, pageOption, type PageTarget } from '../../src/lib/builder/offline/assist-page'
import { layoutGrant, localRules, offlineLimit, readTranslation } from '../../src/lib/builder/offline/policy'
import { CommandError } from '../../src/lib/builder/command-utils'

// The 17 plan failures and strict decoder have separate cases in site-plan-contract.test.ts.
// These cases do not stand in for the live SQLite transaction and authenticated browser checks.
test('T10-1 fixed brief reproduces exactly the approved fictional draft graph', () => {
  const brief = '为虚构的砾川空间事务所制作中文站，突出项目与联系，采用人文画册，无图'
  const [entry] = createOptions('create', {}, brief, [], '5', 1, undefined)
  const fixture = JSON.parse(readFileSync('docs/v2/plan/data/site-plan.example.json', 'utf8'))
  assert.deepEqual(entry.proposal.plan, fixture)
  assert.deepEqual(reproduce(entry.intent, '5', 2, undefined), entry)
  assert.equal(JSON.stringify(entry.intent).includes(brief), false)
  assert.throws(() => createOptions('create', { plan: fixture }, brief, [], '5', 1, undefined), CommandError)
})

test('T10-3 a ticket binds the actor, the exact path, the page and the 15-minute window', () => {
  const ticket: Ticket = {
    actor: '77', issued: 100, base: 2, path: '/layout/1/variant', digest: 'example',
    intent: { mode: 'revise', siteId: '8', pageId: '41', siteRevision: 1, undoRequestId: null },
  }
  const token = issueTicket('test-only', ticket)
  assert.deepEqual(openTicket('test-only', token, '77', 99 + candidateTTL), ticket)
  assert.equal(openTicket('test-only', token, '77', 100 + candidateTTL), 'expired')
  assert.equal(openTicket('test-only', token, '77', 99), 'expired')
  assert.equal(openTicket('test-only', token, '78', 100), 'invalid')
  assert.equal(openTicket('test-only', token + '=', '77', 100), 'invalid')
  assert.equal(openTicket('test-only', (token[0] === 'a' ? 'b' : 'a') + token.slice(1), '77', 100), 'invalid')
  assert.equal(openTicket('rotated', token, '77', 100), 'invalid')
})

test('T10-3 computed projection changes only the stable projects variant and denies stale or foreign pages', async () => {
  const home = {
    id: 41, site: 8, isHome: true, pageRole: 'home', slug: 'home', title: '首页',
    layout: [
      { id: 'intro', blockType: 'intro', blockKey: 'lead', variant: 'text', version: 1, title: '未改变' },
      { id: 'index', blockType: 'contentList', blockKey: 'projects', variant: 'rows', version: 1,
        items: [{ pageId: 42, label: '项目档案' }] },
    ],
  }
  const original = structuredClone(home)
  const read = async ({ collection }: {collection: string}) =>
    collection === 'sites' ? { id: 8, designVersion: 'v1' } : home
  const req = {
    user: { id: 77, role: 'site_editor', sites: [8] },
    payload: { findByID: read, db: { drizzle: { all: async () => [{ revision: 2 }] } } },
  } as unknown as PayloadRequest
  const target: PageTarget = { mode: 'revise', siteId: '8', pageId: '41', undoRequestId: null }
  const generated = await pageOption(req, target, 2)
  assert.deepEqual(generated.proposal.diff, [{ path: '/layout/1/variant', before: 'rows', after: 'gallery' }])
  assert.deepEqual(generated.changes, { layout: [home.layout[0], { ...home.layout[1], variant: 'gallery' }] })
  assert.deepEqual(home, original)
  await assert.rejects(pageOption(req, target, 1), { code: 'STALE' })
  await assert.rejects(pageOption(req, { ...target, siteId: '9' }, 2), { code: 'NOT_FOUND' })
  home.isHome = false
  await assert.rejects(pageOption(req, target, 2), { code: 'SCOPE_VIOLATION' })
  home.isHome = true
  home.layout.push({ ...home.layout[1] })
  await assert.rejects(pageOption(req, target, 2), { code: 'SCOPE_VIOLATION' })
})

test('T10-4 server-only grant is bound to actor, target, expiry, purpose and device at both stages', () => {
  const grant = {
    key: 'layout-1', scope: 'layout', active: true, device: 'mobile', expiresAt: 60000,
    slug: 'atelier', actorId: '5', owner: '测试授权方', purpose: 'new-site', grantVersion: 'v1',
    layout: { tone: 'dark', index: 'gallery' },
  }
  const grants = JSON.stringify([grant])
  const target = { name: '示例', slug: grant.slug, device: grant.device }
  const choices = createOptions('reference', target, '项目展示', [grant.key], '5', 1000, grants)
  assert.equal(choices.length, 2)
  for (const option of choices) {
    assert.equal(option.proposal.plan.pages[0].blocks[1].variant, 'gallery')
    assert.equal(reproduce(option.intent, '5', 2000, grants).digest, option.digest)
    assert.throws(() => reproduce(option.intent, '5', 60000, grants), CommandError)
    assert.throws(() => reproduce(option.intent, '6', 2000, grants), CommandError)
    const changed = JSON.stringify([{ ...grant, grantVersion: 'v2' }])
    assert.notEqual(reproduce(option.intent, '5', 2000, changed).digest, option.digest)
    for (const patch of [{ active: false }, { device: 'desktop' }, { slug: 'other' }, { purpose: 'archive' }]) {
      assert.throws(() => reproduce(option.intent, '5', 2000, JSON.stringify([{ ...grant, ...patch }])), CommandError)
    }
  }
  const binding = { actor: '5', key: grant.key, device: 'mobile' as const, slug: grant.slug, now: 1 }
  assert.equal(layoutGrant(JSON.stringify([grant, grant]), binding), undefined)
  assert.throws(() => createOptions('reference', { ...target, screenshot: 'untrusted' }, '项目', [grant.key],
    '5', 1000, grants), CommandError)
})

test('T10-4/5 only exact glossary labels pass; no extra fields, unit changes, retries or billable calls', () => {
  const limit = { config: localRules, started: 10, now: 11, estimatedCost: 0 }
  const ok = readTranslation('联系', { title: 'Contact' }, limit)
  assert.ok(ok.ok)
  assert.equal(ok.result.title, 'Contact')
  for (const bad of [
    readTranslation('项目 10 kg', { title: 'Project 10 g' }, limit),
    readTranslation('联系', { title: 'Contact', pageId: '12' }, limit),
    readTranslation('联系', null, limit),
    offlineLimit({ ...limit, estimatedCost: 1 }),
    offlineLimit({ ...limit, config: { ...localRules, enabled: false } }),
    offlineLimit({ ...limit, now: 5010 }),
    offlineLimit({ ...limit, signal: AbortSignal.abort() }),
  ]) {
    assert.equal(bad.ok, false)
    assert.equal(bad.requests, 0)
    assert.equal(bad.retries, 0)
    assert.equal(bad.estimatedCost, 0)
  }
})

test('T10 approval and undo distinguish legal empty event results from actual database errors', async () => {
  const dbError = new Error('fixture database read failed')
  const gallery = { id: 'index', blockType: 'contentList', blockKey: 'projects', variant: 'gallery', version: 1 }
  function request(...results: (readonly object[] | Error)[]) {
    const sessionId = 'fixture-tx'
    const db = {
      async all<T>(_statement: unknown): Promise<T[]> {
        const rows = results.shift()
        assert.notEqual(rows, undefined, 'Unexpected extra Drizzle raw query')
        if (rows instanceof Error) throw rows
        return [...(rows ?? [])] as unknown as T[]
      },
    }
    return {
      user: { id: 77, role: 'site_editor', sites: [8] },
      transactionID: sessionId,
      payload: {
        findByID: async ({ collection }: {collection: string}) => collection === 'sites'
          ? { id:8, designVersion:'v1' }
          : { id:41, site:8, slug:'home', isHome:true, pageRole:'home', layout:[gallery] },
        db: { sessions: { [sessionId]: { db } } },
      },
    } as unknown as PayloadRequest
  }
  const revision = [{ revision:2 }]
  assert.equal(await needsTranslationReview(request(revision,[]),'41',2),false)
  assert.equal(await needsTranslationReview(request(revision,[{action:'assist-translate'}]),'41',2),true)
  assert.equal(await needsTranslationReview(request(revision,[{action:'save-en-title'}]),'41',2),false)
  await assert.rejects(needsTranslationReview(request(revision,dbError),'41',2), e => e === dbError)

  const undo: PageTarget = { mode:'revise',siteId:'8',pageId:'41',undoRequestId:'fixture-undo' }
  await assert.rejects(pageOption(request(revision,revision,[]),undo,2), { code:'SCOPE_VIOLATION' })
  await assert.rejects(pageOption(request(revision,revision,dbError),undo,2), e => e === dbError)
  const valid = await pageOption(request(revision,revision,[{ id:4 }]),undo,2)
  assert.equal(valid.action,'assist-undo')
  assert.deepEqual(valid.proposal.diff,[{path:'/layout/0/variant',before:'gallery',after:'rows'}])
})
