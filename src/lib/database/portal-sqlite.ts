import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { sqliteAdapter, type SQLiteAdapter } from '@payloadcms/db-sqlite'
import type { IsolatedClient } from './native-client'

type Factory = ReturnType<typeof sqliteAdapter>
type Options = Parameters<typeof sqliteAdapter>[0]
type Session = NonNullable<SQLiteAdapter['sessions']>[string]
type RequestId = Parameters<SQLiteAdapter['commitTransaction']>[0]
const fault = (code: string) => Object.assign(new Error(code), { code })

// The default continues to use the official, unmodified adapter. Only the
// private native validation mode binds the whole adapter to another client.
export function portalSqliteAdapter(config: Options, databaseFile: string, env: NodeJS.ProcessEnv): Factory {
  const factory = sqliteAdapter(config)
  if (env.PORTAL_SQLITE_TRANSPORT === undefined) return factory
  if (env.PORTAL_SQLITE_TRANSPORT !== 'node' || !env.PORTAL_NODE_SQLITE_ROOT)
    throw fault('PORTAL_NATIVE_SQLITE_ISOLATION_REQUIRED')
  if (config.push || config.wal || config.busyTimeout || Object.keys(config.client).some(key => key !== 'url') ||
      !config.client.url.startsWith('file:') || fileURLToPath(config.client.url) !== databaseFile)
    throw fault('PORTAL_NATIVE_SQLITE_UNSUPPORTED_ADAPTER_OPTIONS')

  return {
    ...factory,
    init(args) {
      const db = factory.init(args)
      const originalConnect = db.connect
      const originalDestroy = db.destroy
      if (!originalConnect || !originalDestroy) throw fault('PORTAL_SQLITE_ADAPTER_INCOMPATIBLE')
      let client: IsolatedClient | undefined
      let starting: Promise<void> | undefined
      let destruction: Promise<void> | undefined
      let disposing = false
      let startFailed = false
      const ending = new Map<string, Promise<void>>()
      db.connect = async (options) => {
        if (disposing || startFailed) throw fault('PORTAL_NATIVE_SQLITE_START_FAILED')
        if (starting) return starting
        starting = (async () => {
          if (db.client && (db.client !== client || client?.closed))
            throw fault('PORTAL_NATIVE_SQLITE_UNEXPECTED_CLIENT')
          if (!client) {
            const { createNativeClient } = await import('./native-client')
            if (disposing) throw fault('PORTAL_NATIVE_SQLITE_START_FAILED')
            client = createNativeClient(databaseFile,env.PORTAL_NODE_SQLITE_ROOT)
            await client.execute('SELECT 1')
            if (disposing) throw fault('PORTAL_NATIVE_SQLITE_START_FAILED')
            // Pinned official connect creates its own Drizzle once around
            // this client, skipping libSQL client creation entirely.
            db.client = client
          }
          await originalConnect.call(db,options)
          if (disposing || db.drizzle.$client !== client) throw fault('PORTAL_NATIVE_SQLITE_BINDING_MISMATCH')
          args.payload.logger.info({ transport:'node:sqlite', journal:'delete' }, 'PORTAL_SQLITE_TRANSPORT_READY')
        })()
        try { await starting }
        catch (error) {
          startFailed = true
          client?.close()
          // Leave any failed binding in place; never retry using libSQL.
          throw error
        } finally { starting = undefined }
      }
      db.destroy = () => {
        if (destruction) return destruction
        disposing = true
        client?.quiesce()
        destruction = (async () => {
          try { await starting } catch { /* failed start must still release native handles */ }
          let failure: unknown
          for (const id of Object.keys(db.sessions)) {
            try { await settle(id,'reject') } catch (error) { failure ??= error }
          }
          try { await originalDestroy.call(db) } catch (error) { failure ??= error }
          try { client?.close() } catch (error) { failure ??= error }
          finally {
            client = undefined
            Reflect.deleteProperty(db,'client')
          }
          if (failure) throw failure
        })()
        return destruction
      }

      // The upstream lifted transaction helper catches the Drizzle promise
      // even after readiness resolves. Propagate physical commit failures for
      // migration/native Local API writes too, not only Builder commands.
      db.beginTransaction = async () => {
        if (disposing) throw fault('PORTAL_NATIVE_SQLITE_NOT_READY')
        await db.initializing
        if (disposing || !client || client.closed || db.drizzle.$client !== client)
          throw fault('PORTAL_NATIVE_SQLITE_NOT_READY')
        const id = randomUUID()
        const ready = Promise.withResolvers<Session['db']>()
        const finish = Promise.withResolvers<void>()
        const rollback = fault('PORTAL_NATIVE_SQLITE_ROLLBACK')
        const done = db.drizzle.transaction(async tx => {
          // The official generic registry is structurally wider than the
          // pinned Drizzle SQLite type; this is the original native tx.
          ready.resolve(tx as unknown as Session['db'])
          await finish.promise
        },{ behavior:'immediate' })
        void done.catch(error=>ready.reject(error))
        const transaction = await ready.promise
        if (disposing) {
          finish.reject(rollback)
          try { await done } catch (error) { if (error !== rollback) throw error }
          throw fault('PORTAL_NATIVE_SQLITE_NOT_READY')
        }
        db.sessions[id] = {
          db:transaction,
          async resolve() { finish.resolve(); await done },
          async reject() {
            finish.reject(rollback)
            try { await done } catch (error) { if (error !== rollback) throw error }
          },
        }
        return id
      }
      async function settle(incoming: RequestId, action: 'resolve' | 'reject') {
        const id = await incoming
        if (!id) return
        const key = String(id)
        const existing = ending.get(key)
        if (existing) {
          if (action === 'resolve') throw fault('PORTAL_NATIVE_SQLITE_COMMIT_UNCONFIRMED')
          return existing
        }
        const session = db.sessions[key]
        if (!session) {
          if (action === 'resolve') throw fault('PORTAL_NATIVE_SQLITE_COMMIT_UNCONFIRMED')
          return
        }
        // Keep the scoped session (and never expose the default handle) until
        // native completion. Builder's callback only poisons its outer scope,
        // rather than waiting on itself.
        const operation = Promise.resolve().then(()=>session[action]())
        ending.set(key,operation)
        try { await operation }
        finally {
          if (db.sessions[key] === session) delete db.sessions[key]
          ending.delete(key)
        }
      }
      db.commitTransaction = async id => settle(id,'resolve')
      db.rollbackTransaction = async id => settle(id,'reject')
      return db
    },
  }
}
