import { validFactKey, type PublicFact } from '../builder/enterprise-contract'
import { isSpecification, validCredentials, type CredentialCategory, validCategories, type DocumentCategory, type Specification } from './portable-sections'
import type { ContactCard } from '../intake/contract'
import type { PlannedBlock } from './registry'
import { record, records } from './text'
import type { BlockBinding, PortalItem } from './public-model'

export const editorialModes = {
  matrix:'按用途对比', overview:'栏目引言与通栏大图', values:'方针与理念', album:'实景相册', sequence:'工序图解',
  chapter:'图文导读', impactStory:'实景与核心数据', banner:'通栏题图', routes:'业务入口',
  location:'地址与电话', message:'留言引导', localChecklist:'本地咨询清单', prose:'分栏正文', timeline:'时间轴', disclosure:'折叠专题',
  measurements:'指标横排', capacities:'装置与规模', storyLinks:'关联报道', departments:'部门名录',
  related:'相关栏目', hiring:'在招岗位', notices:'公示列表', tenders:'采购招标列表',
} as const
export type EditorialMode=keyof typeof editorialModes
// Only the explicit standard layout opts into the new presentation. A bare
// editorial mode in a published edition still means its original layout.
export const editorialVariants = {
  overview:'mediaLeft', chapter:'mediaRight', disclosure:'horizontalAccordion',
  capacities:'capacityBars', related:'memberDirectory',
} as const satisfies Partial<Record<EditorialMode,
  import('./block-contracts').EditorialSplitBlock['variant'] |
  import('./block-contracts').StatsMetricsBlock['variant'] |
  import('./block-contracts').IndustryShowcaseBlock['variant']>>
export type EditorialVariant = typeof editorialVariants[keyof typeof editorialVariants]
export function editorialVariant(kind?:string) {
  return kind && Object.hasOwn(editorialVariants,kind) ? editorialVariants[kind as keyof typeof editorialVariants] : undefined
}
export const destinations={products:'产品目录',news:'新闻中心',careers:'岗位列表'} as const
export const displays = {
  ...editorialModes,
  specComparison:'指标对照', resourceSearch:'资料检索', honorsCredentials:'荣誉与资质', usageFinder:'用途快查', cover:'全幅主视觉', samples:'精选产品', gallery:'相册', footageArchive:'已发布影像与选帧相册', process:'流程切换', feature:'图文专题',
  impact:'数据大图', figures:'共享数据', aside:'资讯侧栏', contact:'部门联系', officialQrLinks:'总部与官方渠道', item:'所属区段的子项',
} as const
export type Display = keyof typeof displays
export type ComparisonTable={
  columns:string[]
  rows:{name:string;unit:string;condition:string;method:string;values:string[]}[]
}
function validMatrix(input:unknown):input is ComparisonTable {
  const ok=(value:unknown)=>typeof value==='string'&&value.length<=120&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)
  if(!input||typeof input!=='object'||Object.keys(input).some(k=>k!=='columns'&&k!=='rows'))return false
  const {columns,rows}=input as ComparisonTable
  return Array.isArray(columns)&&columns.length>=2&&columns.length<=6&&columns.every(ok)&&
    Array.isArray(rows)&&rows.length<=50&&rows.every(r=>r&&typeof r==='object'&&
      Object.keys(r).every(k=>['name','unit','method','condition','values'].includes(k))&&
      [r.name,r.unit,r.method,r.condition].every(ok)&&Array.isArray(r.values)&&
      r.values.length===columns.length&&r.values.every(ok))
}
export type Showcase = {
  citation?:string
  matrix?:ComparisonTable
  categories?:CredentialCategory[]
  specification?:Specification
  sectionVariant?:EditorialVariant | import('./block-contracts').HonorsCredentialsBlock['variant'] | import('./block-contracts').SpecComparisonBlock['variant'] | import('./block-contracts').ResourceSearchBlock['variant']
  sourceMode?:'enterpriseUnits'|'manual'
  docCategories?:DocumentCategory[]
  kind:Display
  destination?:keyof typeof destinations
  eyebrow?:string
  button?:string
  caption?:string
  sampleLimit?:number
  splitAt?:number
  initial?:number
  parent?:string
  article?:number
  facts?:string[]
  contacts?:string[]
}
export type DisplayChoices = {
  facts:PublicFact[]
  members?:import('../builder/enterprise-public').PublicUnit[]
  contacts:ContactCard[]
  citations?:{key:string;label:string}[]
  articles:{id:number;title:string}[]
}
export const hasItems = (kind?:Display) => kind==='cover' || kind==='gallery' || kind==='process' || kind==='feature' || !!kind && ['values','album','sequence','routes','timeline','disclosure','storyLinks','related'].includes(kind)
export const editorial=(kind?:string):kind is EditorialMode=>!!kind && Object.hasOwn(editorialModes,kind)
export const usesContacts=(kind?:string)=>kind==='contact'||kind==='departments'||kind==='location'
export const usesMemberDirectory=(view?:Showcase|null)=>view?.sectionVariant==='memberDirectory' && view.sourceMode!=='manual'
const allowed = ['categories','sectionVariant','sourceMode','specification','docCategories','kind','citation','matrix','destination','eyebrow','button','caption','sampleLimit','splitAt','initial','parent','article','facts','contacts']
const validKeys = (value:unknown,pattern:RegExp) => value===undefined || Array.isArray(value) && value.length<=8 &&
  new Set(value).size===value.length && value.every(k=>typeof k==='string' && pattern.test(k))
const positive = (v:unknown,n:number)=>v===undefined || typeof v==='number' && Number.isSafeInteger(v) && v>0 && v<=n
export function displayOf(value:unknown):Showcase|undefined {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).some(k=>!allowed.includes(k))) return
  const v = value as Showcase
  if (!Object.hasOwn(v,'kind') || typeof v.kind!=='string' || !Object.hasOwn(displays,v.kind) ||
    [v.eyebrow,v.button,v.caption].some((s,i)=>s!==undefined && (typeof s!=='string' ||
      s.length>(i===2 ? 100 : 40) || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(s))) ||
    (v.citation!==undefined && (!editorial(v.kind)||typeof v.citation!=='string'||!/^[a-zA-Z0-9_-]{8,64}$/.test(v.citation))) ||
    (v.kind==='honorsCredentials' ? !validCredentials(v.categories) : v.categories!==undefined) ||
    (v.sourceMode!==undefined && (v.sectionVariant!=='memberDirectory' || !['manual','enterpriseUnits'].includes(v.sourceMode))) ||
    ((v.sectionVariant==='mediaLeft'||v.sectionVariant==='mediaRight') && (v.facts?.length??0)>4) ||
    (v.sectionVariant!==undefined && !(v.sectionVariant===editorialVariant(v.kind) ||
      v.kind==='honorsCredentials' && (v.sectionVariant==='fourColGrid'||v.sectionVariant==='certBadgeStrip') ||
      v.kind==='specComparison' && (v.sectionVariant==='dualUsageCards'||v.sectionVariant==='fullMatrixLink') ||
      v.kind==='resourceSearch' && (v.sectionVariant==='quickSearchBar'||v.sectionVariant==='categoryEntryCards'))) ||
    (v.specification!==undefined && (v.kind!=='specComparison'||!isSpecification(v.specification))) ||
    (v.kind==='resourceSearch' ? !validCategories(v.docCategories) : v.docCategories!==undefined) ||
    (v.matrix!==undefined&&(v.kind!=='matrix'||!validMatrix(v.matrix))) ||
    (v.destination!==undefined && (typeof v.destination!=='string' || !Object.hasOwn(destinations,v.destination) || v.article!==undefined)) ||
    (v.sampleLimit!==undefined && (v.kind!=='samples' || !positive(v.sampleLimit,12))) ||
    !positive(v.splitAt,119) || !positive(v.initial,24) || !positive(v.article,Number.MAX_SAFE_INTEGER) ||
    (v.initial!==undefined && !hasItems(v.kind)) ||
    (v.kind==='item' ? typeof v.parent!=='string' || !(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v.parent) && v.parent.length<=48) : v.parent!==undefined) ||
    !validKeys(v.facts,/^[a-z][a-z0-9-]{0,63}$/) || v.facts?.some(k=>!validFactKey(k)) || !validKeys(v.contacts,/^[a-z0-9-]{1,48}$/) || v.contacts?.some(k=>!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(k)) ||
    (v.contacts!==undefined && (!usesContacts(v.kind)||v.contacts.some(k=>k==='complaint'||k==='report')))) return
  return v
}
// Only presentation settings cross the public page boundary. The site query
// has already resolved references, including the action's effective label.
export function publicDisplay(value:unknown):Showcase|undefined {
  const view=displayOf(value)
  if (!view) return
  const result={...view}
  // A withdrawn article must not turn a cover link into the default scroll action.
  if (view.kind==='cover' && view.article) delete result.button
  delete result.specification
  delete result.citation
  delete result.destination
  delete result.article
  delete result.contacts
  delete result.facts
  return result
}
// Check the source layout before hidden sections are omitted from the projection.
// Hiding a placed archive must not reattach it at the bottom of the page.
export function positionsFootage(layout:unknown) {
  return records(layout).some(b=>b.blockType==='intro' && record(b.showcase)?.kind==='footageArchive')
}
export function displayFor(block:PlannedBlock) {
  return block.type==='intro' && block.variant!=='locations' ? displayOf(block.fields.showcase) : undefined
}
export function pickKeys<T extends {key:string}>(keys:readonly string[]|undefined, rows:readonly T[]) {
  const byKey = new Map(rows.map(row=>[row.key,row]))
  return (keys ?? []).flatMap(key=>byKey.get(key) ?? [])
}
export type DisplayRow = {
  key:string; title:string; body:string; view:Showcase; lead:boolean; binding:BlockBinding; dark?:boolean
}
export type DisplayGroup = {main:DisplayRow; items:DisplayRow[]; news?:{key:string;title:string;rows:readonly PortalItem[];more?:BlockBinding['secondary']}}
export function groupDisplays(blocks:readonly PlannedBlock[],bind:(key:string)=>BlockBinding,lead?:string) {
  const used = new Set<string>()
  const groups = new Map<string,DisplayGroup>()
  const rows = blocks.flatMap(block=>{
    const view = displayFor(block)
    if (!view) return []
    used.add(block.key)
    const {title,body} = block.fields
    return [{key:block.key,view,title:typeof title==='string'?title:'',body:typeof body==='string'?body:'',
      lead:lead===block.key,binding:bind(block.key),...(block.fields.tone==='dark' && {dark:true})}]
  })
  for (const main of rows) {
    if (main.view.kind==='item') continue
    const prev = blocks[blocks.findIndex(b=>b.key===main.key)-1]
    const news = main.view.kind==='aside' && prev?.type==='contentList' && prev.fields.source==='news'
      ? {key:prev.key,title:String(prev.fields.title ?? ''),rows:bind(prev.key).items ?? [],more:bind(prev.key).secondary} : undefined
    if (news) used.add(news.key)
    groups.set(main.key,{main,news,items:hasItems(main.view.kind) ? rows.filter(r=>r.view.parent===main.key) : []})
  }
  return {groups,used}
}
