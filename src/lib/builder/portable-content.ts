import type { PayloadRequest } from 'payload'
import { positiveId } from '../../access/policy'
import { liveSite } from '../../access/publicSite'
import { brandAssets } from '../design/brand-assets'
import { resolveDesign } from '../design/resolve'
import { publicIndex, type IndexEntry } from '../discovery/projection'
import { redirectPath } from '../discovery/seo-path'
import { includedEntries, readSettings } from '../discovery/settings'
import { expandModules } from '../site/context'
import { productFormHref } from '../site/product-routes'
import { encodeRouteSlug, routeCollisionKey, validSlug } from '../site/routes'
import { validFormKey } from '../trust/document-policy'
import { publicBrand } from './brand-identity'
import { channelOwner } from './channel-access'
import { fail, id, type Language } from './command-utils'
import { brandProjection, isoExpiry } from './editorial-image'
import { publicCopyright } from './filing-contract'
import { portableAssets, type ImageUse } from './portable-assets'
import { anonymous, digest, portableAudit, type PortableAudit } from './portable-policy'
import { portablePosts, portableStructure, type PortableEntry } from './portable-structure'
import { projectTransfer } from './project-store'
import { database } from './store'

type Package = {
  content:object; paths:string[]; warnings:string[]; errors:string[]
  counts:{entries:number;assets:number;excluded:number}
  assertFresh:()=>void
}
const limit = 32*1024*1024
const blocked = (error:string):Package => ({content:{},paths:[],warnings:[],errors:[error],
  counts:{entries:0,assets:0,excluded:0},assertFresh:()=>fail('INVALID_PLAN','/report',error)})

async function published(req:PayloadRequest,site:number,locale:Language) {
  const {docs} = await req.payload.find({...anonymous(req,site,locale),collection:'sites',limit:2,
    context:{publicSiteScope:site,...brandProjection},where:{and:[liveSite,{id:{equals:site}}]},
    select:{_status:true,siteStatus:true,updatedAt:true,slug:true,name:true,shortName:true,designVersion:true,
      theme:true,themeVersion:true,shell:true,brandIdentity:true,starterKey:true,starterVersion:true,
      colorMode:true,brandPrimary:true,brandAccent:true,enabledModules:true,navigation:true,footer:{copyright:true}}})
  const row = docs[0]
  if (docs.length===1 && row.id===site && validSlug(row.slug) && row._status==='published' && row.siteStatus==='active') return row
}

function entryOf(row:IndexEntry,slug:string,locale:Language,audit:PortableAudit):PortableEntry|undefined {
  const root = '/sites/'+slug
  const [address,query] = row.href.split('?')
  const path = address===root ? '/' : address.startsWith(root+'/') && redirectPath(address.slice(root.length),false)
  const form = row.kind==='product' ? new URLSearchParams(query).get('form') : null
  if (!path || (path==='/')!==(row.kind==='home') || path.length>2048 || !positiveId(row.id) ||
      !isoExpiry(row.updatedAt) || !audit.text(path) || /(?:^|[-/])(?:session|callback|private|preview|reset|oauth|auth)(?:[-/]|$)|[a-f0-9]{24}/i.test(path) ||
      (form!==null && (!validFormKey(form) || !audit.text(form)))) return
  const expected = root+(path==='/' ? '' : encodeRouteSlug(path))+(locale==='en' ? '?lang=en' : '')
  if (row.href!==productFormHref(expected,form ?? undefined)) return
  const title = audit.text(row.title)
  if (!title) return
  // Download descriptions are reconstructed from the approved applicability
  // subset, so a blocked product is not reintroduced by a directory snippet.
  const body = path==='/downloads' ? [] : row.terms.map(audit.text).filter(Boolean)
  return {key:locale+':'+productFormHref(path,form ?? undefined),locale,kind:row.kind,id:row.id,path,form,
    category:row.category ?? null,updatedAt:row.updatedAt,title,subtitle:audit.text(row.subtitle),body}
}

type Structure = Awaited<ReturnType<typeof portableStructure>>
function references(structure:Structure) {
  const targets:string[] = []
  for (const item of structure.navigation) targets.push(item.entry,...item.children.map(child=>child.entry))
  for (const layout of structure.layouts) {
    targets.push(layout.entry,...layout.related)
    for (const block of layout.blocks) for (const link of block.links) targets.push(link.entry)
    for (const point of layout.stops) if (point.reading) targets.push(point.reading)
  }
  for (const doc of structure.documents) targets.push(doc.entry,...doc.appliesTo)
  return targets
}

// The exit command owns the dedicated authorisation and the surrounding
// transaction. Never cache a previous result, including its approved bytes.
export async function portableContent(req:PayloadRequest,siteId:string):Promise<Package> {
  const site = +id(siteId)
  const db = await database(req)
  const company = await channelOwner(db,siteId)
  const zh = await published(req,site,'zh')
  if (!company?.active || !zh || zh.slug!==company.slug || !isoExpiry(zh.updatedAt)) {
    return blocked('本站没有可读取的公开版本，请在移交前核对站点状态。')
  }
  const audit = portableAudit()
  const transfer = await projectTransfer(req,siteId)
  const design = resolveDesign(zh)
  if (design.kind==='unsupported') return blocked('无法识别当前模板版本，请核对后再移交。')
  const pack = (await publicBrand(req.payload,{...zh}))?.key
  const template = {design:design.kind,theme:zh.theme,themeVersion:zh.themeVersion ?? null,
    shell:design.kind==='v1' ? design.shell : null,starter:zh.starterKey ?? null,starterVersion:zh.starterVersion ?? null,
    pack:pack ?? null,version:pack ? brandAssets[pack].version : null}
  if (pack) audit.omit('品牌母版与定稿素材仅登记版本，原件不随包移交')
  const modules = expandModules(zh)
  const locales:Language[] = modules.bilingual ? ['zh','en'] : ['zh']
  const languages = []
  const uses:ImageUse[] = []
  const paths:string[] = []
  const keys = new Set<string>()
  const targets:string[] = []
  for (const locale of locales) {
    const current = locale==='zh' ? zh : await published(req,site,locale)
    if (!current && locale==='en') { audit.omit('英文版未公开'); continue }
    if (!current || current.slug!==zh.slug || current.updatedAt!==zh.updatedAt) fail('STALE')
    const rows = await publicIndex(req.payload,current,locale,req)
    const {settings} = await readSettings(db,site,company.owner,locale)
    const included = includedEntries(rows,settings.excluded)
    audit.omit('按本站收录设置排除的条目',rows.length-included.length)
    const entries:PortableEntry[] = []
    for (const row of included) {
      const entry = entryOf(row,zh.slug,locale,audit)
      if (entry) entries.push(entry)
      else audit.omit('地址或标题不适合离线移交')
    }
    entries.sort((a,b)=>a.key<b.key ? -1 : a.key>b.key ? 1 : 0)
    const parents = new Set(entries.filter(row=>row.kind==='product' && !row.form).map(row=>row.id))
    const related = entries.filter(entry=>!entry.form || parents.has(entry.id))
    audit.omit('产品主记录未纳入移交范围',entries.length-related.length)
    const eligible = await portablePosts(req,current,pack,locale,related,uses,audit)
    if (!eligible.length) { audit.omit('该语言没有可移交的公开内容'); continue }
    const routes = new Set<string>()
    for (const entry of eligible) {
      if (keys.has(entry.key)) return blocked('存在重复公开地址，请先核对本站路径。')
      keys.add(entry.key)
      if (entry.form) continue
      const route = routeCollisionKey(entry.path)
      if (!route || routes.has(route)) return blocked('公开地址存在歧义，请先核对本站路径。')
      routes.add(route)
      if (locale==='zh') paths.push(entry.path)
    }
    const structure = await portableStructure(req,current,pack,locale,eligible,uses,audit)
    for (const target of references(structure)) targets.push(target)
    languages.push({locale,name:audit.text(current.name),shortName:audit.text(current.shortName),
      copyright:audit.text(publicCopyright(current.footer?.copyright)),structure,
      entries:eligible.map(entry=>({...entry,sha256:digest(entry)}))})
  }
  if (!paths.length) return blocked('没有可移交的中文公开内容，请核对收录范围。')
  const manifest = {format:'qianyu-site-v1',siteId,slug:zh.slug,updatedAt:zh.updatedAt,template,modules,languages,
    licenses:{text:'本站公开内容，仅供本次站点移交',media:'仅限清单所列原件及许可范围',
      excluded:'来件、个人资料、内部记录、凭据、私有文件及受限的跨站资源不随包移交'}}
  const budget = limit-Buffer.byteLength(JSON.stringify(manifest),'utf8')
  if (budget<=0) return blocked('移交包超过 32 MiB，请缩小范围后重新生成。')
  const assets = await portableAssets(req,siteId,transfer,uses,audit,budget)
  for (const asset of assets) {
    audit.expires(asset.expiresAt)
    for (const use of asset.uses) targets.push(use.entry)
  }
  const unresolved = targets.filter(target=>!keys.has(target)).length
  if (unresolved) audit.errors.add('移交清单存在无法解析的引用，请核对后重新生成。')
  const latest = await channelOwner(db,siteId)
  if (!latest?.active || latest.owner!==company.owner || latest.slug!==zh.slug || latest.updated!==company.updated) fail('STALE')
  const exclusions = [...audit.reasons].map(([reason,count])=>({reason,count}))
  const warnings = exclusions.map(row=>row.reason+'（'+row.count+' 项）')
  const counts = {entries:keys.size,assets:assets.length,excluded:exclusions.reduce((n,row)=>n+row.count,0)}
  const report = {counts,exclusions,references:targets.length,unresolved,
    algorithm:'SHA-256',manifestSha256:digest(manifest)}
  const content = {...manifest,assets,report}
  if (Buffer.byteLength(JSON.stringify(content),'utf8')>limit) return blocked('移交包超过 32 MiB，请缩小范围后重新生成。')
  audit.assertFresh()
  return {content:audit.errors.size ? {} : content,paths,warnings,errors:[...audit.errors],counts,
    assertFresh:audit.assertFresh}
}
