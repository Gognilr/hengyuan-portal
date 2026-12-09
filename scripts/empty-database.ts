import { closeSync, lstatSync, openSync } from 'node:fs'

/** Atomically reserve a brand-new SQLite path. On any error leave prior files untouched. */
export function reserveNewDatabase(databasePath: string, code: string): void {
  for (const suffix of ['-wal', '-shm', '-journal']) {
    try {
      lstatSync(databasePath + suffix)
      throw new Error(code + ': SQLite sidecar files already exist; choose a fresh database path.')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  try {
    closeSync(openSync(databasePath, 'wx', 0o600))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(code + ': the database path already exists; choose a fresh database path.')
    }
    throw error
  }
}
