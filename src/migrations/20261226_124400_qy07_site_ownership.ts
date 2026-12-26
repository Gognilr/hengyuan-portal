import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Legacy sites remain unassigned. Never group existing tenants by name.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE site_enterprises (id integer PRIMARY KEY NOT NULL, name text NOT NULL);`)
  await db.run(sql`CREATE TABLE site_ownerships (
    id integer PRIMARY KEY NOT NULL, site_key text NOT NULL, enterprise_key text, resume_state text
  );`)
  await db.run(sql`CREATE UNIQUE INDEX site_ownerships_site_key_idx ON site_ownerships(site_key);`)
  await db.run(sql`CREATE TABLE site_intents (
    id integer PRIMARY KEY NOT NULL, actor_request text NOT NULL, grants_hash text NOT NULL,
    input_hash text NOT NULL, expires_at text NOT NULL, proposal text NOT NULL
  );`)
  await db.run(sql`CREATE UNIQUE INDEX site_intents_actor_request_idx ON site_intents(actor_request);`)
}

export async function down(): Promise<void> {
  throw new Error('QY07_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve site pauses, ownership, grants and route claims')
}
