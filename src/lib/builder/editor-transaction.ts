import type { PayloadRequest } from 'payload'
import { fail } from './command-utils'
import { withBuilderTransaction, withPreviewRead } from './store'

type Activity = { readers: Set<Promise<void>>; positions: Set<Promise<void>> }
type Adapter = PayloadRequest['payload']['db']

// Next can load separate copies of this module for the two API routes.
// Share only completion signals, keyed by the actual Payload adapter.
const key = Symbol.for('hengyuan-portal.editor-transactions.v1')
const registry = globalThis as typeof globalThis & { [key]?: WeakMap<Adapter, Activity> }
const editorActivity = registry[key] ??= new WeakMap<Adapter, Activity>()

// Page and signed image snapshots can block a position COMMIT in rollback
// journal mode. Wait before BEGIN for earlier operations of the other kind.
// Readers still run in parallel, each with its own authenticated snapshot.
export function editorTransaction(read: boolean): typeof withBuilderTransaction {
  const begin = read ? withPreviewRead : withBuilderTransaction
  return async (req, run) => {
    if (req.transactionID) return begin(req, run) // Preserve the nested transaction guard.
    const adapter = req.payload.db
    let active = editorActivity.get(adapter)
    if (!active) {
      active = { readers: new Set(), positions: new Set() }
      editorActivity.set(adapter, active)
    }
    const own = read ? active.readers : active.positions
    const earlier = read ? active.positions : active.readers
    const ticket = Promise.withResolvers<void>()
    own.add(ticket.promise)
    try {
      if (earlier.size) await Promise.all(earlier)
      if (req.payload.db !== adapter) fail('RETRY_LATER')
      return await begin(req, run)
    } finally {
      own.delete(ticket.promise)
      ticket.resolve()
    }
  }
}
