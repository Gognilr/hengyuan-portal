import { validFormKey } from '../trust/document-policy'
import { isoExpiry, validPhotoText } from './editorial-image'

export const supplyLabels = { available:'可供', research:'研发中', illustrative:'示意', unverified:'待核' }
export const supplySources = { available:'供货核准凭证', research:'研发公开依据', illustrative:'示意公开依据' }
export type SupplyState = keyof typeof supplyLabels
export type SupplyDraft = {
  state:keyof typeof supplySources
  sourceRef:string
  scope:string
  channel:'website'
  validUntil:string
}
export type SupplyTarget = { productId:number; formKey:string; productVersion:string }
export type SupplyCommand = SupplyTarget & { requestId:string; id:number | null; version:number } & (
  { action:'save'; draft:SupplyDraft } |
  { action:'publish'; confirmed:true } |
  { action:'withdraw' }
)
export type SupplyEvent = {
  id:number; version:number; productVersion:string; action:SupplyCommand['action']
  actorId:number; at:string; evidence:SupplyDraft
}
export type SupplyEntry = SupplyTarget & {
  name:string; formName:string; hasProduction:boolean; producedAt:string
  active:boolean; canEdit:boolean; canPublish:boolean; canWithdraw:boolean
  history:SupplyEvent[]
}
export type SupplyLibrary = { siteId:string; entries:SupplyEntry[] }

export const supplyKey = (productId:number,formKey:string) => productId + '/' + formKey
const object = (v:unknown):v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const positive = (v:unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0

export function supplyDraft(value:unknown):value is SupplyDraft {
  return object(value) && Object.keys(value).length === 5 &&
    typeof value.state === 'string' && Object.hasOwn(supplySources,value.state) &&
    validPhotoText(value.sourceRef) && validPhotoText(value.scope) &&
    value.channel === 'website' && isoExpiry(value.validUntil)
}

export function supplyEvent(value:unknown):value is SupplyEvent {
  return object(value) && positive(value.id) && positive(value.version) && positive(value.actorId) &&
    isoExpiry(value.productVersion) && isoExpiry(value.at) && supplyDraft(value.evidence) &&
    (value.action === 'save' || value.action === 'publish' || value.action === 'withdraw')
}

export function supplyLibrary(value:unknown,siteId:string):value is SupplyLibrary {
  if (!object(value) || value.siteId !== siteId || !Array.isArray(value.entries)) return false
  const seen = new Set<string>()
  for (const entry of value.entries) {
    if (!object(entry) || !positive(entry.productId) || entry.formKey !== '' && !validFormKey(entry.formKey) ||
        !isoExpiry(entry.productVersion) || !Array.isArray(entry.history) || !entry.history.every(supplyEvent) ||
        ![entry.name,entry.formName,entry.producedAt].every(v => typeof v === 'string') ||
        ![entry.active,entry.canEdit,entry.canPublish,entry.canWithdraw,entry.hasProduction].every(v => typeof v === 'boolean')) return false
    const key = supplyKey(Number(entry.productId),entry.formKey)
    if (seen.has(key)) return false
    seen.add(key)
  }
  return true
}

export function supplyIssue(evidence:SupplyDraft,productionRef:string,now:number) {
  if (!supplyDraft(evidence)) return '请填写独立凭证、适用范围和有效期限。'
  const normal = (value:string) => value.normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200f\ufeff]/gu,'')
  if (productionRef && normal(evidence.sourceRef) === normal(productionRef)) return '生产记录不能代替独立核准凭证。'
  if (/^(?:报价|参考报价|询价|询盘|咨询意向|采购意向|客户咨询|(?:quote|quotation|inquiry|lead|rfq)(?:$|[\d:/#_-]))|\/(?:prices|quotes|inquiries|leads)\//u.test(normal(evidence.sourceRef))) {
    return '咨询意向和报价不能代替独立核准凭证。'
  }
  if (Date.parse(evidence.validUntil) <= now) return '凭证已到期，请重新核实。'
}

// A newer expired decision or a withdrawal must never reveal the previous approval.
export function supplyState(decision:SupplyEvent | undefined,productVersion:string,productionRef:string,now:number):SupplyState {
  if (decision?.action !== 'publish' || decision.productVersion !== productVersion ||
      Date.parse(decision.at) > now || supplyIssue(decision.evidence,productionRef,now)) return 'unverified'
  return decision.evidence.state
}
