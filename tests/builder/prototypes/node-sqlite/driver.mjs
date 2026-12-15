import { DatabaseSync } from 'node:sqlite'

export function failure(code) {
  return Object.assign(new Error(code), { code })
}
export function isBusy(error) {
  return error?.code === 'ERR_SQLITE_ERROR' && Number.isInteger(error.errcode) && (error.errcode & 255) === 5
}
export function statement(db, method, sql, ...args) {
  const prepared=db.prepare(sql)
  try { return prepared[method](...args) }
  finally { prepared.close() }
}
const open = (file, readOnly = false) => new DatabaseSync(file, {
  readOnly, timeout: 0, enableForeignKeyConstraints: true, allowExtension: false,
})
export function createDriver(file) {
  const active = new WeakSet()
  function inspect(fn) {
    const db = open(file, true)
    try { return fn((sql, ...args) => statement(db,'all',sql,...args)) }
    finally { db.close() }
  }
  async function write(request, act, confirm) {
    if (active.has(request)) throw failure('SCOPE_ACTIVE')
    active.add(request)
    let db
    let live = false
    let committed = false
    try {
      db = open(file)
      db.exec('BEGIN IMMEDIATE')
      live = true
      const scope = Object.freeze({
        get(sql, ...args) {
          if (!live || !db.isTransaction) throw failure('SCOPE_ENDED')
          // Drain RETURNING to completion before taking its first row.
          return statement(db,'all',sql,...args)[0]
        },
        run(sql, ...args) {
          if (!live || !db.isTransaction) throw failure('SCOPE_ENDED')
          return statement(db,'run',sql,...args)
        },
      })
      const value = await act(scope)
      if (!db.isTransaction) throw failure('SCOPE_ENDED')
      live = false
      db.exec('COMMIT')
      committed = true
      db.close()
      db = undefined
      if (confirm) await confirm(value, inspect)
      return value
    } catch (error) {
      if (committed) throw failure('COMMIT_UNCONFIRMED')
      if (db?.isTransaction) {
        try { db.exec('ROLLBACK') }
        catch { throw failure('ROLLBACK_UNCONFIRMED') }
      }
      throw error
    } finally {
      live = false
      active.delete(request)
      db?.close()
    }
  }
  return Object.freeze({ inspect, write })
}
