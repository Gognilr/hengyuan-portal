import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// No backfill. A missing row means no terms and no pending domain request.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE site_preferences (
    id integer PRIMARY KEY NOT NULL, site_key text NOT NULL, terms text NOT NULL, requested_domain text
  );`)
  await db.run(sql`CREATE UNIQUE INDEX site_preferences_site_key_idx ON site_preferences(site_key);`)
}

export async function down(): Promise<void> {
  throw new Error('QY08_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve site preferences and matching revisions')
}
