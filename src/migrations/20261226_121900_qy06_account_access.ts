import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Only accounts explicitly converted or changed get a row. Payload session
// refreshes replace user records and must never write authorization state.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE account_policies (id integer PRIMARY KEY NOT NULL, user_key text NOT NULL, policy text NOT NULL);`)
  await db.run(sql`CREATE UNIQUE INDEX account_policies_user_key_idx ON account_policies(user_key);`)
  await db.run(sql`ALTER TABLE inquiries ADD assigned_to numeric;`)
  await db.run(sql`ALTER TABLE builder_events ADD details text;`)
}

export async function down(): Promise<void> {
  throw new Error('QY06_RESTORE_VERIFIED_BACKUP_REQUIRED: reconcile revocations and handovers before rollback')
}
