export type SharingLocale = 'zh' | 'en'
export type SharingSite = { id:string; name:string; slug:string }
export type SharingPeer = SharingSite & { downloads:boolean; bilingual:boolean; basis:string }
export type SharingFile = {
  id:number; revision:number; title:string; code:string; edition:string; locale:SharingLocale
  expiresAt:string | null; targets:string[]
}
export type SharingAction = 'link' | 'request' | 'offer' | 'accept' | 'publish' | 'revoke'
export type SharingRow = {
  id:number; version:number; source:SharingSite; target:SharingSite
  note:string; expiresAt:string | null; createdAt:string
  revoked:{ siteId:string; at:string; reason:string } | null
  unavailable:string | null
  resource:{
    code:string; edition:string; locale:SharingLocale; placement:'downloads'
    title:string | null; offeredAt:string | null; acceptedAt:string | null; publishedAt:string | null
    targets:string[]
  } | null
}
export type SharingView = {
  siteId:string; peers:SharingPeer[]; files:SharingFile[]; rows:SharingRow[]
  permissions:{ edit:boolean; publish:boolean; withdraw:boolean }
  active:boolean; downloads:boolean; bilingual:boolean
}
export type SharingReceipt = { siteId:string; id:number; version:number }
export type SharingCommand = {
  action:SharingAction; requestId:string; id:number | null; version:number; confirmed:true
  peerId?:string; basis?:string; note?:string; expiresAt?:string | null; placement?:'downloads'; locale?:SharingLocale
  code?:string; edition?:string; documentId?:number; revision?:number; reason?:string
}

export function sharedDownload(site:string, grant:number, version:number, lang:SharingLocale) {
  const params = new URLSearchParams({ site, lang, version:String(version), placement:'downloads' })
  return '/api/shared-documents/' + grant + '/download?' + params.toString()
}
