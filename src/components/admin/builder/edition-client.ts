import { useLayoutEffect, useState } from 'react'
import type {
  Edition, EditionAction, EditionJob, EditionOption, EditionPage, EditionReceipt, EditionRow, EditionSearch,
  EditionSpec, EditionTarget,
} from '../../../lib/builder/edition-contract'
import type { BuilderAccess, BuilderReply, BuilderRequest } from './contracts'
import { accessLost, api, failure, isObject, isRevision, issuesOf, numericId, requestKey } from './transport'

type Reads = {
  catalog:{editions:Edition[];total:number;options:EditionOption[]}
  search:EditionSearch
  choices:{pages:EditionPage[]}
  jobs:{jobs:EditionJob[];total:number}
  job:{job:EditionJob;rows:EditionRow[]}
}
type Query = {search?:string;page?:number;siteId?:string;jobId?:string}
export type EditionChange =
  | {action:'register';spec:EditionSpec;note:string}
  | {action:'publish'|'deprecate';editionId:string;version:number}
  | {action:'policy';siteId:string;version:number;locked:boolean;quota:number}
  | {action:'pin';siteId:string;pageId:string;version:number;locked:boolean}
  | {action:'create';editionId:string;version:number;targets:EditionTarget[]}
  | {action:'pause'|'resume'|'claim';jobId:string;version:number}
  | {action:'expand';jobId:string;version:number;pilotProof:string}
  | {action:EditionAction;jobId:string;siteId:string;version:number;jobVersion:number}

const root = api + '/editions/'
const string = (value:unknown):value is string => typeof value === 'string'
const text = (value:unknown):value is string => string(value) && !!value
const count = (value:unknown) => value === 0 || isRevision(value)
const boolean = (value:unknown) => typeof value === 'boolean'
const list = (value:unknown) => Array.isArray(value) && value.every(string)
const kind = (value:unknown) => value === 'theme' || value === 'component' || value === 'module' || value === 'template'
const states = ['pending','ready','conflict','failed','skipped','applied','restored']
const actions = ['check','pilot','apply','retry','skip','restore']

function validEdition(value:unknown) {
  return isObject(value) && numericId(value.id) && isRevision(value.number) && isRevision(value.version) &&
    (value.state === 'registered' || value.state === 'published' || value.state === 'deprecated') &&
    isObject(value.spec) && kind(value.spec.kind) && [value.spec.subject,value.spec.from,value.spec.to,
      value.note,value.label,value.fromLabel,value.toLabel,value.compatibility,value.changedAt].every(string)
}

function validJob(value:unknown) {
  return isObject(value) && numericId(value.id) && isRevision(value.version) && validEdition(value.edition) &&
    string(value.owner) && string(value.changedAt) && (value.phase === 'batch' || value.phase === 'pilot') &&
    (value.pilotSiteId === undefined || numericId(value.pilotSiteId)) &&
    (value.pilotRevision === undefined || isRevision(value.pilotRevision)) &&
    (value.pilotProof === undefined || text(value.pilotProof)) &&
    [value.total,value.done,value.pending,value.failed].every(count) &&
    [value.paused,value.canManage,value.canExpand].every(boolean)
}

function validRow(value:unknown) {
  return isObject(value) && numericId(value.siteId) && string(value.name) && isRevision(value.version) &&
    (value.pageId === undefined || numericId(value.pageId)) && (value.blockKey === undefined || text(value.blockKey)) &&
    (value.previewLocale === undefined || numericId(value.pageId) && (value.previewLocale === 'zh' || value.previewLocale === 'en')) &&
    [value.beforeRevision,value.afterRevision,value.restoredRevision].every(v => v === undefined || count(v)) &&
    (value.value === undefined || string(value.value)) && count(value.attempts) && string(value.state) && states.includes(value.state) &&
    list(value.details) && list(value.conflicts) && string(value.message) && string(value.changedAt) &&
    Array.isArray(value.actions) && value.actions.every(action => actions.includes(action))
}

function validRead<K extends keyof Reads>(key:K, input:unknown, query:Query):input is Reads[K] {
  if (!isObject(input)) return false
  if (key === 'job') return validJob(input.job) && isObject(input.job) && input.job.id === query.jobId &&
    Array.isArray(input.rows) && input.job.total === input.rows.length && input.rows.every(validRow) &&
    new Set(input.rows.map(row => row.siteId)).size === input.rows.length
  if (key === 'choices') return Array.isArray(input.pages) && input.pages.every(page =>
    isObject(page) && numericId(page.pageId) && string(page.name) && string(page.role) && boolean(page.locked) &&
    count(page.version) && Array.isArray(page.blocks) && page.blocks.every(block =>
      isObject(block) && text(block.type) && text(block.blockKey)))
  if (!count(input.total)) return false
  if (key === 'jobs') return Array.isArray(input.jobs) && input.jobs.every(validJob)
  if (key === 'catalog') return Array.isArray(input.editions) && input.editions.every(validEdition) &&
    Array.isArray(input.options) && input.options.every(option => isObject(option) && kind(option.kind) &&
      [option.subject,option.label,option.compatibility].every(string) && Array.isArray(option.values) &&
      option.values.every(item => isObject(item) && string(item.value) && string(item.label)))
  return isRevision(input.page) && Array.isArray(input.sites) && input.sites.every(site =>
    isObject(site) && numericId(site.siteId) && (!query.siteId || site.siteId === query.siteId) &&
    [site.name,site.slug,site.theme,site.catalogMode].every(string) &&
    (site.state === 'active' || site.state === 'staging' || site.state === 'paused') &&
    (site.summary === undefined || isObject(site.summary) && list(site.summary.changes) && list(site.summary.conflicts)) &&
    [site.version,site.quota,site.used].every(count) && boolean(site.locked))
}

export function editionProblem(reply:BuilderReply) {
  return issuesOf(reply.body)?.[0]?.message ?? (isObject(reply.body) && text(reply.body.message)
    ? reply.body.message : failure(reply))
}

export function useEditionRead<K extends keyof Reads>({session,request}:BuilderAccess, action:K, query:Query) {
  const [generation,reload] = useState(0)
  const [result,setResult] = useState<{key:string;data?:Reads[K];error?:string}>()
  const {search,page,siteId,jobId} = query
  const key = JSON.stringify([session.scopeKey,action,search,page,siteId,jobId,generation])
  useLayoutEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    const body = {
      ...(search !== undefined && {search}),...(page !== undefined && {page}),
      ...(siteId !== undefined && {siteId}),...(jobId !== undefined && {jobId}),
    }
    const timeout = setTimeout(() => {
      controller.abort()
      setResult({key,error:'读取超时，请重试。'})
    },30000)
    const timer = setTimeout(() => {
      void request({method:'POST',path:root + action,body},signal).then(reply => {
        if (signal.aborted) return
        if (accessLost(reply.status)) return session.onAccessLost()
        if (reply.status === 200 && validRead(action,reply.body,body)) setResult({key,data:reply.body})
        else setResult({key,error:reply.status === 200 ? '收到的版本资料不完整，请重新读取。' : editionProblem(reply)})
      }).catch(() => {
        if (!signal.aborted) setResult({key,error:'未能读取最新资料，请重试。'})
      }).finally(() => clearTimeout(timeout))
    }, search && !siteId ? 220 : 0)
    return () => { clearTimeout(timer); clearTimeout(timeout); controller.abort() }
  }, [session,request,key,action,search,page,siteId,jobId])
  const current = result?.key === key ? result : undefined
  return {data:current?.data,error:current?.error,refresh:() => reload(value => value + 1)}
}

export function editionRequest(change:EditionChange):BuilderRequest {
  const {action,...body} = change
  return {method:'POST',path:root + action,body:{...body,requestId:requestKey()}}
}

export function editionReceipt(reply:BuilderReply, change:EditionChange):reply is BuilderReply & {body:EditionReceipt} {
  const {status,body} = reply
  if ((status !== 200 && status !== 201) || !isObject(body) || !isRevision(body.version) || !text(body.message)) return false
  if (change.action === 'register') return numericId(body.editionId) && body.version === 1
  if (change.action === 'create') return numericId(body.jobId) && body.version === 1
  if ('siteId' in change && body.siteId !== change.siteId || 'editionId' in change && body.editionId !== change.editionId ||
      'jobId' in change && body.jobId !== change.jobId) return false
  return body.version === change.version + 1
}
