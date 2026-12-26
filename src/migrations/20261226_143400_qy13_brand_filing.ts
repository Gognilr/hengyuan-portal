import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// A missing grant, variant or review is deliberately left empty. Old footer
// text and sample numbers are never promoted to verified registrations.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE sites ADD COLUMN brand_identity text;`)
  await db.run(sql`ALTER TABLE sites ADD COLUMN filing text;`)
  await db.run(sql`ALTER TABLE _sites_v ADD COLUMN version_brand_identity text;`)
  await db.run(sql`ALTER TABLE _sites_v ADD COLUMN version_filing text;`)
  await db.run(sql`ALTER TABLE site_ownerships ADD COLUMN brand_pack text;`)
  await db.run(sql`ALTER TABLE media ADD COLUMN brand_background text;`)
}

export async function down(): Promise<void> {
  throw new Error('QY13_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve site identities and filing reviews')
}
