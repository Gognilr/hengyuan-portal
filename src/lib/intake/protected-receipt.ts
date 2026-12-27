import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Language } from '../builder/command-utils'
import type { ProtectedQueue } from './protected-contract'

const prefix = (queue:ProtectedQueue) => queue === 'complaint' ? 'CS-' : 'JB-'

export function newProtectedReceipt(queue:ProtectedQueue, now:Date) {
  return prefix(queue) + now.toISOString().slice(0,10).replaceAll('-','') +
    '-' + randomBytes(16).toString('hex').toUpperCase()
}

// A raw number can locate an item for an authorised handler. The visitor
// credential is valid only for the original enterprise, channel and language.
export function signProtectedReceipt(secret:string, site:number, owner:string, queue:ProtectedQueue,
  locale:Language, receipt:string) {
  const tag = createHmac('sha256',secret)
    .update(JSON.stringify(['portal:protected:receipt:v1',site,owner,queue,locale,receipt]))
    .digest('hex').slice(0,32).toUpperCase()
  return receipt + '.' + tag
}

export function verifyProtectedReceipt(secret:string, site:number, owner:string, queue:ProtectedQueue,
  locale:Language, input:unknown) {
  if (typeof input !== 'string' || input.length > 100) return null
  const value = input.trim().toUpperCase()
  if (!value.startsWith(prefix(queue)) || !/^(CS|JB)-\d{8}-[A-F0-9]{32}\.[A-F0-9]{32}$/.test(value)) return null
  const receipt = value.split('.')[0]
  const signed = signProtectedReceipt(secret,site,owner,queue,locale,receipt)
  return timingSafeEqual(Buffer.from(value),Buffer.from(signed)) ? receipt : null
}
