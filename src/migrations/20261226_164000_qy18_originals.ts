import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Keep every legacy owner, relation, locale and file. A prior PDF digest
// alone cannot grant the new purpose, language or product scope.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE documents ADD COLUMN publication_state text`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN access_mode text`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN revision numeric`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN previous_id numeric`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN source_ref text`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN license text`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN issued_at text`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN expires_at text`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN withdrawn_at text`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN file_digest text`)
  await db.run(sql`ALTER TABLE documents ADD COLUMN applicability text`)
  await db.run(sql`ALTER TABLE certificates ADD COLUMN publication_state text DEFAULT 'pending'`)
  await db.run(sql`ALTER TABLE certificates_locales ADD COLUMN holder text`)
  await db.run(sql`CREATE TABLE certificate_drafts (
    id integer PRIMARY KEY NOT NULL, site_id numeric NOT NULL, certificate_id numeric NOT NULL, content text NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX certificate_drafts_certificate_id_idx ON certificate_drafts(certificate_id)`)
  await db.run(sql`CREATE TABLE site_footage (
    id integer PRIMARY KEY NOT NULL, footage_key text NOT NULL, site_id text NOT NULL,
    locale text NOT NULL, content text NOT NULL, version numeric NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX site_footage_footage_key_idx ON site_footage(footage_key)`)
}

export async function down(): Promise<void> {
  throw new Error('QY18_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve original grants, footage and certificate renewals')
}
