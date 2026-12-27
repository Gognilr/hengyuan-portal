import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { redirectPath } from '../discovery/seo-path'
import { routeCollisionKey, validOrdinarySlug } from '../site/routes'
import { fail, fields, signature } from './command-utils'
import type { ExitMapping } from './exit-contract'
import { database } from './store'

const invalid = (message:string):never => fail('INVALID_PLAN','/mappings',message)
const limit = 500
// A migration sheet is an offline proposal. No payload submitted here can
// insert a Redirect, claim a live path or enable a visitor-facing redirect.
function source(input:unknown):input is string {
  return typeof input === 'string' && redirectPath(input,true) === input && validOrdinarySlug(input.slice(1)) &&
    !/(?:^|[-/])(?:password|secret|session|token|callback|private|preview|download-key|reset|oauth|auth)(?:[-/]|$)|[0-9]{11}|[a-f0-9]{24}/i.test(input)
}
export function parseMappings(value:unknown):ExitMapping[] {
  if (!Array.isArray(value) || value.length > limit) return invalid('每份地址表最多处理 500 个旧址。')
  const seen = new Set<string>()
  return value.map(raw => {
    const {from,to} = fields(raw,['from','to'])
    if (!source(from)) return invalid('旧址须为无参数的本站公开路径，不能含受限用途或个人标识。')
    const name = routeCollisionKey(from)
    if (seen.has(name)) return invalid('每个旧址只能有一个处理结果，多个不同旧址可指向同一等价内容。')
    seen.add(name)
    if (to !== null && (typeof to !== 'string' || to.length > 2048 || redirectPath(to,false) !== to ||
        routeCollisionKey(to) === name)) return invalid('请选本站可移交的等价内容，下架项请留空，不跳转到首页。')
    return {from,to}
  })
}

type Rule = {id:number;from:string;to:string;statusCode:string;updated:string}
export async function exitAddresses(req:PayloadRequest,siteId:string,paths:string[]) {
  const db = await database(req)
  const rows = await db.all<Rule>(sql`
    SELECT id,"from","to",status_code AS statusCode,updated_at AS updated
    FROM redirects WHERE site_id=${+siteId} AND active=1 ORDER BY id`)
  const occupied = new Set(paths.map(routeCollisionKey))
  // A public page can be missing from the export because it is excluded from
  // search or not transferable. Its URL is still occupied.
  const pages = await db.all<{slug:string}>(sql`
    SELECT slug FROM pages WHERE site_id=${+siteId} AND _status='published' AND slug IS NOT NULL`)
  for (const page of pages) occupied.add(routeCollisionKey('/'+page.slug))
  const targets = [...new Set(paths.filter(path => path !== '/' && path.length <= 2048 &&
    redirectPath(path,false) === path))].sort()
  const available = new Set(targets)
  const rules = new Map<string,Rule>()
  let excluded = 0
  const errors:string[] = [], warnings:string[] = []
  for (const item of rows) {
    if (!source(item.from)) { excluded++; continue }
    if (rules.has(item.from) || occupied.has(routeCollisionKey(item.from))) {
      errors.push('启用的旧址有重复或与在用页面冲突，请先在搜索与收录中核对。')
      break
    }
    rules.set(item.from,item)
  }
  if (excluded) warnings.push('已排除 '+excluded+' 个格式不安全或用途受限的旧址，须另行核对。')
  if (rules.size > limit) errors.push('可用旧址超过 500 个，请先整理地址表。')
  function finalTarget(rule:Rule) {
    const seen = new Set<string>()
    let current:Rule|undefined = rule
    while (current && seen.size < 11 && !seen.has(current.from)) {
      seen.add(current.from)
      if (!['301','302'].includes(current.statusCode)) break
      const target = redirectPath(current.to,false)
      if (!target) break
      if (available.has(target)) return target
      current = rules.get(target)
    }
    return null
  }
  const mappings = [...rules.values()].map(row => ({from:row.from,to:finalTarget(row)}))
  if (mappings.some(row => row.to === null)) warnings.push('缺少可移交目标的旧址已标成下架，请逐项核对。')
  function resolve(selected:ExitMapping[]) {
    const chosen = new Set(selected.map(item => item.from))
    if (mappings.some(row => !chosen.has(row.from))) return invalid('请逐项处理本站已有旧址。')
    return selected.map(({from,to}) => {
      if (occupied.has(routeCollisionKey(from))) return invalid('旧址已被在用页面占用，请核对地址。')
      if (to === null) return {from,to,disposition:'retired' as const}
      if (!available.has(to) || chosen.has(to)) return invalid('目标必须是本站可移交的最终公开地址，不能串联跳转。')
      return {from,to,disposition:'equivalent' as const,status:rules.get(from)?.statusCode === '302' ? 302 : 301}
    })
  }
  const stamp = signature('exit-addresses',{rows,targets,occupied:[...occupied].sort()})
  return {targets,mappings,resolve,warnings,errors,stamp}
}
