import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { parsePolicy, readPolicy } from '../../access/current'
import { can, positiveId, type TenantUser } from '../../access/policy'
import type { AccountPolicy, User } from '../../payload-types'
import { hasAsciiControl } from '../ascii-controls'
import { publicWebAddress } from '../builder/channel-links'
import { channelOwner } from '../builder/channel-access'
import { fail, fields, language, positive } from '../builder/command-utils'
import { database, firstRow } from '../builder/store'
import { allowedOptionalFields, type ContactEntry, type IntakeKind, type IntakeRoute } from './contract'

type Handler = TenantUser & { id:number; displayName:string }
const handlerFields = { id:true, displayName:true, role:true, sites:true } as const

export function responsible(actor: TenantUser, site: number, form?: number | null,
  queue: IntakeKind = form ? 'form' : 'inquiry') {
  // Individual case grants do not cover future arrivals. Forms use the form ID.
  if ((queue === 'form') !== !!form) return false
  return can(actor,'receive',site,queue,form ?? undefined) &&
    can(actor,'claim',site,queue,form ?? undefined) && can(actor,'process',site,queue,form ?? undefined)
}
export async function activeRecipient(req: PayloadRequest, id: number | null, site: number, form?: number | null,
  queue?: IntakeKind) {
  if (!positiveId(id)) return false
  const user = await req.payload.db.findOne<User>({
    req, collection:'users', select:handlerFields, where:{ id:{ equals:id } },
  })
  return !!user && responsible({ ...user, accessPolicy:await readPolicy(req,id) },site,form,queue)
}

export async function handlers(req: PayloadRequest): Promise<Handler[]> {
  const options = { req, pagination:false, limit:0 } as const
  const users = await req.payload.db.find<User>({ ...options, collection:'users',select:handlerFields })
  const policies = await req.payload.db.find<AccountPolicy>({ ...options, collection:'account-policies' })
  const rights = new Map(policies.docs.map(row => [row.userKey,parsePolicy(row)]))
  return users.docs.map(user => ({ ...user, accessPolicy:rights.get(String(user.id)) }))
}

function value(raw: unknown, length: number, required = false) {
  if (typeof raw !== 'string' || raw.length > length || (required && !raw.trim()) ||
      hasAsciiControl(raw,'TAB+LF') || /[\p{Cs}\p{Cf}]/u.test(raw)) fail('FORMAT')
  return raw.trim()
}
function flag(raw: unknown) {
  if (typeof raw !== 'boolean') fail('FORMAT')
  return raw
}
function list(raw: unknown) {
  if (!Array.isArray(raw) || raw.length > 100) fail('FORMAT')
  return raw
}
function unique(keys: string[]) {
  if (new Set(keys).size !== keys.length) fail('FORMAT','/items','每种语言的同一位置只能配置一次。')
}

export function parseContacts(raw: unknown): ContactEntry[] {
  const contacts = list(raw).map(item => {
    const c = fields(item,['key','department','purpose','phone','fax','address','hours','email','external','locale','verified'])
    const key = value(c.key,48,true), locale = language(c.locale), verified = flag(c.verified)
    const phone = value(c.phone,40), email = value(c.email,254), external = value(c.external,1024)
    const address = value(c.address,240)
    const fax = value(c.fax===undefined ? '' : c.fax,40)
    if (fax && (!/^\+?[0-9 ()-]+$/.test(fax) || fax.replace(/\D/g,'').length<3)) {
      fail('FORMAT','/items','请核对传真号码。')
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key) ||
        (phone && (!/^\+?[0-9 ()-]+$/.test(phone) || phone.replace(/\D/g,'').length < 3)) ||
        (email && !/^[^\s<>@?&#]+@[^\s<>@?&#]+\.[^\s<>@?&#]+$/u.test(email)) ||
        (external && (!external.startsWith('https://') || !publicWebAddress(external) || /[?#]/.test(external))) ||
        (verified && !phone && !email && !external && !address)) {
      fail('FORMAT','/items','请核对部门标识、公开电话、电邮、地址及不带参数的 HTTPS 去向。')
    }
    return { key, locale, verified, department:value(c.department,100,verified),purpose:value(c.purpose,160,verified),
      phone,...(fax && {fax}),email,external,address,hours:value(c.hours,120) }
  })
  unique(contacts.map(c => c.locale + '/' + c.key))
  return contacts
}

export function parseRoutes(raw: unknown): IntakeRoute[] {
  const routes = list(raw).map((item): IntakeRoute => {
    const row = fields(item,['placement','locale','mode','purpose','notice','noticeVersion','reason','retentionDays',
      'query','paused','alternative','optional','recipientId','approved'])
    const { mode, retentionDays, optional } = row
    const locale = language(row.locale), placement = value(row.placement,48,true)
    const allowed = allowedOptionalFields(placement === 'career' || placement === 'supplier' ? placement : 'inquiry')
    const recipientId = row.recipientId === null ? null : positive(row.recipientId)
    const approved = flag(row.approved), open = mode === 'open'
    if ((mode !== 'open' && mode !== 'info' && mode !== 'paused') ||
        !/^(career|supplier|catalogue|(?:page|support|product):[1-9][0-9]{0,15})$/.test(placement) ||
        !Array.isArray(optional) || optional.some(k => !allowed.includes(k)) ||
        optional.length !== new Set(optional).size || typeof retentionDays !== 'number' ||
        !Number.isSafeInteger(retentionDays) || retentionDays < 0 || retentionDays > 3650) fail('FORMAT')
    if (open && (!approved || !recipientId || !retentionDays)) {
      fail('INVALID_PLAN','/items','开收前须核准告知、明确经办人及保留期限。')
    }
    return { mode, locale, placement, recipientId, approved, optional, retentionDays, query:flag(row.query),
      purpose:value(row.purpose,160,open), notice:value(row.notice,2000,open), noticeVersion:value(row.noticeVersion,64,open),
      reason:value(row.reason,500,open),paused:value(row.paused,240,mode === 'paused'),alternative:value(row.alternative,300) }
  })
  unique(routes.map(routeKey))
  return routes
}

export const routeKey = (r: Pick<IntakeRoute,'placement'|'locale'>) => r.locale + '/' + r.placement
export type ChannelRules = {
  contacts: ContactEntry[]
  routes: IntakeRoute[]
  bindings: Record<string,string>
}
export async function currentRules(req: PayloadRequest, site: number) {
  const db = await database(req,true)
  const owner = await channelOwner(db,String(site))
  if (!owner) return null
  const scope = site + '/' + owner.owner
  const row = await firstRow<{ content:string; version:number }>(db,
    sql`SELECT content,version FROM intake_rules WHERE scope_key=${scope}`)
  const data = row ? JSON.parse(row.content) as ChannelRules : { contacts:[], routes:[], bindings:{} }
  const rules: ChannelRules = {
    contacts:parseContacts(data.contacts), routes:parseRoutes(data.routes), bindings:data.bindings,
  }
  return { scope, owner, rules, revision:row?.version ?? 1 }
}
