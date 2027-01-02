import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { hasPlatform } from '../../access/policy'
import { hasAsciiControl } from '../ascii-controls'
import { blockRegistry, editableTypes, listVariantIssue } from '../design/registry'
import { fail, fields, id, positive, type Obj } from './command-utils'
import type { Edition, EditionOption, EditionReceipt, EditionSpec } from './edition-contract'
import { database, firstRow } from './store'
import { themeNames } from './workbench-contract'

const roles = {home:'首页',standard:'普通页',contact:'联系页',feature:'专题页'}
const layouts = {auto:'自动',story:'叙事',finder:'查找',split:'分栏',gallery:'图廊',none:'不设首屏'}
const variants:Record<string,string> = {
  text:'文字',split:'分栏',wide:'横图',portrait:'竖图',rows:'清单',gallery:'图廊',inline:'行内',columns:'分列',
}
function entries(labels:Record<string,string>) {
  return Object.entries(labels).map(([value,label]) => ({value,label}))
}

// A release selects a supported representation. Never import renderers, script,
// module switches, rich text, new slot bindings or client-provided field paths.
export const editionOptions:EditionOption[] = [
  {kind:'theme',subject:'theme',label:'站点主题',values:entries(themeNames),
    compatibility:'工作室 v1 · 保留本站主题版本、品牌、页眉页脚和内容。'},
  ...Object.entries(roles).map(([subject,label]) => ({
    kind:'template' as const,subject,label:label+'首屏',values:entries(layouts),
    compatibility:'工作室 v1 · 同类页面，保留区段顺序、图位、路径与双语内容。首屏需匹配现有区段。',
  })),
  ...editableTypes.flatMap(subject => {
    const block = blockRegistry[subject]
    // Generic edition changes cannot assume a news or product source.
    const values = block.variants.filter(key => key !== 'locations' && !listVariantIssue(key)).map(value => ({value,label:variants[value]}))
    if (values.length < 2) return []
    return [{kind:'component' as const,subject,label:block.label,values,
      compatibility:'组件 v'+block.version+' · 仅切换同一组件样式。'+block.empty+'，保留原字段和图位。'}]
  }),
  {kind:'module',subject:'products',label:'产品目录',values:entries({standard:'标准目录',compare:'指标对比'}),
    compatibility:'工作室 v1 · 仅限已启用产品模块的站点，沿用本站产品和指标，不开关模块。'},
]

export function editionOption(spec:EditionSpec) {
  fields(spec,['kind','subject','from','to'])
  const option = editionOptions.find(o => o.kind === spec.kind && o.subject === spec.subject)
  if (!option || spec.from === spec.to ||
      ![spec.from,spec.to].every(value => option.values.some(row => row.value === value))) {
    fail('FORMAT','/spec','请选择同一兼容范围内的两个不同版本。')
  }
  return option
}

type CatalogRow = {
  id:number; number:number; version:number; state:Edition['state']; manifest:string; changed_at:string
}
function unpack(row:CatalogRow):Edition {
  const {spec,note,label,compatibility,fromLabel,toLabel} = JSON.parse(row.manifest) as
    Pick<Edition,'spec'|'note'|'label'|'compatibility'|'fromLabel'|'toLabel'>
  return {id:String(row.id),number:row.number,version:row.version,state:row.state,
    spec,note,label,compatibility,fromLabel,toLabel,changedAt:row.changed_at}
}

export async function editionById(req:PayloadRequest,editionId:string) {
  const row = await firstRow<CatalogRow>(await database(req),sql`SELECT * FROM edition_catalog WHERE id=${+editionId}`)
  if (!row) fail('NOT_FOUND')
  return unpack(row)
}

export function editionOffset(value:unknown) {
  const page = positive(value)
  if (page > 1000000) fail('FORMAT')
  return (page-1)*10
}

export async function readCatalog(req:PayloadRequest,body:Obj) {
  const {page} = fields(body,['page'])
  const admin = hasPlatform(req.user,'editions')
  if (!admin && !hasPlatform(req.user,'fleet')) fail('DENIED')
  const db = await database(req)
  const visible = admin ? sql`1` : sql`state <> 'registered'`
  const count = await firstRow<{total:number}>(db,sql`SELECT COUNT(*) total FROM edition_catalog WHERE ${visible}`)
  const rows = await db.all<CatalogRow>(sql`SELECT * FROM edition_catalog WHERE ${visible}
    ORDER BY id DESC LIMIT 10 OFFSET ${editionOffset(page)}`)
  return {editions:rows.map(unpack),total:count!.total,options:editionOptions}
}

export async function writeCatalog(req:PayloadRequest,action:string,body:Obj):Promise<EditionReceipt> {
  if (!hasPlatform(req.user,'editions')) fail('DENIED')
  const db = await database(req)
  const now = new Date().toISOString()
  if (action === 'register') {
    const {spec,note} = fields(body,['requestId','spec','note'])
    const {label,compatibility,values} = editionOption(spec as EditionSpec)
    if (typeof note !== 'string' || !note.trim() || note.length > 400 || hasAsciiControl(note,'TAB+LF')) {
      fail('FORMAT','/note','请填写不超过 400 字的变更说明。')
    }
    const {kind,subject,from,to} = spec as EditionSpec
    const manifest = JSON.stringify({spec,note:note.trim(),label,compatibility,
      fromLabel:values.find(v => v.value === from)!.label,toLabel:values.find(v => v.value === to)!.label})
    const row = await firstRow<{id:number}>(db,sql`INSERT INTO edition_catalog
      (kind,subject,number,manifest,state,version,changed_at)
      SELECT ${kind},${subject},COALESCE(MAX(number),0)+1,${manifest},'registered',1,${now}
      FROM edition_catalog WHERE kind=${kind} AND subject=${subject} RETURNING id`)
    if (!row) fail('RETRY_LATER')
    return {editionId:String(row.id),version:1,message:'版本已登记。核对兼容范围和变更说明后可发行。'}
  }
  const {editionId,version} = fields(body,['requestId','editionId','version'])
  const edition = await editionById(req,id(editionId))
  const publish = action === 'publish'
  if (edition.version !== positive(version) || edition.state !== (publish ? 'registered':'published')) fail('STALE')
  if (publish) editionOption(edition.spec)
  const updated = await firstRow(db,sql`UPDATE edition_catalog SET state=${publish?'published':'deprecated'},
    version=version+1,changed_at=${now} WHERE id=${+edition.id} AND version=${edition.version} RETURNING id`)
  if (!updated) fail('STALE')
  return {editionId:edition.id,version:edition.version+1,message:publish
    ? '已发行可选版本。各站保持现状，需另选站点预检。' : '已弃用。保留历史和恢复入口，停止新增采用。'}
}
