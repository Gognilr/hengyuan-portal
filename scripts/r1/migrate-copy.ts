// Internal worker. Public operator interface: upgrade_offline.py (new targets only).
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { getPayload } from 'payload'
import { migrations } from '../../src/migrations'
const [mode] = process.argv.slice(2)
const explicit = process.env.PORTAL_R1_MIGRATION_COPY
if (!explicit || !['baseline','target'].includes(mode) || resolve(explicit)!==fileURLToPath(process.env.DATABASE_URI || '') ||
    process.env.PORTAL_PROFILE!=='production' || process.env.NODE_ENV!=='production' || !existsSync(explicit)) {
  throw new Error('R1_ISOLATED_COPY_REQUIRED')
}
const { default: config } = await import('../../src/payload.config')
const p = await getPayload({config})
try {
  const steps=mode==='baseline'? migrations.slice(0,1):migrations
  if(steps[0]?.name!=='20261209_101516_g0_initial') throw new Error('R1_G0_BASELINE_CHANGED')
  await p.db.migrate({migrations:steps as NonNullable<Parameters<typeof p.db.migrate>[0]>['migrations']})
} finally { await p.destroy() }
