import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({db}:MigrateUpArgs) {
  // Snapshots and collaboration records are reachable through builder commands only.
  await db.run(sql`CREATE TABLE project_records (
    site_id integer NOT NULL CHECK(site_id > 0),
    transfer_id integer NOT NULL CHECK(transfer_id >= 0),
    kind text NOT NULL CHECK(kind IN ('project','proof','redesign')),
    record_id text NOT NULL CHECK(length(record_id) BETWEEN 1 AND 64),
    version integer NOT NULL CHECK(version > 0),
    content text NOT NULL CHECK(json_valid(content) AND json_type(content)='object'),
    changed_at text NOT NULL,
    PRIMARY KEY(site_id,transfer_id,kind,record_id)
  )`)
}

export async function down() {
  throw new Error('QY46_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve handovers, proofs and redesign candidates')
}
