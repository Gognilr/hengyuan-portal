import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { fail, id, positive, record } from './command-utils'
import { database, firstRow } from './store'

export type ProjectKind = 'project'|'proof'|'redesign'
type Row = {record_id:string; version:number; content:string}
type Entry<T> = {recordId:string; version:number; data:T}

// Returning to the same enterprise must not restore earlier invitations or
// pending plans. Use the same ownership boundary as the filing check.
const transfer = (siteId:string) => sql`(SELECT COALESCE(MAX(id),0) FROM builder_events
  WHERE site_id=${siteId} AND object_kind='site' AND action='transfer' AND outcome='success')`

export async function projectTransfer(req:PayloadRequest,siteId:string) {
  const row = await firstRow<{epoch:number}>(await database(req,true),sql`SELECT ${transfer(id(siteId))} AS epoch`)
  if (!row || !Number.isSafeInteger(row.epoch) || row.epoch < 0) fail('RETRY_LATER')
  return row.epoch
}

function unpack<T>(row:Row):Entry<T> {
  return {recordId:row.record_id,version:positive(row.version),data:record(JSON.parse(row.content)) as T}
}

export async function readRecord<T>(req:PayloadRequest,siteId:string,kind:ProjectKind,recordId:string) {
  const row = await firstRow<Row>(await database(req,true),sql`
    SELECT record_id,version,content FROM project_records WHERE site_id=${+id(siteId)}
    AND transfer_id=${transfer(siteId)} AND kind=${kind} AND record_id=${recordId}`)
  return row && unpack<T>(row)
}

export async function listRecords<T>(req:PayloadRequest,siteId:string,kind:ProjectKind) {
  const rows = await (await database(req,true)).all<Row>(sql`
    SELECT record_id,version,content FROM project_records WHERE site_id=${+id(siteId)}
    AND transfer_id=${transfer(siteId)} AND kind=${kind} ORDER BY changed_at DESC,record_id`)
  return rows.map(row => unpack<T>(row))
}

export async function putRecord(req:PayloadRequest,siteId:string,kind:ProjectKind,recordId:string,
  version:number,data:object) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(recordId) || !Number.isSafeInteger(version) || version < 0) fail('FORMAT')
  const content = JSON.stringify(record(data))
  const now = new Date().toISOString()
  // A stale update must never insert into a missing or transferred site record.
  const row = await firstRow<{version:number}>(await database(req),version === 0 ? sql`
    INSERT INTO project_records(site_id,transfer_id,kind,record_id,version,content,changed_at)
    VALUES(${+id(siteId)},${transfer(siteId)},${kind},${recordId},1,${content},${now})
    ON CONFLICT DO NOTHING RETURNING version` : sql`
    UPDATE project_records SET version=version+1,content=${content},changed_at=${now}
    WHERE site_id=${+id(siteId)} AND transfer_id=${transfer(siteId)} AND kind=${kind}
    AND record_id=${recordId} AND version=${version} RETURNING version`)
  if (row?.version !== version+1) fail('STALE','/version','记录已更新，请重新核对。')
  return row.version
}
