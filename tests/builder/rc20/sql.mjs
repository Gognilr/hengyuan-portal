import { AsyncLocalStorage } from 'node:async_hooks'
import { createRequire } from 'node:module'

// 只在隔离库的持有进程安装。沿适配器解析实际使用的 libsql，覆盖每次 BEGIN 新开的连接。
// @libsql/client 0.14 的 executeStmt 每条只调用一次 all 或 run。all 内部的 iterate 不另计。
export async function withSqlSamples(body) {
  const adapter = createRequire(import.meta.resolve('@payloadcms/db-sqlite'))
  const Database = createRequire(adapter.resolve('@libsql/client'))('libsql')
  const context = new AsyncLocalStorage()
  const { prepare, exec } = Database.prototype
  const controls = new Map([
    ['BEGIN IMMEDIATE', 'immediate'], ['BEGIN TRANSACTION READONLY', 'readonly'],
    ['BEGIN DEFERRED', 'deferred'], ['COMMIT', 'commit'], ['ROLLBACK', 'rollback'],
  ])

  function failure(sample, phase, start, error) {
    const code = /^SQLITE_[A-Z_]+$/.test(error?.code) ? error.code : 'other'
    sample.errors.push({ phase, code, start, ms: performance.now() - start })
  }

  function execute(sample, sql, original, receiver, args) {
    const control = controls.get(sql)
    const kind = control ?? (sql === 'SELECT 1 AS checkThatTheDatabaseCanBeOpened' ? 'probe'
      : /^\s*select\b/i.test(sql) ? 'select' : 'other')
    sample.sql++
    sample.counts[kind] = (sample.counts[kind] ?? 0) + 1
    const start = performance.now()
    try {
      const result = original.apply(receiver, args)
      if (control) sample.controls.push({ kind, start, end: performance.now(), ok: true })
      return result
    } catch (error) {
      if (control) sample.controls.push({ kind, start, end: performance.now(), ok: false })
      failure(sample, kind, start, error)
      throw error
    }
  }

  Database.prototype.prepare = function (sql) {
    const sample = context.getStore()
    if (!sample) return prepare.call(this, sql)
    const at = performance.now()
    let statement
    try { statement = prepare.call(this, sql) }
    catch (error) {
      failure(sample, 'prepare', at, error)
      throw error
    }
    for (const method of ['all', 'run']) {
      const original = statement[method]
      statement[method] = function (...args) {
        return execute(sample, sql, original, this, args)
      }
    }
    return statement
  }
  // 文件适配器通过 executeMultiple('COMMIT') 提交。只认完整匹配的单条事务指令。
  Database.prototype.exec = function (...args) {
    const sample = context.getStore()
    if (sample && args.length === 1 && controls.has(args[0])) {
      return execute(sample, args[0], exec, this, args)
    }
    if (sample) sample.unmeasuredExec = true
    return exec.apply(this, args)
  }

  try {
    return await body(async (tags, send) => {
      const sample = { ...tags, sql: 0, counts: {}, controls: [], errors: [], start: performance.now() }
      const response = await context.run(sample, send)
      sample.ms = performance.now() - sample.start
      sample.status = response.status
      sample.code = response.body.code
      sample.revision = response.body.revision
      // 当前每个命令一个事务。开启耗时包含 SQLite 等锁和执行开销，不能分离纯等待。
      // 仅 IMMEDIATE 成功后可估算保留写锁的区间。提交失败时等实际回滚成功才结算。
      const [begin] = sample.controls
      const release = sample.controls.find(e => e.ok && ['commit', 'rollback'].includes(e.kind))
      if (begin && ['immediate', 'readonly', 'deferred'].includes(begin.kind)) {
        sample.beginMs = begin.end - begin.start
        if (begin.ok && release && begin.kind === 'immediate') sample.holdMs = release.end - begin.end
      }
      return { sample, response }
    })
  } finally {
    Database.prototype.prepare = prepare
    Database.prototype.exec = exec
    context.disable()
  }
}
