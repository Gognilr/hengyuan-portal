import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { sqliteAdapter, type SQLiteAdapter } from '@payloadcms/db-sqlite'
import { drizzle } from '@payloadcms/db-sqlite/drizzle/libsql'
import { APIError, createLocalReq } from 'payload'
import { currentAccount } from '../../access/current'
import { hasAction } from '../../access/policy'
import type { PayloadPreference } from '../../payload-types'
import { editorTransaction } from '../builder/editor-transaction'
import { pendingPreviewReads } from '../builder/store'
import type { IsolatedClient } from './native-client'

type Factory = ReturnType<typeof sqliteAdapter>
type Options = Parameters<typeof sqliteAdapter>[0]
type TransactionMode = Parameters<SQLiteAdapter['client']['batch']>[1]
type Session = NonNullable<SQLiteAdapter['sessions']>[string]
type RequestId = Parameters<SQLiteAdapter['commitTransaction']>[0]
const fault = (code: string) => Object.assign(new Error(code), { code })

// Payload's native list checks for a preference before calling create with
// disableTransaction. Keep the first row and its user relation in one write.
function coordinateProductPreferences(db: SQLiteAdapter) {
  const create = db.create.bind(db)
  db.create = async options => {
    const { collection, data, req } = options
    if (collection !== 'payload-preferences' || data.key !== 'collection-products' ||
        req?.payloadAPI !== 'local' || req.transactionID) return create(options)

    const user = req.user
    const owner = data.user
    if (!user || user.collection !== 'users' || !req.payload || !Object.is(req.payload.db, db) ||
        !owner || typeof owner !== 'object' || !('relationTo' in owner) || owner.relationTo !== 'users' ||
        !('value' in owner) || owner.value !== user.id) throw new APIError('列表偏好仅限本人使用。', 403)

    const local = await createLocalReq({ req: { ...req }, user }, req.payload)
    return editorTransaction(false)(local, async tx => {
      const actor = await currentAccount(tx)
      if (!actor || actor.id !== owner.value || !hasAction(actor, 'read', undefined, 'products'))
        throw new APIError('当前授权不允许读取产品档案。', 403)

      // Another window can finish initialization while this request waits.
      // Recheck inside the writer, without the list's cached preference lookup.
      const prior = await db.findOne<PayloadPreference>({ collection, req: tx, where: { and: [
        { key: { equals: data.key } },
        { 'user.relationTo': { equals: 'users' } },
        { 'user.value': { equals: actor.id } },
      ] } })
      if (!prior) return create({ ...options, req: tx })

      // Preserve explicit settings. A concurrent first sort can still supply
      // fields missing from an earlier empty default.
      const saved = prior.value
      const incoming = data.value
      if (!saved || typeof saved !== 'object' || Array.isArray(saved) ||
          !incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return prior
      const missing = Object.entries(incoming).filter(([key, value]) =>
        value !== undefined && !Object.hasOwn(saved, key))
      if (!missing.length) return prior
      return db.updateOne({ collection, id: prior.id, req: tx,
        data: { value: { ...saved, ...Object.fromEntries(missing) } } })
    })
  }
}

// The pinned libSQL file client transfers the handle to the transaction
// only after BEGIN succeeds. A failed BEGIN leaves the handle on its client.
// Never let that client serve a later read, rollback or write.
function fileClient(config: Options['client']) {
  const open = () => drizzle({ connection: config }).$client
  const shared = open()
  shared.transaction = async (mode?: TransactionMode) => {
    if (shared.closed) throw fault('CLIENT_CLOSED')
    if (process.platform==='win32') {
      const { windowsTransaction }=await import('./windows-transaction')
      return windowsTransaction(fileURLToPath(config.url),mode)
    }
    const owner = open()
    const transaction = await owner.transaction(mode).catch(error => {
      try { owner.close() }
      catch (closeError) {
        throw new AggregateError([error, closeError], 'PORTAL_SQLITE_BEGIN_AND_CLOSE_FAILED', { cause: error })
      }
      throw error
    })
    // In @libsql/client 0.14.0 the file client is now empty. Only the
    // transaction owns the handle. Drizzle commits or rolls it back.
    owner.close()
    // A prepared COMMIT that returns SQLITE_BUSY can remain active until
    // its statement is finalized, pinning a read lock even after ROLLBACK.
    // Use the same transaction's native exec path for this one statement.
    // It releases the statement on error before Drizzle rolls back the handle.
    if (mode !== 'read') transaction.commit = () => transaction.executeMultiple('COMMIT')
    return transaction
  }
  return shared
}

export function portalSqliteAdapter(config: Options, databaseFile: string, env: NodeJS.ProcessEnv): Factory {
  const factory = sqliteAdapter(config)
  const native = env.PORTAL_SQLITE_TRANSPORT !== undefined
  if (native && (env.PORTAL_SQLITE_TRANSPORT !== 'node' || !env.PORTAL_NODE_SQLITE_ROOT))
    throw fault('PORTAL_NATIVE_SQLITE_ISOLATION_REQUIRED')
  const localFile = !config.wal && !config.busyTimeout && Object.keys(config.client).every(key => key === 'url') &&
    config.client.url.startsWith('file:') && fileURLToPath(config.client.url) === databaseFile
  if (native && (config.push || !localFile))
    throw fault('PORTAL_NATIVE_SQLITE_UNSUPPORTED_ADAPTER_OPTIONS')
  if (!native && (!localFile || !config.transactionOptions)) return factory
  const prefix = native ? 'PORTAL_NATIVE_SQLITE_' : 'PORTAL_SQLITE_'
  const transactionOptions = (!native && config.transactionOptions) || { behavior:'immediate' as const }

  return {
    ...factory,
    init(args) {
      const db = factory.init(args)
      const originalConnect = db.connect
      const originalDestroy = db.destroy
      if (!originalConnect || !originalDestroy) throw fault('PORTAL_SQLITE_ADAPTER_INCOMPATIBLE')
      let client: SQLiteAdapter['client'] | undefined
      let isolated: IsolatedClient | undefined
      let starting: Promise<void> | undefined
      let destruction: Promise<void> | undefined
      let disposing = false
      let startFailed = false
      const ending = new Map<string, Promise<void>>()
      db.connect = async (options) => {
        // Payload reload destroys and then reconnects the same adapter.
        if (!native && options?.hotReload && destruction) {
          await destruction
          destruction = undefined
          disposing = false
        }
        if (disposing || startFailed) throw fault(prefix+'START_FAILED')
        if (starting) return starting
        starting = (async () => {
          if (db.client && (db.client !== client || client?.closed))
            throw fault(prefix+'UNEXPECTED_CLIENT')
          if (!client && native) {
            const { createNativeClient } = await import('./native-client')
            if (disposing) throw fault('PORTAL_NATIVE_SQLITE_START_FAILED')
            isolated = createNativeClient(databaseFile,env.PORTAL_NODE_SQLITE_ROOT)
            client = isolated
            await client.execute('SELECT 1')
            if (disposing) throw fault('PORTAL_NATIVE_SQLITE_START_FAILED')
          }
          if (!client) client = fileClient(config.client)
          db.client = client
          await originalConnect.call(db,options)
          if (disposing || db.drizzle.$client !== client) throw fault(prefix+'BINDING_MISMATCH')
          if (native) args.payload.logger.info({ transport:'node:sqlite', journal:'delete' }, 'PORTAL_SQLITE_TRANSPORT_READY')
        })()
        try { await starting }
        catch (error) {
          startFailed = true
          client?.close()
          // Leave any failed binding in place. Never switch transports.
          throw error
        } finally { starting = undefined }
      }
      db.destroy = () => {
        if (destruction) return destruction
        disposing = true
        isolated?.quiesce()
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
            isolated = undefined
            Reflect.deleteProperty(db,'client')
          }
          if (failure) throw failure
        })()
        return destruction
      }

      // The upstream lifted transaction helper catches the Drizzle promise
      // even after readiness resolves. Propagate physical commit failures for
      // Local API writes too, not only Builder commands.
      db.beginTransaction = async () => {
        if (disposing) throw fault(prefix+'NOT_READY')
        await db.initializing
        if (disposing || !client || client.closed || db.drizzle.$client !== client)
          throw fault(prefix+'NOT_READY')
        const id = randomUUID()
        const ready = Promise.withResolvers<Session['db']>()
        const finish = Promise.withResolvers<void>()
        const rollback = fault(prefix+'ROLLBACK')
        const done = db.drizzle.transaction(async tx => {
          // The official generic registry is structurally wider than the
          // pinned Drizzle SQLite type; this is the original transaction.
          ready.resolve(tx as unknown as Session['db'])
          await finish.promise
        },transactionOptions)
        void done.catch(error=>ready.reject(error))
        const transaction = await ready.promise
        if (disposing) {
          finish.reject(rollback)
          try { await done } catch (error) { if (error !== rollback) throw error }
          throw fault(prefix+'NOT_READY')
        }
        db.sessions[id] = {
          db:transaction,
          async resolve() {
            // A native upload can finish while a departing workbench still
            // holds a read lock. Let those snapshots drain before COMMIT.
            // Never replay the write or suppress a physical commit failure.
            const reads = pendingPreviewReads(db)
            if (reads) {
              const deadline = Promise.withResolvers<void>()
              const timer = setTimeout(deadline.resolve, 1000)
              try { await Promise.race([reads, deadline.promise]) }
              finally { clearTimeout(timer) }
            }
            finish.resolve()
            await done
          },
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
          if (action === 'resolve') throw fault(prefix+'COMMIT_UNCONFIRMED')
          return existing
        }
        const session = db.sessions[key]
        if (!session) {
          if (action === 'resolve') throw fault(prefix+'COMMIT_UNCONFIRMED')
          return
        }
        // Keep the scoped session (and never expose the default handle) until
        // physical completion. Builder's callback only poisons its outer scope,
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
      coordinateProductPreferences(db)
      return db
    },
  }
}
