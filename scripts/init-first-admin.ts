// Offline, server-local tool. Accept credentials only via a private redirected
// UTF-8 JSON stream, not argv, a URL or a command printed in a log.
import { lstatSync } from 'node:fs'
import { resolvePortalRuntime } from '../src/portal-runtime'
import { initializeFirstAdmin } from '../src/lib/builder/first-user'

try {
  const runtime = resolvePortalRuntime(process.env)
  if (runtime.profile !== 'production' || process.env.NODE_ENV !== 'production' ||
      !lstatSync(runtime.databasePath).isFile() || process.stdin.isTTY || process.argv.length !== 2) {
    throw Error('PORTAL_SETUP_NOT_LOCAL')
  }
  let body = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) {
    body += chunk
    if (body.length > 4096) throw Error('PORTAL_SETUP_INPUT_LIMIT')
  }
  const { getPayload } = await import('payload')
  const { default: config } = await import('../src/payload.config')
  const payload = await getPayload({ config })
  try {
    await initializeFirstAdmin(payload,JSON.parse(body))
    console.log('PORTAL_INITIAL_ADMIN_CREATED')
  } finally { await payload.db.destroy?.() }
} catch {
  console.error('PORTAL_INITIAL_ADMIN_REFUSED: check the installed schema, local input and existing accounts.')
  process.exitCode = 1
}
