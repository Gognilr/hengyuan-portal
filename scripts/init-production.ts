import { resolvePortalRuntime } from '../src/portal-runtime'
import { reserveNewDatabase } from './empty-database'

try {
  const runtime = resolvePortalRuntime(process.env)
  if (runtime.profile !== 'production' || process.env.NODE_ENV !== 'production') {
    throw new Error('PORTAL_INIT_REQUIRES_PRODUCTION: set PORTAL_PROFILE=production and NODE_ENV=production.')
  }
  reserveNewDatabase(runtime.databasePath, 'PORTAL_INIT_DATABASE_EXISTS')
  const { getPayload } = await import('payload')
  const { default: config } = await import('../src/payload.config')
  const payload = await getPayload({ config })
  try {
    await payload.db.migrate()
    console.log('PORTAL_INIT_COMPLETE: empty schema created; no users or content were seeded.')
  } finally {
    await payload.db.destroy?.()
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
