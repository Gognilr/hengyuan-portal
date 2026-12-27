import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { intakeRights } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { fail, fields, id, key, positive, signature, type Reply } from '../builder/command-utils'
import { appendEvent, beginRequest, completeRequest, database, firstRow } from '../builder/store'
import { currentRules, handlers, parseContacts, parseRoutes, responsible, routeKey, type ChannelRules } from './rules'
import { positions, targetBinding, visitorSite } from './placements'
import { clearBatch, expiredBatch } from './retention'
import { protectedContact, type IntakePosition, type IntakeSettings } from './contract'

function rights(req: PayloadRequest, site: string) {
  const access = intakeRights(req.user,site)
  if (!access.contacts) fail('DENIED')
  return access.routes
}

async function review(req: PayloadRequest, siteId: string, configure: boolean) {
  const site = +siteId
  const state = await currentRules(req,site)
  if (!state) fail('NOT_FOUND')
  const { scope, revision, rules } = state
  const current = await visitorSite(req,site,'zh')
  const bilingual = !!current && moduleEnabled(current,'bilingual')
  const selfService = !!current && moduleEnabled(current,'selfService')
  const routes = configure ? rules.routes : []
  const targets = new Map<string,IntakePosition>()
  const bindings: Record<string,string> = {}
  if (configure && current) {
    const users = await handlers(req)
    for (const locale of bilingual ? ['zh','en'] as const : ['zh'] as const) {
      for (const dest of await positions(req,current,locale)) {
        const { placement,form,label,kind } = dest
        const name = routeKey({locale,placement})
        bindings[name] = targetBinding(dest)
        const row = {
          placement, locale, label, kind, ...(form && {formId:form.id}),
          fields:form ? form.fields.map(f => f.label + (f.required ? '（必填）' : ''))
            : kind === 'career' ? ['应聘岗位','姓名','联系电话','个人简介']
            : kind === 'supplier' ? ['企业全称','统一社会信用代码','供货大类','联系人','联系电话','资质概述']
            : ['姓名','联系电话','需求说明'],
          recipients:users.filter(user => responsible(user,site,form?.id,kind)).map(user => ({id:user.id,name:user.displayName})),
        } satisfies IntakePosition
        const route = routes.find(r => routeKey(r) === name)
        if (route?.mode === 'open' && (rules.bindings[name] !== bindings[name] ||
            !row.recipients.some(user => user.id === route.recipientId))) {
          targets.set(name,{ ...row,stale:true })
        } else targets.set(name,row)
      }
    }
  }
  const expired = configure ? await expiredBatch(req,site) : []
  const items = [...targets.values()]
  const basis = signature('intake-settings',{scope,revision,configure,bilingual,selfService,bindings,items,expired})
  const view: IntakeSettings = { siteId,revision,basis,configure,bilingual,selfService,
    contacts:rules.contacts.filter(c => !protectedContact(c.key)),
    routes,positions:items,expired:expired.length }
  return { state, bindings, view, expired }
}

function replacement(reviewed: Awaited<ReturnType<typeof review>>, action: string, items: unknown): ChannelRules {
  const { state:{rules}, view } = reviewed
  if (action === 'contacts') {
    const contacts = parseContacts(items)
    const reserved = rules.contacts.filter(c => protectedContact(c.key))
    if (contacts.some(c => protectedContact(c.key)) || contacts.length + reserved.length > 100) fail('INVALID_PLAN')
    if (!view.configure && contacts.some(c => c.verified &&
        !rules.contacts.some(previous => JSON.stringify(previous) === JSON.stringify(c)))) fail('DENIED')
    return { ...rules,contacts:[...contacts,...reserved] }
  }
  const routes = parseRoutes(items)
  const bindings: Record<string,string> = {}
  for (const route of routes) {
    const name = routeKey(route)
    const position = view.positions.find(p => routeKey(p) === name)
    const binding = reviewed.bindings[name]
    if (!binding && !rules.routes.some(r => routeKey(r) === name)) {
      fail('INVALID_PLAN','/items','请先发布对应语言的受理位置并启用模块。')
    }
    if (route.mode !== 'open') continue
    if (!binding || !position || !position.recipients.some(person => person.id === route.recipientId)) {
      fail('INVALID_PLAN','/items','受理位置或接收人已失效，请暂停收件或重新选择。')
    }
    if (route.query && !view.selfService) fail('INVALID_PLAN','/items','查询回执前请先开启自助服务。')
    if (position.kind === 'form' && route.optional.length) fail('FORMAT')
    bindings[name] = binding
  }
  return { ...rules, routes, bindings }
}

export async function intakeSettings(req: PayloadRequest, siteId: string, method: string, input: unknown): Promise<Reply> {
  id(siteId)
  const configure = rights(req,siteId)
  if (method === 'GET') return {status:200,body:(await review(req,siteId,configure)).view}
  if (method !== 'POST' || !req.user) fail('NOT_FOUND')
  const body = fields(input,['action','requestId','baseRevision','basis','items'])
  const { action } = body
  if (action !== 'routes' && action !== 'contacts' && action !== 'cleanup') fail('FORMAT')
  if (!configure && action !== 'contacts') fail('DENIED')
  if (action === 'cleanup' && body.items !== undefined) fail('FORMAT')
  const actorId = req.user.id, requestId = key(body.requestId)
  const operation = 'sites/' + siteId + '/intake-settings/' + action
  const claim = await beginRequest(req,{ actorId,requestId,operation,inputHash:signature(operation,body) })
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'ready' && claim.result) return {status:200,body:claim.result}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const reviewed = await review(req,siteId,configure)
  const { state:{scope,revision},view,expired } = reviewed
  if (positive(body.baseRevision) !== revision || view.basis !== body.basis) {
    fail('STALE','/basis','渠道、表单、接收人或本批到期范围已变化，请重新核对。')
  }

  let next = revision
  let cleared: number | undefined
  if (action === 'cleanup') {
    cleared = await clearBatch(req,+siteId,expired)
  } else {
    const content = JSON.stringify(replacement(reviewed,action,body.items))
    next++
    const saved = await firstRow(await database(req),sql`INSERT INTO intake_rules(scope_key,content,version)
      VALUES(${scope},${content},${next}) ON CONFLICT(scope_key) DO UPDATE
      SET content=excluded.content,version=excluded.version WHERE version=${revision} RETURNING id`)
    if (!saved) fail('STALE')
  }
  if (rights(req,siteId) !== configure) fail('DENIED')
  const result = { ok:true,revision:next,...(cleared !== undefined && {cleared}) }
  await appendEvent(req,{actorId,siteId,requestId,action,objectKind:'intake-settings',objectId:siteId,
    fromRev:revision,toRev:next,outcome:'success',...(cleared !== undefined && {details:JSON.stringify({cleared})})})
  await completeRequest(req,{actorId,requestId,siteId,result})
  return {status:200,body:result}
}
