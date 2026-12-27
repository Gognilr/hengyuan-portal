import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({db}:MigrateUpArgs):Promise<void> {
  await db.run(sql`ALTER TABLE prices ADD COLUMN form_key text`)
  await db.run(sql`ALTER TABLE prices ADD COLUMN product_revision text`)
  await db.run(sql`ALTER TABLE prices ADD COLUMN quote_kind text`)
  await db.run(sql`ALTER TABLE prices ADD COLUMN tax_basis text`)
  await db.run(sql`ALTER TABLE prices ADD COLUMN delivery_place text`)
  await db.run(sql`ALTER TABLE prices ADD COLUMN delivery_term text`)
  await db.run(sql`ALTER TABLE prices ADD COLUMN history_public integer DEFAULT 0`)
  await db.run(sql`ALTER TABLE posts ADD COLUMN bulletin text`)
  await db.run(sql`ALTER TABLE _posts_v ADD COLUMN version_bulletin text`)
  await db.run(sql`ALTER TABLE ir_reports ADD COLUMN bulletin text`)
  // Drafts stay private until the exact reviewed version is released. In
  // particular, an IR draft must never create a publicly readable report.
  await db.run(sql`CREATE TABLE market_records (
    site_id text NOT NULL, owner text NOT NULL, record_key text NOT NULL, collection text NOT NULL,
    native_id integer, revision integer NOT NULL, content text NOT NULL, changed_at text NOT NULL,
    PRIMARY KEY (site_id,owner,record_key), UNIQUE (collection,native_id)
  )`)
}

export async function down():Promise<void> {
  throw new Error('QY34_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve approved records, expiry and withdrawal history')
}
