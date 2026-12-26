import type { PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-sqlite'
import { database, firstRow } from '../lib/builder/store'
import type { AccountView } from './account-contract'

// Server integration point. The identity service must consume a single-use
// second factor bound to the current session and this exact command.
export interface AccountVerifier {
  available(): Promise<boolean>
  consume(input: { actor: number; session: string; commandHash: string; proof: string }): Promise<boolean>
}
export async function verification(req: PayloadRequest): Promise<{
  state: AccountView['strong']; provider?: AccountVerifier
}> {
  const db = await database(req, true)
  const required = await firstRow(db, sql`SELECT id FROM builder_events WHERE object_kind='account'
    AND action='requireStrong' AND outcome='success' LIMIT 1`)
  const provider: AccountVerifier | undefined = req.payload.config.custom?.accountVerifier
  if (!provider) return { state: required ? 'unavailable' : 'unconfigured' }
  try {
    if (typeof provider.consume === 'function' && await provider.available() === true) {
      return { state: required ? 'required' : 'available', provider }
    }
  } catch { /* Lost provider must never downgrade a required challenge. */ }
  return { state: 'unavailable' }
}
