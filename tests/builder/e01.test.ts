import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

// No site, URL, database or output path is accepted from the caller.
const evidence = mkdtempSync(join(tmpdir(), 'hy-e01-report-'))
const env: NodeJS.ProcessEnv = { NODE_ENV:'test', TZ: 'UTC', NEXT_TELEMETRY_DISABLED: '1', PYTHONUTF8: '1' }
for (const name of ['PATH','HOME','TMPDIR','LANG','VIRTUAL_ENV','PLAYWRIGHT_BROWSERS_PATH','PNPM_HOME']) {
  if (process.env[name]) env[name] = process.env[name]
}
console.log('E1 private evidence:', evidence)
const cases = ['before', 'T01-1', 'T01-2', 'T01-3', 'T01-4', 'T01-5', 'after']
for (const label of cases) {
  test('E1 ' + label, { concurrency: false }, () => {
    const args = ['-B', 'tests/builder/baseline/run.py', label, evidence]
    const start = new Date().toISOString()
    const result = spawnSync('python', args, { env, encoding:'utf8', maxBuffer: 8 * 1024 * 1024 })
    const log = join(evidence, label)
    writeFileSync(log + '.log', [result.stdout, result.stderr, result.error?.message].join('\n'), { flag:'wx', mode:0o600 })
    writeFileSync(log + '.json', JSON.stringify({
      start, end:new Date().toISOString(), command: ['python', ...args.slice(0,-1), '<report>'],
      exit: result.status, signal: result.signal, log: label + '.log',
    }), { flag:'wx', mode:0o600 })
    const receipt = JSON.parse(readFileSync(log + '.json', 'utf8'))
    assert.equal(receipt.exit, 0, label + ' failed or blocked: see ' + log + '.log')
  })
}
