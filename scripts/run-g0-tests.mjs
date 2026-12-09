import { spawnSync } from 'node:child_process'

const required = [
  'G0 production bootstrap creates empty migrated schema and is non-destructive',
  'G0 production refuses demo seeding and wrong-path demo commands never touch the target',
  'G0 demo seeds two real sites and preserves exact DB bytes on second invocation',
  'G0 existing development-push data remains readable without production schema push',
  'G0 Next route types and TypeScript check are real',
  'G0 production build generates a real build ID',
  'G0 production HTTP serves nonempty, scoped product pages for both sites',
]
const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/g0-portal.test.mjs'], {
  encoding: 'utf8', timeout: 13 * 60 * 1000, maxBuffer: 20 * 1024 * 1024,
})
process.stdout.write(result.stdout || '')
process.stderr.write(result.stderr || '')
if (result.error || result.status !== 0) process.exitCode = 1
const success = new Set((result.stdout || '').split(/\r?\n/).map(line => /^ok \d+ - (G0 .+)$/.exec(line)?.[1]))
for (const check of required) {
  if (!success.has(check)) {
    console.error('G0_REQUIRED_TEST_DID_NOT_PASS: ' + check)
    process.exitCode = 1
  }
}
