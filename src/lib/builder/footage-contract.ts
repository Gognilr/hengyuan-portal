import type { SiteImageChoice } from './media-picker'

export type FootageLocale = 'zh' | 'en'
export type FootageKind = 'video' | 'captions'
export const footageLimits = { video:128 * 1024 * 1024, captions:1024 * 1024, photos:80,
  caption:300, title:160, transcript:20000 } as const

export type FootageRights = {
  source:string
  license:string
  authorized:boolean
  expiresAt:string | null
}
export type FootageAsset = FootageRights & {
  id:number
  version:number
  kind:FootageKind
  locale:FootageLocale
  name:string
  status:'active' | 'expired' | 'revoked' | 'missing'
}
export type FootageDraft = {
  pageId:number
  title:string
  photos:{ mediaId:number; caption:string }[]
  coverId:number | null
  posterId:number | null
  videoId:number | null
  captionsId:number | null
  transcript:string
}
export type FootageEntry = {
  id:number
  version:number
  locale:FootageLocale
  draft:FootageDraft
  publishedVersion:number | null
  published?:{
    title:string; pageId:number; videoId:number | null; captionsId:number | null
    posterId:number | null; photoIds:number[]
  }
  history:{ version:number; title:string; pageId:number; publishedAt:string }[]
  canEdit:boolean
  canPublish:boolean
  canWithdraw:boolean
  canRestore:boolean
}
export type FootageLibrary = {
  siteId:string
  locales:FootageLocale[]
  pages:{ id:number; title:string; locale:FootageLocale }[]
  entries:FootageEntry[]
  assets:FootageAsset[]
  images:SiteImageChoice[]
  canCreate:boolean
  canUpload:boolean
}
// A new draft has id:null and version:0. A restored release is a draft.
// Multipart upload fields: requestId, locale, kind, file, source, license,
// expiresAt (empty for no expiry). MP4 video and UTF-8 WebVTT only.
export type FootageCommand = { requestId:string; locale:FootageLocale; version:number } & (
  | { action:'save'; id:number | null; draft:FootageDraft }
  | { action:'publish' | 'withdraw'; id:number }
  | { action:'restore'; id:number; restoreVersion:number }
  | { action:'license'; id:number; rights:FootageRights }
)
export type FootageReceipt = { siteId:string; id:number; version:number }
export type FootageImageUse = {
  id:number; title:string; revision:number; stage:'draft' | 'published'
  position:'photo' | 'cover' | 'poster'; index:number | null
}
export type PublicFootage = {
  id:number
  title:string
  photos:{ id:number; src:string; alt:string; caption:string }[]
  coverId:number | null
  poster:string | null
  video:string | null
  captions:string | null
  transcript:string
}
