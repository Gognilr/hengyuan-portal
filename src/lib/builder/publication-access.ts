import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import type { User, AccountPolicy } from '../../payload-types'
import { parsePolicy, readPolicy } from '../../access/current'
import { accountPolicy, active, can, siteIds } from '../../access/policy'
import { documentById, fail, fields, id, language, record, signature, type Obj } from './command-utils'
import type { ReleaseLocale, ReleaseRule, ReleaseScope } from './publication-contract'
import { appendEvent, database, firstRow } from './store'

export const releaseScopes:ReleaseScope[] = ['page','first','appearance','navigation','footer']
export function releaseScope(value:unknown):ReleaseScope {
  const scope = releaseScopes.find(item => item === value)
  if (!scope) fail('FORMAT')
  return scope
}
export function releasePermissions(user:unknown,siteId:string) {
  return {
    releaseAudit:can(user,'releaseAudit',siteId,'sites'),
    releaseRules:can(user,'releaseRules',siteId,'sites') && can(user,'configure',siteId,'sites'),
  }
}
export function releaseAccess(user:unknown,siteId:string,scope:ReleaseScope,pageId?:string) {
  const configure = can(user,'configure',siteId,'sites')
  const author = scope === 'page' ? can(user,'edit',siteId,'pages',pageId) :
    configure && (scope !== 'first' || can(user,'edit',siteId,'pages'))
  const publisher = scope === 'page' ? can(user,'publish',siteId,'pages',pageId) :
    can(user,'publish',siteId,'sites') && (scope !== 'first' || can(user,'publish',siteId,'pages')) &&
    ((scope !== 'navigation' && scope !== 'footer') || configure)
  return {author,publisher}
}
export function requireRelease(user:unknown,siteId:string,scope:ReleaseScope,pageId?:string) {
  if (!siteIds(user).includes(+siteId)) fail('NOT_FOUND')
  const right = releaseAccess(user,siteId,scope,pageId)
  if (!right.author && !right.publisher) fail('DENIED')
  return right
}

// A later assignment with the same apparent rights cannot revive a decision
// made under a revoked grant. Do not persist sessions, names or policy bodies.
export function grantStamp(user:unknown,siteId:string) {
  const policy = accountPolicy(user)
  return signature('release-authority',{siteId,version:policy.version,
    grants:policy.grants.filter(g => g.site === +siteId && active(g)).map(g => g.id).sort()})
}

const identity = {id:true,displayName:true,role:true,sites:true} as const
export async function responsible(req:PayloadRequest,actorId:string) {
  const user = await req.payload.db.findOne<User>({req,collection:'users',select:identity,where:{id:{equals:+id(actorId)}}})
  return user && {...user,accessPolicy:await readPolicy(req,user.id)}
}
async function directory(req:PayloadRequest) {
  const {docs} = await req.payload.db.find<User>({req,collection:'users',select:identity,pagination:false,limit:0})
  const policies = await req.payload.db.find<AccountPolicy>({req,collection:'account-policies',pagination:false,limit:0})
  const byId = new Map(policies.docs.map(row => [row.userKey,parsePolicy(row)]))
  return docs.map(user => ({...user,accessPolicy:byId.get(String(user.id))}))
}

export async function sitePeople(req:PayloadRequest,siteId:string,accept:(user:unknown)=>boolean) {
  if (!siteIds(req.user).includes(+id(siteId))) fail('NOT_FOUND')
  const names = can(req.user,'people',siteId,'sites')
  return (await directory(req)).filter(user => siteIds(user).includes(+siteId) && accept(user))
    .map(user => ({id:String(user.id),name:names || user.id === req.user?.id ? user.displayName : '账号 #' + user.id}))
}

export async function hasPublisher(req:PayloadRequest,siteId:string,scope:ReleaseScope,pageId?:string) {
  return (await directory(req)).some(user => releaseAccess(user,siteId,scope,pageId).publisher)
}

type Rule = Omit<ReleaseRule,'publishers'>
function ruleContent(body:Obj) {
  if (!Array.isArray(body.locales) || !body.locales.length || body.locales.length > 2) fail('FORMAT')
  const locales = body.locales.map(language)
  if (new Set(locales).size !== locales.length) fail('FORMAT')
  const mode = body.mode
  if (mode === 'review') return {mode,locales,reviewerId:id(body.reviewerId)} as const
  if (mode !== 'direct' || body.reviewerId !== undefined) fail('FORMAT')
  return {mode,locales} as const
}
export async function releaseRule(req:PayloadRequest,siteId:string,scope:ReleaseScope):Promise<Rule> {
  const row = await firstRow<{content:string;version:number}>(await database(req),
    sql`SELECT content,version FROM release_rules WHERE scope_key=${siteId+'/'+scope}`)
  if (!row) return {scope,version:0,mode:'direct',locales:['zh','en']}
  return {scope,version:row.version,...ruleContent(record(JSON.parse(row.content)))}
}
export function assignedReviewer(rule:Rule,locales:ReleaseLocale[]) {
  return rule.mode === 'review' && rule.locales.some(l => locales.includes(l)) ? rule.reviewerId : undefined
}
export async function previewRules(req:PayloadRequest,siteId:string) {
  if (!releasePermissions(req.user,siteId).releaseRules) fail('DENIED')
  const people = can(req.user,'people',siteId,'sites')
  const users = await directory(req)
  const rules:ReleaseRule[] = []
  for (const scope of releaseScopes) {
    const rule = await releaseRule(req,siteId,scope)
    const publishers = users.filter(user => releaseAccess(user,siteId,scope).publisher)
      .map(user => ({id:String(user.id),name:people ? user.displayName : '账号 #' + user.id}))
    rules.push({...rule,publishers})
  }
  return rules
}

export async function changeRule(req:PayloadRequest,siteId:string,body:Obj,requestId:string) {
  if (!releasePermissions(req.user,siteId).releaseRules) fail('DENIED')
  await documentById(req,'site',siteId)
  fields(body,['scope','version','mode','locales','reviewerId','requestId'])
  const scope = releaseScope(body.scope)
  const rule = ruleContent(body)
  const previous = await releaseRule(req,siteId,scope)
  if (previous.version !== body.version) fail('STALE','/version','核对规则已更新，请重新查看。')
  if (rule.mode === 'review') {
    const reviewer = await responsible(req,rule.reviewerId)
    if (!reviewer || !releaseAccess(reviewer,siteId,scope).publisher) {
      fail('INVALID_PLAN','/reviewerId','请选择目前有权发布该范围的本站人员。')
    }
  } else if (!await hasPublisher(req,siteId,scope)) {
    fail('PUBLISH_BLOCKED','/scope','本站缺少该范围的发布人员，请先由授权人安排。')
  }
  const version = previous.version + 1
  const updated = await firstRow<{version:number}>(await database(req),sql`
    INSERT INTO release_rules(scope_key,content,version)
    VALUES(${siteId+'/'+scope},${JSON.stringify(rule)},${version})
    ON CONFLICT(scope_key) DO UPDATE SET content=excluded.content,version=excluded.version
      WHERE release_rules.version=${previous.version} RETURNING version`)
  if (updated?.version !== version) fail('STALE')
  const eventId = await appendEvent(req,{actorId:req.user!.id,siteId,requestId,action:'release-rule',
    objectKind:'site',objectId:siteId,fromRev:previous.version || null,toRev:version,outcome:'success',
    details:JSON.stringify({scope,paths:['mode','locales','reviewerId'].map(name => '/site/'+siteId+'/shared/'+name),previous,rule})})
  return {siteId,result:{eventId,state:'applied',version}}
}
