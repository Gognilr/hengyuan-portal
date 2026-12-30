import Database from 'libsql'
import { Sqlite3Client, type Transaction, type TransactionMode } from '@libsql/client/sqlite3'

// For a local file the pinned driver transfers the open handle to the
// transaction at BEGIN. Its close() only rolls back. On Windows relying on
// native finalizers leaves handles alive through Node teardown. Retain the
// actual handle and release it on each terminal path. Keep the driver's
// own SQL, row conversion, batch and read-only semantics.
export async function windowsTransaction(path:string, mode:TransactionMode='write'):Promise<Transaction> {
  const handle=new Database(path)
  const owner=new Sqlite3Client(path,{},handle,'number')
  let disposed=false
  function dispose() {
    if(disposed) return
    disposed=true
    if(handle.open) handle.close()
  }
  const tx=await owner.transaction(mode).catch(error=>{
    try { owner.close() }
    catch (failure) { throw new AggregateError([error,failure],'PORTAL_SQLITE_BEGIN_AND_CLOSE_FAILED',{cause:error}) }
    throw error
  })
  owner.close()
  return {
    get closed(){return disposed||tx.closed},
    execute:tx.execute.bind(tx), batch:tx.batch.bind(tx), executeMultiple:tx.executeMultiple.bind(tx),
    async commit(){
      // Keep the handle live on a failed COMMIT so Drizzle can roll back.
      if(mode==='read') await tx.commit()
      else await tx.executeMultiple('COMMIT')
      dispose()
    },
    async rollback(){if(!disposed)try{await tx.rollback()}finally{dispose()}},
    close(){if(!disposed)try{tx.close()}finally{dispose()}},
  }
}
