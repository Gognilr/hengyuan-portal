// Shared with the studio and the public news section. No private workflow data in visitor DTOs.
export type NewsView = 'news' | 'writeNews' | 'translations' | 'newsTasks' | 'newsDisplay'
export type NewsSummary = {
  create:boolean; translate:boolean; design:boolean; drafts:boolean
  tasks:{id:string;label:string;kind?:NewsTask['kind'];time?:string;title?:string;locale?:NewsLocale}[]
}
export type NewsCategory = 'company_news' | 'industry_news'
export const newsCategories = {company_news:'公司新闻',industry_news:'国际与行业动态'} as const
export type NewsLocale = 'zh'|'en'
export type NewsText = {title:string;summary:string;content:string;source:string}
export const maxNewsImages = 24
export type NewsBody = {
  kind:'article'|'poster'
  originalUrl:string
  images:{id:number;revision:number;caption:string}[]
}
export type NewsVersion = {id:string;createdAt:string;text:NewsText;omittedAttachments:string[]}
export type NewsDraft = NewsText & {
  body?:NewsBody
  category:NewsCategory; slug:string; publishedAt:string; eventDate:string; recommended:boolean
  cover:{id:number;revision:number}|null
}
export const emptyNewsText = ():NewsText => ({title:'',summary:'',content:'',source:''})
export const newsSummaryText = (value:NewsText) => value.summary.trim() ||
  Array.from(value.content.trim().replace(/\s+/gu,' ')).slice(0,120).join('')
export const newsDay = (now=Date.now()) => new Date(now + 8*3600000).toISOString().slice(0,10)
export const newNews = ():NewsDraft => ({...emptyNewsText(),category:'company_news',slug:'',
  publishedAt:'',eventDate:'',recommended:false,cover:null})
export type NewsRules = {
  category:'all'|NewsCategory; order:'latest'|'recommended'; limit:number; layout:'lead'|'cards'|'list'
  showCategory:boolean; showDate:boolean; leadId:string|null
}
export const defaultNewsRules:NewsRules = {
  category:'all',order:'recommended',limit:3,layout:'lead',showCategory:true,showDate:true,leadId:null,
}
type Ranked = {id:string|number;category:string;publishedAt:string;recommended?:boolean|null}
export function rankNews<T extends Ranked>(rows:readonly T[],rules?:NewsRules):T[] {
  const weight = (row:T) => rules?.order === 'latest' ? 0 :
    String(row.id) === rules?.leadId ? 2 : row.recommended === true ? 1 : 0
  return rows.filter(r => (r.category === 'company_news' || r.category === 'industry_news') &&
    (!rules || rules.category === 'all' || r.category === rules.category))
    .sort((a,b) => weight(b)-weight(a) || b.publishedAt.localeCompare(a.publishedAt) || Number(b.id)-Number(a.id))
}
export type NewsPreview = Ranked & {id:string;title:string;summary:string;coverUrl?:string}
export type NewsTranslation = 'missing'|'changed'|'pending'|'checked'
export const newsTranslationLabels = {missing:'未译',changed:'原文变更',pending:'待校',checked:'已核'} as const
export type NewsTask = {
  label:string; kind:'edit'|'translate'|'review'; path:string; mine:boolean; until?:string; reason?:string
  title?:string; locale?:NewsLocale
}
export type NewsQueueEntry = {id:string;revision:number;task:NewsTask}
export type NewsQueue = {siteId:string;siteRevision:number;entries:NewsQueueEntry[];translate:boolean}
export type NewsEntry = {
  id:string; revision:number; draft:NewsDraft; live?:NewsPreview & NewsText & {eventDate?:string;publicUntil?:string;body?:NewsBody}; coverUrl?:string; visitorPath?:string
  schedule?:{runAt:string;baseRevision:number}
  canExpire?:boolean; publicUntil?:string
  liveTranslation?:NewsText; liveEnglishCoverUrl?:string; canPublishEnglish:boolean
  translation?:NewsText; original?:NewsText; terms:string[]; translationState?:NewsTranslation
  published:NewsLocale[]; submitted:NewsLocale[]; withdrawn:boolean; pending:boolean
  edit:boolean; translate:boolean; publish:boolean; withdraw:boolean; restore:boolean; canRestoreText?:boolean
  task?:NewsTask; returned?:{path:string;reason:string}; attachments:string[]
}
export type NewsLibrary = {
  groupDesign?:true
  carbonDesign?:true
  ruilaiDesign?:true
  siteId:string; siteRevision:number; bilingual:boolean; create:boolean; design:boolean; entries:NewsEntry[]
  covers:{id:number;revision:number;label:string;url:string}[]
  rules:NewsRules; rulesRevision:number; publishRules:boolean; activeRules?:NewsRules; glossary:{zh:string;en:string}[]
}
export type NewsOperation = 'submit'|'publish'|'withdraw'|'publishRules'
export type NewsCheck = {
  fields:{path:string;label:string;locale:NewsLocale|'shared';before:string;after:string}[]
  before:string[]; after:string[]; revisionSet:Record<string,number>; expiresAt:string; visitorPath:string
}
export type NewsCommand = {siteRevision:number;postId:string|null;baseRevision:number} & (
  | {action:'save';draft:NewsDraft}
  | {action:'translate';translation:NewsText;terms:string[]}
  | {action:'proof'|'claim'}
  | {action:'restore';versionId?:string}
  | {action:'defer';until:string;reason:string}
  | {action:'return';path:string;reason:string}
  | {action:'rules';rules:NewsRules}
  | {action:'check';operation:NewsOperation;locales:NewsLocale[]}
  | {action:NewsOperation;locales:NewsLocale[];revisionSet:Record<string,number>}
)
export type NewsReceipt = {postId:string|null;revision:number;eventId:string;visitorPath?:string}
