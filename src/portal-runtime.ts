import { lstatSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { hasAsciiControl } from './lib/ascii-controls'

export type PortalProfile = 'development' | 'demo' | 'production'
export const DEMO_DB_BASENAME = 'hengyuan-demo.sqlite'

type Env = NodeJS.ProcessEnv
const oldPublicDevelopmentSecret = 'hengyuan-v2-local-dev-secret-2026'

function localDatabasePath(raw: string | undefined): string {
  if (!raw?.startsWith('file:')) {
    throw new Error('PORTAL_SQLITE_REQUIRED: DATABASE_URI must explicitly name a local SQLite file.')
  }
  const name = raw.slice('file:'.length)
  if (!name || name === ':memory:' || /[?#]/.test(name) || hasAsciiControl(name, 'DEL')) {
    throw new Error('PORTAL_SQLITE_REQUIRED: DATABASE_URI must name a persistent SQLite file without URI options.')
  }
  // Preserve file:./data/... for existing development installs; standard file URLs handle absolute Windows/POSIX paths.
  const absolute = name.startsWith('//') ? fileURLToPath(raw) : path.resolve(name)
  if (absolute === path.parse(absolute).root) {
    throw new Error('PORTAL_SQLITE_REQUIRED: select a file, not a filesystem root.')
  }
  return absolute
}

export function resolvePortalRuntime(env: Env) {
  const profile = env.PORTAL_PROFILE ?? (env.NODE_ENV === 'production' ? 'production' : 'development')
  if (profile !== 'development' && profile !== 'demo' && profile !== 'production') {
    throw new Error('PORTAL_PROFILE_INVALID: choose development, demo or production.')
  }
  if (env.NODE_ENV === 'production' && profile === 'development') {
    throw new Error('PORTAL_PROFILE_INVALID: production execution cannot enable development schema push.')
  }
  if (env.PAYLOAD_DROP_DATABASE === 'true') {
    throw new Error('PORTAL_DATABASE_DROP_DISABLED: destructive adapter switches are not supported.')
  }
  const secret = env.PAYLOAD_SECRET?.trim()
  if (!secret || secret.length < 32 || secret === oldPublicDevelopmentSecret) {
    throw new Error('PORTAL_SECRET_REQUIRED: supply a unique PAYLOAD_SECRET of at least 32 characters.')
  }
  const databasePath = localDatabasePath(env.DATABASE_URI)
  if (profile === 'demo') assertDemoTarget(env, databasePath)
  return { profile, secret, databasePath, databaseUri: pathToFileURL(databasePath).href } as const
}

export function assertDemoTarget(env: Env, databasePath: string): void {
  const demoDir = env.PORTAL_DEMO_DIR
  if (!demoDir || !path.isAbsolute(demoDir) || path.resolve(demoDir) === path.parse(demoDir).root) {
    throw new Error('PORTAL_DEMO_DIRECTORY_REQUIRED: use a dedicated existing absolute demo directory.')
  }
  const info = lstatSync(demoDir)
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new Error('PORTAL_DEMO_DIRECTORY_REQUIRED: use a real directory, not a symlink.')
  }
  if (path.basename(databasePath) !== DEMO_DB_BASENAME
    || realpathSync(path.dirname(databasePath)) !== realpathSync(demoDir)) {
    throw new Error('PORTAL_DEMO_TARGET_MISMATCH: demo writes only to hengyuan-demo.sqlite in the explicit demo directory.')
  }
}
