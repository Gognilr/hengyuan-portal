import type { PayloadRequest } from 'payload'
import { effectiveGrants, hasAction } from '../../access/policy'
import { dutyLabels } from '../../access/account-contract'
import { studioPlatform, studioSites } from '../site/context'
import { fail, fields, id, positive, record, scoped } from './command-utils'
import { studioContext } from './reader'
import { assistAvailable } from './offline/config'
import { platformSites } from './site-lifecycle'
import { readWorkbench } from './workbench'
import { positionReceipt, saveMark, taskPreferences, workRecords } from './workbench-marks'
import type { WorkbenchQuery } from './workbench-contract'

function query(input: unknown): WorkbenchQuery {
  const { page, size, search, enterprise, locale, state, favorite, draft, sort } = fields(input,
    ['page', 'size', 'search', 'enterprise', 'locale', 'state', 'favorite', 'draft', 'sort', 'anchor'])
  if ((size !== 3 && size !== 5) || typeof search !== 'string' || search.length > 160 ||
      (locale !== '' && locale !== 'zh' && locale !== 'en') ||
      (state !== '' && state !== 'active' && state !== 'paused' && state !== 'staging') ||
      typeof favorite !== 'boolean' || typeof draft !== 'boolean' ||
      (sort !== 'updated' && sort !== 'recent' && sort !== 'name')) fail('FORMAT')
  return { page: positive(page), size, search: search.trim(), enterprise: enterprise === '' ? '' : id(enterprise),
    locale, state, favorite, draft, sort }
}

export async function workbenchCommand(req: PayloadRequest, method: string, parts: string[], input: unknown) {
  const action = parts[1]
  if (method === 'GET' && parts.length === 1) {
    const grants = effectiveGrants(req.user)
    const deadlines = grants.flatMap(g => g.expiresAt ? [Date.parse(g.expiresAt)] : [])
    const platform = studioPlatform(req.user)
    const roleLabel = platform.superAdmin ? '超级管理员' : [...new Set(grants.map(g => dutyLabels[g.duty]))].join('、') || '未分配职责'
    const canRecord = hasAction(req.user, 'edit', undefined, 'pages')
    const eligible = canRecord || (platform.create && req.user!.role === 'super_admin')
    return { account: req.user!.displayName, roleLabel, platform, canRecord,
      assistAvailable: eligible && await assistAvailable(req),
      tasks: await taskPreferences(req), expiresIn: deadlines.length ? Math.max(0, Math.min(...deadlines) - Date.now()) : null }
  }
  if (parts.length !== 2) fail('NOT_FOUND')
  if (method === 'GET' && action === 'management') return platformSites(req)
  const body = record(input)
  if (method === 'POST' && action === 'position-receipt') return positionReceipt(req, body)
  if (method === 'POST' && action === 'search') {
    return readWorkbench(req, query(body), body.anchor === undefined ? undefined : id(body.anchor))
  }
  if (method === 'POST' && action === 'records') return workRecords(req, body)
  if (method === 'POST' && action === 'receipts') {
    // A browser receipt is only a lookup key. Re-authorize each site before
    // reconnecting an uncertain publication, even outside the current page.
    const { ids } = fields(body, ['ids'])
    if (!Array.isArray(ids) || !ids.length || ids.length > 25) fail('FORMAT')
    const allowed = new Set(studioSites(req.user))
    const requested = ids.map(item => +id(item)).filter(n => allowed.has(n))
    const sites = []
    if (requested.length) {
      const result = await req.payload.find({ ...scoped(req), collection: 'sites', draft: true, limit: requested.length,
        where: { and: [{ designVersion: { equals: 'v1' } }, { id: { in: requested } }] } })
      for (const site of result.docs) {
        if (requested.includes(site.id)) sites.push(await studioContext(req, record(site)))
      }
    }
    return { sites }
  }
  if (method === 'PATCH') return saveMark(req, action, body)
  fail('NOT_FOUND')
}
