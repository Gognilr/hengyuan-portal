import type { SiteImageChoice } from './media-picker'

export type ChannelKind = 'links' | 'accounts'
export const channelTitles = { links: '友情链接', accounts: '社交账号与二维码' } as const
export const platformNames = {
  wechat: ['微信公众号', 'WeChat Official Account'], douyin: ['抖音号', 'Douyin'],
  video: ['视频号', 'WeChat Channels'], work: ['企业微信', 'WeCom'], other: ['其他官方账号', 'Official account'],
} as const
export type LinkEntry = {
  id: string; label: string; href: string; locale: 'zh' | 'en'; owner: string
  startsAt: string; until: string; reviewAt: string
  status: 'pending' | 'verified' | 'timeout' | 'redirect' | 'broken' | 'paused'
  observed: string; note: string
}
export type LinkGroup = { id: string; name: string; links: LinkEntry[] }
export type AccountInput = {
  platform: keyof typeof platformNames; customPlatform: string; name: string; subject: string
  locale: 'zh' | 'en'; account: string; purpose: string; until: string; basis: string
  accountApproved: boolean
  mediaId: number | null; mediaRevision: number | null; codeUntil: string; destination: string
  originalChecked: boolean; displayChecked: boolean
}
export type ChannelAccount = AccountInput & { id: string; positions: string[] }
export type ChannelContent = { enabled: boolean; groups: LinkGroup[]; accounts: ChannelAccount[] }
export type ChannelChange =
  | { type: 'links'; groups: LinkGroup[] }
  | { type: 'account'; id: string | null; positions: string[]; data: AccountInput }
  | { type: 'remove'; id: string; positions: string[] }
export type ChannelReview = {
  siteId: string; kind: ChannelKind; revision: number; basis: string; bilingual: boolean; subject: string
  permissions: { configure: boolean; edit: boolean; publish: boolean; restore: boolean }
  draft: ChannelContent; live: ChannelContent; previous: ChannelContent | null
  positions: { id: string; label: string }[]
  images: SiteImageChoice[]
  sites: { name: string; href: string }[]
  pending: boolean; blockers: string[]; warnings: string[]; restoreIssues: string[]
  submitted?: { actor: string; at: string }; approved?: { actor: string; at: string }
}
export type PublicAccount = {
  platform: string; name: string; account?: string; src?: string; until: string; codeUntil?: string
}
export type PublicChannels = {
  groups: { name: string; links: { label: string; href: string; until: string }[] }[]
  footer: PublicAccount[]; contact: PublicAccount[]; sidebar: PublicAccount[]
}
