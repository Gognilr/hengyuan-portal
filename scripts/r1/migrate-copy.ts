// Internal worker. Public operator interface: upgrade_offline.py (new targets only).
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { getPayload } from 'payload'
import { migrations } from '../../src/migrations'
const [mode] = process.argv.slice(2)
const explicit = process.env.PORTAL_R1_MIGRATION_COPY
if (!explicit || (!['baseline','target'].includes(mode) && !/^prefix:[1-9]\d*$/.test(mode)) || resolve(explicit)!==fileURLToPath(process.env.DATABASE_URI || '') ||
    process.env.PORTAL_PROFILE!=='production' || process.env.NODE_ENV!=='production' || !existsSync(explicit)) {
  throw new Error('R1_ISOLATED_COPY_REQUIRED')
}
const { default: config } = await import('../../src/payload.config')
const p = await getPayload({config})
try {
  const count=mode.startsWith('prefix:')?Number(mode.slice(7)):mode==='baseline'?1:migrations.length
  if(!Number.isSafeInteger(count)||count<1||count>migrations.length) throw new Error('R1_UNKNOWN_MIGRATION_BOUNDARY')
  const steps=migrations.slice(0,count)
  if(steps[0]?.name!=='20261209_101516_g0_initial') throw new Error('R1_G0_BASELINE_CHANGED')
  await p.db.migrate({migrations:steps as NonNullable<Parameters<typeof p.db.migrate>[0]>['migrations']})
} finally { await p.destroy() }
