import { DatabaseSync, constants } from 'node:sqlite'
import { lstatSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'

type Client = SQLiteAdapter['client']
export type IsolatedClient = Client & { quiesce(): void }
type Input = Parameters<Client['execute']>[0]
type Result = Awaited<ReturnType<Client['execute']>>
type Tx = Awaited<ReturnType<Client['transaction']>>
type Mode = Parameters<Client['batch']>[1]
type Value = Result['rows'][number][number]
type Bind = null | string | number | bigint | Uint8Array
type Prepared = {
  all: (...bind: unknown[]) => unknown[][]
  run: (...bind: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint }
  close: () => void
  columns: () => { name: string; type: string | null }[]
  setReadBigInts: (enabled: boolean) => void
  setReturnArrays: (enabled: boolean) => void
}
type Database = DatabaseSync & {
  readonly isTransaction: boolean
  setAuthorizer: (callback: (action: number, name: string | null, value: string | null) => number) => void
}

const authorizer = constants as typeof constants & Record<
  'SQLITE_ATTACH' | 'SQLITE_DETACH' | 'SQLITE_PRAGMA' | 'SQLITE_DENY' | 'SQLITE_OK', number>
const pinnedSource = '2026-10-16 14:45:20 555e07ef33f69a0957d24d8e555b702464a131d6f1607f4c3c1e4551e8e6ca76'
const fault = (code: string) => Object.assign(new Error(code), { code })
const inside = (root: string, file: string) => {
  const rel = relative(root,file)
  return rel !== '' && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+sep)
}

function isolatedPath(file: string, configuredRoot: string | undefined) {
  if (process.version !== 'v24.22.3' || process.platform !== 'linux' || !process.getuid ||
      !configuredRoot || !isAbsolute(configuredRoot)) throw fault('PORTAL_NATIVE_SQLITE_ISOLATION_REQUIRED')
  const root = resolve(configuredRoot)
  const uid = process.getuid()
  const temp = realpathSync('/tmp')
  const mount = lstatSync(root)
  if (!inside(temp,root) || realpathSync(root) !== root || !mount.isDirectory() ||
      mount.uid !== uid || (mount.mode & 0o777) !== 0o700)
    throw fault('PORTAL_NATIVE_SQLITE_ISOLATION_REQUIRED')
  return () => {
    // The trusted runner creates the isolated directories. The transport
    // never creates or follows a path outside that one private root.
    const parent = dirname(file)
    if (!isAbsolute(file) || resolve(file) !== file || !inside(root,file) ||
        realpathSync(parent) !== parent || lstatSync(parent).dev !== mount.dev ||
        join(parent,basename(file)) !== file)
      throw fault('PORTAL_NATIVE_SQLITE_ISOLATION_REQUIRED')
    // Validate an existing file without following a link, allowing fresh
    // database creation only within the same canonical private directory.
    let target
    try { target = lstatSync(file) }
    catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
    }
    if (target && (!target.isFile() || target.nlink !== 1 || target.dev !== mount.dev || target.uid !== uid))
      throw fault('PORTAL_NATIVE_SQLITE_ISOLATION_REQUIRED')
    return target
  }
}

const sqliteFault = (error: unknown) => {
  if (error instanceof Error && 'errcode' in error && typeof error.errcode === 'number') {
    const primary = error.errcode & 255
    if (primary === 5 || primary === 6) return fault(primary === 5 ? 'SQLITE_BUSY' : 'SQLITE_LOCKED')
  }
  return error
}

function bind(value: unknown): Bind {
  if (value === null || typeof value === 'string' || typeof value === 'bigint' ||
      (typeof value === 'number' && Number.isFinite(value))) return value
  if (typeof value === 'boolean') return value ? 1 : 0
  if (value instanceof Date && Number.isFinite(value.valueOf())) return value.valueOf()
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (value instanceof Uint8Array) return value
  throw fault('PORTAL_NATIVE_SQLITE_UNSUPPORTED_VALUE')
}

function convert(value: unknown): Value {
  if (typeof value === 'bigint') {
    const number = Number(value)
    if (!Number.isSafeInteger(number)) throw new RangeError('SQLite integer outside safe JavaScript range')
    return number
  }
  if (value instanceof Uint8Array) return Uint8Array.from(value).buffer
  if (value === null || typeof value === 'number' || typeof value === 'string') return value
  throw fault('PORTAL_NATIVE_SQLITE_UNSUPPORTED_VALUE')
}

function result(columns: string[], columnTypes: string[], data: Value[][], changes = 0, last?: bigint): Result {
  const rows = data.map((values) => {
    const row = {}
    Object.defineProperty(row,'length',{ value:values.length })
    for (const [i,value] of values.entries()) {
      Object.defineProperty(row,i,{ value })
      const label = columns[i]
      if (!Object.hasOwn(row,label)) Object.defineProperty(row,label,{ value, enumerable:true, writable:true, configurable:true })
    }
    return row as Result['rows'][number]
  })
  return {
    columns, columnTypes, rows, rowsAffected:changes, lastInsertRowid:last,
    toJSON: () => ({ columns, columnTypes, rows:data.map(row=>row.map(value=>
      value instanceof ArrayBuffer ? Buffer.from(value).toString('base64') : value)),
    rowsAffected:changes, lastInsertRowid:last?.toString() ?? null }),
  }
}

function run(db: Database, input: Input): Result {
  const query = typeof input === 'string' ? { sql:input, args:[] } : input
  const args: unknown[] = Array.isArray(query.args)
    ? query.args.map(bind) : [Object.fromEntries(Object.entries(query.args).map(([key,value])=>[key,bind(value)]))]
  // @types/node is still on Node 22; these members are verified in the
  // required Node 24.22.3 binary, not shimmed or feature-fallbacked.
  let statement: Prepared | undefined
  try {
    statement = db.prepare(query.sql) as unknown as Prepared
    statement.setReadBigInts(true)
    const cols = statement.columns()
    if (cols.length) {
      statement.setReturnArrays(true)
      return result(cols.map(c=>c.name),cols.map(c=>c.type ?? ''),statement.all(...args).map(row=>row.map(convert)))
    }
    const changed = statement.run(...args)
    return result([],[],[],Number(changed.changes),BigInt(changed.lastInsertRowid))
  } catch (error) { throw sqliteFault(error) }
  finally { statement?.close() }
}

function control(db: Database, sql: string) {
  try { db.exec(sql) } catch (error) { throw sqliteFault(error) }
}

export function createNativeClient(file: string, root: string | undefined): IsolatedClient {
  const validateFile = isolatedPath(file,root)
  const opened = new Set<Database>()
  let closed = false
  let quiesced = false
  let boundFile: { dev:number; ino:number } | undefined
  const checkFile = () => {
    const target = validateFile()
    if (boundFile && (!target || target.ino !== boundFile.ino || target.dev !== boundFile.dev))
      throw fault('PORTAL_NATIVE_SQLITE_FILE_CHANGED')
    return target
  }
  const close = (db: Database) => {
    try { db.close() } finally { opened.delete(db) }
  }
  const open = (readOnly = false) => {
    if (closed || quiesced) throw fault('CLIENT_CLOSED')
    checkFile()
    const options = { readOnly, timeout:0, allowExtension:false, enableForeignKeyConstraints:true }
    const db = new DatabaseSync(file,options) as Database
    opened.add(db)
    try {
      const target = checkFile()
      if (!target) throw fault('PORTAL_NATIVE_SQLITE_FILE_REQUIRED')
      boundFile ??= { dev:target.dev, ino:target.ino }
      if (run(db,'SELECT sqlite_source_id() AS source').rows[0]?.source !== pinnedSource ||
          run(db,'PRAGMA journal_mode').rows[0]?.journal_mode !== 'delete')
        throw fault('PORTAL_NATIVE_SQLITE_UNVERIFIED_BINARY_OR_JOURNAL')
      db.setAuthorizer((operation,name,value) => {
        if (operation === authorizer.SQLITE_ATTACH || operation === authorizer.SQLITE_DETACH ||
            (operation === authorizer.SQLITE_PRAGMA && name?.toLowerCase() === 'journal_mode' && value &&
             value.toLowerCase() !== 'delete')) return authorizer.SQLITE_DENY
        return authorizer.SQLITE_OK
      })
      return db
    } catch (error) { close(db); throw error }
  }
  const end = (db: Database) => {
    if (!opened.has(db)) return
    try { if (db.isTransaction) control(db,'ROLLBACK') }
    finally { close(db) }
  }
  const begin = (mode: Mode) => {
    if (mode !== 'deferred' && mode !== 'read' && mode !== 'write') throw fault('PORTAL_NATIVE_SQLITE_TRANSACTION_MODE')
    const db = open(mode === 'read')
    try { control(db,mode === 'write' ? 'BEGIN IMMEDIATE' : 'BEGIN DEFERRED'); return db }
    catch (error) { end(db); throw error }
  }
  function clientBatch(inputs: Input[], mode: Mode, migration = false): Result[] {
    const db = migration ? open() : begin(mode)
    try {
      if (migration) {
        control(db,'PRAGMA foreign_keys=OFF')
        control(db,'BEGIN DEFERRED')
      }
      const out = inputs.map(input=>{
        if (!db.isTransaction) throw fault('TRANSACTION_CLOSED')
        return run(db,input)
      })
      if (migration && run(db,'PRAGMA foreign_key_check').rows.length) throw fault('PORTAL_NATIVE_SQLITE_FOREIGN_KEYS')
      control(db,'COMMIT')
      return out
    } finally { end(db) }
  }
  return {
    protocol:'file',
    get closed() { return closed },
    async execute(input) {
      const db = open()
      try {
        const value = run(db,input)
        if (db.isTransaction) throw fault('PORTAL_NATIVE_SQLITE_UNSCOPED_TRANSACTION')
        return value
      } finally { end(db) }
    },
    async executeMultiple(sql) {
      const db = open()
      try { control(db,sql) } finally { end(db) }
    },
    async batch(inputs,mode = 'deferred') { return clientBatch(inputs,mode) },
    async migrate(inputs) { return clientBatch(inputs,'deferred',true) },
    async transaction(mode: Mode = 'write'): Promise<Tx> {
      const db = begin(mode)
      const check = () => {
        if (quiesced || !opened.has(db) || !db.isTransaction) throw fault('TRANSACTION_CLOSED')
      }
      return {
        get closed() { return !opened.has(db) || !db.isTransaction },
        async execute(input) { check(); try { return run(db,input) } catch (error) { throw sqliteFault(error) } },
        async executeMultiple(sql) { check(); control(db,sql) },
        async batch(inputs) { return inputs.map(input=>{ check(); return run(db,input) }) },
        async commit() {
          check()
          // If COMMIT throws, Drizzle still owns this transaction and rolls it
          // back. Closing first would mask its actual outcome.
          control(db,'COMMIT')
          close(db)
        },
        async rollback() { end(db) },
        close() { end(db) },
      }
    },
    async sync() { throw fault('PORTAL_NATIVE_SQLITE_LOCAL_ONLY') },
    quiesce() { quiesced = true },
    close() {
      closed = true
      quiesced = true
      let first: unknown
      for (const db of opened) {
        try { end(db) } catch (error) { first ??= error }
      }
      if (first) throw first
    },
  }
}
