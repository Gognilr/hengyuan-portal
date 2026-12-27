import { hasAsciiControl } from '../../../lib/ascii-controls'
import {
  exchangeActions, exchangeFields, exchangeRowStates, exchangeStates, type ExchangeBatch, type ExchangeCommand,
  type ExchangeConnection, type ExchangeMapping, type ExchangeReceipt, type ExchangeRow, type ExchangeView,
} from '../../../lib/builder/exchange-contract'
import { exitActions, exitPhases, type ExitCommand, type ExitReceipt, type ExitView } from '../../../lib/builder/exit-contract'
import type { SiteContext, TransferKey } from './contracts'
import { api, isObject, isRevision, numericId } from './transport'

export const transferPath = (siteId:string, kind:TransferKey) => api + '/sites/' + siteId + '/' + kind
export const stamp = (time:string) => new Date(time).toLocaleString('zh-CN',{hour12:false})
const text = (value:unknown):value is string => typeof value === 'string' && !!value.trim() && !hasAsciiControl(value)
const at = (value:unknown) => text(value) && Number.isFinite(Date.parse(value))
const count = (value:unknown) => value === 0 || isRevision(value)
const known = (values:object,value:unknown) => text(value) && Object.hasOwn(values,value)
const choices = (items:unknown,values:string[]) => Array.isArray(items) &&
  items.every(item => values.includes(item)) && new Set(items).size === items.length
const distinct = (ids:string[]) => new Set(ids).size === ids.length
const digest = (value:unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

function mapping(row:unknown):row is ExchangeMapping {
  return isObject(row) && text(row.column) && known(exchangeFields,row.field)
}
function exchangeRow(row:unknown):row is ExchangeRow {
  return isObject(row) && [row.value,row.baseline,row.current,row.reason].every(v => typeof v === 'string') &&
    known(exchangeRowStates,row.state) && count(row.attempts) && choices(row.actions,['accept','resolve','keep','replay']) && mapping(row)
}
function batch(item:unknown):item is ExchangeBatch {
  return isObject(item) && text(item.batchId) && at(item.updatedAt) && typeof item.canReplay === 'boolean' &&
    Array.isArray(item.rows) && item.rows.length > 0 && item.rows.every(exchangeRow) &&
    distinct(item.rows.map(row => row.column))
}
function connection(item:unknown):item is ExchangeConnection {
  if (!isObject(item) || !numericId(item.connectionId) || !numericId(item.ownerId) || !numericId(item.pageId) ||
      !text(item.source) || !isRevision(item.intervalHours) || !at(item.validUntil) ||
      !known(exchangeStates,item.state) || !(item.lastUpdatedAt === null || at(item.lastUpdatedAt)) ||
      typeof item.fresh !== 'boolean' || typeof item.next !== 'string' ||
      !choices(item.actions,['preview','receive','offline','online','pause','resume','revoke']) ||
      !Array.isArray(item.mappings) || !item.mappings.length || !item.mappings.every(mapping) ||
      !Array.isArray(item.batches) || !item.batches.every(batch)) return false
  const fields = item.mappings
  return distinct(fields.map(row => row.column)) && distinct(fields.map(row => row.field)) &&
    distinct(item.batches.map(row => row.batchId)) && item.batches.every(entry =>
      entry.rows.every(row => fields.some(field => field.column === row.column && field.field === row.field)))
}
export function validExchange(view:unknown,site:SiteContext):view is ExchangeView {
  return site.permissions.exchange === true && isObject(view) && view.siteId === site.id &&
    view.revision === site.revision && digest(view.version) && at(view.asOf) && typeof view.blocked === 'boolean' &&
    Array.isArray(view.pages) && view.pages.every(page => isObject(page) && numericId(page.pageId) &&
      typeof page.title === 'string' && isRevision(page.revision)) && distinct(view.pages.map(page => page.pageId)) &&
    Array.isArray(view.connections) && view.connections.every(connection) && distinct(view.connections.map(row => row.connectionId))
}
export function exchangeReceipt(body:unknown,view:ExchangeView,command:ExchangeCommand):body is ExchangeReceipt {
  if (!isObject(body) || body.siteId !== view.siteId || !digest(body.version) || !text(body.message) ||
      body.action !== command.action || !known(exchangeActions,body.action) || !numericId(body.connectionId) ||
      ('connectionId' in command && body.connectionId !== command.connectionId) ||
      (body.duplicate !== undefined && typeof body.duplicate !== 'boolean')) return false
  if (command.action !== 'preview') return body.preview === undefined && numericId(body.eventId)
  const preview = body.preview
  const fields = view.connections.find(row => row.connectionId === command.connectionId)?.mappings
  return body.version === view.version && batch(preview) && preview.batchId === command.batchId &&
    Date.parse(preview.updatedAt) === Date.parse(command.updatedAt) && preview.rows.length === command.rows.length &&
    preview.rows.every(row => fields?.some(field => field.column === row.column && field.field === row.field) &&
      command.rows.some(input => input.column === row.column))
}

export function validExit(view:unknown,site:SiteContext):view is ExitView {
  if (!site.permissions.offboard || !isObject(view) || view.siteId !== site.id || view.revision !== site.revision ||
      !digest(view.version) || !known(exitPhases,view.phase) || typeof view.next !== 'string' ||
      !choices(view.actions,Object.keys(exitActions)) || !isObject(view.counts) || !isObject(view.inventory)) return false
  const {counts,inventory} = view
  return [counts.entries,counts.assets,counts.excluded,inventory.domains,inventory.aliases,
      inventory.certificates,inventory.connections].every(count) &&
    [view.senderId,view.recipientId].every(id => id === null || numericId(id)) &&
    (view.days === null || isRevision(view.days) && view.days <= 3650) &&
    (view.recoverUntil === null || at(view.recoverUntil)) && (view.digest === null || digest(view.digest)) &&
    [view.warnings,view.errors,view.targets].every(list => Array.isArray(list) && list.every(v => typeof v === 'string')) &&
    Array.isArray(view.recipients) && view.recipients.every(person => isObject(person) && numericId(person.id) &&
      typeof person.name === 'string') && distinct(view.recipients.map(row => row.id)) &&
    Array.isArray(view.mappings) && view.mappings.every(row => isObject(row) && text(row.from) &&
      (row.to === null || text(row.to))) &&
    Array.isArray(view.history) && view.history.every(event => isObject(event) && numericId(event.eventId) &&
      known(exitActions,event.action) && at(event.at) && numericId(event.accountId) && (event.digest === null || digest(event.digest)))
}
export function exitReceipt(body:unknown,view:ExitView,command:ExitCommand):body is ExitReceipt {
  if (!isObject(body) || body.siteId !== view.siteId || !digest(body.version) || !numericId(body.eventId) ||
      body.action !== command.action || !digest(body.digest) ||
      command.action !== 'prepare' && body.digest !== view.digest) return false
  if (command.action === 'download') return typeof body.file === 'string' && !!view.digest && body.digest === view.digest
  return body.file === undefined && (command.action !== 'accept' || body.digest === command.digest)
}
