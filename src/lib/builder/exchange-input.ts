import { hasAsciiControl } from '../ascii-controls'
import { fail, fields, id, key, positive, record } from './command-utils'
import { exchangeFields, type ExchangeCommand, type ExchangeField, type ExchangeMapping } from './exchange-contract'

export function exchangeStamp(value:unknown) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) fail('FORMAT')
  return value
}
function timestamp(value:unknown) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString() !== value || value.length !== 24) fail('FORMAT')
  return value
}
function label(value:unknown,source=false) {
  if (typeof value !== 'string' || value.length > (source ? 48 : 64) || value !== value.trim() ||
      !/^[\p{Script=Han}A-Za-z0-9_. -]+$/u.test(value) || (!source && value.includes(' '))) {
    fail('FORMAT',source ? '/source' : '/column','请用中英文、数字、点、短横线或下划线填写名称和编号。')
  }
  return value
}
function columns<T extends {column:string}>(input:unknown,parse:(row:unknown)=>T):T[] {
  if (!Array.isArray(input) || !input.length || input.length > Object.keys(exchangeFields).length) fail('FORMAT')
  const rows = input.map(parse)
  if (new Set(rows.map(row => row.column)).size !== rows.length) fail('FORMAT','/column','同一来源列只能使用一次。')
  return rows
}
function mapping(input:unknown):ExchangeMapping {
  const {field,column} = fields(input,['column','field'])
  if (typeof field !== 'string' || !Object.hasOwn(exchangeFields,field)) fail('FORMAT')
  return {column:label(column),field:field as ExchangeField}
}
export function exchangeDecision(input:unknown):ExchangeCommand {
  const data = record(input)
  const action = data.action
  if (action === 'configure') {
    fields(data,['action','source','pageId','mappings','validUntil','intervalHours'])
    const mappings = columns(data.mappings,mapping)
    if (new Set(mappings.map(row => row.field)).size !== mappings.length) {
      fail('INVALID_PLAN','/mappings','一个目标字段只能指定一个权威来源。')
    }
    const intervalHours = positive(data.intervalHours)
    if (intervalHours > 8760) fail('FORMAT','/intervalHours','更新间隔应为 1 至 8760 个整小时。')
    return {action,source:label(data.source,true),pageId:id(data.pageId),mappings,
      validUntil:timestamp(data.validUntil),intervalHours}
  }
  const connectionId = id(data.connectionId)
  switch (action) {
    case 'preview':
    case 'receive': {
      fields(data,['action','connectionId','batchId','updatedAt','rows'])
      const rows = columns(data.rows,row => {
        const {column,value} = fields(row,['column','value'])
        if (typeof value !== 'string' || Array.from(value).length > 1200 || hasAsciiControl(value) ||
            /[\uD800-\uDFFF]/u.test(value)) fail('FORMAT','/rows','仅可送入不含控制字符的单行文本，每行最多 1200 字。')
        return {column:label(column),value}
      })
      return {action,connectionId,batchId:label(data.batchId),updatedAt:timestamp(data.updatedAt),rows}
    }
    case 'replay':
    case 'accept':
    case 'resolve':
    case 'keep': {
      fields(data,['action','connectionId','batchId','column'])
      const batchId = label(data.batchId)
      if (action === 'replay' && data.column === undefined) return {action,connectionId,batchId}
      return {action,connectionId,batchId,column:label(data.column)}
    }
    case 'pause':
    case 'resume':
    case 'offline':
    case 'online':
    case 'revoke':
      fields(data,['action','connectionId'])
      return {action,connectionId}
    default: fail('FORMAT')
  }
}
export function parseExchange(input:unknown) {
  const {requestId,version,...value} = record(input)
  return {requestId:key(requestId),version:exchangeStamp(version),command:exchangeDecision(value)}
}
