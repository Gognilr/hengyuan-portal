import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({db}:MigrateUpArgs):Promise<void> {
  await db.run(sql`CREATE TABLE news_records (
    id integer PRIMARY KEY NOT NULL, record_key text NOT NULL, site_id text NOT NULL,
    content text NOT NULL, version numeric NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX news_records_record_key_idx ON news_records(record_key)`)
  // Null keeps a legacy language decision distinct from an explicitly withheld translation.
  await db.run(sql`ALTER TABLE posts_locales ADD COLUMN news_source text`)
  await db.run(sql`ALTER TABLE _posts_v_locales ADD COLUMN version_news_source text`)
  await db.run(sql`ALTER TABLE posts ADD COLUMN event_date text`)
  await db.run(sql`ALTER TABLE _posts_v ADD COLUMN version_event_date text`)
  await db.run(sql`ALTER TABLE posts ADD COLUMN recommended integer`)
  await db.run(sql`ALTER TABLE _posts_v ADD COLUMN version_recommended integer`)
  await db.run(sql`ALTER TABLE posts ADD COLUMN english_ready integer`)
  await db.run(sql`ALTER TABLE _posts_v ADD COLUMN version_english_ready integer`)
  await db.run(sql`ALTER TABLE posts ADD COLUMN cover_revision numeric`)
  await db.run(sql`ALTER TABLE _posts_v ADD COLUMN version_cover_revision numeric`)
}

export async function down():Promise<void> {
  throw new Error('QY27_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve news versions, translations and assignments')
}
