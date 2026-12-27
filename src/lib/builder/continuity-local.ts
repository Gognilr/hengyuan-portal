import { createHash } from 'node:crypto'
import { lstat, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { DEMO_DB_BASENAME } from '../../portal-runtime'
import { portalPublicOrigin } from '../server/publicOrigin'
import { hasAsciiControl } from '../ascii-controls'
import { database } from './store'
import type { ContinuityView, RecoveryPoint, RecoveryReadback } from './continuity-contract'

type Local = Pick<ContinuityView,'profile'|'release'|'config'|'migration'|'isolated'|'compatible'|'issue'|'point'|'result'>
  & {binding:string; resultEvent:string|null}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const hex = /^[a-f0-9]{64}$/
const hash = (raw:string|Buffer) => createHash('sha256').update(raw).digest('hex')
const count = (n:unknown):n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
const target = (n:unknown):n is number|null => n === null || count(n)
const instant = (raw:unknown):raw is string => typeof raw === 'string' && Number.isFinite(Date.parse(raw)) &&
  new Date(raw).toISOString() === raw && Date.parse(raw) <= Date.now()

// Only the two small, pinned operator records enter the app. No client path,
// file name, backup volume, database bytes or media bytes are accepted here.
function pinned(raw:string|undefined,digest:string|undefined) {
  if (!raw || raw.length > 8192 || !digest || !hex.test(digest) || hash(raw.trim()) !== digest) throw Error()
  const value:unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error()
  return {data:value as Record<string,unknown>,digest}
}

function pointInfo(data:Record<string,unknown>,digest:string,instance:string):RecoveryPoint {
  const {id,manifest,capturedAt,files,bytes,privateFiles,owner,retentionDays,offsite,lossTargetMs,durationTargetMs} = data
  if (data.format !== 'qy49-point-v1' || data.instance !== instance || typeof id !== 'string' || !uuid.test(id) ||
      typeof manifest !== 'string' || !hex.test(manifest) || !instant(capturedAt) ||
      !count(files) || !count(bytes) || !bytes || !count(privateFiles) || privateFiles >= files ||
      typeof owner !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(owner) ||
      !count(retentionDays) || !retentionDays || (offsite !== 'unknown' && offsite !== 'recorded') ||
      !target(lossTargetMs) || !target(durationTargetMs)) throw Error()
  return {digest,capturedAt,files,bytes,privateFiles,owner,retentionDays,offsite,lossTargetMs,durationTargetMs}
}

const stages = {
  snapshot:'停写基线与媒体清单', authorization:'审批及当前授权', point:'恢复点与配套文件',
  extraction:'本站内容与原件提取', readback:'新目录与其他站回读',
}
const problems = {
  missing:'配套文件不全，请找回同一恢复点的文件', digest:'内容与受信摘要不一致，请隔离该副本',
  version:'程序或数据版本不符，请核对成套版本', approval:'审批或授权失效，需重新申请',
  writers:'停写期间来源有变，请重新排查写入方', unknown:'请核对本次隔离副本',
}

function readback(data:Record<string,unknown>,siteId:string,transfer:number,point:RecoveryPoint,binding:string) {
  const {window,copyId,startedAt,finishedAt,elapsedMs,currentAt,lossMs,status,objects,files,stage,othersUnchanged} = data
  if (data.format !== 'qy49-result-v1' || data.siteId !== siteId || data.transfer !== transfer ||
      data.point !== point.digest || data.binding !== binding) return null
  if (typeof window !== 'string' || !/^[1-9]\d{0,15}$/.test(window) || typeof copyId !== 'string' || !uuid.test(copyId) ||
      !instant(startedAt) || !instant(finishedAt) || startedAt > finishedAt || !count(elapsedMs) ||
      typeof stage !== 'string' || !Object.hasOwn(stages,stage)) throw Error()
  const label = stages[stage as keyof typeof stages]
  let result:RecoveryReadback
  if (status === 'extracted') {
    if (stage !== 'readback' || !count(objects) || !objects || !count(files) || othersUnchanged !== true ||
        !instant(currentAt) || currentAt < startedAt || currentAt > finishedAt || !count(lossMs) ||
        lossMs !== Date.parse(currentAt) - Date.parse(point.capturedAt) ||
        typeof data.candidate !== 'string' || !hex.test(data.candidate) ||
        typeof data.before !== 'string' || !hex.test(data.before) || data.before !== data.after ||
        typeof data.currentManifest !== 'string' || !hex.test(data.currentManifest) ||
        typeof data.pointManifest !== 'string' || !hex.test(data.pointManifest)) throw Error()
    result = {status,finishedAt,elapsedMs,lossMs,objects,files,othersUnchanged,stage:label,copyId}
  } else {
    if (status !== 'failed') throw Error()
    const reason = typeof data.problem === 'string' && Object.hasOwn(problems,data.problem) ?
      problems[data.problem as keyof typeof problems] : problems.unknown
    result = {status,finishedAt,elapsedMs,lossMs:null,objects:null,files:null,othersUnchanged:false,
      stage:label+' · '+reason,copyId}
  }
  return {result,resultEvent:window}
}

function outside(parent:string,child:string) {
  const rel = path.relative(parent,child)
  return path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep)
}

async function localDatabase(req:PayloadRequest) {
  const root = process.env.PORTAL_DEMO_DIR
  if (process.env.PORTAL_RECOVERY_MODE !== 'isolated-sample' || process.env.PORTAL_PROFILE !== 'demo' ||
      process.env.NODE_ENV === 'production' || !root || !path.isAbsolute(root) || hasAsciiControl(root) ||
      root.startsWith('\\\\') || root.startsWith('//') || path.basename(root) !== 'demo' ||
      !['localhost','127.0.0.1','[::1]'].includes(new URL(portalPublicOrigin()).hostname)) throw Error()
  const base = path.dirname(root)
  const project = await realpath(process.cwd())
  if (base === path.parse(base).root || base.split(path.sep).some(name => /^(public|htdocs|wwwroot)$/i.test(name)) ||
      !outside(project,base) || !outside(base,project) || path.relative(base,await realpath(base)) ||
      path.relative(root,await realpath(root)) || process.env.PORTAL_MEDIA_DIR !== path.join(root,'private-media')) throw Error()
  const file = path.join(root,DEMO_DB_BASENAME)
  for (const item of [file,path.join(root,'private-media'),path.join(root,'public-media')]) {
    const info = await lstat(item)
    if (info.isSymbolicLink() || path.relative(item,await realpath(item)) ||
        (item === file ? !info.isFile() || info.nlink !== 1 : !info.isDirectory())) throw Error()
  }
  const db = await database(req)
  const attached = await db.all<{name:string;file:string}>(sql`PRAGMA database_list`)
  const main = attached.find(item => item.name === 'main')
  if (!main?.file || path.relative(file,main.file) ||
      attached.some(item => item.name !== 'main' && item.name !== 'temp')) throw Error()
  return db
}

export async function continuityLocal(req:PayloadRequest,siteId:string,transfer:number):Promise<Local> {
  const env = process.env
  const profile = env.PORTAL_PROFILE === 'demo' ? '演示环境' : env.PORTAL_PROFILE === 'development' ?
    '开发环境' : env.PORTAL_PROFILE === 'production' || env.NODE_ENV === 'production' ? '生产环境' : '未指定环境'
  const state:Local = {profile,release:null,config:null,migration:null,isolated:false,compatible:false,
    point:null,result:null,resultEvent:null,binding:'',issue:'仅在明确启用的本机隔离样本中安排恢复。'}
  try {
    const db = await localDatabase(req)
    const instance = env.PORTAL_RECOVERY_INSTANCE
    if (!instance || !uuid.test(instance)) return state
    state.isolated = true
    state.issue = '请核对程序、依赖锁、配置摘要与迁移记录。'
    const release = env.PORTAL_RELEASE_SHA
    const config = env.PORTAL_CONFIG_SHA256
    if (!release || !/^[a-f0-9]{40}$/.test(release) || !config || !hex.test(config)) return state
    state.release = release
    state.config = config
    const lock = hash(await readFile(path.resolve('pnpm-lock.yaml')))
    const rows = await db.all<{name:string;batch:number}>(sql`SELECT name,batch FROM payload_migrations ORDER BY name`)
    let batch = 0
    for (const row of rows) {
      if (!count(row.batch) || !row.batch || row.batch < batch || row.batch > batch+1 ||
          !/^\d{8}_\d{6}_[a-z0-9_]+$/.test(row.name)) return state
      batch = row.batch
    }
    if (!rows.length) return state
    state.migration = rows[rows.length-1].name
    const history = hash(rows.map(row => row.name).join('\n'))
    const definitions = await db.all<{type:string;name:string;tbl_name:string;sql:string|null}>(sql`
      SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY type,name`)
    const schema = hash(JSON.stringify(definitions.map(row => [row.type,row.name,row.tbl_name,row.sql])))
    state.issue = '请由备份运维登记隔离恢复点和独立保管的摘要。'
    const {data,digest} = pinned(env.PORTAL_RECOVERY_POINT,env.PORTAL_RECOVERY_POINT_SHA256)
    const point = pointInfo(data,digest,instance)
    state.point = point
    state.issue = '程序、依赖锁、配置或数据库结构与恢复点不符。请保留当前副本，按手册核对兼容版本。'
    if (data.release !== release || data.config !== config || data.lock !== lock ||
        data.history !== history || data.schema !== schema || data.migration !== state.migration) return state
    state.binding = hash(['qy49-v1',instance,siteId,String(transfer),digest,release,config,lock,history,schema].join('\n'))
    state.compatible = true
    if (env.PORTAL_RECOVERY_RESULT || env.PORTAL_RECOVERY_RESULT_SHA256) {
      state.issue = '本机回读记录不完整，请核对原件及独立摘要。'
      const record = pinned(env.PORTAL_RECOVERY_RESULT,env.PORTAL_RECOVERY_RESULT_SHA256)
      const receipt = readback(record.data,siteId,transfer,point,state.binding)
      if (receipt) Object.assign(state,receipt)
    }
    state.issue = null
  } catch {
    // Do not return filesystem paths, metadata contents or adapter diagnostics.
  }
  return state
}
