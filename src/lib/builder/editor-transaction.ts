import type { PayloadRequest } from 'payload'
import { fail } from './command-utils'
import { withBuilderTransaction, withPreviewRead } from './store'

type Activity = { readers: Set<Promise<void>>; writers: Set<Promise<void>> }
type Adapter = PayloadRequest['payload']['db']

// Next can load separate copies of this module for the two API routes.
// Share only completion signals, keyed by the actual Payload adapter.
const key = Symbol.for('hengyuan-portal.editor-transactions.v2')
const registry = globalThis as typeof globalThis & { [key]?: WeakMap<Adapter, Activity> }
const editorActivity = registry[key] ??= new WeakMap<Adapter, Activity>()

// A draft save and a position update can both arrive during the same preview.
// They must not race for BEGIN when that snapshot finishes. Each editor writer
// waits for all earlier tickets. Concurrent readers wait only for prior writers.
export function editorTransaction(read: boolean): typeof withBuilderTransaction {
  const begin = read ? withPreviewRead : withBuilderTransaction
  return async (req, run) => {
    if (req.transactionID) return begin(req, run) // Preserve the nested transaction guard.
    const adapter = req.payload.db
    let active = editorActivity.get(adapter)
    if (!active) {
      active = { readers: new Set(), writers: new Set() }
      editorActivity.set(adapter, active)
    }
    const own = read ? active.readers : active.writers
    // Snapshot the dependencies before publishing our own ticket.
    const earlier = read ? [...active.writers] : [...active.readers, ...active.writers]
    const ticket = Promise.withResolvers<void>()
    own.add(ticket.promise)
    try {
      if (earlier.length) await Promise.all(earlier)
      if (req.payload.db !== adapter) fail('RETRY_LATER')
      return await begin(req, run)
    } finally {
      own.delete(ticket.promise)
      ticket.resolve()
    }
  }
}
