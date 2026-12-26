import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({db}:MigrateUpArgs):Promise<void> {
  await db.run(sql`ALTER TABLE posts ADD COLUMN public_until text`)
  await db.run(sql`ALTER TABLE _posts_v ADD COLUMN version_public_until text`)
  await db.run(sql`CREATE TABLE release_schedules (
    id integer PRIMARY KEY NOT NULL, site_id text NOT NULL, actor_id text NOT NULL,
    scope text NOT NULL, object_id text NOT NULL, state text NOT NULL, run_at text NOT NULL,
    expires_at text, source text NOT NULL, seal text NOT NULL, event_id text NOT NULL,
    publication_event_id text, message text, changed_at text NOT NULL, version numeric NOT NULL
  )`)
  await db.run(sql`CREATE INDEX release_schedules_site_id_scope_object_id_idx ON release_schedules(site_id,scope,object_id)`)
  await db.run(sql`CREATE INDEX release_schedules_state_run_at_idx ON release_schedules(state,run_at)`)
  await db.run(sql`CREATE INDEX release_schedules_state_expires_at_idx ON release_schedules(state,expires_at)`)
}

export async function down():Promise<void> {
  throw new Error('QY28_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve schedules, publication deadlines and receipts')
}
