import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'

function run(file: string) {
  const env: Record<string, string | undefined> = { PYTHONDONTWRITEBYTECODE: '1', TZ: 'UTC', NEXT_TELEMETRY_DISABLED: '1' }
  for (const key of ['PATH', 'HOME', 'LANG', 'VIRTUAL_ENV', 'PNPM_HOME']) {
    const value = process.env[key]
    if (value) env[key] = value
  }
  const result = spawnSync('python', ['-B', 'tests/builder/final/' + file + '.py'], {
    // Next adds a required NODE_ENV to its application process types.
    // This Python child must instead receive only the allowlisted variables.
    env: env as NodeJS.ProcessEnv, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  })
  assert.equal(result.status, 0, result.error?.message ?? result.stderr)
  return result
}

test('E12 recorder rejects missing or skipped evidence and keeps human statuses pending', () => {
  const result = run('evidence_contract')
  assert.match(result.stderr, /Ran [1-9]\d* tests? in .+\n\nOK\s*$/)
})

test('E12 migration boundaries preserve the prior claim and identify unreconciled writes', () => {
  const result = run('prefixes')
  const { migrations, checked } = JSON.parse(result.stdout)
  assert.ok(migrations.length >= 3)
  assert.equal(checked.length, migrations.length - 2)
  for (const [i, row] of checked.entries()) {
    assert.equal(row.prefix, i + 3)
    assert.equal(row.protectedClaim, true)
    assert.equal(row.newReceiptsToReconcile, 1)
    assert.equal(row.blindRollbackAllowed, false)
    assert.equal(row.version, migrations.at(-1))
  }
  console.log('E12 synthetic boundary receipts:', result.stdout.trim())
})
