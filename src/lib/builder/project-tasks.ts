import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { hasAction } from '../../access/policy'
import { hasAsciiControl } from '../ascii-controls'
import { fail, fields, id, scoped } from './command-utils'
import { filingOpeningIssues } from './filing'
import { summaryText } from './publication-fields'
import { pendingReleaseRefs } from './publication-desk'
import { proofPending } from './proof-command'
import { redesignPending } from './redesign-command'
import { readSchedules } from './schedule-command'
import { database, firstRow, getRevision } from './store'
import { publicDestinations } from './workbench-cover'
import type { ProjectItem, ProjectLink, ProjectPending, ProjectProfile, ProjectTask } from './project-contract'

type TaskSpec = Pick<ProjectTask,'key'|'title'|'stage'|'required'|'link'>
const tasks:TaskSpec[] = [
  {key:'ownership',stage:'接手',title:'主办主体、联系人和托管权',required:true,link:'settings'},
  {key:'address',stage:'接手',title:'域名、证书、备案与旧址去向',required:true,link:'settings'},
  {key:'pages',stage:'建站',title:'首页、栏目和关键访问路径',required:true,link:'pages'},
  {key:'materials',stage:'建站',title:'品牌、双语内容与素材许可',required:true,link:'pages'},
  {key:'feedback',stage:'评阅',title:'版本评阅与意见处理记录',required:false,link:'proof'},
  {key:'routing',stage:'上线准备',title:'表单去向、收件人和通知范围',required:true,link:'settings'},
  {key:'recovery',stage:'上线准备',title:'模板版本、备份、复核和回退负责人',required:true,link:'release'},
  {key:'opening',stage:'上线准备',title:'开通记录与页面质量',required:true,link:'release'},
  {key:'maintenance',stage:'日常运营',title:'收录、访问观察和下次内容复核',required:false,link:'pages'},
]

// A new or existing site has its own sheet without a setup wizard or a write
// during GET. The first save materializes it under the same version-zero CAS.
export function initialTasks():ProjectItem[] {
  return tasks.map(({key}) => ({key,ownerId:'',due:'',evidence:'',done:false}))
}

export function projectProfile(input:unknown):ProjectProfile {
  const profile = fields(input,['goal','audience','scope'])
  function line(value:unknown) {
    if (typeof value !== 'string' || value.length > 120 || hasAsciiControl(value) ||
        /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>]/u.test(value) || /:\/\/|@/u.test(value) ||
        summaryText(value) === '已隐藏敏感内容') {
      fail('FORMAT','/profile','请用 120 字以内的单行文字概括，勿填网址、联系方式或业务原文。')
    }
    return value.trim()
  }
  return {goal:line(profile.goal),audience:line(profile.audience),scope:line(profile.scope)}
}

export function projectItems(input:unknown,people:Set<string>):ProjectItem[] {
  if (!Array.isArray(input) || input.length !== tasks.length) fail('FORMAT')
  const items = new Map<string,ProjectItem>()
  for (const value of input) {
    const {key,ownerId,due,evidence,done} = fields(value,['key','ownerId','due','evidence','done'])
    if (typeof key !== 'string' || items.has(key) || typeof done !== 'boolean' ||
        typeof ownerId !== 'string' || typeof due !== 'string' || typeof evidence !== 'string') fail('FORMAT')
    if (ownerId && !people.has(id(ownerId))) fail('STALE','/tasks','清单责任人的站点授权已变化。')
    if (due && (!/^\d{4}-\d\d-\d\d$/.test(due) || !Number.isFinite(Date.parse(due)) ||
        new Date(due).toISOString().slice(0,10) !== due)) fail('FORMAT','/tasks','请填写有效的复核日期。')
    if (evidence && (!/^[\p{Script=Han}a-zA-Z0-9._/-]{1,64}$/u.test(evidence) ||
        !/[\p{Script=Han}a-zA-Z0-9]/u.test(evidence) || evidence.includes('//') || evidence.includes('..'))) {
      fail('FORMAT','/tasks','成果只登记原任务或交付物编号，限 64 字，请勿填链接或业务资料。')
    }
    if (done && (!evidence || !ownerId)) fail('FORMAT','/tasks','请为已核对项填写责任人和成果编号。')
    items.set(key,{key,ownerId,due,evidence,done})
  }
  return tasks.map(({key}) => items.get(key) ?? fail('FORMAT'))
}

export function taskList(input:ProjectItem[],people:Set<string>,issues:Map<string,string>):ProjectTask[] {
  return tasks.map(spec => {
    const item = input.find(row => row.key === spec.key)
    if (!item) fail('RETRY_LATER')
    const problem = issues.get(spec.key) || (!people.has(item.ownerId) ? '请指定仍有本站权限的责任人' :
      item.done ? !item.evidence && '请填写成果编号' : spec.required ? '尚未核对' : !item.due && '请安排跟进日期')
    return {...spec,...item,...(problem && {problem})}
  })
}

export async function projectEnvironment(req:PayloadRequest,siteId:string) {
  const live = await req.payload.findByID({...scoped(req),collection:'sites',id:+siteId,draft:false,disableErrors:true})
  if (!live || live.id !== +siteId || live.designVersion !== 'v1') fail('NOT_FOUND')
  const issues = new Map<string,string>()
  const reachable = (await publicDestinations(req,[live])).has(live.id)
  const environment = live.siteStatus === 'paused' ? '已暂停' : live._status !== 'published' ||
    live.siteStatus !== 'active' ? '尚未开通' : reachable ? '已开通' : '公开首页待核对'
  if (!reachable) issues.set('opening',environment+'，请先在发布中心核对')
  const filing = await filingOpeningIssues(req,{...live})
  if (filing.length) issues.set('address',filing.map(item => item.message).join('、'))
  // Publishing or withdrawing an individual page need not advance the site
  // revision. Bind a handover to these events without disclosing page data.
  const pages = await firstRow<{event:number}>(await database(req),sql`
    SELECT COALESCE(MAX(id),0) AS event FROM builder_events WHERE site_id=${siteId}
    AND object_kind='page' AND outcome='success' AND action IN ('publish','page-unpublish')`)
  if (!pages) fail('RETRY_LATER')
  const revision = {site:await getRevision(req,'site',siteId),pages:pages.event}
  return {environment,issues,revision}
}

type Reference = Omit<ProjectPending,'ownerId'> & {version:number}
export async function projectReferences(req:PayloadRequest,siteId:string) {
  const refs:Reference[] = []
  function add(link:ProjectLink,prefix:string,recordId:string,version:number,label:string) {
    refs.push({key:prefix+'/'+recordId,link,label,version})
  }
  for (const item of await proofPending(req,siteId)) add('proof','proof',item.recordId,item.version,item.label)
  for (const item of await redesignPending(req,siteId)) add('redesign','redesign',item.recordId,item.version,item.label)
  for (const item of await pendingReleaseRefs(req,siteId)) {
    const step = item.stale ? '需重新核对' : item.state === 'approved' ? '待发布' :
      item.state === 'returned' ? '已退回' : '待核对'
    add('release','change',item.id,item.version,'变更单 #'+item.id+' · '+step)
  }
  if (['posts','sites','pages'].some(resource => hasAction(req.user,'publish',siteId,resource))) {
    for (const item of (await readSchedules(req,siteId)).items) {
      if (item.state === 'queued' || item.state === 'paused' || item.state === 'published' && item.expiresAt) {
        const step = item.state === 'queued' ? '待执行' : item.state === 'paused' ? '暂停待核' : '待到期'
        add('release','schedule',item.scheduleId,item.version,'排期 #'+item.scheduleId+' · '+step)
      }
    }
  }
  refs.sort((a,b) => a.key.localeCompare(b.key))
  return refs
}
