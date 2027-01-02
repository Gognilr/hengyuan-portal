import type { PayloadRequest } from 'payload'
import { can, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import type { Job } from '../../payload-types'
import { relId } from '../trust/records'
import { completeModuleLocale } from '../site/module-locale'
import { fail, fields, id, key, language, positive, record, scoped, signature, type Language, type Reply } from './command-utils'
import { appendEvent, beginRequest, completeRequest } from './store'

const required = ['title', 'department', 'location', 'responsibilities', 'requirements'] as const
const optional = ['jobCode', 'salaryRange', 'education', 'experience'] as const
const selections = {
  employmentType: ['fulltime', 'campus', 'expert'],
  status: ['open', 'closed'],
  applyChannelId: ['none', 'career'],
} as const
const dates = ['opensAt', 'deadline'] as const
const shared = ['jobCode', ...Object.keys(selections), ...dates]
const select = {
  site: true, updatedAt: true, publicationState: true,
  title: true, department: true, location: true, responsibilities: true, requirements: true,
  jobCode: true, salaryRange: true, education: true, experience: true,
  employmentType: true, status: true, applyChannelId: true, opensAt: true, deadline: true,
} as const
const commands = ['save', 'publish', 'withdraw'] as const
type Mode = typeof commands[number]
type JobScope = { site: string; locale: Language }

async function requireJobs(req: PayloadRequest, { site, locale }: JobScope) {
  if (!scopes(req.user, 'read', 'jobs').some(grant => grant.site === Number(site) &&
    (!grant.locale || grant.locale === locale))) fail('NOT_FOUND')
  const owner = await req.payload.findByID({ ...scoped(req, locale), collection: 'sites',
    id: Number(site), draft: true, disableErrors: true, select: { enabledModules: true, designVersion: true } })
  if (!owner || !moduleEnabled(owner, 'careers') || locale === 'en' && !moduleEnabled(owner, 'bilingual')) fail('NOT_FOUND')
}

function actions(req: PayloadRequest, { site, locale }: JobScope, row: Pick<Job, 'id' | 'publicationState'>) {
  const approved = row.publicationState === 'approved'
  return {
    edit: can(req.user, 'edit', site, 'jobs', row.id, locale) &&
      (!approved || can(req.user, 'publish', site, 'jobs', row.id, locale)),
    publish: !approved && row.publicationState !== 'rehearsal' && can(req.user, 'publish', site, 'jobs', row.id, locale),
    withdraw: approved && can(req.user, 'withdraw', site, 'jobs', row.id, locale),
    preview: can(req.user, 'preview', site, 'jobs', row.id, locale),
  }
}

function canCreate(req: PayloadRequest, { site, locale }: JobScope) {
  return locale === 'zh' && can(req.user, 'edit', site, 'jobs')
}

export async function readJobs(req: PayloadRequest, site: string, localePath: string, pagePath: string): Promise<Reply> {
  const locale = language(localePath)
  const page = Number(id(pagePath))
  const scope = { site, locale }
  await requireJobs(req, scope)
  const result = await req.payload.find({
    ...scoped(req, locale), collection: 'jobs', select, page, limit: 20, sort: ['-updatedAt', 'id'],
    where: { site: { equals: Number(site) } },
  })
  const rows = result.docs.filter(row => relId(row.site) === Number(site) && can(req.user, 'read', site, 'jobs', row.id, locale))
    .map(({ site: _site, ...row }) => ({
      ...row, actions: actions(req, scope, row), complete: completeModuleLocale('jobs', row),
    }))
  return { status: 200, body: { rows, total: result.totalDocs, pages: result.totalPages, create: canCreate(req, scope) } }
}

function jobValues(value: unknown, locale: Language, previous?: Job) {
  const input = fields(value, [...required, ...optional, ...Object.keys(selections), ...dates])
  if (!Object.keys(input).length) fail('FORMAT')
  if (locale === 'en' && shared.some(name => name in input)) {
    fail('SCOPE_VIOLATION', '/locale', '请在简体中文界面维护共享字段。')
  }
  const result: Partial<Job> = {}
  for (const name of [...required, ...optional]) {
    if (!(name in input) && (previous || optional.some(key => key === name))) continue
    const text = input[name]
    const long = name === 'requirements' || name === 'responsibilities'
    if (typeof text !== 'string' || text.length > (long ? 8000 : 200) ||
        required.some(key => key === name) && !text.trim()) {
      fail('INVALID_PLAN', '/' + name, '请核对必填内容及文字长度。')
    }
    result[name] = text.trim()
  }
  for (const [name, values] of Object.entries(selections)) {
    if (!(name in input)) continue
    if (!values.some(item => item === input[name])) fail('FORMAT')
    Object.assign(result, { [name]: input[name] })
  }
  for (const name of dates) {
    if (!(name in input)) continue
    const value = input[name]
    if (name === 'opensAt' && value === '') {
      result[name] = null
    } else {
      if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) fail('INVALID_PLAN', '/' + name, '请填写有效日期。')
      result[name] = new Date(value).toISOString()
    }
  }
  const deadline = result.deadline ?? previous?.deadline
  const opensAt = result.opensAt === undefined ? previous?.opensAt : result.opensAt
  if (!deadline) fail('INVALID_PLAN', '/deadline', '请填写投递截止时间。')
  if (opensAt && Date.parse(opensAt) >= Date.parse(deadline)) {
    fail('INVALID_PLAN', '/opensAt', '开始时间须早于截止时间。')
  }
  return result
}

export async function writeJob(req: PayloadRequest, site: string, localePath: string, input: unknown): Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const locale = language(localePath)
  const scope = { site, locale }
  await requireJobs(req, scope)
  const body = fields(input, ['requestId', 'action', 'jobId', 'updatedAt', 'values'])
  const mode = body.action as Mode
  if (!commands.includes(mode)) fail('FORMAT')
  const jobId = body.jobId === undefined ? undefined : positive(body.jobId)
  const creating = jobId === undefined
  if (creating && (mode !== 'save' || !canCreate(req, scope))) fail('DENIED')
  if (!creating && typeof body.updatedAt !== 'string' || (mode === 'save') !== ('values' in body)) fail('FORMAT')
  const needed = mode === 'save' ? 'edit' : mode
  if (!can(req.user, needed, site, 'jobs', jobId, locale)) fail('DENIED')
  const actorId = req.user.id
  const requestId = key(body.requestId)
  const operation = 'sites/' + site + '/jobs/' + locale
  const claim = await beginRequest(req, { actorId, requestId, operation, inputHash: signature(operation, body) })
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'pending') return { status: 202, body: { state: 'pending' } }
  if (claim.state === 'ready') return { status: 200, body: record(record(claim.result).receipt) }
  const options = { ...scoped(req, locale), locale, collection: 'jobs' as const }
  const previous = jobId && await req.payload.findByID({ ...options, id: jobId, disableErrors: true })
  if (!creating && (!previous || relId(previous.site) !== Number(site))) fail('NOT_FOUND')
  if (previous && previous.updatedAt !== body.updatedAt) fail('STALE', '/updatedAt', '岗位已更新，请重新读取。')
  const allowed = previous ? actions(req, scope, previous) : undefined
  if (previous && !allowed?.[mode === 'save' ? 'edit' : mode]) fail('DENIED')
  if (mode === 'publish' && (!previous || !completeModuleLocale('jobs', previous))) {
    fail('INVALID_PLAN', '/title', '请先保存当前语言的完整岗位信息。')
  }
  const data = mode === 'save' ? jobValues(body.values, locale, previous || undefined) :
    { publicationState: mode === 'publish' ? 'approved' as const : 'withdrawn' as const }
  const saved = jobId ? await req.payload.update({ ...options, id: jobId, data, overrideLock: false }) :
    await req.payload.create({ ...options, data: { ...data, site: Number(site), publicationState: 'pending' } as Omit<Job, 'id' | 'createdAt' | 'updatedAt'> })
  if (relId(saved.site) !== Number(site)) fail('RETRY_LATER')
  const eventId = await appendEvent(req, { actorId, requestId, siteId: site, action: mode,
    objectKind: 'job', objectId: saved.id, fromRev: null, toRev: null, outcome: 'success' })
  const receipt = { siteId: site, jobId: saved.id, eventId }
  await completeRequest(req, { actorId, requestId, siteId: site, result: { kind: 'job', receipt } })
  return { status: creating ? 201 : 200, body: receipt }
}
