import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Existing photos start without a licence. Preserve all original bytes, IDs,
// legacy relationship fields, drafts and previous published versions.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE media ADD COLUMN source text;`)
  await db.run(sql`ALTER TABLE media ADD COLUMN license text;`)
  await db.run(sql`ALTER TABLE media ADD COLUMN authorized integer DEFAULT false;`)
  await db.run(sql`ALTER TABLE media ADD COLUMN expires_at text;`)
  await db.run(sql`ALTER TABLE media ADD COLUMN revision numeric DEFAULT 1;`)
  await db.run(sql`ALTER TABLE media ADD COLUMN file_digest text;`)
  await db.run(sql`ALTER TABLE pages_blocks_intro ADD COLUMN image_slots text;`)
  await db.run(sql`ALTER TABLE pages_blocks_intro ADD COLUMN locations text;`)
  await db.run(sql`ALTER TABLE pages_blocks_media_figure ADD COLUMN image_slots text;`)
  await db.run(sql`ALTER TABLE _pages_v_blocks_intro ADD COLUMN image_slots text;`)
  await db.run(sql`ALTER TABLE _pages_v_blocks_intro ADD COLUMN locations text;`)
  await db.run(sql`ALTER TABLE _pages_v_blocks_media_figure ADD COLUMN image_slots text;`)
  // Internal preflight receipts. Registration in BuilderRecords is schema-only.
  await db.run(sql`CREATE TABLE image_checks (
    id integer PRIMARY KEY NOT NULL, digest text NOT NULL, actor_id text NOT NULL,
    site_id text NOT NULL, checked_at numeric NOT NULL
  );`)
  await db.run(sql`CREATE UNIQUE INDEX image_checks_digest_idx ON image_checks(digest);`)
}

export async function down(): Promise<void> {
  throw new Error('QY10_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve original files, rights and placement revisions')
}
