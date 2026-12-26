import { hasAsciiControl } from '../ascii-controls'
import { validFormKey } from '../trust/document-policy'
import { validPhotoText } from './editorial-image'

export type DeliveryText = { zh:string; en:string }
export type SubstanceDraft = {
  kind:'single'|'mixture'
  name:DeliveryText
  cas:string
  formula:string
  sourceRef:string
  edition:string
}
export type SubstanceEntry = {
  id:number; version:number; draft:SubstanceDraft
  live:{version:number;value:SubstanceDraft}|null
  history:{version:number;title:string}[]
}
export type DeliveryForm = {
  key:string|null
  name:DeliveryText
  packaging:DeliveryText
  inquiry:DeliveryText
  productionRef:string
  producedAt:string
  image:number|null
  imageRevision:number|null
}
export type DeliveryDraft = {substanceId:number|null; forms:DeliveryForm[]}
export type DeliveryImageUse = {
  productId:number; productName:string; formKey:string; formName:string; revision:number; stage:'draft'|'published'
}
export type ProductDelivery = {
  id:number; name:string; slug:string; draft:DeliveryDraft; revision:string; version:number
  published:boolean; pending:boolean; canEdit:boolean; canPublish:boolean; fullReview:boolean
  versions:{id:number;label:string}[]
}
export type DeliveryLibrary = {
  siteId:string; siteRevision:number; kind:'delivery'
  editIdentity:boolean; publishIdentity:boolean; withdrawIdentity:boolean; restoreIdentity:boolean
  substances:SubstanceEntry[]
  choices:{id:number;name:string;cas:string;version:number}[]
  products:ProductDelivery[]
}
type Stamp = { requestId:string; siteRevision:number }
export type DeliveryCommand = Stamp & (
  {target:'product';id:number;revision:string;identityVersion:number|null} & (
    {action:'save';draft:DeliveryDraft}|{action:'publish';confirmed:true}|{action:'restore';versionId:number}
  ) | {target:'substance';id:number|null;version:number} & (
    {action:'save';draft:SubstanceDraft}|{action:'publish'|'withdraw';confirmed:true}|{action:'restore';versionId:number}
  )
)
export const emptyText = ():DeliveryText => ({zh:'',en:''})
export const newDeliveryForm = ():DeliveryForm => ({key:null,name:emptyText(),packaging:emptyText(),inquiry:emptyText(),
  productionRef:'',producedAt:'',image:null,imageRevision:null})
export const newSubstance = ():SubstanceDraft => ({kind:'single',name:emptyText(),cas:'',formula:'',sourceRef:'',edition:''})
export const formLimit = 32

function only(value:unknown,keys:string[]):value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    keys.length === Object.keys(value).length && keys.every(k => Object.hasOwn(value,k))
}
const positive = (n:unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
function pair(v:unknown,required:boolean) {
  const valid = (s:unknown) => typeof s === 'string' && (s === '' ||
    (required ? validPhotoText(s,120) : s.length <= 2000 && !!s.trim() && !hasAsciiControl(s,'TAB+LF')))
  return only(v,['zh','en']) && valid(v.zh) && valid(v.en) && (!required || !!v.zh)
}

// Check a supplied identifier only. Never fill one in from a name or formula.
function validCas(value:unknown) {
  if (typeof value !== 'string' || !/^[1-9]\d{1,6}-\d{2}-\d$/.test(value)) return false
  const [check,...digits] = value.replaceAll('-','').split('').reverse()
  return digits.reduce((sum,n,i) => sum + Number(n)*(i+1),0) % 10 === Number(check)
}
export function substanceDraft(v:unknown):v is SubstanceDraft {
  return only(v,['kind','name','cas','formula','sourceRef','edition']) &&
    (v.kind === 'single' || v.kind === 'mixture') && pair(v.name,true) &&
    (v.cas === '' || v.kind === 'single' && validCas(v.cas)) &&
    (v.formula === '' || v.kind === 'single' && validPhotoText(v.formula,100)) &&
    validPhotoText(v.sourceRef,240) && validPhotoText(v.edition,80)
}

export function knownProduction(date:unknown,source:unknown) {
  if (!validPhotoText(source,240) || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const time = Date.parse(date+'T00:00:00.000Z')
  return Number.isFinite(time) && time <= Date.now() && new Date(time).toISOString().slice(0,10) === date
}

export function deliveryDraft(v:unknown,allowNew = false):v is DeliveryDraft {
  if (!only(v,['substanceId','forms']) || v.substanceId !== null && !positive(v.substanceId) ||
      !Array.isArray(v.forms) || v.forms.length > formLimit) return false
  const keys = new Set<string>()
  for (const f of v.forms) {
    if (!only(f,['key','name','packaging','inquiry','productionRef','producedAt','image','imageRevision']) ||
        !pair(f.name,true) || !pair(f.packaging,false) || !pair(f.inquiry,false) ||
        !((f.productionRef === '' && f.producedAt === '') || knownProduction(f.producedAt,f.productionRef)) ||
        !((f.image === null && f.imageRevision === null) || positive(f.image) && positive(f.imageRevision))) return false
    if (allowNew && f.key === null) continue
    if (!validFormKey(f.key) || keys.has(f.key)) return false
    keys.add(f.key)
  }
  return true
}
