// Test preload only. Count executed reads for one marked HTML request, never SQL text/bindings.
// libsql 0.4.7 Statement.all() delegates to iterate(), so do not also wrap .all().
'use strict'
const { AsyncLocalStorage } = require('node:async_hooks')
const { randomUUID } = require('node:crypto')
const { Server } = require('node:http')
const { appendFileSync } = require('node:fs')
const Database = require('libsql')
const request = new AsyncLocalStorage()
const emit = Server.prototype.emit
Server.prototype.emit = function (event, ...args) {
  const [req, res] = args
  const id = event === 'request' && req.headers['x-e01-measure']
  if (!id || !/^e01-[a-f0-9]{24}$/.test(id) || req.headers['sec-fetch-dest'] !== 'document') {
    return emit.call(this, event, ...args)
  }
  // Chromium may retry the same document with the same request marker. Correlate
  // the delivered response, never combine reads from distinct HTTP attempts.
  const receipt = randomUUID()
  const metrics = { id, receipt, reads:0, productReads:0 }
  res.setHeader('x-e01-receipt', receipt)
  res.once('finish', () => appendFileSync(process.env.E01_COUNTS,
    JSON.stringify({ ...metrics, status:res.statusCode }) + '\n', { mode:0o600 }))
  return request.run(metrics, () => emit.call(this, event, ...args))
}
const prepare = Database.prototype.prepare
Database.prototype.prepare = function (sql, ...args) {
  const stmt = prepare.call(this, sql, ...args)
  if (/^\s*(?:select|with)\b/i.test(sql)) {
    for (const method of ['get', 'iterate']) {
      const original = stmt[method]
      stmt[method] = function (...params) {
        const metrics = request.getStore()
        if (metrics) {
          metrics.reads++
          if (/\b(?:from|join)\s+["`\[]?products\b/i.test(sql)) metrics.productReads++
        }
        return original.apply(this, params)
      }
    }
  }
  return stmt
}
