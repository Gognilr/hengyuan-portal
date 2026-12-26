import type { Certificate } from '../../payload-types'
import type { certificateTerm } from '../trust/certificate'

export type CertificateCopy = { title:string; holder:string; issuer:string; scope:string }
export type CertificateContent = {
  category:Certificate['category']; certCode:string; issuedAt:string; validUntil:string
  hideWhenExpired:boolean; sortOrder:number; zh:CertificateCopy; en:CertificateCopy
}
export type CertificateCandidate = { content:CertificateContent; renewal:boolean; by:string; at:string }
export type CertificateState = {
  revision:number
  draft:CertificateCandidate | null
  previous:CertificateContent | null
}
export type CertificateEntry = CertificateState & {
  id:number; basis:string; current:CertificateContent
  publication:'pending' | 'approved' | 'withdrawn'
  term:ReturnType<typeof certificateTerm>
  permissions:{ edit:boolean; withdraw:boolean; publish:boolean }
}
export type CertificateList = {
  siteId:string; bilingual:boolean; enabled:boolean; create:boolean; today:string; rows:CertificateEntry[]
}

export function blankCertificate(): CertificateContent {
  const copy = { title:'',holder:'',issuer:'',scope:'' }
  return { category:'system',certCode:'',issuedAt:'',validUntil:'',hideWhenExpired:true,
    sortOrder:10,zh:{ ...copy },en:{ ...copy } }
}

export function completeCertificateCopy(copy: CertificateCopy) {
  return [copy.title,copy.holder,copy.issuer,copy.scope].every(value => !!value.trim())
}
