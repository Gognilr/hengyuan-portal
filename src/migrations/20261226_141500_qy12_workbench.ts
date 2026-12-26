import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Personal navigation has its own revision stream. No content, account
// policy, publication snapshot or previously approved media is modified.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE workbench_marks (
    id integer PRIMARY KEY NOT NULL, mark_key text NOT NULL,
    actor_id text NOT NULL, site_id text NOT NULL, value text NOT NULL,
    changed_at text NOT NULL, request_id text NOT NULL, version numeric NOT NULL
  );`)
  await db.run(sql`CREATE UNIQUE INDEX workbench_marks_mark_key_idx ON workbench_marks(mark_key);`)
  await db.run(sql`CREATE INDEX workbench_marks_actor_id_idx ON workbench_marks(actor_id);`)
}

export async function down(): Promise<void> {
  throw new Error('QY12_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve personal work positions and favorites')
}
