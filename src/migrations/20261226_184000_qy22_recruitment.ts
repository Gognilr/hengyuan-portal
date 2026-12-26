import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  // Old rows were never attested for public recruiting or a submission channel.
  await db.run(sql`ALTER TABLE jobs ADD COLUMN publication_state text DEFAULT 'pending'`)
  await db.run(sql`ALTER TABLE jobs ADD COLUMN apply_channel_id text DEFAULT 'none'`)
  await db.run(sql`ALTER TABLE jobs ADD COLUMN opens_at text`)
  await db.run(sql`CREATE TABLE intake_files (
    id integer PRIMARY KEY NOT NULL, case_id numeric NOT NULL, digest text NOT NULL, content text NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX intake_files_case_id_idx ON intake_files(case_id)`)
}

export async function down(): Promise<void> {
  throw new Error('QY22_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve job approvals and private intake files')
}
