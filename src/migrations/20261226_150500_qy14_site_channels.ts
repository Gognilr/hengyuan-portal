import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// No seed data. An absent row means that the placement has never been enabled.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE site_channels (
    id integer PRIMARY KEY NOT NULL, channel_key text NOT NULL, site_id text NOT NULL,
    kind text NOT NULL, owner_key text NOT NULL, content text NOT NULL, version numeric NOT NULL
  );`)
  await db.run(sql`CREATE UNIQUE INDEX site_channels_channel_key_idx ON site_channels(channel_key);`)
}

export async function down(): Promise<void> {
  throw new Error('QY14_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve reviewed links and account placements')
}
